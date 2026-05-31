import type { WardrobeItem } from '@/lib/api/wardrobe';

export type BuilderMode = 'curate' | 'auto';

export type OutfitSuggestion = {
  id: string;
  type: 'dress' | 'top_bottom' | 'bottom_only' | 'shoes_only' | 'outerwear_only' | 'accessory_only';
  main: WardrobeItem;
  bottom: WardrobeItem | null;
  shoes: WardrobeItem | null;
  outerwear: WardrobeItem | null;
  accessory: WardrobeItem | null;
  summary: string;
  score: number;
  /** Set when suggestions come from server CLIP / diversity pipeline. */
  ai_note?: string | null;
};

export type GenerateOutfitSuggestionsInput = {
  mode: BuilderMode;
  includeOuterwear: boolean;
  includeAccessories: boolean;
  dresses: WardrobeItem[];
  tops: WardrobeItem[];
  bottoms: WardrobeItem[];
  shoes: WardrobeItem[];
  outerwear: WardrobeItem[];
  accessories: WardrobeItem[];
  maxFits: number;
};

export function titleForItem(item: WardrobeItem) {
  return item.metadata.title ?? item.original_file_name ?? 'Untitled wardrobe item';
}

function safeTime(item: WardrobeItem) {
  const t = new Date(item.created_at).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function capNewest(items: WardrobeItem[], max: number) {
  return [...items]
    .sort((a, b) => safeTime(b) - safeTime(a))
    .slice(0, max);
}

function colorTokens(item: WardrobeItem) {
  const raw = item.metadata.color ?? '';
  const normalized = raw.toLowerCase().trim();
  if (!normalized) return [];
  return normalized
    .split(/[\s,\-_/]+/g)
    .map((t) => t.trim())
    .filter(Boolean);
}

function countOverlap(a: string[], b: string[]) {
  if (a.length === 0 || b.length === 0) return 0;
  const setB = new Set(b);
  let count = 0;
  for (const x of a) {
    if (setB.has(x)) count += 1;
  }
  return count;
}

const NEUTRAL_HINTS = [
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
];

function textHasAny(haystack: string, needles: string[]) {
  const h = haystack.toLowerCase();
  return needles.some((n) => h.includes(n));
}

/** Heuristic: how well a top pairs with a bottom (wardrobe auto-curate). */
export function topBottomPairScore(top: WardrobeItem, bottom: WardrobeItem | null): number {
  if (!bottom) return 0;

  let s = 0;
  const topTitle = titleForItem(top).toLowerCase();
  const bottomTitle = titleForItem(bottom).toLowerCase();
  const topCat = (top.metadata.category ?? '').toLowerCase();
  const bottomCat = (bottom.metadata.category ?? '').toLowerCase();

  // Classic pairings from category + filename hints
  if (bottomCat === 'jeans' || textHasAny(bottomTitle, ['denim', 'jean', 'jeans'])) {
    s += 55;
  } else if (bottomCat === 'trousers' || textHasAny(bottomTitle, ['chino', 'trouser', 'pant', 'slack'])) {
    s += 40;
  }

  if (textHasAny(topTitle, ['tee', 't-shirt', 'tshirt', 'shirt', 'blouse', 'sweater', 'knit', 'top'])) {
    s += 8;
  }

  const tc = (top.metadata.color ?? '').toLowerCase().trim();
  const bc = (bottom.metadata.color ?? '').toLowerCase().trim();

  if (tc && bc) {
    if (tc === bc) {
      s += 45; // tonal outfit
    } else {
      const tNeutral = textHasAny(tc, NEUTRAL_HINTS);
      const bNeutral = textHasAny(bc, NEUTRAL_HINTS);
      if (tNeutral && bNeutral) {
        s += 35;
      } else if (tNeutral !== bNeutral) {
        s += 28; // one statement piece + neutral anchor
      }
      const mainTok = colorTokens(top);
      const botTok = colorTokens(bottom);
      s += countOverlap(mainTok, botTok) * 18;
    }
  }

  const topTok = colorTokens(top);
  const botTok = colorTokens(bottom);
  if (topTok.length && botTok.length) {
    s += countOverlap(topTok, botTok) * 22;
  }

  return s;
}

export function scorePieces(args: {
  main: WardrobeItem;
  shoes?: WardrobeItem | null;
  bottom?: WardrobeItem | null;
  outerwear?: WardrobeItem | null;
  accessory?: WardrobeItem | null;
  /** Extra for top+bottom harmony (tops as main). */
  pairBonus?: number;
}) {
  const { main, shoes = null, bottom, outerwear, accessory, pairBonus = 0 } = args;
  const mainTokens = colorTokens(main);
  const shoeTokens = shoes ? colorTokens(shoes) : [];
  const dominant = mainTokens.length > 0 ? mainTokens : shoeTokens;

  const pieces = [main, shoes, bottom, outerwear, accessory].filter(Boolean) as WardrobeItem[];

  let colorScore = 0;
  const mainColor = (main.metadata.color ?? '').toLowerCase().trim();
  const shoeColor = shoes ? (shoes.metadata.color ?? '').toLowerCase().trim() : '';

  for (const p of pieces) {
    const pColor = (p.metadata.color ?? '').toLowerCase().trim();
    if (!pColor) continue;
    if (pColor === mainColor && p.id !== main.id) {
      colorScore += 30;
    } else {
      const pTokens = colorTokens(p);
      const overlap = countOverlap(dominant, pTokens);
      if (overlap > 0) {
        colorScore += 12 + overlap * 4;
      } else if (shoes && p.id !== main.id && pColor === shoeColor) {
        // second-best: match shoes color when main has no color match
        colorScore += 8;
      }
    }
  }

  const times = pieces.map(safeTime);
  const newest = times.length ? Math.max(...times) : 0;
  // newest is ~1e12, keep it small relative to primary score
  const recencyScore = newest / 1_000_000_000; // seconds-ish

  const optionalBonus =
    (outerwear ? 2 : 0) +
    (accessory ? 1 : 0);

  const pairWeight = pairBonus * 8_000; // dominates minor recency tweaks

  return colorScore * 1_000_000 + pairWeight + recencyScore + optionalBonus;
}

export function generateOutfitSuggestions(input: GenerateOutfitSuggestionsInput): OutfitSuggestion[] {
  const MAX_MAIN = 6;
  const MAX_BOTTOM = 6;
  const MAX_SHOES = 6;
  const MAX_OPTIONAL = 4;

  const dresses = capNewest(input.dresses, MAX_MAIN);
  const tops = capNewest(input.tops, MAX_MAIN);
  const bottoms = capNewest(input.bottoms, MAX_BOTTOM);
  const shoes = capNewest(input.shoes, MAX_SHOES);

  const outerwear = input.includeOuterwear ? capNewest(input.outerwear, MAX_OPTIONAL) : [];
  const accessories = input.includeAccessories ? capNewest(input.accessories, MAX_OPTIONAL) : [];

  const outerwearOptions: (WardrobeItem | null)[] = input.includeOuterwear ? [null, ...outerwear] : [null];
  const accessoryOptions: (WardrobeItem | null)[] = input.includeAccessories ? [null, ...accessories] : [null];
  const shoesOptions: (WardrobeItem | null)[] = shoes.length > 0 ? [...shoes] : [null];
  const bottomOptions: (WardrobeItem | null)[] = bottoms.length > 0 ? [...bottoms] : [null];

  const suggestions: OutfitSuggestion[] = [];

  const buildAccessorySummary = (outer: WardrobeItem | null, acc: WardrobeItem | null) => {
    const parts: string[] = [];
    if (outer) parts.push(`Outerwear: ${titleForItem(outer)}`);
    if (acc) parts.push(`Accessory: ${titleForItem(acc)}`);
    return parts.length > 0 ? ` • ${parts.join(' • ')}` : '';
  };

  // Dress outfits: Dress (+ optional Shoes + optional outerwear + optional accessory)
  for (const dress of dresses) {
    for (const shoe of shoesOptions) {
      for (const outer of outerwearOptions) {
        for (const acc of accessoryOptions) {
          const score = scorePieces({
            main: dress,
            shoes: shoe,
            outerwear: outer,
            accessory: acc,
            pairBonus: shoe ? 6 : 0,
          });

          const id = [
            'dress',
            dress.id,
            shoe?.id ?? 'none',
            outer?.id ?? 'none',
            acc?.id ?? 'none',
          ].join('-');

          const shoePart = shoe ? `Shoes: ${titleForItem(shoe)}` : 'Shoes: —';
          suggestions.push({
            id,
            type: 'dress',
            main: dress,
            bottom: null,
            shoes: shoe,
            outerwear: outer,
            accessory: acc,
            summary: `Dress: ${titleForItem(dress)} • ${shoePart}${buildAccessorySummary(outer, acc)}`,
            score,
          });
        }
      }
    }
  }

  // Top + Bottom outfits: Top (+ optional Bottom + optional Shoes + optional outerwear + optional accessory)
  for (const top of tops) {
    for (const bottom of bottomOptions) {
      for (const shoe of shoesOptions) {
        for (const outer of outerwearOptions) {
          for (const acc of accessoryOptions) {
            const pairBonus = topBottomPairScore(top, bottom) + (bottom && shoe ? 12 : 0);

            const score = scorePieces({
              main: top,
              shoes: shoe,
              bottom,
              outerwear: outer,
              accessory: acc,
              pairBonus,
            });

            const id = [
              'top',
              top.id,
              bottom?.id ?? 'none',
              shoe?.id ?? 'none',
              outer?.id ?? 'none',
              acc?.id ?? 'none',
            ].join('-');

            const bottomPart = bottom ? `Bottom: ${titleForItem(bottom)}` : 'Bottom: —';
            const shoePart = shoe ? `Shoes: ${titleForItem(shoe)}` : 'Shoes: —';

            suggestions.push({
              id,
              type: 'top_bottom',
              main: top,
              bottom,
              shoes: shoe,
              outerwear: outer,
              accessory: acc,
              summary: `Top: ${titleForItem(top)} • ${bottomPart} • ${shoePart}${buildAccessorySummary(outer, acc)}`,
              score,
            });
          }
        }
      }
    }
  }

  // If user selected only Bottoms, generate bottom-only looks.
  if (dresses.length === 0 && tops.length === 0 && bottoms.length > 0) {
    for (const bottomMain of bottoms) {
      for (const shoe of shoesOptions) {
        for (const outer of outerwearOptions) {
          for (const acc of accessoryOptions) {
            const score = scorePieces({
              main: bottomMain,
              shoes: shoe,
              outerwear: outer,
              accessory: acc,
            });

            const id = ['bottom', bottomMain.id, shoe?.id ?? 'none', outer?.id ?? 'none', acc?.id ?? 'none'].join(
              '-',
            );

            const shoePart = shoe ? `Shoes: ${titleForItem(shoe)}` : 'Shoes: —';

            suggestions.push({
              id,
              type: 'bottom_only',
              main: bottomMain,
              bottom: null,
              shoes: shoe,
              outerwear: outer,
              accessory: acc,
              summary: `Bottom: ${titleForItem(bottomMain)} • ${shoePart}${buildAccessorySummary(outer, acc)}`,
              score,
            });
          }
        }
      }
    }
  }

  // If user selected only Shoes, generate shoe-only looks.
  if (dresses.length === 0 && tops.length === 0 && bottoms.length === 0 && shoes.length > 0) {
    for (const shoeMain of shoes) {
      for (const outer of outerwearOptions) {
        for (const acc of accessoryOptions) {
          const score = scorePieces({
            main: shoeMain,
            shoes: null,
            outerwear: outer,
            accessory: acc,
          });

          const id = ['shoes', shoeMain.id, outer?.id ?? 'none', acc?.id ?? 'none'].join('-');
          suggestions.push({
            id,
            type: 'shoes_only',
            main: shoeMain,
            bottom: null,
            shoes: null,
            outerwear: outer,
            accessory: acc,
            summary: `Shoes: ${titleForItem(shoeMain)}${buildAccessorySummary(outer, acc)}`,
            score,
          });
        }
      }
    }
  }

  // If user selected only Outerwear.
  if (dresses.length === 0 && tops.length === 0 && bottoms.length === 0 && shoes.length === 0 && outerwear.length > 0) {
    for (const outerMain of outerwear) {
      const score = scorePieces({
        main: outerMain,
        shoes: null,
        outerwear: null,
        accessory: null,
      });
      suggestions.push({
        id: ['outerwear', outerMain.id].join('-'),
        type: 'outerwear_only',
        main: outerMain,
        bottom: null,
        shoes: null,
        outerwear: null,
        accessory: null,
        summary: `Outerwear: ${titleForItem(outerMain)}`,
        score,
      });
    }
  }

  // If user selected only Accessories.
  if (
    dresses.length === 0 &&
    tops.length === 0 &&
    bottoms.length === 0 &&
    shoes.length === 0 &&
    outerwear.length === 0 &&
    accessories.length > 0
  ) {
    for (const accMain of accessories) {
      const score = scorePieces({
        main: accMain,
        shoes: null,
        outerwear: null,
        accessory: null,
      });
      suggestions.push({
        id: ['accessory', accMain.id].join('-'),
        type: 'accessory_only',
        main: accMain,
        bottom: null,
        shoes: null,
        outerwear: null,
        accessory: null,
        summary: `Accessory: ${titleForItem(accMain)}`,
        score,
      });
    }
  }

  // Rank best first.
  suggestions.sort((a, b) => b.score - a.score);

  const deduped: OutfitSuggestion[] = [];
  const seen = new Set<string>();
  for (const s of suggestions) {
    if (deduped.length >= input.maxFits * 4) break;
    const key = [s.type, s.main.id, s.bottom?.id ?? 'none', s.shoes?.id ?? 'none'].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(s);
  }

  const maxPerMain = input.mode === 'curate' ? 1 : 2;
  const picked = pickDiverseByMain(deduped, input.maxFits, maxPerMain, input.mode);

  return picked;
}

/**
 * Curate: one strong look per anchor piece (top or dress) first.
 * Auto: up to N looks per anchor so you see more combinations, still ranked.
 */
export function pickDiverseByMain(
  sorted: OutfitSuggestion[],
  maxFits: number,
  maxPerMain: number,
  mode: BuilderMode,
): OutfitSuggestion[] {
  const out: OutfitSuggestion[] = [];
  const counts = new Map<string, number>();
  const seenId = new Set<string>();

  const mainKey = (s: OutfitSuggestion) => {
    if (s.type === 'dress' || s.type === 'top_bottom') return s.main.id;
    return s.main.id;
  };

  // Pass 1: respect per-main cap
  for (const s of sorted) {
    if (out.length >= maxFits) break;
    if (seenId.has(s.id)) continue;
    const k = mainKey(s);
    const c = counts.get(k) ?? 0;
    if (c >= maxPerMain) continue;
    counts.set(k, c + 1);
    seenId.add(s.id);
    out.push(s);
  }

  // Auto: fill up to maxFits with the next-best-ranked combos after biasing variety.
  // Curate: keep one standout look per anchor (dress/top); no second pass.
  if (mode === 'auto') {
    for (const s of sorted) {
      if (out.length >= maxFits) break;
      if (seenId.has(s.id)) continue;
      seenId.add(s.id);
      out.push(s);
    }
  }

  return out.slice(0, maxFits);
}

