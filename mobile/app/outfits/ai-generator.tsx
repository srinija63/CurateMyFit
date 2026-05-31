import { useQuery } from '@tanstack/react-query';
import { Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import { suggestOutfits, type RankedOutfitItem } from '@/lib/api/outfits';
import { fetchWardrobeItems, recomputeAllEmbeddings, type WardrobeItem } from '@/lib/api/wardrobe';
import {
  validateAIOutfitInput,
  type AIFashionPreferences,
  type AIIncludeFlags,
  type AIPoolLimits,
  type ColorPreference,
  type OccasionPreference,
  type StylePreference,
  type WeatherPreference,
} from '@/lib/outfits/aiGenerator';
import type { OutfitSuggestion } from '@/lib/outfits/engine';
import { getAssetUrl } from '@/lib/utils/getApiBaseUrl';

type MannequinFrame = 'women' | 'men';
type MannequinFit = 'regular' | 'plus';
type OverlaySlot = 'top' | 'dress' | 'bottom' | 'shoes' | 'outerwear' | 'accessory';

type OverlayLayout = {
  top: string;
  left: string;
  width: string;
  height: string;
};

type OverlayLayoutMap = Record<OverlaySlot, OverlayLayout>;

const MANNEQUIN_OVERLAY_LAYOUTS: Record<`${MannequinFrame}-${MannequinFit}`, OverlayLayoutMap> = {
  'women-regular': {
    top: { top: '19%', left: '23%', width: '54%', height: '33%' },
    dress: { top: '17%', left: '19%', width: '62%', height: '60%' },
    bottom: { top: '44%', left: '22%', width: '56%', height: '38%' },
    shoes: { top: '77%', left: '23%', width: '54%', height: '18%' },
    outerwear: { top: '17%', left: '18%', width: '64%', height: '46%' },
    accessory: { top: '11%', left: '36%', width: '28%', height: '17%' },
  },
  'women-plus': {
    top: { top: '20%', left: '20%', width: '60%', height: '34%' },
    dress: { top: '18%', left: '16%', width: '68%', height: '61%' },
    bottom: { top: '45%', left: '19%', width: '62%', height: '39%' },
    shoes: { top: '78%', left: '22%', width: '56%', height: '17%' },
    outerwear: { top: '18%', left: '15%', width: '70%', height: '47%' },
    accessory: { top: '12%', left: '35%', width: '30%', height: '17%' },
  },
  'men-regular': {
    top: { top: '19%', left: '22%', width: '56%', height: '33%' },
    dress: { top: '17%', left: '19%', width: '62%', height: '60%' },
    bottom: { top: '44%', left: '21%', width: '58%', height: '39%' },
    shoes: { top: '77%', left: '22%', width: '56%', height: '18%' },
    outerwear: { top: '17%', left: '17%', width: '66%', height: '46%' },
    accessory: { top: '11%', left: '36%', width: '28%', height: '17%' },
  },
  'men-plus': {
    top: { top: '20%', left: '19%', width: '62%', height: '35%' },
    dress: { top: '18%', left: '16%', width: '68%', height: '61%' },
    bottom: { top: '45%', left: '18%', width: '64%', height: '40%' },
    shoes: { top: '78%', left: '20%', width: '60%', height: '18%' },
    outerwear: { top: '18%', left: '14%', width: '72%', height: '48%' },
    accessory: { top: '12%', left: '34%', width: '32%', height: '17%' },
  },
};

const OVERLAY_Z_INDEX: Record<OverlaySlot, number> = {
  shoes: 1,
  bottom: 2,
  top: 3,
  dress: 3,
  outerwear: 4,
  accessory: 5,
};

function getMannequinSource(frame: MannequinFrame, fit: MannequinFit): ImageSourcePropType {
  if (frame === 'women' && fit === 'regular') {
    return require('../../assets/images/women-regular.png');
  }
  if (frame === 'women' && fit === 'plus') {
    return require('../../assets/images/women-plus.png');
  }
  if (frame === 'men' && fit === 'regular') {
    return require('../../assets/images/men-regular.png');
  }
  return require('../../assets/images/men-plus.png');
}

function mannequinOverlayPath(item: WardrobeItem) {
  return item.overlay_image_path;
}

function outfitAssetPath(item: WardrobeItem) {
  return item.overlay_image_path ?? item.image_path;
}

function Stepper({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.stepperRow}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperControls}>
        <Pressable
          disabled={disabled || value <= 1}
          onPress={() => onChange(Math.max(1, value - 1))}
          style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}>
          <Text style={styles.stepperBtnText}>−</Text>
        </Pressable>
        <Text style={styles.stepperValue}>{value}</Text>
        <Pressable
          disabled={disabled || value >= 24}
          onPress={() => onChange(Math.min(24, value + 1))}
          style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}>
          <Text style={styles.stepperBtnText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function CategoryToggle({
  label,
  selected,
  onPress,
  hint,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  hint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.catChip,
        selected && styles.catChipSelected,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.catChipText, selected ? styles.catChipTextSelected : null]}>{label}</Text>
      {hint ? (
        <Text style={styles.catChipHint} numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
}

function PrefRow<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.prefBlock}>
      <Text style={styles.prefLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.prefChips}>
        {options.map((opt) => (
          <Pressable
            key={opt}
            onPress={() => onChange(opt)}
            style={({ pressed }) => [
              styles.prefChip,
              value === opt && styles.prefChipSelected,
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.prefChipText, value === opt ? styles.prefChipTextSelected : null]}>
              {opt === 'any' ? 'Any' : opt.charAt(0).toUpperCase() + opt.slice(1)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function MannequinPreview({
  fit,
  mannequinFrame,
  mannequinFit,
}: {
  fit: OutfitSuggestion;
  mannequinFrame: MannequinFrame;
  mannequinFit: MannequinFit;
}) {
  const mannequinSource = getMannequinSource(mannequinFrame, mannequinFit);
  const layout = MANNEQUIN_OVERLAY_LAYOUTS[`${mannequinFrame}-${mannequinFit}`];
  const slotStyle = (slot: OverlaySlot) => ({
    ...layout[slot],
    zIndex: OVERLAY_Z_INDEX[slot],
  });

  const dressLike = fit.type === 'dress' ? fit.main : null;
  const topLike = fit.type === 'top_bottom' ? fit.main : null;
  const bottomLike = fit.bottom;
  const shoesLike = fit.shoes;
  const accessoryLike = fit.accessory;

  const dressLikeOverlay = dressLike ? mannequinOverlayPath(dressLike) : null;
  const topLikeOverlay = topLike ? mannequinOverlayPath(topLike) : null;
  const bottomLikeOverlay = bottomLike ? mannequinOverlayPath(bottomLike) : null;
  const shoesLikeOverlay = shoesLike ? mannequinOverlayPath(shoesLike) : null;
  const accessoryLikeOverlay = accessoryLike ? mannequinOverlayPath(accessoryLike) : null;

  const hasMissingOverlay =
    (topLike && !topLikeOverlay) ||
    (dressLike && !dressLikeOverlay) ||
    (bottomLike && !bottomLikeOverlay) ||
    (shoesLike && !shoesLikeOverlay) ||
    (accessoryLike && !accessoryLikeOverlay);

  return (
    <>
      <View style={styles.mannequinCanvas}>
        <Image source={mannequinSource} style={styles.mannequinBase} />
        {topLikeOverlay && !dressLike ? (
          <Image
            source={{ uri: getAssetUrl(topLikeOverlay) }}
            style={[styles.overlayPiece, slotStyle('top') as object]}
          />
        ) : null}
        {dressLikeOverlay ? (
          <Image
            source={{ uri: getAssetUrl(dressLikeOverlay) }}
            style={[styles.overlayPiece, slotStyle('dress') as object]}
          />
        ) : null}
        {bottomLikeOverlay ? (
          <Image
            source={{ uri: getAssetUrl(bottomLikeOverlay) }}
            style={[styles.overlayPiece, slotStyle('bottom') as object]}
          />
        ) : null}
        {shoesLikeOverlay ? (
          <Image
            source={{ uri: getAssetUrl(shoesLikeOverlay) }}
            style={[styles.overlayPiece, slotStyle('shoes') as object]}
          />
        ) : null}
        {accessoryLikeOverlay ? (
          <Image
            source={{ uri: getAssetUrl(accessoryLikeOverlay) }}
            style={[styles.overlayPiece, slotStyle('accessory') as object]}
          />
        ) : null}
      </View>
      {hasMissingOverlay ? (
        <Text style={styles.overlayHint}>
          Some pieces need cutouts before they appear on the mannequin. Full photos still show in the list.
        </Text>
      ) : null}
    </>
  );
}

function Thumb({ item }: { item: WardrobeItem }) {
  return <Image source={{ uri: getAssetUrl(outfitAssetPath(item)) }} style={styles.thumbImage} />;
}

function ThumbGhost() {
  return <View style={[styles.thumbImage, styles.thumbGhost]} />;
}

function mapRankedToOutfitSuggestion(r: RankedOutfitItem): OutfitSuggestion {
  const type = r.outfit_type === 'dress' ? 'dress' : 'top_bottom';
  return {
    id: r.id,
    type,
    main: r.main,
    bottom: r.bottom,
    shoes: r.shoes,
    outerwear: null,
    accessory: r.accessory,
    summary: r.summary,
    score: r.score,
    ai_note: r.ai_note ?? undefined,
  };
}

const OCCASIONS: OccasionPreference[] = ['any', 'casual', 'work', 'formal', 'party'];
const WEATHERS: WeatherPreference[] = ['any', 'mild', 'hot', 'cold', 'rainy'];
const STYLES: StylePreference[] = ['any', 'minimal', 'classic', 'chic', 'streetwear', 'sporty'];
const COLORS: ColorPreference[] = ['any', 'neutral', 'dark', 'light', 'bold'];

export default function AIOutfitGeneratorScreen() {
  const wardrobeQuery = useQuery({
    queryFn: fetchWardrobeItems,
    queryKey: ['wardrobe-items'],
  });

  const allItems = wardrobeQuery.data?.items ?? [];

  const dresses = useMemo(() => allItems.filter((i) => i.metadata.category === 'Dresses'), [allItems]);
  const tops = useMemo(() => allItems.filter((i) => i.metadata.category === 'Tops'), [allItems]);
  const bottoms = useMemo(
    () => allItems.filter((i) => i.metadata.category === 'Jeans' || i.metadata.category === 'Trousers'),
    [allItems],
  );
  const shoes = useMemo(() => allItems.filter((i) => i.metadata.category === 'Shoes'), [allItems]);
  const accessories = useMemo(() => allItems.filter((i) => i.metadata.category === 'Accessories'), [allItems]);

  const [includeDresses, setIncludeDresses] = useState(true);
  const [includeTopsBottoms, setIncludeTopsBottoms] = useState(true);
  const [includeShoes, setIncludeShoes] = useState(true);
  const [includeAccessories, setIncludeAccessories] = useState(false);

  const [limDress, setLimDress] = useState(8);
  const [limTop, setLimTop] = useState(8);
  const [limBottom, setLimBottom] = useState(8);
  const [limShoe, setLimShoe] = useState(8);
  const [limAcc, setLimAcc] = useState(8);

  const [occasion, setOccasion] = useState<OccasionPreference>('any');
  const [weather, setWeather] = useState<WeatherPreference>('any');
  const [style, setStyle] = useState<StylePreference>('any');
  const [colorPref, setColorPref] = useState<ColorPreference>('any');

  const [maxOutfits, setMaxOutfits] = useState(8);
  /** openai = stylist via OPENAI_API_KEY on backend (no CLIP). clip = local embedding ranking. */
  const [suggestEngine, setSuggestEngine] = useState<'openai' | 'clip'>('openai');

  const [results, setResults] = useState<OutfitSuggestion[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  /** Background CLIP prep when screen opens (no user action). */
  const [preparingWardrobe, setPreparingWardrobe] = useState(false);
  const embedLockRef = useRef<Promise<void> | null>(null);
  const [activeFitId, setActiveFitId] = useState<string | null>(null);

  const [mannequinFrame, setMannequinFrame] = useState<MannequinFrame>('women');
  const [mannequinFit, setMannequinFit] = useState<MannequinFit>('regular');

  const include: AIIncludeFlags = useMemo(
    () => ({
      dresses: includeDresses,
      tops: includeTopsBottoms,
      bottoms: includeTopsBottoms,
      shoes: includeShoes,
      accessories: includeAccessories,
    }),
    [includeDresses, includeTopsBottoms, includeShoes, includeAccessories],
  );

  const limits: AIPoolLimits = useMemo(
    () => ({
      dresses: limDress,
      tops: limTop,
      bottoms: limBottom,
      shoes: limShoe,
      accessories: limAcc,
    }),
    [limDress, limTop, limBottom, limShoe, limAcc],
  );

  const preferences: AIFashionPreferences = useMemo(
    () => ({ occasion, weather, style, color: colorPref }),
    [occasion, weather, style, colorPref],
  );

  const pools = useMemo(
    () => ({ dresses, tops, bottoms, shoes, accessories }),
    [dresses, tops, bottoms, shoes, accessories],
  );

  const activeFit = useMemo(
    () => results.find((f) => f.id === activeFitId) ?? results[0] ?? null,
    [results, activeFitId],
  );

  const embeddingReadyCount = useMemo(
    () => allItems.filter((i) => i.embedding_status === 'ready').length,
    [allItems],
  );

  const ensureClipEmbeddings = useCallback(
    async (options?: { background?: boolean }) => {
      const bg = options?.background ?? false;
      let items = wardrobeQuery.data?.items ?? [];
      if (items.length === 0) {
        return;
      }
      if (items.every((i) => i.embedding_status === 'ready')) {
        return;
      }

      if (embedLockRef.current) {
        await embedLockRef.current;
        await wardrobeQuery.refetch();
        return;
      }

      const task = (async () => {
        if (bg) {
          setPreparingWardrobe(true);
        }
        try {
          await recomputeAllEmbeddings({ limit: 200, onlyMissing: true });
          await wardrobeQuery.refetch();
        } finally {
          if (bg) {
            setPreparingWardrobe(false);
          }
        }
      })();

      embedLockRef.current = task.finally(() => {
        embedLockRef.current = null;
      });

      await embedLockRef.current;
    },
    [wardrobeQuery.data?.items, wardrobeQuery.refetch],
  );

  useFocusEffect(
    useCallback(() => {
      if (suggestEngine !== 'clip') {
        return;
      }
      if (wardrobeQuery.isLoading || wardrobeQuery.isError) {
        return;
      }
      const items = wardrobeQuery.data?.items ?? [];
      if (items.length === 0) {
        return;
      }
      void ensureClipEmbeddings({ background: true });
    }, [
      suggestEngine,
      wardrobeQuery.isLoading,
      wardrobeQuery.isError,
      wardrobeQuery.data?.items,
      ensureClipEmbeddings,
    ]),
  );

  const onAutoGenerate = async () => {
    setValidationError(null);
    const v = validateAIOutfitInput(include, pools);
    if (!v.ok) {
      setValidationError(v.message);
      setResults([]);
      setActiveFitId(null);
      return;
    }

    setGenerating(true);
    try {
      if (suggestEngine === 'clip') {
        await ensureClipEmbeddings({ background: false });
      }
      const res = await suggestOutfits({
        include,
        limits,
        preferences: {
          occasion,
          weather,
          style,
          color: colorPref,
        },
        max_outfits: maxOutfits,
        suggest_engine: suggestEngine,
      });
      const fits = res.outfits.map(mapRankedToOutfitSuggestion);
      setResults(fits);
      setActiveFitId(fits[0]?.id ?? null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not generate outfits.';
      setValidationError(message);
      setResults([]);
      setActiveFitId(null);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      <Pressable onPress={() => router.push('/outfits' as Href)} style={styles.backLink}>
        <Text style={styles.backLinkText}>← Outfit builder</Text>
      </Pressable>

      <View style={styles.topHeader}>
        <Text style={styles.eyebrow}>AI Outfit Generator</Text>
        <Text style={styles.title}>Tell the system what to consider — it pairs everything for you</Text>
        <Text style={styles.body}>
          Pick categories and how many recent items to consider. Tops and bottoms stay linked. Dresses work as
          a full outfit on their own. With OpenAI mode, the server uses your API key to pick cohesive outfits
          from names and colors—no CLIP embeddings required. CLIP mode ranks by image vectors instead.
        </Text>
        <View style={styles.switchRow}>
          <View style={styles.switchLabelWrap}>
            <Text style={styles.switchTitle}>OpenAI stylist</Text>
            <Text style={styles.switchHint}>
              Needs OPENAI_API_KEY in backend .env. Turn off to use CLIP-only ranking.
            </Text>
          </View>
          <Switch
            value={suggestEngine === 'openai'}
            onValueChange={(on) => setSuggestEngine(on ? 'openai' : 'clip')}
            trackColor={{ false: '#334155', true: '#0EA5E9' }}
            thumbColor="#F8FAFC"
          />
        </View>
        {suggestEngine === 'clip' && allItems.length > 0 ? (
          <Text style={styles.embeddingHint}>
            AI wardrobe vectors: {embeddingReadyCount} / {allItems.length} ready
            {preparingWardrobe ? ' · preparing…' : ''}
          </Text>
        ) : null}
        {suggestEngine === 'clip' && preparingWardrobe ? (
          <View style={styles.prepRow}>
            <ActivityIndicator color="#38BDF8" size="small" />
            <Text style={styles.prepRowText}>Preparing your wardrobe for AI matching…</Text>
          </View>
        ) : null}
      </View>

      {wardrobeQuery.isLoading ? (
        <View style={styles.stateCard}>
          <ActivityIndicator color="#38BDF8" size="large" />
          <Text style={styles.stateTitle}>Loading wardrobe…</Text>
        </View>
      ) : null}

      {wardrobeQuery.isError ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>Could not load wardrobe</Text>
          <Text style={styles.stateText}>{wardrobeQuery.error?.message ?? 'Unknown error'}</Text>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError ? (
        <>
          <Text style={styles.sectionTitle}>Categories</Text>
          <View style={styles.catGrid}>
            <CategoryToggle
              label="Dresses"
              selected={includeDresses}
              hint={`${dresses.length} in wardrobe`}
              onPress={() => setIncludeDresses((x) => !x)}
            />
            <CategoryToggle
              label="Tops + Bottoms"
              selected={includeTopsBottoms}
              hint={`${tops.length} tops · ${bottoms.length} bottoms`}
              onPress={() => setIncludeTopsBottoms((x) => !x)}
            />
            <CategoryToggle
              label="Shoes"
              selected={includeShoes}
              hint={`${shoes.length} in wardrobe`}
              onPress={() => setIncludeShoes((x) => !x)}
            />
            <CategoryToggle
              label="Accessories"
              selected={includeAccessories}
              hint={`${accessories.length} in wardrobe`}
              onPress={() => setIncludeAccessories((x) => !x)}
            />
          </View>

          <Text style={styles.sectionTitle}>How many items per category?</Text>
          <Text style={styles.sectionSubtitle}>Newest pieces are prioritized.</Text>
          <View style={styles.stepperStack}>
            {includeDresses ? <Stepper label="Dresses" value={limDress} onChange={setLimDress} /> : null}
            {includeTopsBottoms ? (
              <>
                <Stepper label="Tops" value={limTop} onChange={setLimTop} />
                <Stepper label="Bottoms" value={limBottom} onChange={setLimBottom} />
              </>
            ) : null}
            {includeShoes ? <Stepper label="Shoes" value={limShoe} onChange={setLimShoe} /> : null}
            {includeAccessories ? <Stepper label="Accessories" value={limAcc} onChange={setLimAcc} /> : null}
          </View>

          <Text style={styles.sectionTitle}>Preferences (optional)</Text>
          <PrefRow label="Occasion" options={OCCASIONS} value={occasion} onChange={setOccasion} />
          <PrefRow label="Weather" options={WEATHERS} value={weather} onChange={setWeather} />
          <PrefRow label="Style" options={STYLES} value={style} onChange={setStyle} />
          <PrefRow label="Color mood" options={COLORS} value={colorPref} onChange={setColorPref} />

          <Text style={styles.sectionTitle}>How many outfits?</Text>
          <Text style={styles.sectionSubtitle}>
            {suggestEngine === 'openai'
              ? 'The stylist returns up to this many best-matching outfits for your preferences (max 24 on server).'
              : 'CLIP ranks all valid combos by score; pure ranking returns the top N best matches (up to 36).'}
          </Text>
          <View style={styles.stepperRow}>
            <Text style={styles.stepperLabel}>Outfit ideas</Text>
            <View style={styles.stepperControls}>
              <Pressable
                onPress={() => setMaxOutfits((n) => Math.max(3, n - 1))}
                style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}>
                <Text style={styles.stepperBtnText}>−</Text>
              </Pressable>
              <Text style={styles.stepperValue}>{maxOutfits}</Text>
              <Pressable
                onPress={() => setMaxOutfits((n) => Math.min(36, n + 1))}
                style={({ pressed }) => [styles.stepperBtn, pressed && styles.pressed]}>
                <Text style={styles.stepperBtnText}>+</Text>
              </Pressable>
            </View>
          </View>

          {validationError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{validationError}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => {
              void onAutoGenerate();
            }}
            disabled={wardrobeQuery.isLoading || generating}
            style={({ pressed }) => [
              styles.primaryButton,
              (wardrobeQuery.isLoading || generating) && styles.primaryButtonDisabled,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.primaryButtonText}>
              {generating ? 'Generating (CLIP)…' : 'Auto generate'}
            </Text>
          </Pressable>

          {results.length > 0 ? (
            <>
              <View style={styles.resultsHeader}>
                <Text style={styles.resultsTitle}>Ranked outfits</Text>
                <Text style={styles.resultsMuted}>
                  {results.length} best-tier {results.length === 1 ? 'look' : 'looks'}
                </Text>
              </View>
              <View style={styles.fitList}>
                {results.map((fit) => (
                  <Pressable
                    key={fit.id}
                    onPress={() => setActiveFitId(fit.id)}
                    style={({ pressed }) => [
                      styles.fitCard,
                      activeFitId === fit.id && styles.fitCardSelected,
                      pressed && styles.fitCardPressed,
                    ]}>
                    <View style={styles.fitThumbRow}>
                      <Thumb item={fit.main} />
                      {fit.bottom ? <Thumb item={fit.bottom} /> : <ThumbGhost />}
                      {fit.shoes ? <Thumb item={fit.shoes} /> : <ThumbGhost />}
                      {fit.accessory ? <Thumb item={fit.accessory} /> : <ThumbGhost />}
                    </View>
                    <Text style={styles.fitCardTitle} numberOfLines={3}>
                      {fit.summary}
                    </Text>
                    {fit.ai_note ? (
                      <Text style={styles.aiNoteText} numberOfLines={2}>
                        {fit.ai_note}
                      </Text>
                    ) : null}
                    <Text style={styles.scoreHint}>Score {Math.round(fit.score)}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.previewPanel}>
                <Text style={styles.previewTitle}>Preview</Text>
                <View style={styles.mannequinSelectors}>
                  <View style={styles.mannequinSelectorRow}>
                    {(['women', 'men'] as const).map((f) => (
                      <Pressable
                        key={f}
                        onPress={() => setMannequinFrame(f)}
                        style={({ pressed }) => [
                          styles.mannequinChip,
                          mannequinFrame === f && styles.mannequinChipSelected,
                          pressed && styles.pressed,
                        ]}>
                        <Text
                          style={[
                            styles.mannequinChipText,
                            mannequinFrame === f ? styles.mannequinChipTextSelected : null,
                          ]}>
                          {f === 'women' ? 'Women' : 'Men'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.mannequinSelectorRow}>
                    {(['regular', 'plus'] as const).map((f) => (
                      <Pressable
                        key={f}
                        onPress={() => setMannequinFit(f)}
                        style={({ pressed }) => [
                          styles.mannequinChip,
                          mannequinFit === f && styles.mannequinChipSelected,
                          pressed && styles.pressed,
                        ]}>
                        <Text
                          style={[
                            styles.mannequinChipText,
                            mannequinFit === f ? styles.mannequinChipTextSelected : null,
                          ]}>
                          {f === 'regular' ? 'Regular' : 'Plus'}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
                {activeFit ? (
                  <>
                    <MannequinPreview fit={activeFit} mannequinFrame={mannequinFrame} mannequinFit={mannequinFit} />
                    <Text style={styles.previewSummary}>{activeFit.summary}</Text>
                    {activeFit.ai_note ? (
                      <Text style={styles.previewAiNote}>{activeFit.ai_note}</Text>
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.hintText}>Generate to see looks here.</Text>
                )}
              </View>
            </>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#020617',
    padding: 24,
    gap: 14,
    paddingBottom: 40,
  },
  backLink: {
    alignSelf: 'flex-start',
  },
  backLinkText: {
    color: '#7DD3FC',
    fontSize: 14,
    fontWeight: '700',
  },
  topHeader: {
    gap: 8,
  },
  eyebrow: {
    color: '#A5B4FC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 30,
  },
  body: {
    color: '#94A3B8',
    fontSize: 15,
    lineHeight: 22,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#0F172A',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  switchLabelWrap: {
    flex: 1,
    gap: 4,
  },
  switchTitle: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '700',
  },
  switchHint: {
    color: '#64748B',
    fontSize: 12,
    lineHeight: 17,
  },
  embeddingHint: {
    color: '#7DD3FC',
    fontSize: 13,
    fontWeight: '700',
  },
  prepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  prepRowText: {
    color: '#94A3B8',
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  sectionTitle: {
    color: '#E2E8F0',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 4,
  },
  sectionSubtitle: {
    color: '#64748B',
    fontSize: 13,
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  catChip: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    width: '48%',
    gap: 4,
  },
  catChipSelected: {
    borderColor: '#38BDF8',
    backgroundColor: '#0F172A',
  },
  catChipText: {
    color: '#CBD5E1',
    fontWeight: '800',
    fontSize: 15,
  },
  catChipTextSelected: {
    color: '#F8FAFC',
  },
  catChipHint: {
    color: '#64748B',
    fontSize: 11,
    lineHeight: 14,
  },
  stepperStack: {
    gap: 10,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111827',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1F2937',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  stepperLabel: {
    color: '#E2E8F0',
    fontWeight: '700',
    fontSize: 14,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepperBtn: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  stepperBtnText: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
  },
  stepperValue: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 16,
    minWidth: 28,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  prefBlock: {
    gap: 8,
  },
  prefLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  prefChips: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 2,
  },
  prefChip: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  prefChipSelected: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  prefChipText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  prefChipTextSelected: {
    color: '#082F49',
  },
  stateCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 8,
    alignItems: 'center',
  },
  stateTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
  },
  stateText: {
    color: '#94A3B8',
    fontSize: 14,
  },
  errorBanner: {
    backgroundColor: '#450A0A',
    borderColor: '#7F1D1D',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  errorBannerText: {
    color: '#FEE2E2',
    fontSize: 14,
    lineHeight: 20,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#38BDF8',
    borderRadius: 18,
    minHeight: 52,
    justifyContent: 'center',
  },
  primaryButtonDisabled: {
    opacity: 0.5,
  },
  primaryButtonText: {
    color: '#082F49',
    fontSize: 16,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.9,
  },
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultsTitle: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '800',
  },
  resultsMuted: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  fitList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  fitCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    width: '48%',
    gap: 6,
  },
  fitCardSelected: {
    borderColor: '#38BDF8',
  },
  fitCardPressed: {
    opacity: 0.92,
  },
  fitThumbRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  thumbImage: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#0F172A',
  },
  thumbGhost: {
    opacity: 0.35,
  },
  fitCardTitle: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
  },
  scoreHint: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
  },
  aiNoteText: {
    color: '#A5B4FC',
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  previewAiNote: {
    color: '#C4B5FD',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  previewPanel: {
    backgroundColor: '#111827',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 16,
    gap: 12,
  },
  previewTitle: {
    color: '#E2E8F0',
    fontSize: 16,
    fontWeight: '800',
  },
  mannequinSelectors: {
    gap: 8,
  },
  mannequinSelectorRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  mannequinChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#0F172A',
  },
  mannequinChipSelected: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  mannequinChipText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  mannequinChipTextSelected: {
    color: '#082F49',
  },
  mannequinCanvas: {
    alignItems: 'center',
    backgroundColor: '#0B1220',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1F2937',
    height: 360,
    overflow: 'hidden',
    width: '100%',
    justifyContent: 'center',
  },
  mannequinBase: {
    height: '100%',
    width: '100%',
    opacity: 0.95,
    resizeMode: 'contain',
  },
  overlayPiece: {
    position: 'absolute',
    resizeMode: 'contain',
  },
  overlayHint: {
    color: '#FCA5A5',
    fontSize: 12,
    lineHeight: 17,
  },
  previewSummary: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 20,
  },
  hintText: {
    color: '#64748B',
    fontSize: 14,
  },
});
