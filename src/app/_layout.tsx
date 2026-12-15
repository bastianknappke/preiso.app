import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { PreisoProvider } from '@/context/preiso-store';
import { initializePreisoAds } from '@/services/admob';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    SplashScreen.hideAsync();
    void initializePreisoAds();
  }, []);

  return (
    <PreisoProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="product/[id]"
            options={{
              title: 'Preisvergleich',
              headerBackTitle: 'Zurück',
            }}
          />
          <Stack.Screen
            name="legal"
            options={{
              title: 'Rechtliches & Lizenzen',
              headerBackTitle: 'Zurück',
            }}
          />
        </Stack>
      </ThemeProvider>
    </PreisoProvider>
  );
}
