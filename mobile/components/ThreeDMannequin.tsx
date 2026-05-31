import React, { Suspense } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Canvas } from '@react-three/fiber/native';
import { useTexture, OrbitControls, Environment, Billboard } from '@react-three/drei/native';
import { getAssetUrl } from '@/lib/utils/getApiBaseUrl';
import type { RankedOutfitItem } from '@/lib/api/wardrobe';

function ProceduralBody({ frame, fit }: { frame: string; fit: string }) {
  // Simple procedural geometry that works across devices, avoiding external GLB download failures
  const widthScale = fit === 'plus' ? 1.3 : 1.0;
  
  return (
    <group position={[0, -1, 0]}>
      {/* Torso */}
      <mesh position={[0, 1.2, 0]} scale={[widthScale, 1, 1]}>
        <capsuleGeometry args={[0.35, 0.8, 16, 16]} />
        <meshStandardMaterial color="#e5e7eb" roughness={0.7} />
      </mesh>
      
      {/* Head */}
      <mesh position={[0, 2.3, 0]}>
        <sphereGeometry args={[0.22, 32, 32]} />
        <meshStandardMaterial color="#e5e7eb" roughness={0.7} />
      </mesh>
      
      {/* Left arm */}
      <mesh position={[-0.55 * widthScale, 1.4, 0]} rotation={[0, 0, 0.2]}>
        <capsuleGeometry args={[0.1, 0.6, 16, 16]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
      
      {/* Right arm */}
      <mesh position={[0.55 * widthScale, 1.4, 0]} rotation={[0, 0, -0.2]}>
        <capsuleGeometry args={[0.1, 0.6, 16, 16]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
      
      {/* Legs */}
      <mesh position={[-0.18 * widthScale, 0.3, 0]}>
        <cylinderGeometry args={[0.12, 0.1, 1, 16]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
      <mesh position={[0.18 * widthScale, 0.3, 0]}>
        <cylinderGeometry args={[0.12, 0.1, 1, 16]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
    </group>
  );
}

function GarmentLayer({ url, position, scale, zIndex }: { url: string; position: [number, number, number]; scale: [number, number, number]; zIndex: number }) {
  const texture = useTexture(getAssetUrl(url));
  // Use Billboard to achieve a brilliant 2.5D illusion where clothes always lock properly towards the viewer
  return (
    <Billboard position={[position[0], position[1], 0.35 + zIndex * 0.01]} follow={true}>
      <mesh scale={scale}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={texture} transparent={true} depthWrite={false} />
      </mesh>
    </Billboard>
  );
}

type Props = {
  activeFit: RankedOutfitItem;
  mannequinFrame: 'women' | 'men';
  mannequinFit: 'regular' | 'plus';
};

export default function ThreeDMannequin({ activeFit, mannequinFrame, mannequinFit }: Props) {
  const widthMultiplier = mannequinFit === 'plus' ? 1.25 : 1.0;
  
  return (
    <View style={styles.container}>
      <Canvas camera={{ position: [0, 1, 4], fov: 50 }}>
        <OrbitControls enablePan={false} maxPolarAngle={Math.PI / 1.8} minPolarAngle={Math.PI / 3} />
        <ambientLight intensity={0.6} />
        <directionalLight position={[2, 5, 2]} intensity={1.5} />
        <Environment preset="city" />

        <Suspense fallback={null}>
          <ProceduralBody frame={mannequinFrame} fit={mannequinFit} />

          {/* If there's a dress, render it over torso/legs */}
          {activeFit.outfit_type === 'dress' && activeFit.main?.overlay_image_path ? (
            <GarmentLayer 
              url={activeFit.main.overlay_image_path} 
              position={[0, -0.2, 0]} 
              scale={[0.8 * widthMultiplier, 1.5, 1]} 
              zIndex={2} 
            />
          ) : null}

          {/* If there's a top */}
          {activeFit.outfit_type !== 'dress' && activeFit.main?.overlay_image_path ? (
            <GarmentLayer 
              url={activeFit.main.overlay_image_path} 
              position={[0, 0.2, 0]} 
              scale={[0.85 * widthMultiplier, 0.9, 1]} 
              zIndex={2} 
            />
          ) : null}

          {/* Bottom */}
          {activeFit.bottom?.overlay_image_path ? (
            <GarmentLayer 
              url={activeFit.bottom.overlay_image_path} 
              position={[0, -0.7, 0]} 
              scale={[0.7 * widthMultiplier, 1.1, 1]} 
              zIndex={1} 
            />
          ) : null}

          {/* Shoes */}
          {activeFit.shoes?.overlay_image_path ? (
            <GarmentLayer 
              url={activeFit.shoes.overlay_image_path} 
              position={[0, -1.3, 0]} 
              scale={[0.4 * widthMultiplier, 0.3, 1]} 
              zIndex={3} 
            />
          ) : null}

          {/* Accessory */}
          {activeFit.accessory?.overlay_image_path ? (
            <GarmentLayer 
              url={activeFit.accessory.overlay_image_path} 
              position={[0.35, 0.6, 0]} 
              scale={[0.3, 0.3, 1]} 
              zIndex={4} 
            />
          ) : null}
        </Suspense>
      </Canvas>
      <View style={styles.badge} pointerEvents="none">
        <ActivityIndicator size="small" color="#fff" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 480,
    width: '100%',
    backgroundColor: '#f1f5f9',
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
    marginTop: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  badge: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 20,
    padding: 8,
  }
});
