import { apiRequest } from '@/lib/api/client';
import type { WardrobeItem } from '@/lib/api/wardrobe';

export type OutfitSuggestInclude = {
  dresses: boolean;
  tops: boolean;
  bottoms: boolean;
  shoes: boolean;
  accessories: boolean;
};

export type OutfitSuggestLimits = {
  dresses: number;
  tops: number;
  bottoms: number;
  shoes: number;
  accessories: number;
};

export type OutfitSuggestPreferences = {
  occasion: string;
  weather: string;
  style: string;
  color: string;
};

export type RankedOutfitItem = {
  id: string;
  score: number;
  outfit_type: string;
  summary: string;
  ai_note?: string | null;
  main: WardrobeItem;
  bottom: WardrobeItem | null;
  shoes: WardrobeItem | null;
  accessory: WardrobeItem | null;
};

export type OutfitSuggestResponse = {
  outfits: RankedOutfitItem[];
  style_prompt_used: string | null;
  scorer: string;
};

export type OutfitRankingMode = 'pure_score' | 'diverse';
export type OutfitSuggestEngine = 'clip' | 'openai';

export async function suggestOutfits(payload: {
  include: OutfitSuggestInclude;
  limits: OutfitSuggestLimits;
  preferences: OutfitSuggestPreferences;
  max_outfits: number;
  /** Default pure_score: top N by CLIP-based score (deterministic). Use diverse for spread across items. */
  ranking_mode?: OutfitRankingMode;
  /** openai: stylist via API key on server (no embeddings). clip: local CLIP ranking. */
  suggest_engine?: OutfitSuggestEngine;
}) {
  return apiRequest<OutfitSuggestResponse>('/outfits/suggest', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      include: payload.include,
      limits: payload.limits,
      preferences: payload.preferences,
      max_outfits: payload.max_outfits,
      ranking_mode: payload.ranking_mode ?? 'pure_score',
      suggest_engine: payload.suggest_engine ?? 'openai',
    }),
  });
}
