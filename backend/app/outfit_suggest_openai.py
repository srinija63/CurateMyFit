"""Rank outfits via OpenAI from the user's wardrobe catalog (no CLIP embeddings required)."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path

from sqlmodel import Session, select

from app.config import OPENAI_API_KEY, OPENAI_OUTFIT_MODEL, LLM_BASE_URL
from app.models import WardrobeItemRecord
from app.outfit_suggest import _cap_newest, _display_name, _filter_category, run_outfit_suggest
from app.schemas import (
    OutfitSuggestPreferences,
    OutfitSuggestRequest,
    OutfitSuggestResponse,
    RankedOutfitItem,
    WardrobeItem,
)


def _item_catalog_row(r: WardrobeItemRecord) -> dict:
    return {
        "id": r.id,
        "category": r.category or "Unknown",
        "title": (r.title or "").strip() or None,
        "color": (r.color or "").strip() or None,
        "notes": (r.notes or "").strip()[:200] or None,
    }


def run_outfit_suggest_openai(
    session: Session,
    req: OutfitSuggestRequest,
    serialize_item: Callable[[WardrobeItemRecord], WardrobeItem],
    uploads_root: Path,
) -> OutfitSuggestResponse:
    del uploads_root
    if not OPENAI_API_KEY:
        raise ValueError(
            "OpenAI outfit mode requires OPENAI_API_KEY in backend/.env. "
            "Or use suggest_engine=clip with CLIP embeddings on items."
        )

    include = req.include
    lim = req.limits
    prefs = req.preferences

    all_rows = session.exec(select(WardrobeItemRecord).order_by(WardrobeItemRecord.created_at.desc())).all()
    if req.item_ids:
        ids_set = set(req.item_ids)
        all_rows = [r for r in all_rows if r.id in ids_set]

    dress_pool = _cap_newest([r for r in all_rows if r.category == "Dresses"], lim.dresses)
    top_pool = _cap_newest([r for r in all_rows if r.category == "Tops"], lim.tops)
    bottom_pool = _cap_newest(_filter_category(all_rows, {"Jeans", "Trousers"}), lim.bottoms)
    shoe_pool = _cap_newest([r for r in all_rows if r.category == "Shoes"], lim.shoes)
    acc_pool = _cap_newest([r for r in all_rows if r.category == "Accessories"], lim.accessories)

    dress_base = include.dresses and len(dress_pool) > 0
    tb_base = include.tops and include.bottoms and len(top_pool) > 0 and len(bottom_pool) > 0
    if not dress_base and not tb_base:
        return run_outfit_suggest(session, req, serialize_item, uploads_root)

    by_id: dict[str, WardrobeItemRecord] = {r.id: r for r in all_rows}

    catalog: dict[str, list[dict]] = {}
    if include.dresses and dress_pool:
        catalog["dresses"] = [_item_catalog_row(r) for r in dress_pool]
    if include.tops and top_pool:
        catalog["tops"] = [_item_catalog_row(r) for r in top_pool]
    if include.bottoms and bottom_pool:
        catalog["bottoms"] = [_item_catalog_row(r) for r in bottom_pool]
    if include.shoes and shoe_pool:
        catalog["shoes"] = [_item_catalog_row(r) for r in shoe_pool]
    if include.accessories and acc_pool:
        catalog["accessories"] = [_item_catalog_row(r) for r in acc_pool]

    pref_bits = [
        f"{k}: {v}"
        for k, v in (
            ("occasion", prefs.occasion),
            ("weather", prefs.weather),
            ("style", prefs.style),
            ("color_preference", prefs.color),
        )
        if v and str(v).strip().lower() != "any"
    ]
    pref_line = "; ".join(pref_bits) if pref_bits else "no extra constraints (general good taste)"

    max_out = max(1, min(24, req.max_outfits))

    system = (
        "You are an expert fashion stylist. You only propose outfits using item ids from the user's "
        "wardrobe JSON. Return strict JSON only, no markdown.\n"
        "Rules:\n"
        "- outfit_type must be \"dress\" OR \"top_bottom\".\n"
        "- For \"dress\": main_id is a dress id; bottom_id must be null.\n"
        "- For \"top_bottom\": main_id is a top id; bottom_id is a bottom id (jeans/trousers).\n"
        "- If shoes are in the catalog, prefer a valid shoes_id; if none fit, shoes_id may be null.\n"
        "- If accessories are in the catalog, you may set accessory_id to one id or null.\n"
        "- If accessories are NOT in the catalog, accessory_id must be null.\n"
        "- Order outfits from best match to weakest for the user's preferences.\n"
        "- Do not invent ids. Only use ids present in the catalog.\n"
        f"- Return at most {max_out} outfits.\n"
        'Schema: {"outfits":[{"outfit_type":"dress|top_bottom","main_id":"...","bottom_id":null|string,'
        '"shoes_id":null|string,"accessory_id":null|string,"stylist_score":0-100,"note":"short reason"}]}'
    )

    user_msg = (
        f"User preferences: {pref_line}\n\n"
        f"Wardrobe catalog (JSON):\n{json.dumps(catalog, ensure_ascii=False)}"
    )

    try:
        from openai import OpenAI
    except ImportError as exc:
        raise ValueError("OpenAI package not installed. Run: pip install openai") from exc

    client = OpenAI(api_key=OPENAI_API_KEY, base_url=LLM_BASE_URL)
    try:
        completion = client.chat.completions.create(
            model=OPENAI_OUTFIT_MODEL,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user_msg},
            ],
            response_format={"type": "json_object"},
            temperature=0.25,
        )
    except BaseException as exc:
        raise ValueError(f"OpenAI request failed: {exc}") from exc

    raw_text = (completion.choices[0].message.content or "").strip()
    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise ValueError("OpenAI returned invalid JSON.") from exc

    outfits_raw = parsed.get("outfits")
    if not isinstance(outfits_raw, list):
        raise ValueError("OpenAI JSON missing 'outfits' array.")

    dress_ids = {r.id for r in dress_pool}
    top_ids = {r.id for r in top_pool}
    bottom_ids = {r.id for r in bottom_pool}
    shoe_ids = {r.id for r in shoe_pool}
    acc_ids = {r.id for r in acc_pool}

    picked: list[RankedOutfitItem] = []
    seen_keys: set[str] = set()

    for entry in outfits_raw:
        if len(picked) >= max_out:
            break
        if not isinstance(entry, dict):
            continue
        kind = entry.get("outfit_type")
        main_id = entry.get("main_id")
        bottom_id = entry.get("bottom_id")
        shoes_id = entry.get("shoes_id")
        acc_id = entry.get("accessory_id")
        score_raw = entry.get("stylist_score", 0)
        note = entry.get("note")

        if kind not in ("dress", "top_bottom"):
            continue
        if not isinstance(main_id, str) or main_id not in by_id:
            continue

        main_rec = by_id[main_id]
        bottom_rec: WardrobeItemRecord | None = None
        shoe_rec: WardrobeItemRecord | None = None
        acc_rec: WardrobeItemRecord | None = None

        if kind == "dress":
            if main_id not in dress_ids:
                continue
            if bottom_id is not None:
                continue
        else:
            if main_id not in top_ids:
                continue
            if not isinstance(bottom_id, str) or bottom_id not in bottom_ids:
                continue
            bottom_rec = by_id[bottom_id]

        if include.shoes and isinstance(shoes_id, str) and shoes_id in shoe_ids:
            shoe_rec = by_id[shoes_id]
        else:
            shoe_rec = None

        if include.accessories and acc_id is not None:
            if not isinstance(acc_id, str) or acc_id not in acc_ids:
                continue
            acc_rec = by_id[acc_id]
        else:
            acc_rec = None

        try:
            score_f = float(score_raw)
        except (TypeError, ValueError):
            score_f = 80.0
        score_f = max(0.0, min(100.0, score_f))

        parts = [f"{'Dress' if kind == 'dress' else 'Top'}: {_display_name(main_rec)}"]
        if bottom_rec:
            parts.append(f"Bottom: {_display_name(bottom_rec)}")
        parts.append(f"Shoes: {_display_name(shoe_rec)}" if shoe_rec else "Shoes: —")
        if acc_rec:
            parts.append(f"Accessory: {_display_name(acc_rec)}")
        summary = " • ".join(parts)

        oid = "-".join(
            [
                kind,
                main_id,
                bottom_id if isinstance(bottom_id, str) else "nb",
                shoes_id if isinstance(shoes_id, str) else "ns",
                acc_id if isinstance(acc_id, str) else "na",
            ]
        )
        if oid in seen_keys:
            continue
        seen_keys.add(oid)

        ai_note = str(note).strip()[:280] if isinstance(note, str) else None
        if not ai_note:
            ai_note = f"OpenAI stylist · score {score_f:.0f}"

        picked.append(
            RankedOutfitItem(
                score=score_f,
                outfit_type=kind,
                summary=summary,
                ai_note=ai_note,
                id=oid,
                main=serialize_item(main_rec),
                bottom=serialize_item(bottom_rec) if bottom_rec else None,
                shoes=serialize_item(shoe_rec) if shoe_rec else None,
                accessory=serialize_item(acc_rec) if acc_rec else None,
            )
        )

    if not picked:
        raise ValueError(
            "OpenAI returned no valid outfits. Try again, widen pool limits, or check item categories."
        )

    style_prompt = pref_line if pref_bits else None
    return OutfitSuggestResponse(
        outfits=picked,
        style_prompt_used=style_prompt,
        scorer=f"openai:{OPENAI_OUTFIT_MODEL}",
    )
