import React from 'react';
import { View, StyleSheet, ImageBackground, Image, Text } from 'react-native';
import { getAssetUrl } from '@/lib/utils/getApiBaseUrl';
import type { RankedOutfitItem } from '@/lib/api/wardrobe';

type MannequinFit = 'regular' | 'plus';
type MannequinFrame = 'women' | 'men';

type Props = {
  activeFit: RankedOutfitItem;
  mannequinFrame: MannequinFrame;
  mannequinFit: MannequinFit;
};

// Precise mathematical layout for 2D positioning mapping exactly to the base silhouettes.
// We use percentages so it scales elegantly across all screen sizes.
const LAYOUT_MAP = {
  top: { top: '24%', left: '20%', width: '60%', height: '35%' },
  dress: { top: '22%', left: '16%', width: '68%', height: '62%' },
  bottom: { top: '50%', left: '20%', width: '60%', height: '42%' },
  shoes: { top: '88%', left: '22%', width: '56%', height: '12%' },
  accessory: { top: '15%', left: '35%', width: '30%', height: '18%' },
};

export default function AestyPreview({ activeFit, mannequinFrame, mannequinFit }: Props) {
  // Select the premium 2D silhouette basemap based on the user's fit choices.
  const getBaseImage = () => {
    if (mannequinFrame === 'women' && mannequinFit === 'regular') return require('../assets/images/women-regular.png');
    if (mannequinFrame === 'women' && mannequinFit === 'plus') return require('../assets/images/women-plus.png');
    if (mannequinFrame === 'men' && mannequinFit === 'regular') return require('../assets/images/men-regular.png');
    return require('../assets/images/men-plus.png');
  };

  const renderLayer = (url: string | undefined | null, slot: keyof typeof LAYOUT_MAP, zIndex: number) => {
    if (!url) return null;
    const layout = LAYOUT_MAP[slot];
    
    return (
      <Image
        key={`${slot}-${url}`}
        source={{ uri: getAssetUrl(url) }}
        style={[
          styles.garmentLayer,
          {
            top: layout.top,
            left: layout.left,
            width: layout.width,
            height: layout.height,
            zIndex,
          },
        ]}
        resizeMode="contain"
      />
    );
  };

  return (
    <View style={styles.container}>
      {/* High fidelity 2D Silhoutte Background */}
      <ImageBackground 
        source={getBaseImage()} 
        style={styles.baseMannequin}
        imageStyle={styles.baseMannequinImage}
        resizeMode="contain"
      >
        {/* Layer 1: Bottoms */}
        {renderLayer(activeFit.bottom?.overlay_image_path, 'bottom', 10)}
        
        {/* Layer 2: Main Body (Tops or Dresses stack ON TOP of pants waistband usually) */}
        {activeFit.outfit_type === 'dress' 
          ? renderLayer(activeFit.main?.overlay_image_path, 'dress', 20)
          : renderLayer(activeFit.main?.overlay_image_path, 'top', 20)}

        {/* Layer 3: Accessories */}
        {renderLayer(activeFit.accessory?.overlay_image_path, 'accessory', 30)}
        
        {/* Layer 4: Shoes */}
        {renderLayer(activeFit.shoes?.overlay_image_path, 'shoes', 40)}
      </ImageBackground>

      {/* Modern UI glass badge instead of a spinning activity indicator */}
      <View style={styles.badge} pointerEvents="none">
        <View style={styles.glassIndicator}>
            <View style={styles.pulsingDot} />
            <Text style={styles.indicatorText}>Aesty Vision AI</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 520,
    width: '100%',
    backgroundColor: '#0F1115', // Sleek dark mode background matching Aesty
    borderRadius: 32,
    overflow: 'hidden',
    position: 'relative',
    marginTop: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.4,
    shadowRadius: 30,
    elevation: 10,
  },
  baseMannequin: {
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  baseMannequinImage: {
    opacity: 0.8, // Slightly fade the mannequin so clothes pop
    transform: [{ scale: 0.95 }] // Minor padding
  },
  garmentLayer: {
    position: 'absolute',
    // Smooth opacity fade-in
  },
  badge: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
  },
  glassIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  pulsingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#38bdf8',
  },
  indicatorText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  }
});
