from datetime import UTC, datetime

from sqlmodel import Field, SQLModel


class WardrobeItemRecord(SQLModel, table=True):
    __tablename__ = "wardrobe_items"

    id: str = Field(primary_key=True, index=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC), index=True)
    image_path: str
    original_file_name: str | None = None
    title: str | None = None
    category: str | None = Field(default=None, index=True)
    color: str | None = None
    notes: str | None = None
    # CLIP-style image embedding (JSON list of floats), computed server-side
    embedding_json: str | None = None
    embedding_model_version: str | None = None
    embedding_status: str | None = Field(default="pending")
    embedding_error: str | None = None
