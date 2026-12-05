import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chips } from '../../components/Chips';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { Row, Section } from '../../components/ui/Section';
import { useApi } from '../../lib/api';
import { useAppAuth } from '../../lib/auth';
import { API_URL } from '../../lib/config';
import { CURRENCIES, usePrefs, type Currency } from '../../lib/prefs';
import { radius, space, type as t, useColors } from '../../lib/theme';

interface Me { user: { email: string | null; plan: string; country?: string } }

export default function ProfileScreen() {
  const c = useColors();
  const { enabled, signOut } = useAppAuth();
  const { currency, setCurrency } = usePrefs();
  const api = useApi();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/v1/me') });
  const email = me.data?.user.email ?? (enabled ? '' : 'Developer mode');
  const plan = me.data?.user.plan ?? 'free';

  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      <LargeHeader title="Profile" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.account, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[styles.avatar, { backgroundColor: c.brass }]}>
            <Text style={styles.avatarText}>{(email || '?').slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={[t.headline, { color: c.text }]} numberOfLines={1}>{email || '…'}</Text>
            <Text style={[t.callout, { color: c.muted, textTransform: 'capitalize' }]}>{plan} plan</Text>
          </View>
        </View>

        {plan === 'free' && (
          <View style={[styles.pro, { backgroundColor: c.chrome, borderColor: c.brass }]}>
            <View style={styles.proHead}>
              <Ionicons name="flash" size={18} color={c.brass} />
              <Text style={[t.headline, { color: c.onChrome }]}>TCG Radar Pro</Text>
            </View>
            <Text style={[t.callout, { color: c.chromeMuted }]}>Instant underpriced-slab alerts, unlimited watchlist and graded sold prices. Coming soon.</Text>
          </View>
        )}

        <Section title="Prices" footer="Listings are converted at daily ECB rates.">
          <Row label="Show prices in" last />
          <View style={styles.chips}>
            <Chips<Currency> value={currency} onChange={setCurrency} options={CURRENCIES.map((v) => ({ label: v, value: v }))} />
          </View>
        </Section>

        <Section title="Delivery" footer="Delivered-cost estimates use this country’s VAT rate.">
          <Row label="Ship to" value={me.data?.user.country ?? 'Hungary (HU)'} last />
        </Section>

        <Section title="About">
          <Row label="Version" value={Constants.expoConfig?.version ?? '—'} />
          <Row label="Data" value="TCGdex · eBay · ECB" last={enabled} />
          {!enabled && <Row label="API" value={API_URL} last />}
        </Section>

        {enabled && (
          <Pressable onPress={signOut} style={({ pressed }) => [styles.signOut, { backgroundColor: c.card, borderColor: c.outline, opacity: pressed ? 0.7 : 1 }]}>
            <Text style={{ color: c.bad, fontWeight: '700', fontSize: 16 }}>Sign out</Text>
          </Pressable>
        )}
        <Text style={[t.caption, { color: c.muted, textAlign: 'center' }]}>Prices are estimates, not financial advice.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.xl },
  account: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  avatar: { width: 52, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#1E1405', fontSize: 22, fontWeight: '800' },
  pro: { padding: space.lg, borderRadius: radius.lg, gap: space.sm, borderWidth: 1 },
  proHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chips: { paddingHorizontal: space.lg, paddingBottom: space.md },
  signOut: { height: 50, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
