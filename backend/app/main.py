import json
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi import BackgroundTasks

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, select

from app.category_hints import suggest_category_from_text
from app.config import (
    APP_NAME,
    GARMENT_CUTOUT_ENGINE,
    GARMENT_CUTOUT_STRICT,
    OPENAI_API_KEY,
    UPLOAD_DIR,
)
from app.cutout_deeplab import remove_background_with_deeplab
from app.db import engine, get_session, init_db
from app.embeddings import EMBEDDING_MODEL_VERSION, compute_embedding_safe
from app.models import WardrobeItemRecord
from app.outfit_suggest import run_outfit_suggest
from app.outfit_suggest_openai import run_outfit_suggest_openai
from app.schemas import (
    CutoutBatchRegenerateResponse,
    EmbeddingBatchRegenerateResponse,
    HealthResponse,
    OutfitSuggestRequest,
    OutfitSuggestResponse,
    UploadResponse,
    WardrobeItem,
    WardrobeItemDeletedResponse,
    WardrobeItemMetadata,
    WardrobeItemsResponse,
    WardrobeItemUpdate,
)
from app.storage import ensure_storage_files


app = FastAPI(title=APP_NAME, version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
ensure_storage_files()

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
CUTOUTS_DIR = UPLOAD_DIR / "cutouts"
CUTOUTS_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


def normalize_optional_text(value: str | None) -> str | None:
    if value is None:
        return None

    normalized = value.strip()
    return normalized or None


def remove_stored_image_file(image_path: str) -> None:
    """Delete a file under UPLOAD_DIR when `image_path` is a stored relative path like uploads/name.ext."""
    prefix = "uploads/"
    if not image_path.startswith(prefix):
        return

    relative = image_path.removeprefix(prefix).lstrip("/\\")
    if not relative or "/" in relative or "\\" in relative:
        return

    target = (UPLOAD_DIR / relative).resolve()
    uploads_root = UPLOAD_DIR.resolve()
    try:
        target.relative_to(uploads_root)
    except ValueError:
        return

    if target.is_file():
        target.unlink()


def derive_overlay_image_path(image_path: str) -> str:
    image_name = Path(image_path).name
    stem = Path(image_name).stem
    return f"uploads/cutouts/{stem}.png"


def get_existing_overlay_image_path(image_path: str) -> str | None:
    overlay_rel = derive_overlay_image_path(image_path)
    overlay_abs = UPLOAD_DIR.parent / overlay_rel
    if overlay_abs.is_file():
        return overlay_rel
    return None


def build_overlay_cutout(source: Path, destination: Path, category: str | None = None) -> bool:
    """Generate transparent cutout (configurable engine with safe fallback)."""
    try:
        file_bytes = source.read_bytes()
    except BaseException:
        return False

    def _save(output_bytes: bytes) -> bool:
        output = remove_skin_like_pixels_from_cutout(output_bytes, category=category)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(output)
        return destination.is_file()

    if GARMENT_CUTOUT_ENGINE in {"deeplabv3", "hybrid"}:
        deeplab_out = remove_background_with_deeplab(file_bytes)
        if deeplab_out:
            return _save(deeplab_out)
        if GARMENT_CUTOUT_ENGINE == "deeplabv3":
            return False

    # rembg path (or hybrid fallback)
    try:
        from rembg import remove  # type: ignore
    except BaseException:
        return False

    try:
        # Alpha matting drastically improves the edges of cutouts (no ripped borders)
        output = remove(
            file_bytes, 
            alpha_matting=True, 
            alpha_matting_foreground_threshold=240, 
            alpha_matting_background_threshold=10, 
            alpha_matting_erode_size=10
        )
        return _save(output)
    except BaseException:
        return False


def remove_skin_like_pixels_from_cutout(cutout_bytes: bytes, category: str | None = None) -> bytes:
    """
    Post-process rembg output to remove likely exposed skin regions (hands/legs/face),
    so overlays look more like standalone garments.
    """
    try:
        from PIL import Image  # type: ignore
        import numpy as np  # type: ignore
    except BaseException:
        return cutout_bytes

    try:
        image = Image.open(BytesIO(cutout_bytes)).convert("RGBA")
        arr = np.array(image)
        rgb = arr[:, :, :3].astype(np.int16)
        alpha = arr[:, :, 3]

        r = rgb[:, :, 0]
        g = rgb[:, :, 1]
        b = rgb[:, :, 2]

        # Conservative skin-tone heuristic across common lighting.
        max_c = np.maximum(np.maximum(r, g), b)
        min_c = np.minimum(np.minimum(r, g), b)
        base_skin_mask = (
            (r > 95)
            & (g > 40)
            & (b > 20)
            & ((max_c - min_c) > 15)
            & (np.abs(r - g) > 12)
            & (r > g)
            & (r > b)
        )
        normalized_category = (category or "").strip().lower()
        is_top_like = normalized_category in {"tops", "outerwear", "accessories"}
        strict_mode = GARMENT_CUTOUT_STRICT

        if strict_mode:
            # Broader mask for exposed skin under varied lighting.
            alt_skin_mask = (
                (r > 80)
                & (g > 30)
                & (b > 15)
                & (r > g)
                & (r > b)
                & ((r - b) > 15)
            )
            skin_mask = base_skin_mask | alt_skin_mask
        else:
            skin_mask = base_skin_mask

        foreground_mask = alpha > 0
        remove_mask = skin_mask & foreground_mask

        if strict_mode:
            # Expand skin regions slightly to remove boundary remnants
            # like arm edges that stay connected to garment pixels.
            expanded = remove_mask.copy()
            radius = 2 if is_top_like else 1
            for dy in range(-radius, radius + 1):
                for dx in range(-radius, radius + 1):
                    if dx == 0 and dy == 0:
                        continue
                    y_src_start = max(0, -dy)
                    y_src_end = remove_mask.shape[0] - max(0, dy)
                    x_src_start = max(0, -dx)
                    x_src_end = remove_mask.shape[1] - max(0, dx)
                    y_dst_start = max(0, dy)
                    y_dst_end = remove_mask.shape[0] - max(0, -dy)
                    x_dst_start = max(0, dx)
                    x_dst_end = remove_mask.shape[1] - max(0, -dx)
                    expanded[y_dst_start:y_dst_end, x_dst_start:x_dst_end] |= remove_mask[
                        y_src_start:y_src_end, x_src_start:x_src_end
                    ]
            remove_mask = expanded & foreground_mask

        # Apply removal only when amount is non-trivial; avoids over-pruning some garments.
        threshold = 100 if (strict_mode and is_top_like) else 160 if strict_mode else 250
        if int(remove_mask.sum()) > threshold:
            alpha[remove_mask] = 0
            arr[:, :, 3] = alpha

        if strict_mode and is_top_like:
            # Trim narrow side protrusions that commonly come from leftover arms.
            # Keeps central garment mass while removing thin side blobs.
            nonzero = np.argwhere(alpha > 0)
            if nonzero.size > 0:
                y_min, x_min = nonzero.min(axis=0)
                y_max, x_max = nonzero.max(axis=0)
                box_w = max(1, x_max - x_min + 1)
                box_h = max(1, y_max - y_min + 1)
                center_x = (x_min + x_max) / 2.0
                max_side_distance = box_w * 0.34

                candidate = np.zeros_like(alpha, dtype=bool)
                for y in range(y_min, y_max + 1):
                    row = alpha[y, :]
                    xs = np.where(row > 0)[0]
                    if xs.size == 0:
                        continue
                    left = int(xs[0])
                    right = int(xs[-1])
                    row_width = max(1, right - left + 1)

                    # Ignore near-hem rows; focus upper/mid body where arm leftovers occur.
                    y_norm = (y - y_min) / box_h
                    if y_norm > 0.82:
                        continue

                    # Thin row + far from center is likely a side protrusion.
                    if row_width < box_w * 0.34:
                        row_center = (left + right) / 2.0
                        if abs(row_center - center_x) > max_side_distance:
                            candidate[y, left : right + 1] = True

                if int(candidate.sum()) > 50:
                    alpha[candidate] = 0
                    arr[:, :, 3] = alpha

        out = Image.fromarray(arr, mode="RGBA")
        buffer = BytesIO()
        out.save(buffer, format="PNG")
        return buffer.getvalue()
    except BaseException:
        return cutout_bytes


def generate_cutout_for_image_path(image_path: str, category: str | None = None) -> bool:
    image_rel = image_path.removeprefix("uploads/").lstrip("/\\")
    source = (UPLOAD_DIR / image_rel).resolve()
    uploads_root = UPLOAD_DIR.resolve()
    try:
        source.relative_to(uploads_root)
    except ValueError:
        return False
    if not source.is_file():
        return False

    overlay_rel = derive_overlay_image_path(image_path)
    overlay_abs = UPLOAD_DIR.parent / overlay_rel
    return build_overlay_cutout(source, overlay_abs, category=category)


def serialize_item(record: WardrobeItemRecord) -> WardrobeItem:
    overlay_image_path = get_existing_overlay_image_path(record.image_path)
    now = datetime.now(record.created_at.tzinfo) if record.created_at.tzinfo else datetime.now()
    created_delta = now - record.created_at
    if overlay_image_path:
        cutout_status = "ready"
    elif created_delta.total_seconds() < 90:
        cutout_status = "pending"
    else:
        cutout_status = "failed"

    emb = record.embedding_status or "pending"
    if emb not in ("pending", "ready", "failed"):
        emb = "pending"

    return WardrobeItem(
        id=record.id,
        created_at=record.created_at.isoformat(),
        image_path=record.image_path,
        overlay_image_path=overlay_image_path,
        cutout_status=cutout_status,
        original_file_name=record.original_file_name,
        embedding_status=emb,  # type: ignore[arg-type]
        metadata=WardrobeItemMetadata(
            category=record.category,
            color=record.color,
            notes=record.notes,
            title=record.title,
        ),
    )


def resolve_embedding_image_abs(record: WardrobeItemRecord) -> Path | None:
    overlay_rel = get_existing_overlay_image_path(record.image_path)
    if overlay_rel:
        candidate = (UPLOAD_DIR.parent / overlay_rel).resolve()
        if candidate.is_file():
            return candidate
    image_rel = record.image_path.removeprefix("uploads/").lstrip("/\\")
    if not image_rel or "/" in image_rel or "\\" in image_rel:
        return None
    candidate = (UPLOAD_DIR / image_rel).resolve()
    uploads_root = UPLOAD_DIR.resolve()
    try:
        candidate.relative_to(uploads_root)
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def compute_and_save_item_embedding(session: Session, record: WardrobeItemRecord) -> None:
    path = resolve_embedding_image_abs(record)
    if not path:
        record.embedding_status = "failed"
        record.embedding_error = "No image file available for embedding."
        session.add(record)
        session.commit()
        return

    vec, err = compute_embedding_safe(path)
    if vec is None:
        record.embedding_status = "failed"
        record.embedding_error = err
        record.embedding_json = None
        record.embedding_model_version = None
    else:
        record.embedding_json = json.dumps(vec)
        record.embedding_model_version = EMBEDDING_MODEL_VERSION
        record.embedding_status = "ready"
        record.embedding_error = None
    session.add(record)
    session.commit()


def _upload_cutout_then_embed(item_id: str, source_str: str, overlay_abs_str: str, category: str | None) -> None:
    source = Path(source_str)
    overlay_abs = Path(overlay_abs_str)
    build_overlay_cutout(source, overlay_abs, category=category)
    with Session(engine) as session:
        record = session.get(WardrobeItemRecord, item_id)
        if record:
            compute_and_save_item_embedding(session, record)


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    return HealthResponse(status="ok", service=APP_NAME)


@app.get("/wardrobe-items", response_model=WardrobeItemsResponse)
async def list_wardrobe_items(session: Session = Depends(get_session)) -> WardrobeItemsResponse:
    records = session.exec(select(WardrobeItemRecord).order_by(WardrobeItemRecord.created_at.desc())).all()
    items = [serialize_item(record) for record in records]
    return WardrobeItemsResponse(items=items)


@app.get("/wardrobe-items/{item_id}", response_model=WardrobeItem)
async def get_wardrobe_item(item_id: str, session: Session = Depends(get_session)) -> WardrobeItem:
    record = session.get(WardrobeItemRecord, item_id)

    if not record:
        raise HTTPException(status_code=404, detail="Wardrobe item not found.")

    return serialize_item(record)


@app.post("/wardrobe-items/regenerate-cutouts", response_model=CutoutBatchRegenerateResponse)
async def regenerate_cutouts_batch(
    failed_only: bool = False,
    session: Session = Depends(get_session),
) -> CutoutBatchRegenerateResponse:
    records = session.exec(select(WardrobeItemRecord).order_by(WardrobeItemRecord.created_at.desc())).all()
    attempted = 0
    generated = 0

    for record in records:
        overlay_path = get_existing_overlay_image_path(record.image_path)
        now = datetime.now(record.created_at.tzinfo) if record.created_at.tzinfo else datetime.now()
        created_delta = now - record.created_at
        status = "ready" if overlay_path else ("pending" if created_delta.total_seconds() < 90 else "failed")

        if status == "ready":
            continue
        if failed_only and status != "failed":
            continue

        attempted += 1
        if generate_cutout_for_image_path(record.image_path, category=record.category):
            generated += 1

    return CutoutBatchRegenerateResponse(
        attempted=attempted,
        generated=generated,
        mode="failed_only" if failed_only else "all_missing",
    )


@app.post("/wardrobe-items/recompute-all-embeddings", response_model=EmbeddingBatchRegenerateResponse)
async def recompute_all_embeddings_batch(
    limit: int = 80,
    only_missing: bool = True,
    session: Session = Depends(get_session),
) -> EmbeddingBatchRegenerateResponse:
    """
    Run CLIP encoding for many items (CPU/GPU heavy). Use after installing torch/transformers
    or for wardrobe items created before embeddings existed.
    """
    cap = max(1, min(200, limit))
    records = session.exec(select(WardrobeItemRecord).order_by(WardrobeItemRecord.created_at.desc())).all()
    attempted = 0
    succeeded = 0
    failed = 0

    for record in records:
        if attempted >= cap:
            break
        if only_missing and (record.embedding_status or "") == "ready":
            continue
        attempted += 1
        compute_and_save_item_embedding(session, record)
        session.refresh(record)
        if (record.embedding_status or "") == "ready":
            succeeded += 1
        else:
            failed += 1

    return EmbeddingBatchRegenerateResponse(
        attempted=attempted,
        succeeded=succeeded,
        failed=failed,
        only_missing=only_missing,
    )


@app.patch("/wardrobe-items/{item_id}", response_model=WardrobeItem)
async def update_wardrobe_item(
    item_id: str,
    body: WardrobeItemUpdate,
    session: Session = Depends(get_session),
) -> WardrobeItem:
    record = session.get(WardrobeItemRecord, item_id)

    if not record:
        raise HTTPException(status_code=404, detail="Wardrobe item not found.")

    payload = body.model_dump(exclude_unset=True)

    if "title" in payload:
        record.title = normalize_optional_text(payload["title"])
    if "category" in payload:
        record.category = normalize_optional_text(payload["category"])
    if "color" in payload:
        record.color = normalize_optional_text(payload["color"])
    if "notes" in payload:
        record.notes = normalize_optional_text(payload["notes"])

    session.add(record)
    session.commit()
    session.refresh(record)

    return serialize_item(record)


@app.delete("/wardrobe-items/{item_id}", response_model=WardrobeItemDeletedResponse)
async def delete_wardrobe_item(item_id: str, session: Session = Depends(get_session)) -> WardrobeItemDeletedResponse:
    record = session.get(WardrobeItemRecord, item_id)

    if not record:
        raise HTTPException(status_code=404, detail="Wardrobe item not found.")

    image_path = record.image_path
    overlay_path = derive_overlay_image_path(image_path)
    session.delete(record)
    session.commit()
    remove_stored_image_file(image_path)
    remove_stored_image_file(overlay_path)

    return WardrobeItemDeletedResponse()


async def create_wardrobe_item(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    category: str | None = Form(default=None),
    color: str | None = Form(default=None),
    notes: str | None = Form(default=None),
    background_tasks: BackgroundTasks | None = None,
    session: Session = Depends(get_session),
) -> UploadResponse:
    extension = Path(file.filename or "").suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Use jpg, jpeg, png, or webp.",
        )

    filename = f"{uuid4().hex}{extension}"
    destination = UPLOAD_DIR / filename

    file_bytes = await file.read()
    destination.write_bytes(file_bytes)
    overlay_rel = derive_overlay_image_path(f"uploads/{filename}")
    overlay_abs = UPLOAD_DIR.parent / overlay_rel

    normalized_title = normalize_optional_text(title)
    normalized_category = normalize_optional_text(category)
    normalized_color = normalize_optional_text(color)
    normalized_notes = normalize_optional_text(notes)

    record = WardrobeItemRecord(
        id=uuid4().hex,
        created_at=datetime.now(UTC),
        image_path=f"uploads/{filename}",
        original_file_name=file.filename,
        title=normalized_title,
        category=normalized_category,
        color=normalized_color,
        notes=normalized_notes,
    )
    session.add(record)
    session.commit()
    session.refresh(record)

    # Cutout + CLIP embedding after DB row exists (avoids races on item id).
    if background_tasks:
        background_tasks.add_task(
            _upload_cutout_then_embed,
            record.id,
            str(destination.resolve()),
            str(overlay_abs.resolve()),
            normalized_category,
        )

    item = serialize_item(record)

    suggested_category = None
    if normalized_category is None:
        suggested_category = suggest_category_from_text(
            normalized_title,
            file.filename,
            normalized_notes,
        )

    return UploadResponse(
        success=True,
        message="Image uploaded successfully.",
        image_path=item.image_path,
        overlay_image_path=None,
        cutout_status="pending",
        metadata=item.metadata,
        item=item,
        suggested_category=suggested_category,
    )


@app.post("/wardrobe-items", response_model=UploadResponse)
async def create_wardrobe_item_route(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    category: str | None = Form(default=None),
    color: str | None = Form(default=None),
    notes: str | None = Form(default=None),
    session: Session = Depends(get_session),
) -> UploadResponse:
    return await create_wardrobe_item(
        file,
        title,
        category,
        color,
        notes,
        background_tasks=background_tasks,
        session=session,
    )


@app.post("/upload-test", response_model=UploadResponse, deprecated=True)
async def upload_test_route(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    category: str | None = Form(default=None),
    color: str | None = Form(default=None),
    notes: str | None = Form(default=None),
    session: Session = Depends(get_session),
) -> UploadResponse:
    return await create_wardrobe_item(file, title, category, color, notes, session=session)


@app.post("/wardrobe-items/{item_id}/regenerate-cutout", response_model=WardrobeItem)
async def regenerate_wardrobe_item_cutout(
    item_id: str,
    session: Session = Depends(get_session),
) -> WardrobeItem:
    record = session.get(WardrobeItemRecord, item_id)
    if not record:
        raise HTTPException(status_code=404, detail="Wardrobe item not found.")

    generate_cutout_for_image_path(record.image_path, category=record.category)
    session.refresh(record)
    compute_and_save_item_embedding(session, record)
    session.refresh(record)
    return serialize_item(record)


@app.post("/wardrobe-items/{item_id}/recompute-embedding", response_model=WardrobeItem)
async def recompute_item_embedding(
    item_id: str,
    session: Session = Depends(get_session),
) -> WardrobeItem:
    record = session.get(WardrobeItemRecord, item_id)
    if not record:
        raise HTTPException(status_code=404, detail="Wardrobe item not found.")

    compute_and_save_item_embedding(session, record)
    session.refresh(record)
    return serialize_item(record)


@app.post("/outfits/suggest", response_model=OutfitSuggestResponse)
async def outfits_suggest(
    body: OutfitSuggestRequest,
    session: Session = Depends(get_session),
) -> OutfitSuggestResponse:
    try:
        if body.suggest_engine == "openai":
            if not OPENAI_API_KEY:
                raise HTTPException(
                    status_code=503,
                    detail=(
                        "OpenAI outfit mode is selected but OPENAI_API_KEY is not set. "
                        "Add it to backend/.env or use suggest_engine=clip."
                    ),
                )
            return run_outfit_suggest_openai(session, body, serialize_item, UPLOAD_DIR)
        return run_outfit_suggest(session, body, serialize_item, UPLOAD_DIR)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
