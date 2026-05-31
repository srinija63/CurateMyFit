import os
from pathlib import Path

from dotenv import load_dotenv


APP_NAME = "CurateMyFit API"
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
ITEMS_FILE = DATA_DIR / "wardrobe_items.json"
UPLOAD_DIR = BASE_DIR / "uploads"

load_dotenv(BASE_DIR / ".env", override=True)

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://curatemyfit:curatemyfit@127.0.0.1:5432/curatemyfit",
)

# Optional: OpenAI for /outfits/suggest when suggest_engine=openai (no CLIP embeddings needed).
OPENAI_API_KEY = (os.getenv("OPENAI_API_KEY") or "").strip() or None
LLM_BASE_URL = (os.getenv("LLM_BASE_URL") or "https://api.openai.com/v1").strip()
OPENAI_OUTFIT_MODEL = (os.getenv("OPENAI_OUTFIT_MODEL") or "gpt-4o-mini").strip()


def _env_flag(name: str, default: str = "1") -> bool:
    value = os.getenv(name, default).strip().lower()
    return value not in {"0", "false", "no", "off"}


# Strict mode tries harder to remove skin/body remnants from cutouts.
GARMENT_CUTOUT_STRICT = _env_flag("GARMENT_CUTOUT_STRICT", "1")
# Cutout engine: "hybrid" (deeplab first then rembg), "deeplabv3", or "rembg".
GARMENT_CUTOUT_ENGINE = (os.getenv("GARMENT_CUTOUT_ENGINE") or "hybrid").strip().lower()
