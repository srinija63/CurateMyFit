"""Rank outfit combinations using normalized CLIP embeddings (cohesion + optional text alignment)."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from sqlmodel import Session, select

from app.embeddings import build_style_prompt, encode_text_prompt
from app.models import WardrobeItemRecord
from app.schemas import (
    OutfitSuggestIncludeFlags,
    OutfitSuggestPreferences,
    OutfitSuggestRequest,
    OutfitSuggestResponse,
    RankedOutfitItem,
    WardrobeItem,
)


def _parse_embedding(record: WardrobeItemRecord) -> list[float] | None:
    if record.embedding_status != "ready" or not record.embedding_json:
        return None
    try:
        data = json.loads(record.embedding_json)
        if not isinstance(data, list) or len(data) < 8:
            return None
        return [float(x) for x in data]
    except (json.JSONDecodeError, TypeError, ValueError):
        return None


def _pairwise_cohesion(vectors: list[list[float]]) -> float:
    if len(vectors) < 2:
        return 1.0
    v = np.asarray(vectors, dtype=np.float64)
    sims: list[float] = []
    for i in range(len(v)):
        for j in range(i + 1, len(v)):
            sims.append(float(np.dot(v[i], v[j])))
    return sum(sims) / len(sims) if sims else 0.0


def _redundancy_penalty(vectors: list[list[float]], threshold: float = 0.92) -> float:
    """Down-rank outfits where two pieces sit almost on top of each other in CLIP space (near-duplicates)."""
    if len(vectors) < 2:
        return 0.0
    v = np.asarray(vectors, dtype=np.float64)
    excess = 0.0
    for i in range(len(v)):
        for j in range(i + 1, len(v)):
            s = float(np.dot(v[i], v[j]))
            if s > threshold:
                excess += (s - threshold) ** 2
    return float(min(excess, 0.35))


def _align_to_text(vectors: list[list[float]], text_vec: list[float]) -> float:
    if not vectors:
        return 0.0
    mean_v = np.mean(np.asarray(vectors, dtype=np.float64), axis=0)
    n = float(np.linalg.norm(mean_v))
    if n < 1e-9:
        return 0.0
    mean_v = mean_v / n
    t = np.asarray(text_vec, dtype=np.float64)
    return float(np.dot(mean_v, t))


def _outfit_score(vectors: list[list[float]], text_vec: list[float] | None) -> float:
    """Step C: cohesion + optional style-text alignment, minus redundancy (not random)."""
    cohesion = _pairwise_cohesion(vectors)
    redundant = _redundancy_penalty(vectors)
    harmonized = max(0.0, min(1.0, cohesion - 0.55 * redundant))
    if text_vec is None:
        return harmonized * 1000.0
    align = _align_to_text(vectors, text_vec)
    # Slightly favor text alignment when user set prefs so scores spread apart more.
    return (0.44 * harmonized + 0.56 * align) * 1000.0


def _heuristic_combo_score(pieces: list[WardrobeItemRecord]) -> float:
    """When embeddings are missing, still rank deterministically (recency + light metadata)."""
    if not pieces:
        return 0.0
    now = datetime.now(UTC)
    total = 0.0
    for p in pieces:
        ca = p.created_at
        if ca.tzinfo is None:
            ca = ca.replace(tzinfo=UTC)
        days = max(0.0, (now - ca).total_seconds() / 86400.0)
        piece_score = 620.0 / (1.0 + days / 14.0)
        if (p.color or "").strip():
            piece_score += 38.0
        if (p.title or "").strip() and len((p.title or "").strip()) > 1:
            piece_score += 18.0
        total += piece_score
    return min(980.0, total / len(pieces))


def _score_outfit(pieces: list[WardrobeItemRecord], text_vec: list[float] | None) -> float:
    vecs = [_parse_embedding(p) for p in pieces]
    if all(v is not None for v in vecs):
        return _outfit_score(vecs, text_vec)  # type: ignore[arg-type]
    return _heuristic_combo_score(pieces)


def _cap_newest(records: list[WardrobeItemRecord], limit: int) -> list[WardrobeItemRecord]:
    sorted_r = sorted(records, key=lambda r: r.created_at, reverse=True)
    return sorted_r[: max(0, limit)]


def _filter_category(records: list[WardrobeItemRecord], categories: set[str]) -> list[WardrobeItemRecord]:
    return [r for r in records if (r.category or "") in categories]


def _display_name(record: WardrobeItemRecord) -> str:
    """Readable labels when users never set a title (avoid raw camera filenames)."""
    t = (record.title or "").strip()
    lower = t.lower()
    if (
        t
        and len(t) <= 44
        and "camera-" not in lower
        and not lower.startswith("img_")
        and "whatsapp" not in lower
    ):
        return t
    cat = (record.category or "Piece").strip()
    col = (record.color or "").strip()
    sid = record.id[:6] if len(record.id) >= 6 else record.id
    if col:
        return f"{cat} · {col} · #{sid}"
    return f"{cat} · #{sid}"


def _dedupe_key(kind: str, main: WardrobeItemRecord, bottom: WardrobeItemRecord | None, shoe: WardrobeItemRecord | None, acc: WardrobeItemRecord | None) -> str:
    return "|".join([kind, main.id, bottom.id if bottom else "x", shoe.id if shoe else "x", acc.id if acc else "x"])


def _extra_choices(pool: list[WardrobeItemRecord], want: bool) -> list[WardrobeItemRecord | None]:
    """If the user wants this slot but has no items, still return [None] so generation never hard-fails."""
    if not want:
        return [None]
    if not pool:
        return [None]
    return list(pool)


def _has_silhouette_base(
    include: OutfitSuggestIncludeFlags,
    dress_pool: list[WardrobeItemRecord],
    top_pool: list[WardrobeItemRecord],
    bottom_pool: list[WardrobeItemRecord],
) -> bool:
    return bool(
        (include.dresses and dress_pool)
        or (include.tops and top_pool)
        or (include.bottoms and bottom_pool)
    )


def _build_summary(kind: str, main: WardrobeItemRecord, bottom: WardrobeItemRecord | None, shoe: WardrobeItemRecord | None, acc: WardrobeItemRecord | None) -> str:
    cat = (main.category or "").strip()
    if kind == "dress":
        parts = [f"Dress: {_display_name(main)}"]
    elif kind == "top_bottom":
        parts = [f"Top: {_display_name(main)}"]
        if bottom:
            parts.append(f"Bottom: {_display_name(bottom)}")
    elif kind == "top_only":
        parts = [f"Top: {_display_name(main)}"]
    elif kind == "bottom_only":
        parts = [f"Bottom: {_display_name(main)}"]
    elif kind == "shoe_only":
        return f"Shoes: {_display_name(main)}"
    elif kind == "accessory_only":
        return f"Accessory: {_display_name(main)}"
    elif kind == "shoes_accessory":
        bits = [f"Shoes: {_display_name(main)}"]
        if acc:
            bits.append(f"Accessory: {_display_name(acc)}")
        return " • ".join(bits)
    else:
        label = cat or "Piece"
        parts = [f"{label}: {_display_name(main)}"]
    parts.append(f"Shoes: {_display_name(shoe)}" if shoe else "Shoes: —")
    if acc:
        parts.append(f"Accessory: {_display_name(acc)}")
    return " • ".join(parts)


Candidate = tuple[float, str, WardrobeItemRecord, WardrobeItemRecord | None, WardrobeItemRecord | None, WardrobeItemRecord | None]


def _stable_pure_sort_key(c: Candidate) -> tuple:
    """Ascending key for sort(); negate score in caller or use sorted(..., key=...) with negated first field."""
    score, kind, main, bottom, shoe, acc = c
    return (
        -score,
        kind,
        main.id,
        bottom.id if bottom else "",
        shoe.id if shoe else "",
        acc.id if acc else "",
    )


def _diversity_penalty(picked: list[Candidate], cand: Candidate) -> float:
    """Penalize reusing the same shoes/bottoms/main so suggestions feel like a stylist spread, not clones."""
    _, kind, main, bottom, shoe, acc = cand
    pen = 0.0
    for po in picked:
        _, _, pm, pb, ps, pa = po
        if shoe and ps and ps.id == shoe.id:
            pen += 88.0
        if bottom and pb and pb.id == bottom.id:
            pen += 44.0
        if pm.id == main.id:
            pen += 30.0
        if acc and pa and pa.id == acc.id:
            pen += 60.0
    return pen


def _quality_pool(sorted_raw: list[Candidate], max_out: int) -> list[Candidate]:
    """
    Only consider combinations close to the best CLIP score — avoids flooding with mediocre pairs.
    Relaxes the floor if the wardrobe is tiny.
    """
    if not sorted_raw:
        return []
    best = float(sorted_raw[0][0])
    need = max(max_out * 4, 12)
    cap = 220

    if best <= 1e-9:
        return sorted_raw[: min(80, len(sorted_raw))]

    for tier in (0.948, 0.928, 0.905, 0.885, 0.865):
        pool = [c for c in sorted_raw if float(c[0]) >= best * tier]
        if len(pool) >= need:
            return pool[: min(cap, len(pool))]

    fallback = min(cap, max(max_out * 10, 20))
    return sorted_raw[:fallback]


def _pick_diverse_greedy(pool_in: list[Candidate], max_out: int) -> list[Candidate]:
    """Among quality-tier combos, diversify shoes/bottoms without leaving the best band."""
    pool = pool_in[: min(250, len(pool_in))]
    picked: list[Candidate] = []
    seen_keys: set[str] = set()

    while len(picked) < max_out:
        best: Candidate | None = None
        best_adj = float("-inf")
        for cand in pool:
            _, kind, main, bottom, shoe, acc = cand
            key = _dedupe_key(kind, main, bottom, shoe, acc)
            if key in seen_keys:
                continue
            adj = cand[0] - _diversity_penalty(picked, cand)
            if adj > best_adj:
                best_adj = adj
                best = cand
        if best is None:
            break
        _, bk, bm, bb, bs, ba = best
        seen_keys.add(_dedupe_key(bk, bm, bb, bs, ba))
        picked.append(best)

    return picked


def _ai_note(prefs: OutfitSuggestPreferences, index: int, ranking_mode: str) -> str:
    bits = [
        str(x)
        for x in (prefs.occasion, prefs.weather, prefs.style, prefs.color)
        if x and str(x).strip().lower() != "any"
    ]
    rank_label = "best score" if ranking_mode == "pure_score" else "diverse pick"
    if bits:
        return f"AI · {rank_label} · {', '.join(bits)} · #{index + 1}"
    return f"AI · {rank_label} · #{index + 1}"


def run_outfit_suggest(
    session: Session,
    req: OutfitSuggestRequest,
    serialize_item: Callable[[WardrobeItemRecord], WardrobeItem],
    uploads_root: Path,
) -> OutfitSuggestResponse:
    """Build ranked outfits from DB. Missing shoes/accessories or embeddings never hard-fail."""
    del uploads_root  # reserved for future paths checks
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

    prompt = build_style_prompt(prefs.occasion, prefs.weather, prefs.style, prefs.color)
    text_vec: list[float] | None = None
    if prompt:
        try:
            text_vec = encode_text_prompt(prompt)
        except BaseException:
            text_vec = None

    shoe_choices = _extra_choices(shoe_pool, include.shoes)
    acc_choices = _extra_choices(acc_pool, include.accessories)

    raw: list[Candidate] = []

    if include.dresses and dress_pool:
        for dress in dress_pool:
            for shoe in shoe_choices:
                for acc in acc_choices:
                    pieces: list[WardrobeItemRecord] = [dress]
                    if shoe:
                        pieces.append(shoe)
                    if acc:
                        pieces.append(acc)
                    score = _score_outfit(pieces, text_vec)
                    raw.append((score, "dress", dress, None, shoe, acc))

    if include.tops and include.bottoms and top_pool and bottom_pool:
        for top in top_pool:
            for bottom in bottom_pool:
                for shoe in shoe_choices:
                    for acc in acc_choices:
                        pieces = [top, bottom]
                        if shoe:
                            pieces.append(shoe)
                        if acc:
                            pieces.append(acc)
                        score = _score_outfit(pieces, text_vec)
                        raw.append((score, "top_bottom", top, bottom, shoe, acc))

    if include.tops and top_pool and not (include.bottoms and bottom_pool):
        for top in top_pool:
            for shoe in shoe_choices:
                for acc in acc_choices:
                    pieces = [top]
                    if shoe:
                        pieces.append(shoe)
                    if acc:
                        pieces.append(acc)
                    score = _score_outfit(pieces, text_vec)
                    raw.append((score, "top_only", top, None, shoe, acc))

    if include.bottoms and bottom_pool and not (include.tops and top_pool):
        for bottom in bottom_pool:
            for shoe in shoe_choices:
                for acc in acc_choices:
                    pieces = [bottom]
                    if shoe:
                        pieces.append(shoe)
                    if acc:
                        pieces.append(acc)
                    score = _score_outfit(pieces, text_vec)
                    raw.append((score, "bottom_only", bottom, None, shoe, acc))

    silhouette = _has_silhouette_base(include, dress_pool, top_pool, bottom_pool)

    if include.shoes and shoe_pool and not silhouette and not (include.accessories and acc_pool):
        for shoe in shoe_pool:
            score = _score_outfit([shoe], text_vec)
            raw.append((score, "shoe_only", shoe, None, None, None))

    if include.accessories and acc_pool and not silhouette and not (include.shoes and shoe_pool):
        for acc in acc_pool:
            score = _score_outfit([acc], text_vec)
            raw.append((score, "accessory_only", acc, None, None, None))

    if include.shoes and shoe_pool and include.accessories and acc_pool and not silhouette:
        for shoe in shoe_pool:
            for acc in acc_pool:
                score = _score_outfit([shoe, acc], text_vec)
                raw.append((score, "shoes_accessory", shoe, None, None, acc))

    if not raw and all_rows:
        for row in _cap_newest(all_rows, max(lim.tops, lim.bottoms, lim.dresses, 24)):
            score = _score_outfit([row], text_vec)
            raw.append((score, "single", row, None, None, None))

    raw.sort(key=_stable_pure_sort_key)

    max_out = max(1, min(36, req.max_outfits))
    if req.ranking_mode == "pure_score":
        chosen = raw[:max_out]
    else:
        tier_pool = _quality_pool(raw, max_out)
        chosen = _pick_diverse_greedy(tier_pool, max_out)
        chosen.sort(key=_stable_pure_sort_key)

    picked: list[RankedOutfitItem] = []
    for idx, (score, kind, main, bottom, shoe, acc) in enumerate(chosen):
        summary = _build_summary(kind, main, bottom, shoe, acc)
        oid = "-".join(
            [
                kind,
                main.id,
                bottom.id if bottom else "nb",
                shoe.id if shoe else "ns",
                acc.id if acc else "na",
            ]
        )

        picked.append(
            RankedOutfitItem(
                score=score,
                outfit_type=kind,
                summary=summary,
                ai_note=_ai_note(prefs, idx, req.ranking_mode),
                id=oid,
                main=serialize_item(main),
                bottom=serialize_item(bottom) if bottom else None,
                shoes=serialize_item(shoe) if shoe else None,
                accessory=serialize_item(acc) if acc else None,
            )
        )

    used_heuristic = any(
        getattr(x, "embedding_status", None) != "ready"
        for o in picked
        for x in (o.main, o.bottom, o.shoes, o.accessory)
        if x is not None
    )
    base_scorer = (
        "clip_step_c_pure_cohesion_align_redundancy"
        if req.ranking_mode == "pure_score"
        else "clip_step_c_diverse_greedy"
    )
    scorer = f"{base_scorer}+heuristic_fallback" if used_heuristic else base_scorer
    return OutfitSuggestResponse(
        outfits=picked,
        style_prompt_used=prompt,
        scorer=scorer,
    )
