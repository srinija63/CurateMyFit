from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    service: str


class WardrobeItemMetadata(BaseModel):
    category: str | None
    color: str | None
    notes: str | None
    title: str | None


class WardrobeItem(BaseModel):
    id: str
    created_at: str
    image_path: str
    overlay_image_path: str | None = None
    cutout_status: Literal["pending", "ready", "failed"] = "pending"
    original_file_name: str | None
    metadata: WardrobeItemMetadata
    embedding_status: Literal["pending", "ready", "failed"] | None = None


class UploadResponse(BaseModel):
    success: bool
    message: str
    image_path: str
    overlay_image_path: str | None = None
    cutout_status: Literal["pending", "ready", "failed"] = "pending"
    metadata: WardrobeItemMetadata
    item: WardrobeItem
    suggested_category: str | None = None


class WardrobeItemsResponse(BaseModel):
    items: list[WardrobeItem]


class WardrobeItemUpdate(BaseModel):
    category: str | None = None
    color: str | None = None
    notes: str | None = None
    title: str | None = None


class WardrobeItemDeletedResponse(BaseModel):
    deleted: bool = True


class CutoutBatchRegenerateResponse(BaseModel):
    attempted: int
    generated: int
    mode: Literal["all_missing", "failed_only"]


class EmbeddingBatchRegenerateResponse(BaseModel):
    attempted: int
    succeeded: int
    failed: int
    only_missing: bool


class OutfitSuggestIncludeFlags(BaseModel):
    dresses: bool = True
    tops: bool = True
    bottoms: bool = True
    shoes: bool = True
    accessories: bool = False


class OutfitSuggestPoolLimits(BaseModel):
    dresses: int = Field(default=8, ge=1, le=24)
    tops: int = Field(default=8, ge=1, le=24)
    bottoms: int = Field(default=8, ge=1, le=24)
    shoes: int = Field(default=8, ge=1, le=24)
    accessories: int = Field(default=8, ge=1, le=24)


class OutfitSuggestPreferences(BaseModel):
    occasion: str = "any"
    weather: str = "any"
    style: str = "any"
    color: str = "any"


class OutfitSuggestRequest(BaseModel):
    include: OutfitSuggestIncludeFlags
    limits: OutfitSuggestPoolLimits
    preferences: OutfitSuggestPreferences
    item_ids: list[str] | None = None
    max_outfits: int = Field(default=8, ge=1, le=36)
    ranking_mode: Literal["pure_score", "diverse"] = Field(
        default="pure_score",
        description=(
            "pure_score: best outfits by CLIP score only (deterministic tie-break). "
            "diverse: prefer variety across shoes/bottoms/main within a quality band."
        ),
    )
    suggest_engine: Literal["clip", "openai"] = Field(
        default="clip",
        description=(
            "clip: rank with local CLIP embeddings (requires embedding_status=ready on items). "
            "openai: stylist picks outfits from catalog via OpenAI (requires OPENAI_API_KEY)."
        ),
    )


class RankedOutfitItem(BaseModel):
    id: str
    score: float
    outfit_type: str
    summary: str
    """Short human-readable note (prefs + diversity), not an LLM."""
    ai_note: str | None = None
    main: WardrobeItem
    bottom: WardrobeItem | None = None
    shoes: WardrobeItem | None = None
    accessory: WardrobeItem | None = None


class OutfitSuggestResponse(BaseModel):
    outfits: list[RankedOutfitItem]
    style_prompt_used: str | None = None
    scorer: str = "clip_embedding_v2_diverse"
