"""CLIP image/text embeddings for model-based outfit scoring (lazy-loaded model)."""

from __future__ import annotations

from pathlib import Path

CLIP_MODEL_ID = "openai/clip-vit-base-patch32"
EMBEDDING_MODEL_VERSION = CLIP_MODEL_ID

_model = None
_processor = None


def _get_clip():
    global _model, _processor
    if _model is None:
        import torch
        from transformers import CLIPModel, CLIPProcessor

        _model = CLIPModel.from_pretrained(CLIP_MODEL_ID)
        _processor = CLIPProcessor.from_pretrained(CLIP_MODEL_ID)
        _model.eval()
    return _model, _processor


def encode_image_path(image_abs: Path) -> list[float]:
    import torch
    from PIL import Image

    model, processor = _get_clip()
    image = Image.open(image_abs).convert("RGB")
    inputs = processor(images=image, return_tensors="pt")
    with torch.no_grad():
        feats = model.get_image_features(**inputs)
    feats = feats / feats.norm(dim=-1, keepdim=True)
    return feats[0].cpu().numpy().tolist()


def encode_text_prompt(prompt: str) -> list[float]:
    import torch

    model, processor = _get_clip()
    inputs = processor(text=[prompt], return_tensors="pt", padding=True, truncation=True, max_length=77)
    with torch.no_grad():
        feats = model.get_text_features(**inputs)
    feats = feats / feats.norm(dim=-1, keepdim=True)
    return feats[0].cpu().numpy().tolist()


def build_style_prompt(occasion: str, weather: str, style: str, color: str) -> str | None:
    parts: list[str] = []
    for label in (occasion, weather, style, color):
        if label and str(label).strip().lower() != "any":
            parts.append(str(label).strip().lower())
    if not parts:
        return None
    return "fashion outfit photograph, " + ", ".join(parts)


def compute_embedding_safe(image_abs: Path) -> tuple[list[float] | None, str | None]:
    try:
        if not image_abs.is_file():
            return None, "Image file not found for embedding."
        vec = encode_image_path(image_abs)
        return vec, None
    except BaseException as exc:
        return None, str(exc)[:2000]
