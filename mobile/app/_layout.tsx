import FontAwesome from '@expo/vector-icons/FontAwesome';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { AppProviders } from '@/providers/AppProviders';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  initialRouteName: 'index',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    ...FontAwesome.font,
  });

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return <RootLayoutNav />;
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();

  return (
    <AppProviders>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen
            name="add-item/index"
            options={{
              title: 'Add Item',
              headerBackTitle: 'Back',
            }}
          />
          <Stack.Screen
            name="add-item/preview"
            options={{
              title: 'Preview Item',
              headerBackTitle: 'Back',
            }}
          />
          <Stack.Screen
            name="outfits/index"
            options={{
              title: 'Outfits',
              headerBackTitle: 'Home',
            }}
          />
          <Stack.Screen
            name="outfits/ai-generator"
            options={{
              title: 'AI Outfit Generator',
              headerBackTitle: 'Back',
            }}
          />
          <Stack.Screen
            name="tryon-3d"
            options={{
              title: '3D Try-On',
              headerBackTitle: 'Back',
            }}
          />
        </Stack>
      </ThemeProvider>
    </AppProviders>
  );
}
