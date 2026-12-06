import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { I18nProvider, useI18n } from '../i18n';
import { useApi } from '../lib/api';
import { AuthProvider, useAppAuth } from '../lib/auth';
import { PrefsProvider, usePrefs } from '../lib/prefs';
import { usePushNotifications } from '../lib/push';
import { useColors } from '../lib/theme';

function RootNavigator() {
  const { isLoaded, isSignedIn } = useAppAuth();
  const c = useColors();
  const { lang, t } = useI18n();
  const api = useApi();
  const { currency, country } = usePrefs();
  usePushNotifications();
  // the server writes push notifications in the user's language and currency, and prices delivery to their country
  useEffect(() => {
    if (isSignedIn) api('/v1/me', { method: 'PATCH', body: JSON.stringify({ locale: lang, displayCurrency: currency, country }) }).catch(() => {});
  }, [isSignedIn, lang, currency, country]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!isLoaded) return null;
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={isSignedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="card/[id]" options={{ title: '' }} />
        <Stack.Screen name="product/[id]" options={{ title: '' }} />
        <Stack.Screen name="watch/[cardId]" options={{ presentation: 'modal', title: t('watch.titleNew') }} />
        <Stack.Screen name="collect/[cardId]" options={{ presentation: 'modal', title: t('collect.titleNew') }} />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'slide_from_bottom' }} />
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
    <I18nProvider>
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <PrefsProvider>
          <StatusBar style="light" />
          <RootNavigator />
        </PrefsProvider>
      </QueryClientProvider>
    </AuthProvider>
    </I18nProvider>
  );
}
