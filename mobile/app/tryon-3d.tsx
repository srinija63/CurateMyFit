import { Canvas } from '@react-three/fiber/native';
import { Href, router, useLocalSearchParams } from 'expo-router';
import { useTexture } from '@react-three/drei/native';
import { Suspense, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as THREE from 'three';
import { getAssetUrl } from '@/lib/utils/getApiBaseUrl';

type GarmentUrls = {
  mainPath: string | null;
  bottomPath: string | null;
  shoesPath: string | null;
  accessoryPath: string | null;
  isDress: boolean;
};

const SKIN = '#E8D3C4';
const SKIN_ROUGH = 0.72;

function WearMaterial({ texture }: { texture: THREE.Texture }) {
  return (
    <meshStandardMaterial
      map={texture}
      transparent
      alphaTest={0.18}
      roughness={0.95}
      metalness={0.02}
      side={THREE.DoubleSide}
      depthWrite
      polygonOffset
      polygonOffsetFactor={-1}
      polygonOffsetUnits={-1}
    />
  );
}

function ConformWear({
  path,
  position,
  radius,
  length,
}: {
  path: string;
  position: [number, number, number];
  radius: number;
  length: number;
}) {
  const texture = useTexture(getAssetUrl(path));
  return (
    <mesh position={position}>
      <capsuleGeometry args={[radius, length, 10, 24]} />
      <WearMaterial texture={texture} />
    </mesh>
  );
}

function HumanMannequin() {
  return (
    <group position={[0, -1.05, 0]}>
      <mesh position={[0, 2.08, 0]}>
        <sphereGeometry args={[0.19, 24, 24]} />
        <meshStandardMaterial color={SKIN} roughness={SKIN_ROUGH} />
      </mesh>

      <mesh position={[0, 1.78, 0]}>
        <capsuleGeometry args={[0.07, 0.12, 6, 12]} />
        <meshStandardMaterial color={SKIN} roughness={SKIN_ROUGH} />
      </mesh>

      {/* Torso base (visible at neck/sleeves when clothed) */}
      <mesh position={[0, 1.34, 0]}>
        <capsuleGeometry args={[0.245, 0.86, 10, 20]} />
        <meshStandardMaterial color={SKIN} roughness={SKIN_ROUGH} />
      </mesh>

      <mesh position={[-0.5, 1.36, 0]} rotation={[0, 0, 0.22]}>
        <capsuleGeometry args={[0.085, 0.62, 8, 14]} />
        <meshStandardMaterial color={SKIN} roughness={SKIN_ROUGH} />
      </mesh>
      <mesh position={[0.5, 1.36, 0]} rotation={[0, 0, -0.22]}>
        <capsuleGeometry args={[0.085, 0.62, 8, 14]} />
        <meshStandardMaterial color={SKIN} roughness={SKIN_ROUGH} />
      </mesh>

      <mesh position={[-0.17, 0.52, 0]}>
        <capsuleGeometry args={[0.105, 0.74, 8, 14]} />
        <meshStandardMaterial color={SKIN} roughness={SKIN_ROUGH} />
      </mesh>
      <mesh position={[0.17, 0.52, 0]}>
        <capsuleGeometry args={[0.105, 0.74, 8, 14]} />
        <meshStandardMaterial color={SKIN} roughness={SKIN_ROUGH} />
      </mesh>

      <mesh position={[-0.17, 0.02, 0.05]}>
        <boxGeometry args={[0.11, 0.08, 0.24]} />
        <meshStandardMaterial color="#4B5563" roughness={0.8} />
      </mesh>
      <mesh position={[0.17, 0.02, 0.05]}>
        <boxGeometry args={[0.11, 0.08, 0.24]} />
        <meshStandardMaterial color="#4B5563" roughness={0.8} />
      </mesh>
    </group>
  );
}

function WornGarments({ garments }: { garments: GarmentUrls }) {
  const { mainPath, bottomPath, shoesPath, accessoryPath, isDress } = garments;

  return (
    <group position={[0, -1.05, 0]}>
      {mainPath && isDress ? (
        <ConformWear path={mainPath} position={[0, 1.18, 0]} radius={0.285} length={1.42} />
      ) : null}

      {mainPath && !isDress ? (
        <ConformWear path={mainPath} position={[0, 1.38, 0]} radius={0.285} length={0.9} />
      ) : null}

      {bottomPath && !isDress ? (
        <>
          <ConformWear path={bottomPath} position={[-0.17, 0.52, 0]} radius={0.122} length={0.76} />
          <ConformWear path={bottomPath} position={[0.17, 0.52, 0]} radius={0.122} length={0.76} />
        </>
      ) : null}

      {shoesPath ? (
        <>
          <ConformWear path={shoesPath} position={[-0.17, 0.03, 0.05]} radius={0.1} length={0.14} />
          <ConformWear path={shoesPath} position={[0.17, 0.03, 0.05]} radius={0.1} length={0.14} />
        </>
      ) : null}

      {accessoryPath ? <AccessoryWear path={accessoryPath} /> : null}
    </group>
  );
}

function AccessoryWear({ path }: { path: string }) {
  const texture = useTexture(getAssetUrl(path));
  return (
    <mesh position={[0.34, 1.72, 0.12]}>
      <sphereGeometry args={[0.11, 16, 16]} />
      <WearMaterial texture={texture} />
    </mesh>
  );
}

function RotatingAvatar({ yaw, garments }: { yaw: number; garments: GarmentUrls }) {
  return (
    <group rotation={[0, yaw, 0]}>
      <HumanMannequin />
      <WornGarments garments={garments} />
    </group>
  );
}

function Scene({ yaw, garments }: { yaw: number; garments: GarmentUrls }) {
  return (
    <>
      <ambientLight intensity={0.72} />
      <directionalLight intensity={1.05} position={[2.8, 4.2, 3]} />
      <directionalLight intensity={0.5} position={[-2.2, 2.8, 1.5]} />
      <Suspense fallback={null}>
        <RotatingAvatar yaw={yaw} garments={garments} />
      </Suspense>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.85, 0]}>
        <circleGeometry args={[4.2, 48]} />
        <meshStandardMaterial color="#0B1220" />
      </mesh>
    </>
  );
}

export default function TryOn3DScreen() {
  const [yaw, setYaw] = useState(0);
  const params = useLocalSearchParams<{
    fitId?: string;
    summary?: string;
    outfitType?: string;
    mainTitle?: string;
    mainPath?: string;
    bottomTitle?: string;
    bottomPath?: string;
    shoesTitle?: string;
    shoesPath?: string;
    accessoryPath?: string;
  }>();

  const fitSummary =
    typeof params.summary === 'string' && params.summary.trim().length > 0 ? params.summary : null;
  const fitId = typeof params.fitId === 'string' ? params.fitId : null;
  const outfitType = typeof params.outfitType === 'string' ? params.outfitType : null;
  const mainTitle = typeof params.mainTitle === 'string' ? params.mainTitle : null;
  const mainPath = typeof params.mainPath === 'string' && params.mainPath.trim() ? params.mainPath : null;
  const bottomTitle = typeof params.bottomTitle === 'string' ? params.bottomTitle : null;
  const bottomPath = typeof params.bottomPath === 'string' && params.bottomPath.trim() ? params.bottomPath : null;
  const shoesTitle = typeof params.shoesTitle === 'string' ? params.shoesTitle : null;
  const shoesPath = typeof params.shoesPath === 'string' && params.shoesPath.trim() ? params.shoesPath : null;
  const accessoryPath =
    typeof params.accessoryPath === 'string' && params.accessoryPath.trim() ? params.accessoryPath : null;

  const garments: GarmentUrls = useMemo(
    () => ({
      mainPath,
      bottomPath,
      shoesPath,
      accessoryPath,
      isDress: outfitType === 'dress',
    }),
    [mainPath, bottomPath, shoesPath, accessoryPath, outfitType],
  );

  const missingCutouts = !mainPath && !bottomPath && !shoesPath && !accessoryPath;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>3D TRY-ON</Text>
        <Text style={styles.title}>Wearable 3D preview</Text>
        <Text style={styles.body}>
          Garments are wrapped on a human mannequin body (torso/legs/feet), not pasted as flat cards. For best
          results, use wardrobe items with ready cutouts.
        </Text>
        {fitSummary ? (
          <View style={styles.contextCard}>
            <Text style={styles.contextTitle}>Selected look</Text>
            <Text style={styles.contextSummary}>{fitSummary}</Text>
            {fitId ? <Text style={styles.contextMeta}>Fit ID: {fitId}</Text> : null}
            {mainTitle ? <Text style={styles.contextMeta}>Main: {mainTitle}</Text> : null}
            {bottomTitle ? <Text style={styles.contextMeta}>Bottom: {bottomTitle}</Text> : null}
            {shoesTitle ? <Text style={styles.contextMeta}>Shoes: {shoesTitle}</Text> : null}
          </View>
        ) : null}
        {missingCutouts ? (
          <View style={styles.warnCard}>
            <Text style={styles.warnTitle}>Cutouts required for 3D wear</Text>
            <Text style={styles.warnText}>
              This fit has no ready cutout overlays yet. Regenerate cutouts in Outfits preview, then open 3D again.
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.canvasWrap}>
        <Canvas camera={{ fov: 42, position: [0, 1.2, 3.5] }}>
          <Scene yaw={yaw} garments={garments} />
        </Canvas>
      </View>

      <View style={styles.controls}>
        <Pressable onPress={() => setYaw((v) => v - 0.2)} style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}>
          <Text style={styles.controlText}>Rotate Left</Text>
        </Pressable>
        <Pressable onPress={() => setYaw((v) => v + 0.2)} style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}>
          <Text style={styles.controlText}>Rotate Right</Text>
        </Pressable>
        <Pressable onPress={() => setYaw(0)} style={({ pressed }) => [styles.controlBtnSecondary, pressed && styles.pressed]}>
          <Text style={styles.controlTextSecondary}>Reset</Text>
        </Pressable>
      </View>

      <Pressable onPress={() => router.push('/outfits' as Href)} style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
        <Text style={styles.backText}>Back to outfits</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#020617',
  },
  screenContent: {
    padding: 18,
    gap: 12,
    paddingBottom: 30,
  },
  header: {
    gap: 6,
  },
  eyebrow: {
    color: '#A5B4FC',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 30,
  },
  body: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
  },
  contextCard: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    backgroundColor: '#111827',
    padding: 10,
    gap: 3,
  },
  contextTitle: {
    color: '#C7D2FE',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  contextSummary: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  contextMeta: {
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 16,
  },
  warnCard: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#7C2D12',
    borderRadius: 12,
    backgroundColor: '#431407',
    padding: 10,
    gap: 4,
  },
  warnTitle: {
    color: '#FED7AA',
    fontSize: 12,
    fontWeight: '800',
  },
  warnText: {
    color: '#FDBA74',
    fontSize: 12,
    lineHeight: 17,
  },
  canvasWrap: {
    borderWidth: 1,
    borderColor: '#1E293B',
    backgroundColor: '#0F172A',
    borderRadius: 16,
    overflow: 'hidden',
    height: 430,
  },
  controls: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  controlBtn: {
    flexGrow: 1,
    flexBasis: '31%',
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlText: {
    color: '#EFF6FF',
    fontSize: 14,
    fontWeight: '700',
  },
  controlBtnSecondary: {
    flexGrow: 1,
    flexBasis: '31%',
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#334155',
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlTextSecondary: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '700',
  },
  backBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
  },
  backText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.9,
  },
});
