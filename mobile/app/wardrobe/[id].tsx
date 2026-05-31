import { useFocusEffect } from '@react-navigation/native';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { z } from 'zod';

import { TextField } from '@/components/forms/TextField';
import {
  deleteWardrobeItem,
  fetchWardrobeItem,
  regenerateWardrobeItemCutout,
  updateWardrobeItem,
} from '@/lib/api/wardrobe';
import { CATEGORY_OPTIONS } from '@/lib/constants/categories';
import { getAssetUrl } from '@/lib/utils/getApiBaseUrl';

const editItemSchema = z.object({
  category: z.string().max(40, 'Category is too long.'),
  color: z.string().max(40, 'Color is too long.'),
  notes: z.string().max(240, 'Notes must be 240 characters or fewer.'),
  title: z.string().max(80, 'Title must be 80 characters or fewer.'),
});

type EditItemFormValues = z.infer<typeof editItemSchema>;

function getCutoutStatus(item: { cutout_status?: 'pending' | 'ready' | 'failed'; overlay_image_path?: string | null }) {
  return item.cutout_status ?? (item.overlay_image_path ? 'ready' : 'failed');
}

export default function WardrobeItemDetailScreen() {
  const queryClient = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const itemId = typeof id === 'string' ? id : id?.[0] ?? '';
  const [saveFlashId, setSaveFlashId] = useState(0);

  const itemQuery = useQuery({
    enabled: Boolean(itemId),
    queryFn: () => fetchWardrobeItem(itemId),
    queryKey: ['wardrobe-item', itemId],
  });

  useFocusEffect(
    useCallback(() => {
      if (!itemId) {
        return;
      }
      void itemQuery.refetch();
    }, [itemId, itemQuery.refetch]),
  );

  const {
    control,
    formState: { errors },
    handleSubmit,
    reset,
    setValue,
    watch,
  } = useForm<EditItemFormValues>({
    defaultValues: {
      category: '',
      color: '',
      notes: '',
      title: '',
    },
    resolver: zodResolver(editItemSchema),
  });

  const selectedCategory = watch('category');

  const updateMutation = useMutation({
    mutationFn: (values: EditItemFormValues) => updateWardrobeItem(itemId, values),
    onSuccess: (data) => {
      queryClient.setQueryData(['wardrobe-item', itemId], data);
      void queryClient.invalidateQueries({ queryKey: ['wardrobe-items'] });
      setSaveFlashId((n) => n + 1);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteWardrobeItem(itemId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['wardrobe-item', itemId] });
      void queryClient.invalidateQueries({ queryKey: ['wardrobe-items'] });
      router.back();
    },
  });

  const regenerateCutoutMutation = useMutation({
    mutationFn: () => regenerateWardrobeItemCutout(itemId),
    onSuccess: (data) => {
      queryClient.setQueryData(['wardrobe-item', itemId], data);
      void queryClient.invalidateQueries({ queryKey: ['wardrobe-items'] });
    },
  });

  const onConfirmDelete = () => {
    Alert.alert(
      'Remove this item?',
      'This deletes the photo and details from your wardrobe. You cannot undo this.',
      [
        { style: 'cancel', text: 'Cancel' },
        {
          style: 'destructive',
          text: 'Delete',
          onPress: () => void deleteMutation.mutateAsync(),
        },
      ],
    );
  };

  useEffect(() => {
    if (!itemQuery.data) {
      return;
    }

    reset({
      category: itemQuery.data.metadata.category ?? '',
      color: itemQuery.data.metadata.color ?? '',
      notes: itemQuery.data.metadata.notes ?? '',
      title: itemQuery.data.metadata.title ?? '',
    });
  }, [itemQuery.data, reset]);

  useEffect(() => {
    if (saveFlashId === 0) {
      return;
    }

    const timeoutId = setTimeout(() => setSaveFlashId(0), 2800);
    return () => clearTimeout(timeoutId);
  }, [saveFlashId]);

  const displayTitle =
    itemQuery.data?.metadata.title ?? itemQuery.data?.original_file_name ?? 'Wardrobe item';

  const onSave = handleSubmit(async (values) => {
    await updateMutation.mutateAsync(values);
  });

  if (!itemId) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>Missing item id.</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: itemQuery.data ? displayTitle.slice(0, 32) : 'Item' }} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              onRefresh={() => void itemQuery.refetch()}
              refreshing={itemQuery.isRefetching && !itemQuery.isLoading}
              tintColor="#38BDF8"
            />
          }
          style={styles.screen}>
          {itemQuery.isLoading ? (
            <Text style={styles.stateText}>Loading item...</Text>
          ) : null}

          {itemQuery.isError ? (
            <View style={styles.stateCard}>
              <Text style={styles.stateTitle}>Could not load item</Text>
              <Text style={styles.stateText}>{itemQuery.error.message}</Text>
            </View>
          ) : null}

          {itemQuery.data ? (
            <>
              <View style={styles.imageCard}>
                <Image source={{ uri: getAssetUrl(itemQuery.data.image_path) }} style={styles.image} />
              </View>

              <View
                style={[
                  styles.cutoutBanner,
                  getCutoutStatus(itemQuery.data) === 'ready'
                    ? styles.cutoutBannerReady
                    : getCutoutStatus(itemQuery.data) === 'pending'
                      ? styles.cutoutBannerPending
                      : styles.cutoutBannerFailed,
                ]}>
                <Text
                  style={[
                    styles.cutoutBannerText,
                    getCutoutStatus(itemQuery.data) === 'ready'
                      ? styles.cutoutBannerTextReady
                      : getCutoutStatus(itemQuery.data) === 'pending'
                        ? styles.cutoutBannerTextPending
                        : styles.cutoutBannerTextFailed,
                  ]}>
                  {getCutoutStatus(itemQuery.data) === 'ready'
                    ? 'Cutout ready for mannequin preview'
                    : getCutoutStatus(itemQuery.data) === 'pending'
                      ? 'Cutout is generating in background'
                      : 'Cutout failed. Open Outfits and tap Generate missing cutouts.'}
                </Text>
              </View>
              {getCutoutStatus(itemQuery.data) !== 'ready' ? (
                <Pressable
                  disabled={regenerateCutoutMutation.isPending}
                  onPress={() => void regenerateCutoutMutation.mutateAsync()}
                  style={({ pressed }) => [
                    styles.regenerateButton,
                    (pressed || regenerateCutoutMutation.isPending) && styles.pressed,
                    regenerateCutoutMutation.isPending && styles.regenerateButtonDisabled,
                  ]}>
                  {regenerateCutoutMutation.isPending ? (
                    <ActivityIndicator color="#082F49" />
                  ) : (
                    <Text style={styles.regenerateButtonText}>
                      {getCutoutStatus(itemQuery.data) === 'pending'
                        ? 'Retry cutout now'
                        : 'Generate cutout'}
                    </Text>
                  )}
                </Pressable>
              ) : null}

              <View style={styles.formCard}>
                <Text style={styles.formSectionLabel}>Edit details</Text>

                <Controller
                  control={control}
                  name="title"
                  render={({ field: { onBlur, onChange, value } }) => (
                    <TextField
                      autoCapitalize="words"
                      errorMessage={errors.title?.message}
                      label="Title"
                      onBlur={onBlur}
                      onChangeText={onChange}
                      placeholder="White linen shirt"
                      value={value}
                    />
                  )}
                />

                <View style={styles.categorySection}>
                  <Text style={styles.categoryLabel}>Category</Text>
                  <View style={styles.categoryGrid}>
                    {CATEGORY_OPTIONS.map((category) => {
                      const isSelected = selectedCategory === category;

                      return (
                        <Pressable
                          key={category}
                          onPress={() => setValue('category', isSelected ? '' : category, { shouldValidate: true })}
                          style={({ pressed }) => [
                            styles.categoryChip,
                            isSelected && styles.categoryChipSelected,
                            pressed && styles.pressed,
                          ]}>
                          <Text
                            style={[styles.categoryChipText, isSelected && styles.categoryChipTextSelected]}>
                            {category}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {errors.category?.message ? (
                    <Text style={styles.fieldError}>{errors.category.message}</Text>
                  ) : null}
                </View>

                <Controller
                  control={control}
                  name="color"
                  render={({ field: { onBlur, onChange, value } }) => (
                    <TextField
                      autoCapitalize="words"
                      errorMessage={errors.color?.message}
                      label="Color"
                      onBlur={onBlur}
                      onChangeText={onChange}
                      placeholder="White"
                      value={value}
                    />
                  )}
                />

                <Controller
                  control={control}
                  name="notes"
                  render={({ field: { onBlur, onChange, value } }) => (
                    <TextField
                      errorMessage={errors.notes?.message}
                      label="Notes"
                      multiline
                      onBlur={onBlur}
                      onChangeText={onChange}
                      placeholder="Fit, occasion, fabric..."
                      value={value}
                    />
                  )}
                />

                {updateMutation.error ? (
                  <View style={styles.errorBanner}>
                    <Text style={styles.errorBannerText}>{updateMutation.error.message}</Text>
                  </View>
                ) : null}

                {saveFlashId > 0 ? (
                  <View style={styles.successBanner}>
                    <Text style={styles.successBannerText}>Changes saved</Text>
                  </View>
                ) : null}

                <Pressable
                  disabled={updateMutation.isPending}
                  onPress={() => void onSave()}
                  style={({ pressed }) => [
                    styles.saveButton,
                    (pressed || updateMutation.isPending) && styles.pressed,
                    updateMutation.isPending && styles.saveButtonDisabled,
                  ]}>
                  {updateMutation.isPending ? (
                    <ActivityIndicator color="#082F49" />
                  ) : (
                    <Text style={styles.saveButtonText}>Save changes</Text>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => router.back()}
                  style={({ pressed }) => [styles.backToListButton, pressed && styles.pressed]}>
                  <Text style={styles.backToListButtonText}>Back to wardrobe</Text>
                </Pressable>
              </View>

              <View style={styles.readOnlyCard}>
                <Text style={styles.readOnlyTitle}>File info</Text>
                <ReadOnlyRow label="Saved file" value={itemQuery.data.image_path} />
                <ReadOnlyRow label="Original file" value={itemQuery.data.original_file_name ?? '—'} />
                <ReadOnlyRow label="Added" value={new Date(itemQuery.data.created_at).toLocaleString()} />
              </View>

              <Pressable
                disabled={deleteMutation.isPending || updateMutation.isPending}
                onPress={onConfirmDelete}
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.pressed,
                  (deleteMutation.isPending || updateMutation.isPending) && styles.deleteButtonDisabled,
                ]}>
                {deleteMutation.isPending ? (
                  <ActivityIndicator color="#FCA5A5" />
                ) : (
                  <Text style={styles.deleteButtonText}>Remove from wardrobe</Text>
                )}
              </Pressable>

              {deleteMutation.error ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{deleteMutation.error.message}</Text>
                </View>
              ) : null}
              {regenerateCutoutMutation.error ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{regenerateCutoutMutation.error.message}</Text>
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

function ReadOnlyRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.readOnlyRow}>
      <Text style={styles.readOnlyLabel}>{label}</Text>
      <Text selectable style={styles.readOnlyValue}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#020617',
    flex: 1,
  },
  content: {
    gap: 20,
    padding: 24,
    paddingBottom: 40,
  },
  centered: {
    alignItems: 'center',
    backgroundColor: '#020617',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 16,
  },
  stateText: {
    color: '#94A3B8',
    fontSize: 15,
  },
  stateCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    gap: 8,
    padding: 20,
  },
  stateTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
  },
  imageCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
  },
  image: {
    aspectRatio: 1,
    backgroundColor: '#0F172A',
    width: '100%',
  },
  cutoutBanner: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  cutoutBannerReady: {
    backgroundColor: '#042F2E',
    borderColor: '#0D9488',
  },
  cutoutBannerPending: {
    backgroundColor: '#172554',
    borderColor: '#3B82F6',
  },
  cutoutBannerFailed: {
    backgroundColor: '#450A0A',
    borderColor: '#991B1B',
  },
  cutoutBannerText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  cutoutBannerTextReady: {
    color: '#5EEAD4',
  },
  cutoutBannerTextPending: {
    color: '#BFDBFE',
  },
  cutoutBannerTextFailed: {
    color: '#FCA5A5',
  },
  regenerateButton: {
    alignItems: 'center',
    backgroundColor: '#38BDF8',
    borderRadius: 18,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  regenerateButtonDisabled: {
    opacity: 0.7,
  },
  regenerateButtonText: {
    color: '#082F49',
    fontSize: 15,
    fontWeight: '700',
  },
  formCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    gap: 18,
    padding: 20,
  },
  formSectionLabel: {
    color: '#A5B4FC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  categorySection: {
    gap: 10,
  },
  categoryLabel: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  categoryChip: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  categoryChipSelected: {
    backgroundColor: '#38BDF8',
    borderColor: '#38BDF8',
  },
  categoryChipText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
  },
  categoryChipTextSelected: {
    color: '#082F49',
  },
  fieldError: {
    color: '#FCA5A5',
    fontSize: 13,
  },
  errorBanner: {
    backgroundColor: '#450A0A',
    borderColor: '#7F1D1D',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  errorBannerText: {
    color: '#FEE2E2',
    fontSize: 14,
    lineHeight: 20,
  },
  successBanner: {
    backgroundColor: '#042F2E',
    borderColor: '#0D9488',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  successBannerText: {
    color: '#5EEAD4',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: '#38BDF8',
    borderRadius: 18,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 16,
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonText: {
    color: '#082F49',
    fontSize: 16,
    fontWeight: '700',
  },
  backToListButton: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  backToListButtonText: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.92,
  },
  readOnlyCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    gap: 14,
    padding: 20,
  },
  readOnlyTitle: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  readOnlyRow: {
    gap: 4,
  },
  readOnlyLabel: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  readOnlyValue: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
  },
  deleteButton: {
    alignItems: 'center',
    backgroundColor: '#450A0A',
    borderColor: '#991B1B',
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  deleteButtonDisabled: {
    opacity: 0.65,
  },
  deleteButtonText: {
    color: '#FCA5A5',
    fontSize: 15,
    fontWeight: '700',
  },
});
