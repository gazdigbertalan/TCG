import { useSSO } from '@clerk/expo';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { shadow, useColors } from '../lib/theme';
import { useI18n, useT, type TKey } from '../i18n';
import { openLegal } from '../lib/legal';

// Completes the OAuth browser session when the app is reopened via the redirect.
WebBrowser.maybeCompleteAuthSession();

type Strategy = 'oauth_google' | 'oauth_apple';

export default function SignInScreen() {
  const c = useColors();
  const t = useT();
  const { startSSOFlow } = useSSO();
  const [busy, setBusy] = useState<Strategy | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function signIn(strategy: Strategy) {
    setBusy(strategy);
    setError(null);
    try {
      // tcgradar://sso-callback, allowlisted in the Clerk dashboard (Native applications → redirect URLs)
      const redirectUrl = AuthSession.makeRedirectUri({ scheme: 'tcgradar', path: 'sso-callback' });
      const { createdSessionId, setActive } = await startSSOFlow({ strategy, redirectUrl });
      if (createdSessionId && setActive) await setActive({ session: createdSessionId });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('signIn.failed'));
    } finally {
      setBusy(null);
    }
  }

  const providers: { strategy: Strategy; label: string }[] = [
    ...(Platform.OS === 'ios' ? [{ strategy: 'oauth_apple' as const, label: t('signIn.apple') }] : []),
    { strategy: 'oauth_google', label: t('signIn.google') },
    ...(Platform.OS !== 'ios' ? [{ strategy: 'oauth_apple' as const, label: t('signIn.apple') }] : []),
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.chrome }]}>
      <View style={styles.fan}>
        {FAN.map((uri, i) => (
          <View key={uri} style={[styles.fanCard, shadow(c, 2), { transform: [{ rotate: `${(i - 1) * 12}deg` }, { translateY: i === 1 ? -14 : 6 }], zIndex: i === 1 ? 2 : 1 }]}>
            <Image source={uri} style={styles.fanImage} contentFit="cover" transition={300} />
          </View>
        ))}
      </View>

      <View style={styles.hero}>
        <Text style={[styles.logo, { color: c.brass }]}>HOLO HUNTER</Text>
        <Text style={[styles.tagline, { color: c.onChrome }]}>{t('signIn.tagline')}</Text>
        {FEATURES.map(([icon, text]) => (
          <View key={text} style={styles.feature}>
            <Ionicons name={icon} size={18} color={c.brass} />
            <Text style={[styles.sub, { color: c.chromeMuted }]}>{t(text)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        {providers.map((p) => {
          // Google: light button; Apple: brass. Both stand out on gunmetal in light and dark mode.
          const brass = p.strategy === 'oauth_apple';
          return (
            <Pressable
              key={p.strategy}
              onPress={() => signIn(p.strategy)}
              disabled={busy !== null}
              style={({ pressed }) => [styles.button, { backgroundColor: brass ? c.brass : '#FFFFFF', borderColor: brass ? c.brass : '#FFFFFF', opacity: pressed ? 0.75 : 1 }]}
            >
              {busy === p.strategy ? <ActivityIndicator color={brass ? c.onBrass : '#1A2026'} /> : (
                <>
                  <Ionicons name={brass ? 'logo-apple' : 'logo-google'} size={20} color={brass ? c.onBrass : '#1A2026'} />
                  <Text style={[styles.buttonText, { color: brass ? c.onBrass : '#1A2026' }]}>{p.label}</Text>
                </>
              )}
            </Pressable>
          );
        })}
        {error && <Text style={[styles.error, { color: c.bad }]}>{error}</Text>}
        <Consent />
        <Text style={[styles.legal, { color: c.chromeMuted }]}>{t('signIn.legal')}</Text>
      </View>
    </SafeAreaView>
  );
}

const FAN = [
  'https://assets.tcgdex.net/en/base/base1/2/high.webp',
  'https://assets.tcgdex.net/en/base/base1/4/high.webp',
  'https://assets.tcgdex.net/en/base/base1/15/high.webp',
];
const FEATURES: [ComponentProps<typeof Ionicons>['name'], TKey][] = [
  ['pricetags-outline', 'signIn.feature1'],
  ['home-outline', 'signIn.feature2'],
  ['notifications-outline', 'signIn.feature3'],
];

/** "By continuing you accept the [Terms] and the [Privacy notice]": the bracketed parts open the pages. */
function Consent() {
  const c = useColors();
  const { t, lang } = useI18n();
  const parts = t('signIn.consent').split(/\[([^\]]+)\]/);
  let link = 0;
  return (
    <Text style={[styles.legal, { color: c.chromeMuted }]}>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        const kind = link++ === 0 ? 'terms' : 'privacy';
        return <Text key={i} onPress={() => openLegal(kind, lang)} style={{ textDecorationLine: 'underline', fontWeight: '700' }}>{p}</Text>;
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 24, justifyContent: 'space-between' },
  fan: { height: 230, marginTop: 32, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  fanCard: { width: 120, aspectRatio: 0.716, marginHorizontal: -22, borderRadius: 8 },
  fanImage: { width: '100%', height: '100%', borderRadius: 8 },
  hero: { gap: 10 },
  logo: { fontSize: 14, fontWeight: '900', letterSpacing: 2 },
  tagline: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginBottom: 6 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sub: { fontSize: 15, lineHeight: 21, flex: 1 },
  actions: { gap: 12, marginBottom: 16 },
  button: { flexDirection: 'row', gap: 10, height: 54, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
  error: { textAlign: 'center' },
  legal: { textAlign: 'center', fontSize: 12, marginTop: 4 },
});
