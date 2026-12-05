import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { AuthProvider, useAppAuth } from '../lib/auth';
import { PrefsProvider } from '../lib/prefs';
import { usePushNotifications } from '../lib/push';
import { useColors } from '../lib/theme';

function RootNavigator() {
  const { isLoaded, isSignedIn } = useAppAuth();
  const c = useColors();
  usePushNotifications();
  if (!isLoaded) return null;
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={isSignedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="card/[id]" options={{ title: '' }} />
        <Stack.Screen name="watch/[cardId]" options={{ presentation: 'modal', title: 'Watch card' }} />
      </Stack.Protected>
      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <PrefsProvider>
          <StatusBar style="light" />
          <RootNavigator />
        </PrefsProvider>
      </QueryClientProvider>
    </AuthProvider>
  );
}
