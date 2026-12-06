import { SplashScreen, Stack, usePathname } from 'expo-router';
import { useAuthStore } from '@/store';
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { StatusBar, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, } from '@expo-google-fonts/inter';
import { CormorantGaramond_400Regular, CormorantGaramond_500Medium, CormorantGaramond_600SemiBold, CormorantGaramond_700Bold, } from '@expo-google-fonts/cormorant-garamond';
import { ProductFlyToCartOverlay } from '@/components/feedback/ProductFlyToCartOverlay';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { useTheme } from '@/hooks/useTheme';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { ensureDefaultNotificationChannel } from '@/services/pushNotificationService';

SplashScreen.preventAutoHideAsync();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
  handleError: (notificationId, error) => {
    console.error('Notification handler failed:', {
      identifier: notificationId,
      errorType: error instanceof Error ? error.name : typeof error,
    });
  },
});

function RootLayoutContent() {
  const { colors, isDark } = useTheme();
  const pathname = usePathname();
  const isHomeScreen = pathname === '/';

  // Tabs stay mounted, so screen-level StatusBar declarations can leave their
  // appearance behind after navigation. Keep the policy at the navigation root
  // and make Home the only route-specific exception.
  const statusBarStyle = isHomeScreen || isDark ? 'light-content' : 'dark-content';
  const statusBarBackground = isHomeScreen ? 'transparent' : colors.primary;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.primary,
      }}
    >
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.primary, }, }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />

        <Stack.Screen name="checkout" options={{ headerShown: false, presentation: 'modal', }} />

        <Stack.Screen name="auth/sign-in" options={{ headerShown: false, presentation: 'modal', }} />

        <Stack.Screen name="auth/register" options={{ headerShown: false, presentation: 'modal', }} />

        <Stack.Screen name="auth/forgot-password" options={{ headerShown: false, presentation: 'modal', }} />

        <Stack.Screen name="auth/callback" options={{ headerShown: false, presentation: 'modal', }} />

        <Stack.Screen name="admin" options={{ headerShown: false }} />

        <Stack.Screen name="+not-found" options={{ headerShown: false }} />

        {/* 
        <Stack.Screen name="product/[id]" options={{headerShown: false,presentation: 'card',}}/>*/}

        {/*
        <Stack.Screen name="cart"options={{headerShown: false,presentation: 'card',}}/>*/}
      </Stack>

      <ProductFlyToCartOverlay />

      <StatusBar
        barStyle={statusBarStyle}
        translucent
        backgroundColor={statusBarBackground}
        animated
      />
    </View>
  );
}

export default function RootLayout() {
  useFrameworkReady();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    CormorantGaramond_400Regular,
    CormorantGaramond_500Medium,
    CormorantGaramond_600SemiBold,
    CormorantGaramond_700Bold,
  });

  const fetchProfile = useAuthStore((state) => state.fetchProfile);

  useEffect(() => {
    void ensureDefaultNotificationChannel().catch((error) => {
      console.error('Failed to configure Android notification channel:', error);
    });
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <RootLayoutContent />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
