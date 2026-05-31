import { useFocusEffect } from '@react-navigation/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Href, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  fetchWardrobeItems,
  regenerateCutoutsBatch,
  regenerateWardrobeItemCutout,
  type CutoutBatchRegenerateResponse,
  type WardrobeItem,
} from '@/lib/api/wardrobe';
import { getAssetUrl } from '@/lib/utils/getApiBaseUrl';

type WardrobeSection = {
  items: WardrobeItem[];
  title: string;
};

function groupItemsByCategory(items: WardrobeItem[]) {
  const sections = new Map<string, WardrobeItem[]>();

  for (const item of items) {
    const category = item.metadata.category ?? 'Uncategorized';
    const existing = sections.get(category) ?? [];
    existing.push(item);
    sections.set(category, existing);
  }

  const unsorted = Array.from(sections.entries()).map(
    ([title, groupedItems]): WardrobeSection => ({
      items: groupedItems,
      title,
    })
  );

  return unsorted.sort((a, b) => {
    if (a.title === 'Uncategorized') {
      return 1;
    }
    if (b.title === 'Uncategorized') {
      return -1;
    }
    return a.title.localeCompare(b.title);
  });
}

function matchesSearch(item: WardrobeItem, rawQuery: string) {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) {
    return true;
  }

  const haystack = [
    item.metadata.title,
    item.metadata.category,
    item.metadata.color,
    item.metadata.notes,
    item.original_file_name,
  ]
    .filter((part): part is string => Boolean(part))
    .join(' ')
    .toLowerCase();

  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.every((word) => haystack.includes(word));
}

function itemDisplayTitle(item: WardrobeItem) {
  return item.metadata.title ?? item.original_file_name ?? 'Untitled wardrobe item';
}

function getCutoutStatusLabel(item: WardrobeItem) {
  const status = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
  if (status === 'ready') return 'Cutout ready';
  if (status === 'pending') return 'Cutout generating...';
  return 'Cutout failed';
}

function getCutoutStatusStyle(item: WardrobeItem) {
  const status = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
  if (status === 'ready') {
    return {
      container: styles.statusChipReady,
      text: styles.statusChipTextReady,
    };
  }
  if (status === 'pending') {
    return {
      container: styles.statusChipPending,
      text: styles.statusChipTextPending,
    };
  }
  return {
    container: styles.statusChipFailed,
    text: styles.statusChipTextFailed,
  };
}

function listCategoryLabels(items: WardrobeItem[]) {
  const labels = new Set<string>();
  for (const item of items) {
    labels.add(item.metadata.category ?? 'Uncategorized');
  }
  return [...labels].sort((a, b) => {
    if (a === 'Uncategorized') {
      return 1;
    }
    if (b === 'Uncategorized') {
      return -1;
    }
    return a.localeCompare(b);
  });
}

type SortMode = 'alpha' | 'newest';
type CutoutFilter = 'all' | 'ready' | 'pending' | 'failed';

function sortSectionItems(items: WardrobeItem[], sortMode: SortMode) {
  const next = [...items];
  if (sortMode === 'newest') {
    next.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  } else {
    next.sort((a, b) =>
      itemDisplayTitle(a).localeCompare(itemDisplayTitle(b), undefined, { sensitivity: 'base' }),
    );
  }
  return next;
}

export default function WardrobeScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [cutoutFilter, setCutoutFilter] = useState<CutoutFilter>('all');
  const [bulkBanner, setBulkBanner] = useState<
    | { kind: 'running'; label: string }
    | { kind: 'result'; data: CutoutBatchRegenerateResponse }
    | null
  >(null);

  const wardrobeQuery = useQuery({
    queryFn: fetchWardrobeItems,
    queryKey: ['wardrobe-items'],
  });

  const regenerateCutoutMutation = useMutation({
    mutationFn: (itemId: string) => regenerateWardrobeItemCutout(itemId),
    onSuccess: async () => {
      await wardrobeQuery.refetch();
    },
  });
  const regenerateCutoutBatchMutation = useMutation({
    mutationFn: (failedOnly: boolean) => regenerateCutoutsBatch(failedOnly),
    onMutate: (failedOnly) => {
      setBulkBanner({
        kind: 'running',
        label: failedOnly ? 'Retrying failed cutouts on server…' : 'Generating missing cutouts on server…',
      });
    },
    onSuccess: async (data) => {
      await wardrobeQuery.refetch();
      setBulkBanner({ kind: 'result', data });
      setTimeout(() => setBulkBanner(null), 5000);
    },
    onError: () => {
      setBulkBanner(null);
    },
  });

  useFocusEffect(
    useCallback(() => {
      void wardrobeQuery.refetch();
    }, [wardrobeQuery.refetch]),
  );

  const allItems = wardrobeQuery.data?.items ?? [];
  const categoryLabels = useMemo(() => listCategoryLabels(allItems), [allItems]);

  const searchFiltered = useMemo(
    () => allItems.filter((item) => matchesSearch(item, searchQuery)),
    [allItems, searchQuery],
  );

  const filteredItems = useMemo(() => {
    const byCategory =
      categoryFilter === null
        ? searchFiltered
        : searchFiltered.filter((item) => (item.metadata.category ?? 'Uncategorized') === categoryFilter);
    if (cutoutFilter === 'all') {
      return byCategory;
    }
    return byCategory.filter((item) => {
      const status = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
      return status === cutoutFilter;
    });
  }, [searchFiltered, categoryFilter, cutoutFilter]);
  const cutoutCounts = useMemo(() => {
    let ready = 0;
    let pending = 0;
    let failed = 0;
    for (const item of allItems) {
      const status = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
      if (status === 'ready') {
        ready += 1;
      } else if (status === 'pending') {
        pending += 1;
      } else {
        failed += 1;
      }
    }
    return { failed, pending, ready };
  }, [allItems]);
  const missingCutoutCount = useMemo(
    () =>
      allItems.filter((item) => {
        const status = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
        return status !== 'ready';
      }).length,
    [allItems],
  );
  const failedCutoutCount = useMemo(
    () =>
      allItems.filter((item) => {
        const status = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
        return status === 'failed';
      }).length,
    [allItems],
  );

  useEffect(() => {
    if (cutoutCounts.pending === 0 || wardrobeQuery.isLoading) {
      return;
    }
    const intervalId = setInterval(() => {
      void wardrobeQuery.refetch();
    }, 6000);
    return () => clearInterval(intervalId);
  }, [cutoutCounts.pending, wardrobeQuery]);

  const sections = useMemo(() => {
    const grouped = groupItemsByCategory(filteredItems);
    return grouped.map((section) => ({
      ...section,
      items: sortSectionItems(section.items, sortMode),
    }));
  }, [filteredItems, sortMode]);

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter(null);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          onRefresh={() => void wardrobeQuery.refetch()}
          refreshing={wardrobeQuery.isRefetching}
          tintColor="#38BDF8"
        />
      }
      style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Wardrobe</Text>
        <Text style={styles.description}>Tap any piece to view full details.</Text>
        <Text style={styles.caption}>Pull down to refresh after new uploads.</Text>
      </View>

      {!wardrobeQuery.isLoading &&
      !wardrobeQuery.isError &&
      allItems.length > 0 &&
      (searchQuery.trim().length > 0 || categoryFilter !== null) ? (
        <View style={styles.filtersSummary}>
          <Text style={styles.filtersSummaryText}>
            Showing {filteredItems.length} of {allItems.length} pieces
          </Text>
          <Pressable
            onPress={resetFilters}
            style={({ pressed }) => [
              styles.filtersSummaryReset,
              pressed && styles.filtersSummaryResetPressed,
            ]}>
            <Text style={styles.filtersSummaryResetText}>Reset filters</Text>
          </Pressable>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length > 0 ? (
        <View style={styles.searchRow}>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            onChangeText={setSearchQuery}
            placeholder="Search title, color, category, notes…"
            placeholderTextColor="#64748B"
            returnKeyType="search"
            style={styles.searchInput}
            value={searchQuery}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              onPress={() => setSearchQuery('')}
              style={({ pressed }) => [styles.searchClear, pressed && styles.searchClearPressed]}>
              <Text style={styles.searchClearText}>Clear</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length > 0 ? (
        <View style={styles.cutoutSummaryRow}>
          <View style={[styles.cutoutSummaryChip, styles.cutoutSummaryReady]}>
            <Text style={[styles.cutoutSummaryText, styles.cutoutSummaryTextReady]}>
              Ready {cutoutCounts.ready}
            </Text>
          </View>
          <View style={[styles.cutoutSummaryChip, styles.cutoutSummaryPending]}>
            <Text style={[styles.cutoutSummaryText, styles.cutoutSummaryTextPending]}>
              Pending {cutoutCounts.pending}
            </Text>
          </View>
          <View style={[styles.cutoutSummaryChip, styles.cutoutSummaryFailed]}>
            <Text style={[styles.cutoutSummaryText, styles.cutoutSummaryTextFailed]}>
              Failed {cutoutCounts.failed}
            </Text>
          </View>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length > 0 ? (
        <View style={styles.cutoutFilterRow}>
          {(['all', 'ready', 'pending', 'failed'] as const).map((value) => (
            <Pressable
              key={value}
              onPress={() => setCutoutFilter(value)}
              style={({ pressed }) => [
                styles.cutoutFilterChip,
                cutoutFilter === value && styles.cutoutFilterChipSelected,
                pressed && styles.cutoutFilterChipPressed,
              ]}>
              <Text style={[styles.cutoutFilterChipText, cutoutFilter === value && styles.cutoutFilterChipTextSelected]}>
                {value[0].toUpperCase() + value.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length > 0 ? (
        <View style={styles.bulkCutoutRow}>
          <Text style={styles.bulkCutoutText}>
            {bulkBanner?.kind === 'running'
              ? bulkBanner.label
              : bulkBanner?.kind === 'result'
                ? `Done: ${bulkBanner.data.generated} generated of ${bulkBanner.data.attempted} attempted`
                : `${missingCutoutCount} items need cutouts`}
          </Text>
          <View style={styles.bulkCutoutActions}>
            <Pressable
              disabled={
                failedCutoutCount === 0 ||
                regenerateCutoutMutation.isPending ||
                regenerateCutoutBatchMutation.isPending
              }
              onPress={() => void regenerateCutoutBatchMutation.mutateAsync(true)}
              style={({ pressed }) => [
                styles.bulkCutoutButtonSecondary,
                (failedCutoutCount === 0 ||
                  regenerateCutoutMutation.isPending ||
                  regenerateCutoutBatchMutation.isPending) &&
                  styles.bulkCutoutButtonDisabled,
                pressed && styles.bulkCutoutButtonPressed,
              ]}>
              <Text style={styles.bulkCutoutButtonSecondaryText}>Retry failed</Text>
            </Pressable>
            <Pressable
              disabled={
                missingCutoutCount === 0 ||
                regenerateCutoutMutation.isPending ||
                regenerateCutoutBatchMutation.isPending
              }
              onPress={() => void regenerateCutoutBatchMutation.mutateAsync(false)}
              style={({ pressed }) => [
                styles.bulkCutoutButton,
                (missingCutoutCount === 0 ||
                  regenerateCutoutMutation.isPending ||
                  regenerateCutoutBatchMutation.isPending) &&
                  styles.bulkCutoutButtonDisabled,
                pressed && styles.bulkCutoutButtonPressed,
              ]}>
              <Text style={styles.bulkCutoutButtonText}>
                {regenerateCutoutMutation.isPending || regenerateCutoutBatchMutation.isPending
                  ? 'Generating...'
                  : 'Generate all'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length > 0 ? (
        <View style={styles.sortBlock}>
          <View style={styles.sortRow}>
            <Text style={styles.sortLabel}>Order items</Text>
            <View style={styles.sortToggle}>
              <Pressable
                accessibilityLabel="Sort by date added, newest first within each category"
                accessibilityState={{ selected: sortMode === 'newest' }}
                onPress={() => setSortMode('newest')}
                style={({ pressed }) => [
                  styles.sortChip,
                  sortMode === 'newest' && styles.sortChipSelected,
                  pressed && styles.sortChipPressed,
                ]}>
                <Text style={[styles.sortChipText, sortMode === 'newest' && styles.sortChipTextSelected]}>
                  Newest
                </Text>
              </Pressable>
              <Pressable
                accessibilityLabel="Sort by item title A to Z within each category"
                accessibilityState={{ selected: sortMode === 'alpha' }}
                onPress={() => setSortMode('alpha')}
                style={({ pressed }) => [
                  styles.sortChip,
                  sortMode === 'alpha' && styles.sortChipSelected,
                  pressed && styles.sortChipPressed,
                ]}>
                <Text style={[styles.sortChipText, sortMode === 'alpha' && styles.sortChipTextSelected]}>
                  Title A–Z
                </Text>
              </Pressable>
            </View>
          </View>
          <Text style={styles.sortHint}>
            Categories stay grouped as usual. This only changes the order of pieces inside each category (by date
            added or by title / file name).
          </Text>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length > 0 ? (
        <ScrollView
          horizontal
          contentContainerStyle={styles.chipScrollContent}
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: categoryFilter === null }}
            onPress={() => setCategoryFilter(null)}
            style={({ pressed }) => [
              styles.filterChip,
              categoryFilter === null && styles.filterChipSelected,
              pressed && styles.filterChipPressed,
            ]}>
            <Text
              style={[styles.filterChipText, categoryFilter === null && styles.filterChipTextSelected]}>
              All
            </Text>
          </Pressable>
          {categoryLabels.map((label) => {
            const selected = categoryFilter === label;
            return (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setCategoryFilter(selected ? null : label)}
                style={({ pressed }) => [
                  styles.filterChip,
                  selected && styles.filterChipSelected,
                  pressed && styles.filterChipPressed,
                ]}>
                <Text style={[styles.filterChipText, selected && styles.filterChipTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {wardrobeQuery.isLoading ? (
        <View style={[styles.stateCard, styles.stateCardCentered]}>
          <ActivityIndicator color="#38BDF8" size="large" />
          <Text style={styles.stateTitle}>Loading wardrobe...</Text>
          <Text style={styles.stateText}>Fetching your latest uploaded pieces from the backend.</Text>
        </View>
      ) : null}

      {wardrobeQuery.isError ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>Could not load wardrobe</Text>
          <Text style={styles.stateText}>{wardrobeQuery.error.message}</Text>
          <Pressable onPress={() => void wardrobeQuery.refetch()} style={styles.retryButton}>
            <Text style={styles.retryButtonText}>Try Again</Text>
          </Pressable>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length === 0 ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>No items yet</Text>
          <Text style={styles.stateText}>
            Add a photo from your camera, gallery, or files. It will show up here grouped by category.
          </Text>
          <Pressable
            onPress={() => router.push('/add-item/' as Href)}
            style={({ pressed }) => [styles.primaryCta, pressed && styles.primaryCtaPressed]}>
            <Text style={styles.primaryCtaText}>Add your first item</Text>
          </Pressable>
        </View>
      ) : null}

      {!wardrobeQuery.isLoading && !wardrobeQuery.isError && allItems.length > 0 && sections.length === 0 ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>No matches</Text>
          <Text style={styles.stateText}>
            {searchQuery.trim()
              ? `Nothing matches your filters (including "${searchQuery.trim()}").`
              : 'Nothing matches the category and search filters you selected.'}
          </Text>
          <Pressable
            onPress={resetFilters}
            style={({ pressed }) => [styles.secondaryClear, pressed && styles.secondaryClearPressed]}>
            <Text style={styles.secondaryClearText}>Reset filters</Text>
          </Pressable>
        </View>
      ) : null}

      {sections.map((section) => (
        <View key={section.title} style={styles.section}>
          {categoryFilter === null || sections.length > 1 ? (
            <Text style={styles.sectionTitle}>
              {section.title}{' '}
              <Text style={styles.sectionCount}>({section.items.length})</Text>
            </Text>
          ) : (
            <Text style={styles.sectionCountStandalone}>
              {section.items.length} {section.items.length === 1 ? 'item' : 'items'}
            </Text>
          )}
          <View style={styles.grid}>
            {section.items.map((item) => {
              const displayTitle = itemDisplayTitle(item);
              const cutoutStatus = item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
              const canGenerateCutout = cutoutStatus !== 'ready';
              const isGenerating = regenerateCutoutMutation.isPending && regenerateCutoutMutation.variables === item.id;

              return (
                <Pressable
                  key={item.id}
                  onPress={() => router.push(`/wardrobe/${item.id}` as Href)}
                  style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
                  <Image source={{ uri: getAssetUrl(item.image_path) }} style={styles.image} />
                  <View style={styles.cardBody}>
                    <Text numberOfLines={1} style={styles.cardTitle}>
                      {displayTitle}
                    </Text>
                    <Text numberOfLines={1} style={styles.cardMeta}>
                      {item.metadata.color ?? 'Color not set'}
                    </Text>
                    <View style={[styles.statusChip, getCutoutStatusStyle(item).container]}>
                      <Text style={[styles.statusChipText, getCutoutStatusStyle(item).text]}>
                        {getCutoutStatusLabel(item)}
                      </Text>
                    </View>
                    {canGenerateCutout ? (
                      <Pressable
                        disabled={isGenerating}
                        onPress={(event) => {
                          event.stopPropagation();
                          void regenerateCutoutMutation.mutateAsync(item.id);
                        }}
                        style={({ pressed }) => [
                          styles.cardCutoutButton,
                          (pressed || isGenerating) && styles.cardCutoutButtonPressed,
                        ]}>
                        <Text style={styles.cardCutoutButtonText}>
                          {isGenerating ? 'Generating...' : 'Generate cutout'}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Text style={styles.cardHint}>View details</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
  },
  content: {
    gap: 24,
    padding: 24,
  },
  header: {
    gap: 12,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 28,
    fontWeight: '800',
  },
  description: {
    color: '#CBD5E1',
    fontSize: 16,
    lineHeight: 24,
  },
  caption: {
    color: '#7DD3FC',
    fontSize: 13,
    fontWeight: '600',
  },
  searchRow: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  searchInput: {
    color: '#F8FAFC',
    flex: 1,
    fontSize: 16,
    minHeight: 44,
    paddingVertical: 8,
  },
  searchClear: {
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  searchClearPressed: {
    opacity: 0.75,
  },
  searchClearText: {
    color: '#7DD3FC',
    fontSize: 15,
    fontWeight: '600',
  },
  sortBlock: {
    gap: 8,
  },
  sortRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
    justifyContent: 'space-between',
  },
  sortHint: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 18,
  },
  cutoutSummaryRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  cutoutSummaryChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cutoutSummaryReady: {
    backgroundColor: '#022C22',
    borderColor: '#10B981',
  },
  cutoutSummaryPending: {
    backgroundColor: '#172554',
    borderColor: '#60A5FA',
  },
  cutoutSummaryFailed: {
    backgroundColor: '#450A0A',
    borderColor: '#EF4444',
  },
  cutoutSummaryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cutoutSummaryTextReady: {
    color: '#6EE7B7',
  },
  cutoutSummaryTextPending: {
    color: '#93C5FD',
  },
  cutoutSummaryTextFailed: {
    color: '#FCA5A5',
  },
  bulkCutoutRow: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bulkCutoutActions: {
    flexDirection: 'row',
    gap: 8,
  },
  bulkCutoutText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
  bulkCutoutButton: {
    alignItems: 'center',
    backgroundColor: '#38BDF8',
    borderRadius: 12,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bulkCutoutButtonDisabled: {
    opacity: 0.6,
  },
  bulkCutoutButtonPressed: {
    opacity: 0.9,
  },
  bulkCutoutButtonText: {
    color: '#082F49',
    fontSize: 12,
    fontWeight: '700',
  },
  bulkCutoutButtonSecondary: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bulkCutoutButtonSecondaryText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  cutoutFilterRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  cutoutFilterChip: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cutoutFilterChipSelected: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  cutoutFilterChipPressed: {
    opacity: 0.9,
  },
  cutoutFilterChipText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
  },
  cutoutFilterChipTextSelected: {
    color: '#082F49',
  },
  sortLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  sortToggle: {
    flexDirection: 'row',
    gap: 8,
  },
  sortChip: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  sortChipSelected: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  sortChipPressed: {
    opacity: 0.9,
  },
  sortChipText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '600',
  },
  sortChipTextSelected: {
    color: '#082F49',
  },
  chipScroll: {
    marginHorizontal: -4,
    maxHeight: 48,
  },
  chipScrollContent: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  filterChip: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  filterChipSelected: {
    backgroundColor: '#334155',
    borderColor: '#64748B',
  },
  filterChipPressed: {
    opacity: 0.92,
  },
  filterChipText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
  },
  filterChipTextSelected: {
    color: '#F8FAFC',
  },
  secondaryClear: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  secondaryClearPressed: {
    opacity: 0.85,
  },
  secondaryClearText: {
    color: '#7DD3FC',
    fontSize: 15,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  stateCard: {
    alignItems: 'flex-start',
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    gap: 12,
    padding: 20,
  },
  stateCardCentered: {
    alignItems: 'center',
  },
  stateTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
  },
  stateText: {
    color: '#94A3B8',
    fontSize: 15,
    lineHeight: 22,
  },
  retryButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#38BDF8',
    borderRadius: 16,
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryButtonText: {
    color: '#082F49',
    fontSize: 14,
    fontWeight: '700',
  },
  primaryCta: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: '#38BDF8',
    borderRadius: 16,
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  primaryCtaPressed: {
    opacity: 0.92,
  },
  primaryCtaText: {
    color: '#082F49',
    fontSize: 16,
    fontWeight: '700',
  },
  section: {
    gap: 14,
  },
  sectionTitle: {
    color: '#E2E8F0',
    fontSize: 20,
    fontWeight: '700',
  },
  filtersSummary: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  filtersSummaryText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    lineHeight: 18,
  },
  filtersSummaryReset: {
    alignItems: 'center',
    backgroundColor: '#111827',
    borderColor: '#334155',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filtersSummaryResetPressed: {
    opacity: 0.85,
  },
  filtersSummaryResetText: {
    color: '#7DD3FC',
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  sectionCount: {
    color: '#64748B',
    fontSize: 18,
    fontWeight: '600',
  },
  sectionCountStandalone: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  card: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    width: '47%',
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  image: {
    aspectRatio: 1,
    backgroundColor: '#0F172A',
    width: '100%',
  },
  cardBody: {
    gap: 6,
    padding: 14,
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  cardMeta: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
  },
  statusChip: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusChipReady: {
    backgroundColor: '#022C22',
    borderColor: '#10B981',
  },
  statusChipPending: {
    backgroundColor: '#172554',
    borderColor: '#60A5FA',
  },
  statusChipFailed: {
    backgroundColor: '#450A0A',
    borderColor: '#EF4444',
  },
  statusChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusChipTextReady: {
    color: '#6EE7B7',
  },
  statusChipTextPending: {
    color: '#93C5FD',
  },
  statusChipTextFailed: {
    color: '#FCA5A5',
  },
  cardCutoutButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  cardCutoutButtonPressed: {
    opacity: 0.85,
  },
  cardCutoutButtonText: {
    color: '#7DD3FC',
    fontSize: 12,
    fontWeight: '700',
  },
  cardHint: {
    color: '#7DD3FC',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
});
