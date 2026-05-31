import type { WardrobeItem } from '@/lib/api/wardrobe';

import type { BuilderMode, OutfitSuggestion } from '@/lib/outfits/engine';
import {
  capNewest,
  pickDiverseByMain,
  scorePieces,
  titleForItem,
  topBottomPairScore,
} from '@/lib/outfits/engine';

export type OccasionPreference = 'casual' | 'formal' | 'party' | 'work' | 'any';
export type WeatherPreference = 'hot' | 'cold' | 'rainy' | 'mild' | 'any';
export type StylePreference = 'minimal' | 'streetwear' | 'chic' | 'classic' | 'sporty' | 'any';
export type ColorPreference = 'neutral' | 'bold' | 'dark' | 'light' | 'any';

export type AIWardrobePools = {
  dresses: WardrobeItem[];
  tops: WardrobeItem[];
  bottoms: WardrobeItem[];
  shoes: WardrobeItem[];
  accessories: WardrobeItem[];
};

export type AIIncludeFlags = {
  dresses: boolean;
  tops: boolean;
  bottoms: boolean;
  shoes: boolean;
  accessories: boolean;
};

export type AIPoolLimits = {
  dresses: number;
  tops: number;
  bottoms: number;
  shoes: number;
  accessories: number;
};

export type AIFashionPreferences = {
  occasion: OccasionPreference;
  weather: WeatherPreference;
  style: StylePreference;
  color: ColorPreference;
};

export type AIOutfitGeneratorInput = {
  wardrobe: AIWardrobePools;
  include: AIIncludeFlags;
  limits: AIPoolLimits;
  preferences: AIFashionPreferences;
  maxOutfits: number;
};

export type AIValidationResult = { ok: true } | { ok: false; message: string };

const NEUTRAL_COLOR_WORDS = [
  'black',
  'white',
  'grey',
  'gray',
  'navy',
  'cream',
  'ivory',
  'beige',
  'tan',
  'brown',
  'khaki',
  'olive',
  'charcoal',
  'nude',
  'taupe',
];

const BOLD_COLOR_WORDS = ['red', 'orange', 'yellow', 'pink', 'magenta', 'lime', 'neon', 'bright', 'green', 'royal'];

const DARK_COLOR_WORDS = ['black', 'navy', 'charcoal', 'chocolate', 'forest', 'burgundy', 'dark'];

const LIGHT_COLOR_WORDS = ['white', 'cream', 'ivory', 'pastel', 'light', 'baby', 'sky', 'sand'];

const OCCASION_KEYWORDS: Record<Exclude<OccasionPreference, 'any'>, string[]> = {
  casual: ['casual', 'everyday', 'weekend', 'relaxed', 'lounge', 'denim', 'tee', 't-shirt', 'sneaker', 'hoodie', 'jogger'],
  formal: [
    'formal',
    'evening',
    'gala',
    'suit',
    'tux',
    'tailored',
    'blazer',
    'dress shirt',
    'oxford',
    'heel',
    'pencil',
    'silk',
  ],
  party: ['party', 'club', 'night out', 'sequin', 'glitter', 'metallic', 'mini', 'statement', 'stiletto'],
  work: ['work', 'office', 'business', 'professional', 'blouse', 'slacks', 'loafer', 'structured', '9-to-5'],
};

const WEATHER_KEYWORDS: Record<Exclude<WeatherPreference, 'any'>, string[]> = {
  hot: ['linen', 'tank', 'short', 'sandal', 'breathable', 'summer', 'mesh', 'lightweight', 'vest'],
  cold: ['wool', 'cashmere', 'fleece', 'thermal', 'puffer', 'down', 'knit', 'sweater', 'boot', 'coat', 'winter'],
  rainy: ['waterproof', 'gore-tex', 'rain', 'rubber sole', 'jacket shell', 'boot'],
  mild: ['layer', 'transitional', 'light jacket', 'cardigan', 'midi', 'denim jacket'],
};

const STYLE_KEYWORDS: Record<Exclude<StylePreference, 'any'>, string[]> = {
  minimal: ['minimal', 'clean', 'simple', 'plain', 'monochrome', 'tailored slim', 'capsule'],
  streetwear: ['street', 'cargo', 'graphic', 'oversized', 'sneakerhead', 'urban', 'hype', 'hoodie'],
  chic: ['elegant', 'refined', 'silk', 'satin', 'heel', 'tailored', 'structured', 'polished'],
  classic: ['classic', 'timeless', 'preppy', 'trench', 'loafer', 'oxford', 'pearl', 'conservative'],
  sporty: ['sport', 'athletic', 'performance', 'legging', 'trainer', 'zip', 'track', 'tennis', 'yoga', 'run'],
};

function itemBlob(item: WardrobeItem): string {
  return [
    item.metadata.title,
    item.metadata.notes,
    item.metadata.category,
    item.metadata.color,
    item.original_file_name,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function blobHits(blob: string, keywords: string[]): number {
  let n = 0;
  for (const k of keywords) {
    if (blob.includes(k)) n += 1;
  }
  return n;
}

function preferenceOccasionScore(blob: string, pref: OccasionPreference): number {
  if (pref === 'any') return 8; // small baseline when user is open
  const hits = blobHits(blob, OCCASION_KEYWORDS[pref]);
  return hits * 14;
}

function preferenceWeatherScore(blob: string, pref: WeatherPreference): number {
  if (pref === 'any') return 8;
  const hits = blobHits(blob, WEATHER_KEYWORDS[pref]);
  return hits * 12;
}

function preferenceStyleScore(blob: string, pref: StylePreference): number {
  if (pref === 'any') return 8;
  const hits = blobHits(blob, STYLE_KEYWORDS[pref]);
  return hits * 16;
}

function colorPreferenceFit(item: WardrobeItem, pref: ColorPreference): number {
  if (pref === 'any') return 6;
  const c = (item.metadata.color ?? '').toLowerCase();
  const b = itemBlob(item);
  const hay = `${c} ${b}`;

  const neutralHits = NEUTRAL_COLOR_WORDS.filter((w) => hay.includes(w)).length;
  const boldHits = BOLD_COLOR_WORDS.filter((w) => hay.includes(w)).length;
  const darkHits = DARK_COLOR_WORDS.filter((w) => hay.includes(w)).length;
  const lightHits = LIGHT_COLOR_WORDS.filter((w) => hay.includes(w)).length;

  switch (pref) {
    case 'neutral':
      return neutralHits * 10 + (neutralHits === 0 && c ? -4 : 0);
    case 'bold':
      return boldHits * 18 + (boldHits === 0 ? 2 : 0);
    case 'dark':
      return darkHits * 14 + (darkHits === 0 && neutralHits ? 4 : 0);
    case 'light':
      return lightHits * 14 + (lightHits === 0 && neutralHits ? 4 : 0);
    default:
      return 0;
  }
}

function inferredStyleLabels(item: WardrobeItem): Set<string> {
  const b = itemBlob(item);
  const set = new Set<string>();
  (Object.keys(STYLE_KEYWORDS) as Exclude<StylePreference, 'any'>[]).forEach((key) => {
    if (blobHits(b, STYLE_KEYWORDS[key]) > 0) set.add(key);
  });
  return set;
}

/** Reward when pieces share inferred style labels (fashion consistency). */
function styleConsistencyBonus(items: WardrobeItem[]): number {
  const labels = items.map(inferredStyleLabels);
  if (labels.length < 2) return 0;
  let sharedPairs = 0;
  let pairs = 0;
  for (let i = 0; i < labels.length; i += 1) {
    for (let j = i + 1; j < labels.length; j += 1) {
      pairs += 1;
      for (const x of labels[i]) {
        if (labels[j].has(x)) sharedPairs += 1;
      }
    }
  }
  if (pairs === 0) return 0;
  return (sharedPairs / pairs) * 42;
}

function ensemblePreferenceScore(items: WardrobeItem[], prefs: AIFashionPreferences): number {
  const mergedBlob = items.map(itemBlob).join(' ');
  let s =
    preferenceOccasionScore(mergedBlob, prefs.occasion) +
    preferenceWeatherScore(mergedBlob, prefs.weather) +
    preferenceStyleScore(mergedBlob, prefs.style);

  for (const it of items) {
    s += colorPreferenceFit(it, prefs.color);
  }

  s += styleConsistencyBonus(items);

  return s;
}

function applyPreferenceToBaseScore(base: number, items: WardrobeItem[], prefs: AIFashionPreferences): number {
  const pref = ensemblePreferenceScore(items, prefs);
  return base + pref * 6_500;
}

export function validateAIOutfitInput(include: AIIncludeFlags, pools: AIWardrobePools): AIValidationResult {
  if (include.tops !== include.bottoms) {
    return {
      ok: false,
      message: 'Tops and Bottoms must be selected together so every outfit has a coherent top-and-bottom base.',
    };
  }

  const dressBase = include.dresses && pools.dresses.length > 0;
  const tbBase = include.tops && include.bottoms && pools.tops.length > 0 && pools.bottoms.length > 0;

  if (!dressBase && !tbBase) {
    return {
      ok: false,
      message: 'Add at least one full base: Dresses, or both Tops and Bottoms (with items in your wardrobe).',
    };
  }

  if (include.shoes && pools.shoes.length === 0) {
    return { ok: false, message: 'You included Shoes, but there are no shoes in your wardrobe for this run.' };
  }

  if (include.accessories && pools.accessories.length === 0) {
    return {
      ok: false,
      message: 'You included Accessories, but there are no accessories in your wardrobe for this run.',
    };
  }

  return { ok: true };
}

function clampLimit(n: number, min: number, max: number) {
  const x = Math.floor(Number.isFinite(n) ? n : min);
  return Math.min(max, Math.max(min, x));
}

/** Caps pools; keeps newest items first (same as manual builder). */
export function slicePoolsForAI(wardrobe: AIWardrobePools, limits: AIPoolLimits): AIWardrobePools {
  return {
    dresses: capNewest(wardrobe.dresses, clampLimit(limits.dresses, 1, 20)),
    tops: capNewest(wardrobe.tops, clampLimit(limits.tops, 1, 20)),
    bottoms: capNewest(wardrobe.bottoms, clampLimit(limits.bottoms, 1, 20)),
    shoes: capNewest(wardrobe.shoes, clampLimit(limits.shoes, 1, 20)),
    accessories: capNewest(wardrobe.accessories, clampLimit(limits.accessories, 1, 20)),
  };
}

/**
 * Fully automatic outfits: no manual pairing. Ranks combinations using color/pair heuristics
 * plus occasion, weather, style, and color preference alignment (inferred from titles, notes, category, color).
 */
export function generateAIOutfitSuggestions(input: AIOutfitGeneratorInput): OutfitSuggestion[] {
  const pools = slicePoolsForAI(input.wardrobe, input.limits);
  const { include, preferences } = input;
  const maxOutfits = clampLimit(input.maxOutfits, 1, 24);

  const suggestions: OutfitSuggestion[] = [];

  const shoeChoices: (WardrobeItem | null)[] = include.shoes ? [...pools.shoes] : [null];
  const accessoryChoices: (WardrobeItem | null)[] = include.accessories ? [...pools.accessories] : [null];

  const buildAccessorySummary = (acc: WardrobeItem | null) =>
    acc ? ` • Accessory: ${titleForItem(acc)}` : '';

  const outerNull = null as WardrobeItem | null;

  if (include.dresses && pools.dresses.length > 0) {
    for (const dress of pools.dresses) {
      for (const shoe of shoeChoices) {
        for (const acc of accessoryChoices) {
          const base = scorePieces({
            main: dress,
            shoes: shoe,
            bottom: null,
            outerwear: outerNull,
            accessory: acc,
            pairBonus: shoe ? 8 : 0,
          });
          const pieces = [dress, shoe, acc].filter(Boolean) as WardrobeItem[];
          const score = applyPreferenceToBaseScore(base, pieces, preferences);

          const id = ['ai-dress', dress.id, shoe?.id ?? 'none', acc?.id ?? 'none'].join('-');
          const shoePart = shoe ? `Shoes: ${titleForItem(shoe)}` : 'Shoes: —';
          suggestions.push({
            id,
            type: 'dress',
            main: dress,
            bottom: null,
            shoes: shoe,
            outerwear: null,
            accessory: acc,
            summary: `Dress: ${titleForItem(dress)} • ${shoePart}${buildAccessorySummary(acc)}`,
            score,
          });
        }
      }
    }
  }

  if (include.tops && include.bottoms && pools.tops.length > 0 && pools.bottoms.length > 0) {
    for (const top of pools.tops) {
      for (const bottom of pools.bottoms) {
        for (const shoe of shoeChoices) {
          for (const acc of accessoryChoices) {
            const pairBonus = topBottomPairScore(top, bottom) + (shoe ? 14 : 0);
            const base = scorePieces({
              main: top,
              shoes: shoe,
              bottom,
              outerwear: outerNull,
              accessory: acc,
              pairBonus,
            });
            const pieces = [top, bottom, shoe, acc].filter(Boolean) as WardrobeItem[];
            const score = applyPreferenceToBaseScore(base, pieces, preferences);

            const id = ['ai-tb', top.id, bottom.id, shoe?.id ?? 'none', acc?.id ?? 'none'].join('-');
            const shoePart = shoe ? `Shoes: ${titleForItem(shoe)}` : 'Shoes: —';

            suggestions.push({
              id,
              type: 'top_bottom',
              main: top,
              bottom,
              shoes: shoe,
              outerwear: null,
              accessory: acc,
              summary: `Top: ${titleForItem(top)} • Bottom: ${titleForItem(bottom)} • ${shoePart}${buildAccessorySummary(
                acc,
              )}`,
              score,
            });
          }
        }
      }
    }
  }

  suggestions.sort((a, b) => b.score - a.score);

  const deduped: OutfitSuggestion[] = [];
  const seen = new Set<string>();
  for (const s of suggestions) {
    if (deduped.length >= maxOutfits * 5) break;
    const key = [s.type, s.main.id, s.bottom?.id ?? 'none', s.shoes?.id ?? 'none', s.accessory?.id ?? 'none'].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(s);
  }

  const modeAuto: BuilderMode = 'auto';
  return pickDiverseByMain(deduped, maxOutfits, 2, modeAuto);
}
