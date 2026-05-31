import { apiRequest } from '@/lib/api/client';

export type WardrobeItem = {
  created_at: string;
  id: string;
  image_path: string;
  overlay_image_path?: string | null;
  cutout_status?: 'pending' | 'ready' | 'failed';
  /** CLIP embedding status from API (model-based outfit scoring). */
  embedding_status?: 'pending' | 'ready' | 'failed' | null;
  metadata: {
    category: string | null;
    color: string | null;
    notes: string | null;
    title: string | null;
  };
  original_file_name: string | null;
};

export type WardrobeItemsResponse = {
  items: WardrobeItem[];
};

export async function fetchWardrobeItems() {
  return apiRequest<WardrobeItemsResponse>('/wardrobe-items');
}

export async function fetchWardrobeItem(itemId: string) {
  return apiRequest<WardrobeItem>(`/wardrobe-items/${encodeURIComponent(itemId)}`);
}

export type UpdateWardrobeItemPayload = {
  category: string;
  color: string;
  notes: string;
  title: string;
};

export async function updateWardrobeItem(itemId: string, payload: UpdateWardrobeItemPayload) {
  return apiRequest<WardrobeItem>(`/wardrobe-items/${encodeURIComponent(itemId)}`, {
    body: JSON.stringify(payload),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'PATCH',
  });
}

export type WardrobeItemPatch = Partial<UpdateWardrobeItemPayload>;

export async function patchWardrobeItemFields(itemId: string, patch: WardrobeItemPatch) {
  const body = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined && String(value).trim() !== ''),
  );
  if (Object.keys(body).length === 0) {
    throw new Error('No fields to update.');
  }

  return apiRequest<WardrobeItem>(`/wardrobe-items/${encodeURIComponent(itemId)}`, {
    body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'PATCH',
  });
}

export type WardrobeItemDeletedResponse = {
  deleted: boolean;
};

export async function deleteWardrobeItem(itemId: string) {
  return apiRequest<WardrobeItemDeletedResponse>(`/wardrobe-items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}

export async function regenerateWardrobeItemCutout(itemId: string) {
  return apiRequest<WardrobeItem>(`/wardrobe-items/${encodeURIComponent(itemId)}/regenerate-cutout`, {
    method: 'POST',
  });
}

export type CutoutBatchRegenerateResponse = {
  attempted: number;
  generated: number;
  mode: 'all_missing' | 'failed_only';
};

export type EmbeddingBatchRegenerateResponse = {
  attempted: number;
  succeeded: number;
  failed: number;
  only_missing: boolean;
};

export async function regenerateCutoutsBatch(failedOnly: boolean) {
  return apiRequest<CutoutBatchRegenerateResponse>(
    `/wardrobe-items/regenerate-cutouts?failed_only=${failedOnly ? 'true' : 'false'}`,
    {
      method: 'POST',
    },
  );
}

/** Run CLIP on many items (server). First run downloads model weights; keep API running. */
export async function recomputeAllEmbeddings(options?: { limit?: number; onlyMissing?: boolean }) {
  const limit = options?.limit ?? 80;
  const onlyMissing = options?.onlyMissing ?? true;
  return apiRequest<EmbeddingBatchRegenerateResponse>(
    `/wardrobe-items/recompute-all-embeddings?limit=${limit}&only_missing=${onlyMissing ? 'true' : 'false'}`,
    { method: 'POST' },
  );
}

export type OutfitSuggestIncludeFlags = {
  dresses: boolean;
  tops: boolean;
  bottoms: boolean;
  shoes: boolean;
  accessories: boolean;
};

export type OutfitSuggestLimits = {
  dresses?: number;
  tops?: number;
  bottoms?: number;
  shoes?: number;
  accessories?: number;
};

export type OutfitSuggestPreferences = {
  occasion?: string | null;
  weather?: string | null;
  style?: string | null;
  color?: string | null;
};

export type OutfitSuggestRequest = {
  include: OutfitSuggestIncludeFlags;
  limits: OutfitSuggestLimits;
  preferences: OutfitSuggestPreferences;
  item_ids?: string[] | null;
  suggest_engine?: string;
  ranking_mode?: string;
  max_outfits?: number;
};

export type RankedOutfitItem = {
  id: string;
  outfit_type: string;
  summary: string;
  score: number;
  ai_note?: string | null;
  main: WardrobeItem;
  bottom?: WardrobeItem | null;
  shoes?: WardrobeItem | null;
  accessory?: WardrobeItem | null;
};

export type OutfitSuggestResponse = {
  outfits: RankedOutfitItem[];
  style_prompt_used?: string | null;
  scorer: string;
};

export async function suggestOutfits(payload: OutfitSuggestRequest) {
  return apiRequest<OutfitSuggestResponse>('/outfits/suggest', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: {
      'Content-Type': 'application/json',
    },
  });
}
