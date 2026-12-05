import { useSSO } from '@clerk/expo';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '../lib/theme';

// Completes the OAuth browser session when the app is reopened via the redirect.
WebBrowser.maybeCompleteAuthSession();

type Strategy = 'oauth_google' | 'oauth_apple';

export default function SignInScreen() {
  const c = useColors();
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
      setError(e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      setBusy(null);
    }
  }

  const providers: { strategy: Strategy; label: string }[] = [
    ...(Platform.OS === 'ios' ? [{ strategy: 'oauth_apple' as const, label: 'Continue with Apple' }] : []),
    { strategy: 'oauth_google', label: 'Continue with Google' },
    ...(Platform.OS !== 'ios' ? [{ strategy: 'oauth_apple' as const, label: 'Continue with Apple' }] : []),
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]}>
      <View style={styles.hero}>
        <Text style={[styles.logo, { color: c.accent }]}>TCG Radar</Text>
        <Text style={[styles.tagline, { color: c.text }]}>Find underpriced graded cards before anyone else.</Text>
        <Text style={[styles.sub, { color: c.muted }]}>Live eBay listings vs. market prices, landed cost to your door, instant alerts.</Text>
      </View>
      <View style={styles.actions}>
        {providers.map((p) => (
          <Pressable
            key={p.strategy}
            onPress={() => signIn(p.strategy)}
            disabled={busy !== null}
            style={({ pressed }) => [styles.button, { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
          >
            {busy === p.strategy ? <ActivityIndicator /> : <Text style={[styles.buttonText, { color: c.text }]}>{p.label}</Text>}
          </Pressable>
        ))}
        {error && <Text style={[styles.error, { color: c.accent }]}>{error}</Text>}
        <Text style={[styles.legal, { color: c.muted }]}>Price estimates only — not financial advice.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 24, justifyContent: 'space-between' },
  hero: { marginTop: 80, gap: 12 },
  logo: { fontSize: 36, fontWeight: '800' },
  tagline: { fontSize: 22, fontWeight: '700' },
  sub: { fontSize: 15, lineHeight: 21 },
  actions: { gap: 12, marginBottom: 16 },
  button: { height: 52, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  error: { textAlign: 'center' },
  legal: { textAlign: 'center', fontSize: 12, marginTop: 8 },
});
