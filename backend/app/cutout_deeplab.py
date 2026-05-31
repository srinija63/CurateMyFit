"""DeepLabV3 background removal helper for garment cutouts."""

from __future__ import annotations

from io import BytesIO

import numpy as np
import torch
from PIL import Image
from torchvision.models.segmentation import (
    DeepLabV3_ResNet101_Weights,
    deeplabv3_resnet101,
)

_model = None
_transforms = None


def _get_model():
    global _model, _transforms
    if _model is None:
        weights = DeepLabV3_ResNet101_Weights.DEFAULT
        _model = deeplabv3_resnet101(weights=weights).eval()
        _transforms = weights.transforms()
    return _model, _transforms


def _binary_dilate(mask: np.ndarray, steps: int = 1) -> np.ndarray:
    out = mask.copy()
    for _ in range(max(0, steps)):
        expanded = out.copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                y_src_start = max(0, -dy)
                y_src_end = out.shape[0] - max(0, dy)
                x_src_start = max(0, -dx)
                x_src_end = out.shape[1] - max(0, dx)
                y_dst_start = max(0, dy)
                y_dst_end = out.shape[0] - max(0, -dy)
                x_dst_start = max(0, dx)
                x_dst_end = out.shape[1] - max(0, -dx)
                expanded[y_dst_start:y_dst_end, x_dst_start:x_dst_end] |= out[
                    y_src_start:y_src_end, x_src_start:x_src_end
                ]
        out = expanded
    return out


def remove_background_with_deeplab(file_bytes: bytes) -> bytes | None:
    """
    Remove background using DeepLabV3 semantic segmentation.

    Returns RGBA PNG bytes (transparent background) or None when segmentation
    confidence/coverage is too poor for a reliable cutout.
    """
    try:
        model, transforms = _get_model()
        image = Image.open(BytesIO(file_bytes)).convert("RGB")
        image_np = np.array(image)
        h, w = image_np.shape[:2]
        with torch.no_grad():
            inp = transforms(image).unsqueeze(0)
            out = model(inp)["out"][0]
            labels = out.argmax(0).cpu().numpy()

        # DeepLab labels: 0 is background. Keep all non-background classes.
        mask = labels > 0
        coverage = float(mask.mean())
        # Reject almost-empty and almost-full masks; usually bad segmentation.
        if coverage < 0.02 or coverage > 0.98:
            return None

        # Smooth edges a bit so garments do not look eroded.
        mask = _binary_dilate(mask, steps=1)

        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        rgba[:, :, :3] = image_np
        rgba[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)

        result = Image.fromarray(rgba, mode="RGBA")
        buffer = BytesIO()
        result.save(buffer, format="PNG")
        return buffer.getvalue()
    except BaseException:
        return None
