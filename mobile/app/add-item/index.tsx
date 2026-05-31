import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SourceOptionCard } from '@/components/upload/SourceOptionCard';

type ItemSource = 'camera' | 'gallery' | 'files';

type PreviewParams = {
  uri: string;
  fileName: string;
  mimeType: string;
  source: ItemSource;
};

function openPreview(params: PreviewParams) {
  router.push({
    pathname: '/add-item/preview',
    params,
  });
}

async function handleCamera() {
  const permission = await ImagePicker.requestCameraPermissionsAsync();

  if (!permission.granted) {
    Alert.alert('Camera permission needed', 'Allow camera access to take wardrobe photos.');
    return;
  }

  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: true,
    mediaTypes: ['images'],
    quality: 0.9,
  });

  if (result.canceled) {
    return;
  }

  const asset = result.assets[0];
  openPreview({
    uri: asset.uri,
    fileName: asset.fileName ?? `camera-${Date.now()}.jpg`,
    mimeType: asset.mimeType ?? 'image/jpeg',
    source: 'camera',
  });
}

async function handleGallery() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    Alert.alert('Gallery permission needed', 'Allow photo library access to choose wardrobe images.');
    return;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    allowsEditing: true,
    mediaTypes: ['images'],
    quality: 0.9,
  });

  if (result.canceled) {
    return;
  }

  const asset = result.assets[0];
  openPreview({
    uri: asset.uri,
    fileName: asset.fileName ?? `gallery-${Date.now()}.jpg`,
    mimeType: asset.mimeType ?? 'image/jpeg',
    source: 'gallery',
  });
}

async function handleFiles() {
  const result = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: false,
    type: 'image/*',
  });

  if (result.canceled) {
    return;
  }

  const asset = result.assets[0];
  openPreview({
    uri: asset.uri,
    fileName: asset.name,
    mimeType: asset.mimeType ?? 'image/*',
    source: 'files',
  });
}

export default function AddItemScreen() {
  return (
    <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>Item Intake</Text>
        <Text style={styles.title}>Add garment photos for virtual try-on.</Text>
        <Text style={styles.description}>
          Clear, flat-background images produce cleaner cutouts and better mannequin previews.
          Capture one clothing item per photo before continuing.
        </Text>
      </View>

      <View style={styles.guidanceCard}>
        <Text style={styles.guidanceTitle}>Photo guide for best try-on</Text>
        <Text style={styles.guidancePoint}>• Use a plain wall, floor, or bed as background.</Text>
        <Text style={styles.guidancePoint}>• Keep only one item in the frame.</Text>
        <Text style={styles.guidancePoint}>• Avoid hands/body overlap with the garment.</Text>
        <Text style={styles.guidancePoint}>• Use bright light and avoid motion blur.</Text>
      </View>

      <View style={styles.options}>
        <SourceOptionCard
          description="Open the camera and capture a new item photo inside the app."
          icon="camera"
          onPress={() => void handleCamera()}
          title="Take Photo"
        />
        <SourceOptionCard
          description="Pick an existing clothing image from the device photo library."
          icon="image"
          onPress={() => void handleGallery()}
          title="Choose from Gallery"
        />
        <SourceOptionCard
          description="Upload an image from the device file manager for less common storage flows."
          icon="folder-open"
          onPress={() => void handleFiles()}
          title="Upload from Files"
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#020617',
    flex: 1,
  },
  content: {
    gap: 28,
    padding: 24,
  },
  hero: {
    gap: 14,
    marginTop: 8,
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
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 38,
  },
  description: {
    color: '#CBD5E1',
    fontSize: 16,
    lineHeight: 24,
  },
  options: {
    gap: 16,
  },
  guidanceCard: {
    backgroundColor: '#111827',
    borderColor: '#1F2937',
    borderRadius: 18,
    borderWidth: 1,
    gap: 8,
    padding: 14,
  },
  guidanceTitle: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '800',
  },
  guidancePoint: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
  },
});
