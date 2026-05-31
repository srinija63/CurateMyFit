import { apiRequest } from '@/lib/api/client';
import { Platform } from 'react-native';

export type UploadWardrobeItemInput = {
  category: string;
  color: string;
  fileName: string;
  mimeType: string;
  notes: string;
  title: string;
  uri: string;
};

export type UploadWardrobeItemResponse = {
  image_path: string;
  overlay_image_path?: string | null;
  cutout_status?: 'pending' | 'ready' | 'failed';
  /** Set when no category was sent; keyword guess from title / filename / notes (not auto-applied). */
  suggested_category?: string | null;
  item: {
    created_at: string;
    id: string;
    image_path: string;
    overlay_image_path?: string | null;
    cutout_status?: 'pending' | 'ready' | 'failed';
    metadata: {
      category: string | null;
      color: string | null;
      notes: string | null;
      title: string | null;
    };
    original_file_name: string | null;
  };
  message: string;
  metadata: {
    category: string | null;
    color: string | null;
    notes: string | null;
    title: string | null;
  };
  success: boolean;
};

export async function uploadWardrobeItem(input: UploadWardrobeItemInput) {
  const formData = new FormData();

  if (Platform.OS === 'web') {
    const fileResponse = await fetch(input.uri);
    const blob = await fileResponse.blob();
    formData.append('file', blob, input.fileName);
  } else {
    formData.append('file', {
      uri: input.uri,
      name: input.fileName,
      type: input.mimeType,
    } as any);
  }

  if (input.title.trim()) {
    formData.append('title', input.title.trim());
  }

  if (input.category.trim()) {
    formData.append('category', input.category.trim());
  }

  if (input.color.trim()) {
    formData.append('color', input.color.trim());
  }

  if (input.notes.trim()) {
    formData.append('notes', input.notes.trim());
  }

  return apiRequest<UploadWardrobeItemResponse>('/wardrobe-items', {
    body: formData,
    method: 'POST',
  });
}
