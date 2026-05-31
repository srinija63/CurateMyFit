import { useMutation, useQuery } from '@tanstack/react-query';
import { Href, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';

import { fetchWardrobeItems, regenerateWardrobeItemCutout, suggestOutfits, type WardrobeItem, type RankedOutfitItem } from '@/lib/api/wardrobe';
import { getAssetUrl } from '@/lib/utils/getApiBaseUrl';
import AestyPreview from '@/components/AestyPreview';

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

function titleForItem(item: WardrobeItem) {
  return item.metadata.title ?? item.original_file_name ?? 'Untitled wardrobe item';
}

function outfitAssetPath(item: WardrobeItem) {
  return item.overlay_image_path ?? item.image_path;
}

function mannequinOverlayPath(item: WardrobeItem) {
  return item.overlay_image_path;
}

function cutoutPathFor3D(item: WardrobeItem) {
  return item.overlay_image_path?.trim() ?? '';
}

function cutoutStatusLabel(item: WardrobeItem) {
  const status = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
  if (status === 'ready') return 'ready';
  if (status === 'pending') return 'generating';
  return 'failed';
}

function toggleId(list: string[], id: string) {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

function getItemsByIds(items: WardrobeItem[], ids: string[]) {
  const set = new Set(ids);
  return items.filter((x) => set.has(x.id));
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function SelectableItemCard({
  item,
  selected,
  onPress,
}: {
  item: WardrobeItem;
  selected: boolean;
  onPress: () => void;
}) {
  const title = titleForItem(item);
  const color = item.metadata.color ?? 'Color not set';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.selectableCard,
        selected && styles.selectableCardSelected,
        pressed && styles.selectableCardPressed,
      ]}>
      <Image source={{ uri: getAssetUrl(outfitAssetPath(item)) }} style={styles.selectableImage} />
      <View style={styles.selectableBody}>
        <Text style={styles.selectableTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.selectableMeta} numberOfLines={1}>
          {color}
        </Text>
      </View>
      <View style={[styles.checkDot, selected ? styles.checkDotSelected : null]} />
    </Pressable>
  );
}

export default function OutfitsScreen() {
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
  const outerwear = useMemo(() => allItems.filter((i) => i.metadata.category === 'Outerwear'), [allItems]);
  const accessories = useMemo(() => allItems.filter((i) => i.metadata.category === 'Accessories'), [allItems]);

  const [includeOuterwear, setIncludeOuterwear] = useState(false);
  const [includeAccessories, setIncludeAccessories] = useState(false);
  const [includeDresses, setIncludeDresses] = useState(true);
  const [includeTops, setIncludeTops] = useState(true);
  const [includeBottoms, setIncludeBottoms] = useState(true);
  const [includeShoes, setIncludeShoes] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [rankingMode, setRankingMode] = useState<'pure_score' | 'diverse'>('pure_score');
  const [maxOutfits, setMaxOutfits] = useState(8);
  const [mannequinFrame, setMannequinFrame] = useState<MannequinFrame>('women');
  const [mannequinFit, setMannequinFit] = useState<MannequinFit>('regular');

  const [selectedDressIds, setSelectedDressIds] = useState<string[]>([]);
  const [selectedTopIds, setSelectedTopIds] = useState<string[]>([]);
  const [selectedBottomIds, setSelectedBottomIds] = useState<string[]>([]);
  const [selectedShoeIds, setSelectedShoeIds] = useState<string[]>([]);
  const [selectedOuterwearIds, setSelectedOuterwearIds] = useState<string[]>([]);
  const [selectedAccessoryIds, setSelectedAccessoryIds] = useState<string[]>([]);

  const [generatedFits, setGeneratedFits] = useState<RankedOutfitItem[]>([]);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [didGenerate, setDidGenerate] = useState(false);
  const [shownFitsCount, setShownFitsCount] = useState(2);
  const [activeFitId, setActiveFitId] = useState<string | null>(null);
  const [keptFits, setKeptFits] = useState<RankedOutfitItem[]>([]);
  const [autoRegeneratedIds, setAutoRegeneratedIds] = useState<string[]>([]);

  const activeFit = useMemo(
    () => generatedFits.find((f) => f.id === activeFitId) ?? null,
    [generatedFits, activeFitId],
  );

  const open3DTryOn = () => {
    if (!activeFit) {
      router.push('/tryon-3d' as Href);
      return;
    }

    router.push({
      pathname: '/tryon-3d',
      params: {
        fitId: activeFit.id,
        summary: activeFit.summary,
        outfitType: activeFit.outfit_type,
        mainTitle: titleForItem(activeFit.main),
        mainPath: cutoutPathFor3D(activeFit.main),
        bottomTitle: activeFit.bottom ? titleForItem(activeFit.bottom) : '',
        bottomPath: activeFit.bottom ? cutoutPathFor3D(activeFit.bottom) : '',
        shoesTitle: activeFit.shoes ? titleForItem(activeFit.shoes) : '',
        shoesPath: activeFit.shoes ? cutoutPathFor3D(activeFit.shoes) : '',
        accessoryPath: activeFit.accessory ? cutoutPathFor3D(activeFit.accessory) : '',
      },
    });
  };

  const selectedDresses = useMemo(() => getItemsByIds(dresses, selectedDressIds), [dresses, selectedDressIds]);
  const selectedTops = useMemo(() => getItemsByIds(tops, selectedTopIds), [tops, selectedTopIds]);
  const selectedBottoms = useMemo(
    () => getItemsByIds(bottoms, selectedBottomIds),
    [bottoms, selectedBottomIds],
  );
  const selectedShoes = useMemo(() => getItemsByIds(shoes, selectedShoeIds), [shoes, selectedShoeIds]);
  const selectedOuterwear = useMemo(
    () => getItemsByIds(outerwear, selectedOuterwearIds),
    [outerwear, selectedOuterwearIds],
  );
  const selectedAccessories = useMemo(
    () => getItemsByIds(accessories, selectedAccessoryIds),
    [accessories, selectedAccessoryIds],
  );

  const selectedForEngine = useMemo(
    () => ({
      dresses: includeDresses ? selectedDresses : [],
      tops: includeTops ? selectedTops : [],
      bottoms: includeBottoms ? selectedBottoms : [],
      shoes: includeShoes ? selectedShoes : [],
      outerwear: includeOuterwear ? selectedOuterwear : [],
      accessories: includeAccessories ? selectedAccessories : [],
    }),
    [
      includeDresses,
      includeTops,
      includeBottoms,
      includeShoes,
      includeOuterwear,
      includeAccessories,
      selectedDresses,
      selectedTops,
      selectedBottoms,
      selectedShoes,
      selectedOuterwear,
      selectedAccessories,
    ],
  );

  const canGenerate =
    selectedForEngine.dresses.length +
      selectedForEngine.tops.length +
      selectedForEngine.bottoms.length +
      selectedForEngine.shoes.length +
      selectedForEngine.outerwear.length +
      selectedForEngine.accessories.length >
    0;
  const missingBottomsForTops =
    includeTops && includeBottoms && selectedForEngine.tops.length > 0 && selectedForEngine.bottoms.length === 0;

  // Keep UI consistent: if the user changes selection/toggles, generated results
  // should be cleared so we never show fits that no longer match their inputs.
  // Kept fits remain, because they are preview-only “saved” on device state.
  useEffect(() => {
    setGeneratedFits([]);
    setDidGenerate(false);
    setActiveFitId(null);
    setShownFitsCount(2);
    setGenerationError(null);
  }, [
    includeOuterwear,
    includeAccessories,
    includeDresses,
    includeTops,
    includeBottoms,
    includeShoes,
    selectedDressIds,
    selectedTopIds,
    selectedBottomIds,
    selectedShoeIds,
    selectedOuterwearIds,
    selectedAccessoryIds,
  ]);

  const suggestMutation = useMutation({
    mutationFn: async () => {
      const allSelectedIds = [
        ...selectedForEngine.dresses,
        ...selectedForEngine.tops,
        ...selectedForEngine.bottoms,
        ...selectedForEngine.shoes,
        ...selectedForEngine.outerwear,
        ...selectedForEngine.accessories,
      ].map(i => i.id);

      const res = await suggestOutfits({
        include: {
          dresses: includeDresses,
          tops: includeTops,
          bottoms: includeBottoms,
          shoes: includeShoes,
          accessories: includeAccessories,
        },
        limits: { tops: 24, bottoms: 24, shoes: 24, dresses: 24, accessories: 24 },
        preferences: { occasion: 'any', weather: 'any', style: 'any', color: 'any' },
        item_ids: allSelectedIds.length > 0 ? allSelectedIds : undefined,
        max_outfits: maxOutfits,
        ranking_mode: rankingMode,
      });
      return res.outfits;
    },
    onSuccess: (fits) => {
      setGenerationError(null);
      setGeneratedFits(fits);
      setShownFitsCount(Math.min(2, fits.length));
      setActiveFitId(fits[0]?.id ?? null);
    },
    onError: (error: Error) => {
      setGeneratedFits([]);
      setActiveFitId(null);
      setGenerationError(error.message || 'Could not generate outfits.');
    },
  });

  const onGenerate = () => {
    if (!canGenerate) return;
    setDidGenerate(true);
    setGenerationError(null);
    suggestMutation.mutate();
  };

  const keepActiveFit = () => {
    if (!activeFit) {
      return;
    }

    setKeptFits((prev) => {
      if (prev.some((x) => x.id === activeFit.id)) {
        return prev;
      }
      return [activeFit, ...prev].slice(0, 20);
    });
  };

  const missingOverlayItemsForActiveFit = useMemo(() => {
    if (!activeFit) return [];
    const pieces = [
      activeFit.main,
      activeFit.bottom,
      activeFit.shoes,
      activeFit.accessory,
    ].filter((item): item is WardrobeItem => Boolean(item));
    const dedup = new Map<string, WardrobeItem>();
    for (const piece of pieces) {
      if (!piece.overlay_image_path) {
        dedup.set(piece.id, piece);
      }
    }
    return Array.from(dedup.values());
  }, [activeFit]);

  const regenerateMissingCutoutsMutation = useMutation({
    mutationFn: async () => {
      if (missingOverlayItemsForActiveFit.length === 0) return;
      await Promise.all(missingOverlayItemsForActiveFit.map((item) => regenerateWardrobeItemCutout(item.id)));
    },
    onSuccess: async () => {
      await wardrobeQuery.refetch();
    },
  });

  useEffect(() => {
    if (!activeFit || regenerateMissingCutoutsMutation.isPending) {
      return;
    }
    const idsToRegenerate = missingOverlayItemsForActiveFit
      .map((item) => item.id)
      .filter((id) => !autoRegeneratedIds.includes(id));

    if (idsToRegenerate.length === 0) {
      return;
    }

    setAutoRegeneratedIds((prev) => [...prev, ...idsToRegenerate]);
    regenerateMissingCutoutsMutation.mutate();
  }, [
    activeFit,
    autoRegeneratedIds,
    missingOverlayItemsForActiveFit,
    regenerateMissingCutoutsMutation,
  ]);

  return (
    <View style={styles.screenRoot}>
      <ScrollView
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
      <View style={styles.topHeader}>
        <View style={styles.topActionRow}>
          <Pressable onPress={open3DTryOn} style={({ pressed }) => [styles.topActionButton, pressed && styles.pressed]}>
            <Text style={styles.topActionButtonText}>3D try-on</Text>
          </Pressable>
          <Pressable
            onPress={() => setShowCustomize(true)}
            style={({ pressed }) => [styles.topActionButton, pressed && styles.pressed]}>
            <Text style={styles.topActionButtonText}>Customize</Text>
          </Pressable>
        </View>
        <Text style={styles.eyebrow}>Virtual Try-On</Text>
        <Text style={styles.title}>Pick your pieces and preview them on a mannequin</Text>
        <Text style={styles.body}>
          Select your wardrobe items and generate the best combinations, then see each look as layered
          cutout overlays. For best results, upload clear single-item photos on plain backgrounds.
        </Text>
      </View>

      {wardrobeQuery.isLoading ? (
        <View style={styles.stateCard}>
          <ActivityIndicator color="#38BDF8" size="large" />
          <Text style={styles.stateTitle}>Loading your wardrobe…</Text>
        </View>
      ) : null}

      {wardrobeQuery.isError ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>Could not load wardrobe</Text>
          <Text style={styles.stateText}>{wardrobeQuery.error.message}</Text>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError ? (
        <>
          {dresses.length + tops.length === 0 ? (
            <View style={styles.stateCard}>
              <Text style={styles.stateTitle}>Add items to start</Text>
              <Text style={styles.stateText}>Upload Dresses or Tops and Shoes in your wardrobe.</Text>
            </View>
          ) : null}

          <Section title="Dresses" subtitle={`${dresses.length} available`}>
            {dresses.length === 0 ? (
              <Text style={styles.hintText}>No Dresses in your wardrobe yet.</Text>
            ) : (
              <View style={styles.grid}>
                {dresses.map((item) => (
                  <SelectableItemCard
                    key={item.id}
                    item={item}
                    selected={selectedDressIds.includes(item.id)}
                    onPress={() => setSelectedDressIds((prev) => toggleId(prev, item.id))}
                  />
                ))}
              </View>
            )}
          </Section>

          <Section title="Tops" subtitle={`${tops.length} available`}>
            {tops.length === 0 ? (
              <Text style={styles.hintText}>No Tops in your wardrobe yet.</Text>
            ) : (
              <View style={styles.grid}>
                {tops.map((item) => (
                  <SelectableItemCard
                    key={item.id}
                    item={item}
                    selected={selectedTopIds.includes(item.id)}
                    onPress={() => setSelectedTopIds((prev) => toggleId(prev, item.id))}
                  />
                ))}
              </View>
            )}
          </Section>

          <Section title="Bottoms" subtitle={`${bottoms.length} available`}>
            {bottoms.length === 0 ? (
              <Text style={styles.hintText}>No Jeans/Trousers in your wardrobe yet.</Text>
            ) : (
              <View style={styles.grid}>
                {bottoms.map((item) => (
                  <SelectableItemCard
                    key={item.id}
                    item={item}
                    selected={selectedBottomIds.includes(item.id)}
                    onPress={() => setSelectedBottomIds((prev) => toggleId(prev, item.id))}
                  />
                ))}
              </View>
            )}
          </Section>

          <Section title="Shoes" subtitle={`${shoes.length} available`}>
            {shoes.length === 0 ? (
              <Text style={styles.hintText}>No Shoes in your wardrobe yet.</Text>
            ) : (
              <View style={styles.grid}>
                {shoes.map((item) => (
                  <SelectableItemCard
                    key={item.id}
                    item={item}
                    selected={selectedShoeIds.includes(item.id)}
                    onPress={() => setSelectedShoeIds((prev) => toggleId(prev, item.id))}
                  />
                ))}
              </View>
            )}
          </Section>

          {includeOuterwear ? (
            <Section title="Outerwear" subtitle={`${outerwear.length} available`}>
              {outerwear.length === 0 ? (
                <Text style={styles.hintText}>No Outerwear in your wardrobe yet.</Text>
              ) : (
                <View style={styles.grid}>
                  {outerwear.map((item) => (
                    <SelectableItemCard
                      key={item.id}
                      item={item}
                      selected={selectedOuterwearIds.includes(item.id)}
                      onPress={() => setSelectedOuterwearIds((prev) => toggleId(prev, item.id))}
                    />
                  ))}
                </View>
              )}
            </Section>
          ) : null}

          {includeAccessories ? (
            <Section title="Accessories" subtitle={`${accessories.length} available`}>
              {accessories.length === 0 ? (
                <Text style={styles.hintText}>No Accessories in your wardrobe yet.</Text>
              ) : (
                <View style={styles.grid}>
                  {accessories.map((item) => (
                    <SelectableItemCard
                      key={item.id}
                      item={item}
                      selected={selectedAccessoryIds.includes(item.id)}
                      onPress={() => setSelectedAccessoryIds((prev) => toggleId(prev, item.id))}
                    />
                  ))}
                </View>
              )}
            </Section>
          ) : null}

          {missingBottomsForTops ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>
                You selected Tops, but no Bottoms. The app will still generate Top-only outfits (and you
                can add Jeans/Trousers later for full Top+Bottom looks).
              </Text>
            </View>
          ) : null}
          {includeShoes && selectedForEngine.shoes.length === 0 ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>
                Shoes are on in Customize, but no shoes are selected — looks will be ranked without a shoe layer. Select
                shoes or turn Shoes off if you prefer.
              </Text>
            </View>
          ) : null}
          {generationError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{generationError}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={onGenerate}
            disabled={!canGenerate || wardrobeQuery.isLoading}
            style={({ pressed }) => [
              styles.primaryButton,
              (!canGenerate || wardrobeQuery.isLoading) && styles.primaryButtonDisabled,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.primaryButtonText}>Curate my fit</Text>
          </Pressable>

          {didGenerate && generatedFits.length === 0 ? (
            <View style={styles.stateCard}>
              <Text style={styles.stateTitle}>No fits from your selection</Text>
              <Text style={styles.stateText}>
                Try selecting at least one piece in the categories you want to include (and turn
                on Outerwear/Accessories toggles if you want those layers). Then press Generate again.
              </Text>
            </View>
          ) : null}

          {generatedFits.length > 0 ? (
            <>
              <View style={styles.resultsHeader}>
                <Text style={styles.resultsTitle}>Fits</Text>
                <Text style={styles.resultsMuted}>
                  {shownFitsCount} / {generatedFits.length} shown
                </Text>
              </View>

              <View style={styles.fitList}>
                {generatedFits.slice(0, shownFitsCount).map((fit) => (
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
                    </View>
                    <Text style={styles.fitCardTitle} numberOfLines={2}>
                      {fit.summary}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {shownFitsCount < generatedFits.length ? (
                <Pressable
                  onPress={() => setShownFitsCount((n) => Math.min(n + 2, generatedFits.length))}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.secondaryButtonText}>More fits</Text>
                </Pressable>
              ) : null}

              <View style={styles.previewPanel}>
                <Text style={styles.previewTitle}>Preview</Text>
                <View style={styles.mannequinSelectors}>
                  <View style={styles.mannequinSelectorRow}>
                    <Pressable
                      accessibilityState={{ selected: mannequinFrame === 'women' }}
                      onPress={() => setMannequinFrame('women')}
                      style={({ pressed }) => [
                        styles.mannequinChip,
                        mannequinFrame === 'women' && styles.mannequinChipSelected,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.mannequinChipText,
                          mannequinFrame === 'women' && styles.mannequinChipTextSelected,
                        ]}>
                        Women
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityState={{ selected: mannequinFrame === 'men' }}
                      onPress={() => setMannequinFrame('men')}
                      style={({ pressed }) => [
                        styles.mannequinChip,
                        mannequinFrame === 'men' && styles.mannequinChipSelected,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.mannequinChipText,
                          mannequinFrame === 'men' && styles.mannequinChipTextSelected,
                        ]}>
                        Men
                      </Text>
                    </Pressable>
                  </View>
                  <View style={styles.mannequinSelectorRow}>
                    <Pressable
                      accessibilityState={{ selected: mannequinFit === 'regular' }}
                      onPress={() => setMannequinFit('regular')}
                      style={({ pressed }) => [
                        styles.mannequinChip,
                        mannequinFit === 'regular' && styles.mannequinChipSelected,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.mannequinChipText,
                          mannequinFit === 'regular' && styles.mannequinChipTextSelected,
                        ]}>
                        Regular
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityState={{ selected: mannequinFit === 'plus' }}
                      onPress={() => setMannequinFit('plus')}
                      style={({ pressed }) => [
                        styles.mannequinChip,
                        mannequinFit === 'plus' && styles.mannequinChipSelected,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.mannequinChipText,
                          mannequinFit === 'plus' && styles.mannequinChipTextSelected,
                        ]}>
                        Plus size
                      </Text>
                    </Pressable>
                  </View>
                </View>
                {activeFit ? (
                  <>
                    <AestyPreview activeFit={activeFit} mannequinFit={mannequinFit} mannequinFrame={mannequinFrame} />

                    <Text style={styles.previewSummary}>{activeFit.summary}</Text>
                    <Pressable onPress={open3DTryOn} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
                      <Text style={styles.secondaryButtonText}>Open this fit in 3D</Text>
                    </Pressable>
                    <Text style={styles.previewMeta}>
                      Main cutout: {cutoutStatusLabel(activeFit.main)}
                    </Text>
                    {activeFit.bottom ? (
                      <Text style={styles.previewMeta}>
                        Bottom cutout: {cutoutStatusLabel(activeFit.bottom)}
                      </Text>
                    ) : null}
                    {activeFit.shoes ? (
                      <Text style={styles.previewMeta}>
                        Shoes cutout: {cutoutStatusLabel(activeFit.shoes)}
                      </Text>
                    ) : null}
                    {activeFit.accessory ? (
                      <Text style={styles.previewMeta}>
                        Accessory: {titleForItem(activeFit.accessory)} ({cutoutStatusLabel(activeFit.accessory)})
                      </Text>
                    ) : null}
                    {missingOverlayItemsForActiveFit.length > 0 ? (
                      <Pressable
                        disabled={regenerateMissingCutoutsMutation.isPending}
                        onPress={() => regenerateMissingCutoutsMutation.mutate()}
                        style={({ pressed }) => [
                          styles.secondaryButton,
                          regenerateMissingCutoutsMutation.isPending && styles.primaryButtonDisabled,
                          pressed && styles.pressed,
                        ]}>
                        <Text style={styles.secondaryButtonText}>
                          {regenerateMissingCutoutsMutation.isPending
                            ? 'Generating cutouts...'
                            : 'Generate missing cutouts'}
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable onPress={keepActiveFit} style={styles.keepButton}>
                      <Text style={styles.keepButtonText}>Keep this fit</Text>
                    </Pressable>
                  </>
                ) : (
                  <Text style={styles.hintText}>Select a fit above to preview.</Text>
                )}
              </View>

              {keptFits.length > 0 ? (
                <View style={styles.keptPanel}>
                  <View style={styles.keptHeader}>
                    <Text style={styles.keptTitle}>Kept fits</Text>
                    <Text style={styles.resultsMuted}>{keptFits.length}</Text>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.keptRow}>
                    {keptFits.map((fit) => (
                      <View key={fit.id} style={styles.keptChip}>
                        <Text style={styles.keptChipText} numberOfLines={2}>
                          {fit.summary}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      </ScrollView>
      {showCustomize ? (
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Customize curate settings</Text>
              <Pressable onPress={() => setShowCustomize(false)} style={({ pressed }) => [styles.modalCloseBtn, pressed && styles.pressed]}>
                <Text style={styles.modalCloseText}>Done</Text>
              </Pressable>
            </View>

            <Text style={styles.customizeLabel}>Include categories</Text>
            <View style={styles.customizeWrap}>
              <Pressable onPress={() => setIncludeDresses((v) => !v)} style={({ pressed }) => [styles.customizeChip, includeDresses && styles.customizeChipSelected, pressed && styles.pressed]}>
                <Text style={[styles.customizeChipText, includeDresses && styles.customizeChipTextSelected]}>Dresses</Text>
              </Pressable>
              <Pressable onPress={() => setIncludeTops((v) => !v)} style={({ pressed }) => [styles.customizeChip, includeTops && styles.customizeChipSelected, pressed && styles.pressed]}>
                <Text style={[styles.customizeChipText, includeTops && styles.customizeChipTextSelected]}>Tops</Text>
              </Pressable>
              <Pressable onPress={() => setIncludeBottoms((v) => !v)} style={({ pressed }) => [styles.customizeChip, includeBottoms && styles.customizeChipSelected, pressed && styles.pressed]}>
                <Text style={[styles.customizeChipText, includeBottoms && styles.customizeChipTextSelected]}>Bottoms</Text>
              </Pressable>
              <Pressable onPress={() => setIncludeShoes((v) => !v)} style={({ pressed }) => [styles.customizeChip, includeShoes && styles.customizeChipSelected, pressed && styles.pressed]}>
                <Text style={[styles.customizeChipText, includeShoes && styles.customizeChipTextSelected]}>Shoes</Text>
              </Pressable>
              <Pressable onPress={() => setIncludeOuterwear((v) => !v)} style={({ pressed }) => [styles.customizeChip, includeOuterwear && styles.customizeChipSelected, pressed && styles.pressed]}>
                <Text style={[styles.customizeChipText, includeOuterwear && styles.customizeChipTextSelected]}>Outerwear</Text>
              </Pressable>
              <Pressable onPress={() => setIncludeAccessories((v) => !v)} style={({ pressed }) => [styles.customizeChip, includeAccessories && styles.customizeChipSelected, pressed && styles.pressed]}>
                <Text style={[styles.customizeChipText, includeAccessories && styles.customizeChipTextSelected]}>Accessories</Text>
              </Pressable>
            </View>

            <Text style={styles.customizeLabel}>Ranking style</Text>
            <View style={styles.customizeRow}>
              <Pressable
                onPress={() => setRankingMode('pure_score')}
                style={({ pressed }) => [
                  styles.customizeChip,
                  rankingMode === 'pure_score' && styles.customizeChipSelected,
                  pressed && styles.pressed,
                ]}>
                <Text
                  style={[
                    styles.customizeChipText,
                    rankingMode === 'pure_score' && styles.customizeChipTextSelected,
                  ]}>
                  Best quality
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setRankingMode('diverse')}
                style={({ pressed }) => [
                  styles.customizeChip,
                  rankingMode === 'diverse' && styles.customizeChipSelected,
                  pressed && styles.pressed,
                ]}>
                <Text
                  style={[
                    styles.customizeChipText,
                    rankingMode === 'diverse' && styles.customizeChipTextSelected,
                  ]}>
                  More variety
                </Text>
              </Pressable>
            </View>

            <Text style={styles.customizeLabel}>Outfit count: {maxOutfits}</Text>
            <View style={styles.customizeRow}>
              <Pressable
                onPress={() => setMaxOutfits((n) => Math.max(2, n - 1))}
                style={({ pressed }) => [styles.customizeStepBtn, pressed && styles.pressed]}>
                <Text style={styles.customizeStepBtnText}>-</Text>
              </Pressable>
              <Pressable
                onPress={() => setMaxOutfits((n) => Math.min(12, n + 1))}
                style={({ pressed }) => [styles.customizeStepBtn, pressed && styles.pressed]}>
                <Text style={styles.customizeStepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Thumb({ item }: { item: WardrobeItem }) {
  return <Image source={{ uri: getAssetUrl(outfitAssetPath(item)) }} style={styles.thumbImage} />;
}

function PreviewImage({ item }: { item: WardrobeItem }) {
  return (
    <View style={styles.previewImageWrap}>
      <Image source={{ uri: getAssetUrl(outfitAssetPath(item)) }} style={styles.previewImage} />
    </View>
  );
}

function ThumbGhost() {
  return <View style={[styles.thumbImage, styles.thumbGhost]} />;
}



const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#020617',
  },
  screen: {
    padding: 24,
    gap: 16,
  },
  topHeader: {
    gap: 8,
  },
  topActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  topActionButton: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  topActionButtonText: {
    color: '#7DD3FC',
    fontSize: 13,
    fontWeight: '700',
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
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 32,
  },
  body: {
    color: '#94A3B8',
    fontSize: 16,
    lineHeight: 24,
  },
  section: {
    gap: 10,
  },
  sectionHeader: {
    gap: 4,
  },
  sectionTitle: {
    color: '#E2E8F0',
    fontSize: 18,
    fontWeight: '800',
  },
  sectionSubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  selectableCard: {
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 24,
    height: 180,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'flex-end',
  },
  selectableCardSelected: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
  },
  selectableCardPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  selectableImage: {
    position: 'absolute',
    top: 5,
    left: 10,
    right: 10,
    height: 110,
    resizeMode: 'contain',
  },
  selectableBody: {
    marginTop: 'auto',
    padding: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 16,
  },
  selectableTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 17,
  },
  selectableMeta: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  checkDot: {
    alignSelf: 'flex-end',
    height: 12,
    width: 12,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderWidth: 1,
  },
  checkDotSelected: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  hintText: {
    color: '#64748B',
    fontSize: 14,
    lineHeight: 20,
  },
  stateCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  stateTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
  },
  stateText: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
  },
  errorBanner: {
    backgroundColor: '#450A0A',
    borderColor: '#7F1D1D',
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 6,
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
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 16,
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  pressed: {
    opacity: 0.92,
  },
  primaryButtonText: {
    color: '#082F49',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryButtonText: {
    color: '#7DD3FC',
    fontSize: 14,
    fontWeight: '800',
  },
  customizeLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  customizeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  customizeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  customizeChip: {
    borderColor: '#334155',
    borderWidth: 1,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  customizeChipSelected: {
    borderColor: '#38BDF8',
    backgroundColor: '#083344',
  },
  customizeChipText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  customizeChipTextSelected: {
    color: '#67E8F9',
  },
  customizeStepBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderColor: '#334155',
    borderWidth: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  customizeStepBtnText: {
    color: '#E2E8F0',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(2, 6, 23, 0.7)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#020617',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 16,
    gap: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '800',
  },
  modalCloseBtn: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#0F172A',
  },
  modalCloseText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resultsTitle: {
    color: '#F8FAFC',
    fontSize: 18,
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
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    width: '48%',
    gap: 10,
  },
  fitCardSelected: {
    borderColor: '#38BDF8',
  },
  fitCardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.995 }],
  },
  fitThumbRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  thumbImage: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    height: 42,
    width: 42,
  },
  thumbGhost: {
    opacity: 0.4,
  },
  fitCardTitle: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  previewPanel: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    gap: 12,
    padding: 16,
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
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
    borderColor: '#1F2937',
    borderRadius: 18,
    borderWidth: 1,
    height: 380,
    justifyContent: 'center',
    overflow: 'hidden',
    width: '100%',
  },
  mannequinBase: {
    height: '100%',
    opacity: 0.95,
    resizeMode: 'contain',
    width: '100%',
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
  previewImagesRow: {
    flexDirection: 'row',
    gap: 12,
  },
  previewImageWrap: {
    flex: 1,
    alignItems: 'center',
  },
  previewImage: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    height: 96,
    width: '100%',
  },
  previewSummary: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 20,
  },
  previewMeta: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  keepButton: {
    alignItems: 'center',
    backgroundColor: '#042F2E',
    borderColor: '#0D9488',
    borderRadius: 18,
    borderWidth: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  keepButtonText: {
    color: '#5EEAD4',
    fontWeight: '800',
    fontSize: 14,
  },
  keptPanel: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  keptHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  keptTitle: {
    color: '#E2E8F0',
    fontSize: 16,
    fontWeight: '800',
  },
  keptRow: {
    gap: 10,
    paddingTop: 4,
  },
  keptChip: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    minWidth: 160,
  },
  keptChipText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
});
