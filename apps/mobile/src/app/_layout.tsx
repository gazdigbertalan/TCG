import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRootNavigationState, useRouter } from 'expo-router';
import { ShareIntentModule, ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { I18nProvider, useI18n } from '../i18n';
import { useApi } from '../lib/api';
import { AuthProvider, useAppAuth } from '../lib/auth';
import { PrefsProvider, usePrefs } from '../lib/prefs';
import { usePushNotifications } from '../lib/push';
import { useColors } from '../lib/theme';
import { hasSeenWelcome } from '../lib/welcome';

/**
 * A text or screenshot shared to Holo Hunter from another app opens card identification. Kept until the user
 * is signed in; nothing of it is stored.
 */
function useSharedPosts(signedIn: boolean) {
  const router = useRouter();
  const nav = useRootNavigationState();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  useEffect(() => {
    if (!hasShareIntent || !signedIn || !nav?.key) return;
    const file = shareIntent.files?.find((f) => f.mimeType.startsWith('image/'));
    const imageUri = file ? (/^[a-z]+:\/\//.test(file.path) ? file.path : `file://${file.path}`) : undefined;
    const text = [shareIntent.text, shareIntent.webUrl].filter((x, i, a) => x && a.indexOf(x) === i).join('\n').slice(0, 5000);
    resetShareIntent();
    if (imageUri || text) router.push({ pathname: '/check', params: { ...(imageUri ? { imageUri } : {}), ...(text ? { text } : {}) } });
  }, [hasShareIntent, signedIn, nav?.key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The first-run walkthrough, once per device, after signing in. */
function useWelcome(signedIn: boolean) {
  const router = useRouter();
  const nav = useRootNavigationState();
  useEffect(() => {
    if (!signedIn || !nav?.key) return;
    let live = true;
    void hasSeenWelcome().then((seen) => { if (live && !seen) router.push('/welcome'); });
    return () => { live = false; };
  }, [signedIn, nav?.key]); // eslint-disable-line react-hooks/exhaustive-deps
}

function RootNavigator() {
  const { isLoaded, isSignedIn } = useAppAuth();
  const c = useColors();
  const { lang, t } = useI18n();
  const api = useApi();
  const { currency, country } = usePrefs();
  usePushNotifications();
  useSharedPosts(!!isSignedIn);
  useWelcome(!!isSignedIn);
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
        <Stack.Screen name="check" options={{ title: t('check.title') }} />
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="scan-batch" options={{ title: t('scan.batchTitle') }} />
        <Stack.Screen name="welcome" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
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
          {/* older app builds have no share module: leave it off there instead of warning */}
          <ShareIntentProvider options={{ disabled: !ShareIntentModule }}>
            <StatusBar style="light" />
            <RootNavigator />
          </ShareIntentProvider>
        </PrefsProvider>
      </QueryClientProvider>
    </AuthProvider>
    </I18nProvider>
  );
}
