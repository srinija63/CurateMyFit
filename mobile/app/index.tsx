import { useQuery } from '@tanstack/react-query';
import { Href, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchWardrobeItems } from '@/lib/api/wardrobe';

const actions = [
  {
    title: 'Add Item to Pool',
    subtitle: 'Upload a clothing photo (top/bottom/etc) for the AI to analyze.',
    route: '/add-item/' as Href,
  },
  {
    title: 'AI Combo Analyzer',
    subtitle: 'Let the AI find the absolute best outfit from your pool and show it in 3D.',
    route: '/outfits/' as Href,
  },
];

export default function HomeScreen() {
  const wardrobeSummary = useQuery({
    queryFn: fetchWardrobeItems,
    queryKey: ['wardrobe-items'],
    staleTime: 60_000,
  });

  const summaryLine = (() => {
    if (wardrobeSummary.isLoading) {
      return (
        <View style={styles.summaryRow}>
          <ActivityIndicator color="#7DD3FC" size="small" />
          <Text style={styles.summaryMuted}>Checking your wardrobe…</Text>
        </View>
      );
    }

    if (wardrobeSummary.isError || !wardrobeSummary.data) {
      return null;
    }

    const { length } = wardrobeSummary.data.items;
    if (length === 0) {
      return <Text style={styles.summary}>Your wardrobe is empty — add a piece to get started.</Text>;
    }

    return (
      <Text style={styles.summary}>
        {length} {length === 1 ? 'piece' : 'pieces'} saved — open Wardrobe to browse or add more.
      </Text>
    );
  })();

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.container}>
          <View style={styles.hero}>
            <Text style={styles.eyebrow}>CurateMyFit</Text>
            <Text style={styles.title}>Your wardrobe, organized on your phone.</Text>
            <Text style={styles.description}>
              Capture clothing photos, add details, and browse everything in one place — ready for
              outfit ideas and recommendations later.
            </Text>
            {summaryLine}
          </View>

          <View style={styles.cardList}>
            {actions.map((action) => (
              <Pressable
                key={action.title}
                onPress={() => router.push(action.route)}
                style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
                <Text style={styles.cardTitle}>{action.title}</Text>
                <Text style={styles.cardSubtitle}>{action.subtitle}</Text>
                <Text style={styles.cardLink}>Open screen</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  scrollContent: {
    flexGrow: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingVertical: 20,
    justifyContent: 'flex-start',
  },
  hero: {
    gap: 16,
    paddingTop: 24,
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
    fontSize: 34,
    fontWeight: '800',
    lineHeight: 40,
  },
  description: {
    color: '#CBD5E1',
    fontSize: 16,
    lineHeight: 24,
  },
  summary: {
    color: '#7DD3FC',
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    marginTop: 4,
  },
  summaryMuted: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
  },
  summaryRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  cardList: {
    gap: 16,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: '#111827',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#1F2937',
    padding: 20,
    gap: 10,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  cardTitle: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: '#94A3B8',
    fontSize: 15,
    lineHeight: 22,
  },
  cardLink: {
    color: '#7DD3FC',
    fontSize: 15,
    fontWeight: '600',
  },
});
