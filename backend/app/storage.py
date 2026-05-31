import json
from typing import Any

from app.config import DATA_DIR, ITEMS_FILE


def ensure_storage_files() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    if not ITEMS_FILE.exists():
        ITEMS_FILE.write_text("[]", encoding="utf-8")


def load_items() -> list[dict[str, Any]]:
    ensure_storage_files()

    try:
        return json.loads(ITEMS_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        ITEMS_FILE.write_text("[]", encoding="utf-8")
        return []


def save_items(items: list[dict[str, Any]]) -> None:
    ensure_storage_files()
    ITEMS_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")


def append_item(item: dict[str, Any]) -> None:
    items = load_items()
    items.append(item)
    save_items(items)
