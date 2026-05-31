import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Href, router, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { z } from 'zod';

import { TextField } from '@/components/forms/TextField';
import { uploadWardrobeItem, type UploadWardrobeItemResponse } from '@/lib/api/uploads';
import { patchWardrobeItemFields } from '@/lib/api/wardrobe';
import { CATEGORY_OPTIONS } from '@/lib/constants/categories';

type PreviewParams = {
  uri?: string;
  fileName?: string;
  mimeType?: string;
  source?: string;
};

const sourceLabels: Record<string, string> = {
  camera: 'Captured in app',
  gallery: 'Chosen from gallery',
  files: 'Selected from files',
};

const uploadItemSchema = z.object({
  category: z.string().max(40, 'Category is too long.'),
  color: z.string().max(40, 'Color is too long.'),
  notes: z.string().max(240, 'Notes must be 240 characters or fewer.'),
  title: z.string().max(80, 'Title must be 80 characters or fewer.'),
});

type UploadItemFormValues = z.infer<typeof uploadItemSchema>;

export default function AddItemPreviewScreen() {
  const queryClient = useQueryClient();
  const { fileName, mimeType, source, uri } = useLocalSearchParams<PreviewParams>();
  const {
    control,
    formState: { errors },
    handleSubmit,
    setValue,
    watch,
  } = useForm<UploadItemFormValues>({
    defaultValues: {
      category: '',
      color: '',
      notes: '',
      title: fileName?.split('.').slice(0, -1).join('.') || '',
    },
    resolver: zodResolver(uploadItemSchema),
  });
  const selectedCategory = watch('category');
  const uploadMutation = useMutation({
    mutationFn: uploadWardrobeItem,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['wardrobe-items'] });
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        /* unsupported (e.g. some web builds) */
      }
    },
  });

  const readableSource = source ? sourceLabels[source] ?? source : 'Unknown source';
  const uploadResult = uploadMutation.data;

  const onSubmit = handleSubmit(async (values) => {
    if (!uri || !fileName || !mimeType) {
      return;
    }

    await uploadMutation.mutateAsync({
      ...values,
      fileName,
      mimeType,
      uri,
    });
  });

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
        <View style={styles.previewCard}>
          {uri ? (
            <Image source={{ uri }} style={styles.image} />
          ) : (
            <View style={styles.imageFallback}>
              <Text style={styles.imageFallbackText}>No image selected</Text>
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>
            {uploadResult ? 'Upload Complete' : 'Preview And Details'}
          </Text>
          <Text style={styles.title}>
            {uploadResult ? 'Your item was saved successfully.' : 'Review the image and add metadata.'}
          </Text>
          <Text style={styles.description}>
            {uploadResult
              ? 'The backend stored your image and started cutout generation for virtual try-on.'
              : 'Use a clean background and one garment per photo so the cutout and try-on overlay stay accurate.'}
          </Text>
        </View>

        {!uploadResult ? (
          <View style={styles.guidanceCard}>
            <Text style={styles.guidanceTitle}>Before upload</Text>
            <Text style={styles.guidancePoint}>• Plain background gives cleaner cutout edges.</Text>
            <Text style={styles.guidancePoint}>• Keep the full garment visible in frame.</Text>
            <Text style={styles.guidancePoint}>• Avoid shadows, wrinkles, and clutter.</Text>
          </View>
        ) : null}

        <View style={styles.metadataCard}>
          <View style={styles.metadataRow}>
            <Text style={styles.metadataLabel}>Source</Text>
            <Text style={styles.metadataValue}>{readableSource}</Text>
          </View>
          <View style={styles.metadataRow}>
            <Text style={styles.metadataLabel}>File name</Text>
            <Text numberOfLines={2} style={styles.metadataValue}>
              {fileName ?? 'Unknown file'}
            </Text>
          </View>
          <View style={styles.metadataRow}>
            <Text style={styles.metadataLabel}>Mime type</Text>
            <Text style={styles.metadataValue}>{mimeType ?? 'Unknown type'}</Text>
          </View>
          {uploadResult ? (
            <View style={styles.metadataRow}>
              <Text style={styles.metadataLabel}>Saved path</Text>
              <Text style={styles.metadataValue}>{uploadResult.image_path}</Text>
            </View>
          ) : null}
        </View>

        {uploadResult ? (
          <SuccessState result={uploadResult} />
        ) : (
          <>
            <View style={styles.formSection}>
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
                    returnKeyType="next"
                    value={value}
                  />
                )}
              />

              <View style={styles.categorySection}>
                <Text style={styles.categoryLabel}>Category</Text>
                <Text style={styles.categoryHelper}>
                  Pick the closest category now. Users can refine it later after AI classification.
                </Text>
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
                        <Text style={[styles.categoryChipText, isSelected && styles.categoryChipTextSelected]}>
                          {category}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {errors.category?.message ? (
                  <Text style={styles.errorText}>{errors.category.message}</Text>
                ) : null}
              </View>

              <Controller
                control={control}
                name="color"
                render={({ field: { onBlur, onChange, value } }) => (
                  <TextField
                    autoCapitalize="words"
                    errorMessage={errors.color?.message}
                    helperText="Optional for now, but useful later for filtering and recommendations."
                    label="Color"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="White"
                    returnKeyType="next"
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
                    helperText="Optional notes like fit, occasion, or fabric."
                    label="Notes"
                    multiline
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="Relaxed fit, good for summer evenings."
                    value={value}
                  />
                )}
              />
            </View>

            {uploadMutation.error ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorCardTitle}>Upload failed</Text>
                <Text style={styles.errorCardText}>{uploadMutation.error.message}</Text>
              </View>
            ) : null}
          </>
        )}

        <View style={styles.actions}>
          <Pressable
            onPress={() => (uploadResult ? router.replace('/add-item/' as Href) : router.back())}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
            <Text style={styles.secondaryButtonText}>
              {uploadResult ? 'Add Another Item' : 'Choose Another'}
            </Text>
          </Pressable>
          <Pressable
            disabled={uploadMutation.isPending || !uri}
            onPress={uploadResult ? () => router.replace('/outfits' as Href) : () => void onSubmit()}
            style={({ pressed }) => [
              styles.primaryButton,
              (pressed || uploadMutation.isPending) && styles.pressed,
              (uploadMutation.isPending || !uri) && styles.disabledButton,
            ]}>
            {uploadMutation.isPending ? (
              <ActivityIndicator color="#082F49" />
            ) : (
              <Text style={styles.primaryButtonText}>{uploadResult ? 'Open Virtual Try-On' : 'Upload Item'}</Text>
            )}
          </Pressable>
        </View>

        {uploadResult ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/' as Href)}
            style={({ pressed }) => [styles.homeLink, pressed && styles.pressed]}>
            <Text style={styles.homeLinkText}>Back to home</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SuccessState({ result }: { result: UploadWardrobeItemResponse }) {
  const router = useRouter();
  const hinted = result.suggested_category ?? null;

  return (
    <View style={styles.successCard}>
      <View style={styles.successBanner}>
        <Text style={styles.successBannerText}>Item saved</Text>
      </View>
      <Text style={styles.successText}>{result.message}</Text>
      {hinted ? (
        <View style={styles.hintCard}>
          <Text style={styles.hintTitle}>Category hint</Text>
          <Text style={styles.hintBody}>
            From your title or file name,{' '}
            <Text style={styles.hintEm}>{hinted}</Text> looks like a good fit. Nothing was applied
            automatically — you can set it on the item screen.
          </Text>
          <Pressable
            onPress={() => router.push(`/wardrobe/${result.item.id}` as Href)}
            style={({ pressed }) => [styles.hintLinkWrap, pressed && styles.pressed]}>
            <Text style={styles.hintLink}>Open item to set category</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.successDetails}>
        <Text style={styles.successDetailLine}>Path: {result.image_path}</Text>
        <Text style={styles.successDetailLine}>
          Category: {result.metadata.category ?? 'Not provided'}
        </Text>
        <Text style={styles.successDetailLine}>Color: {result.metadata.color ?? 'Not provided'}</Text>
        <Text style={styles.successDetailLine}>Title: {result.metadata.title ?? 'Not provided'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#020617',
    flex: 1,
  },
  content: {
    gap: 24,
    padding: 24,
  },
  previewCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
  },
  image: {
    aspectRatio: 1,
    width: '100%',
  },
  imageFallback: {
    backgroundColor: '#0F172A',
    alignItems: 'center',
    aspectRatio: 1,
    justifyContent: 'center',
    width: '100%',
  },
  imageFallbackText: {
    color: '#94A3B8',
    fontSize: 16,
    fontWeight: '600',
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    color: '#A5B4FC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 34,
  },
  description: {
    color: '#CBD5E1',
    fontSize: 16,
    lineHeight: 24,
  },
  metadataCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    gap: 16,
    padding: 20,
  },
  guidanceCard: {
    backgroundColor: '#0F172A',
    borderColor: '#334155',
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
    padding: 12,
  },
  guidanceTitle: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  guidancePoint: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 17,
  },
  metadataRow: {
    gap: 6,
  },
  metadataLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  metadataValue: {
    color: '#F8FAFC',
    fontSize: 16,
    lineHeight: 22,
  },
  formSection: {
    gap: 18,
  },
  categorySection: {
    gap: 10,
  },
  categoryLabel: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  categoryHelper: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  categoryChip: {
    backgroundColor: '#111827',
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
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
  },
  errorCard: {
    backgroundColor: '#450A0A',
    borderColor: '#7F1D1D',
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
    padding: 16,
  },
  errorCardTitle: {
    color: '#FECACA',
    fontSize: 16,
    fontWeight: '700',
  },
  errorCardText: {
    color: '#FEE2E2',
    fontSize: 14,
    lineHeight: 20,
  },
  successCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 24,
    borderWidth: 1,
    gap: 14,
    padding: 20,
  },
  successBanner: {
    alignSelf: 'stretch',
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
  hintCard: {
    alignSelf: 'stretch',
    backgroundColor: '#1E1B4B',
    borderColor: '#6366F1',
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  hintTitle: {
    color: '#C7D2FE',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  hintBody: {
    color: '#E0E7FF',
    fontSize: 14,
    lineHeight: 20,
  },
  hintEm: {
    color: '#A5B4FC',
    fontWeight: '700',
  },
  hintLinkWrap: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 4,
  },
  hintLink: {
    color: '#A5B4FC',
    fontSize: 15,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  hintError: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
  },
  applyHintButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: '#38BDF8',
    borderRadius: 14,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  applyHintButtonDisabled: {
    opacity: 0.75,
  },
  applyHintButtonText: {
    color: '#082F49',
    fontSize: 15,
    fontWeight: '700',
  },
  appliedHintBanner: {
    alignSelf: 'stretch',
    backgroundColor: '#042F2E',
    borderColor: '#0D9488',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  appliedHintText: {
    color: '#5EEAD4',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  successText: {
    color: '#94A3B8',
    fontSize: 15,
    lineHeight: 22,
  },
  successDetails: {
    gap: 4,
  },
  successDetailLine: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  homeLink: {
    alignItems: 'center',
    alignSelf: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  homeLinkText: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#38BDF8',
    borderRadius: 18,
    flex: 1,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: '#082F49',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#111827',
    borderColor: '#334155',
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 16,
  },
  secondaryButtonText: {
    color: '#E2E8F0',
    fontSize: 16,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.9,
  },
  disabledButton: {
    opacity: 0.6,
  },
});
