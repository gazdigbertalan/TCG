import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Chips } from '../../components/Chips';
import { useApi } from '../../lib/api';
import { useAppAuth } from '../../lib/auth';
import { CURRENCIES, usePrefs, type Currency } from '../../lib/prefs';
import { API_URL } from '../../lib/config';
import { useColors } from '../../lib/theme';

export default function ProfileScreen() {
  const c = useColors();
  const { enabled, signOut } = useAppAuth();
  const { currency, setCurrency } = usePrefs();
  const api = useApi();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<{ user: { email: string | null; plan: string } }>('/v1/me') });
  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <View style={[styles.box, { backgroundColor: c.card, borderColor: c.border }]}>
        {me.data?.user.email && <Text style={[styles.label, { color: c.muted }]}>{me.data.user.email}</Text>}
        <Text style={[styles.label, { color: c.muted }]}>Plan</Text>
        <Text style={[styles.value, { color: c.text, textTransform: 'capitalize' }]}>{me.data?.user.plan ?? 'free'}</Text>
      </View>
      <View style={[styles.box, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.label, { color: c.muted }]}>Show prices in</Text>
        <Chips<Currency> value={currency} onChange={setCurrency} options={CURRENCIES.map((v) => ({ label: v, value: v }))} />
      </View>
      {!enabled && (
        <Text style={[styles.note, { color: c.muted }]}>Dev mode: no Clerk key configured, sign-in is skipped.{'\n'}API: {API_URL}</Text>
      )}
      {enabled && (
        <Pressable onPress={signOut} style={[styles.button, { borderColor: c.border }]}>
          <Text style={{ color: c.accent, fontWeight: '600' }}>Sign out</Text>
        </Pressable>
      )}
      <Text style={[styles.note, { color: c.muted }]}>Prices are estimates, not financial advice.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 16, gap: 16 },
  box: { padding: 16, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: 4 },
  label: { fontSize: 13 },
  value: { fontSize: 18, fontWeight: '700' },
  button: { height: 48, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 12, textAlign: 'center' },
});
