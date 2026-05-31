from datetime import datetime
from collections.abc import Generator

from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlmodel import Session, SQLModel, create_engine, select

from app.config import DATABASE_URL
from app.models import WardrobeItemRecord
from app.storage import load_items


engine = create_engine(DATABASE_URL, echo=False)


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session


def seed_from_json_if_needed(session: Session) -> None:
    existing_item = session.exec(select(WardrobeItemRecord.id)).first()

    if existing_item:
        return

    legacy_items = load_items()

    if not legacy_items:
        return

    for item in legacy_items:
        metadata = item.get("metadata", {}) or {}
        session.add(
            WardrobeItemRecord(
                id=item["id"],
                created_at=datetime.fromisoformat(item["created_at"]),
                image_path=item["image_path"],
                original_file_name=item.get("original_file_name"),
                title=metadata.get("title"),
                category=metadata.get("category"),
                color=metadata.get("color"),
                notes=metadata.get("notes"),
            )
        )

    session.commit()


def migrate_wardrobe_embedding_columns() -> None:
    """Add embedding columns for existing PostgreSQL deployments (create_all does not ALTER)."""
    statements = [
        "ALTER TABLE wardrobe_items ADD COLUMN IF NOT EXISTS embedding_json TEXT",
        "ALTER TABLE wardrobe_items ADD COLUMN IF NOT EXISTS embedding_model_version VARCHAR(256)",
        "ALTER TABLE wardrobe_items ADD COLUMN IF NOT EXISTS embedding_status VARCHAR(32) DEFAULT 'pending'",
        "ALTER TABLE wardrobe_items ADD COLUMN IF NOT EXISTS embedding_error TEXT",
    ]
    try:
        with engine.begin() as conn:
            for stmt in statements:
                conn.execute(text(stmt))
            conn.execute(
                text(
                    "UPDATE wardrobe_items SET embedding_status = 'pending' "
                    "WHERE embedding_status IS NULL"
                )
            )
    except OperationalError:
        pass


def init_db() -> None:
    try:
        SQLModel.metadata.create_all(engine)
        migrate_wardrobe_embedding_columns()

        with Session(engine) as session:
            seed_from_json_if_needed(session)
    except OperationalError as exc:
        raise RuntimeError(
            "PostgreSQL is unavailable. Verify that `backend/.env` contains a valid "
            "`DATABASE_URL`, confirm your Supabase database is reachable, and then restart "
            "the FastAPI server."
        ) from exc
