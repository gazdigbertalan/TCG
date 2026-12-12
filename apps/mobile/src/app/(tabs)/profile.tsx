import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Chips } from '../../components/Chips';
import { deviceLocale, getFormatLocale, LANGUAGES, pickLang, useI18n, type Lang } from '../../i18n';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { Row, Section } from '../../components/ui/Section';
import { useApi } from '../../lib/api';
import { useAppAuth } from '../../lib/auth';
import { API_URL } from '../../lib/config';
import { openLegal } from '../../lib/legal';
import { clearScanLog, isScanTestMode, readScanLog, scanLogSummary, setScanTestMode, shareScanLog } from '../../lib/scanlog';
import { CURRENCIES, usePrefs, type Currency } from '../../lib/prefs';
import { radius, space, type as tx, useColors } from '../../lib/theme';

interface Me { user: { email: string | null; plan: string; country?: string } }

export default function ProfileScreen() {
  const c = useColors();
  const router = useRouter();
  // hidden scanner test mode: 7 taps on the version
  const [scanTest, setScanTest] = useState(false);
  const [logInfo, setLogInfo] = useState('');
  const taps = useRef<number[]>([]);
  const refreshLog = () => readScanLog().then((l) => setLogInfo(l.length ? scanLogSummary(l) : 'üres')).catch(() => {});
  useFocusEffect(useCallback(() => { isScanTestMode().then((on) => { setScanTest(on); if (on) refreshLog(); }).catch(() => {}); }, []));
  const tapVersion = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((x) => now - x < 3000), now];
    if (taps.current.length < 7) return;
    taps.current = [];
    const on = !scanTest;
    void setScanTestMode(on).then(() => { setScanTest(on); if (on) refreshLog(); });
    Alert.alert(on ? 'Szkenner-tesztmód bekapcsolva' : 'Szkenner-tesztmód kikapcsolva');
  };
  const { t, lang, choice, setChoice } = useI18n();
  const [langOpen, setLangOpen] = useState(false);
  const langName = (l: Lang) => LANGUAGES.find((x) => x.code === l)!.name;
  const { enabled, signOut, deleteSignIn } = useAppAuth();
  const { currency, setCurrency, country } = usePrefs();
  const api = useApi();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/v1/me') });
  const email = me.data?.user.email ?? (enabled ? '' : t('profile.devMode'));
  const plan = me.data?.user.plan ?? 'free';
  const deleteAccount = () => Alert.alert(t('profile.deleteTitle'), t('profile.deleteBody'), [
    { text: t('alerts.cancel'), style: 'cancel' },
    { text: t('profile.deleteConfirm'), style: 'destructive', onPress: async () => {
      try {
        await api('/v1/me', { method: 'DELETE' });
        await deleteSignIn();
      } catch {
        Alert.alert(t('profile.deleteFailed'));
      }
    } },
  ]);

  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      <LargeHeader title={t('tabs.profile')} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.account, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[styles.avatar, { backgroundColor: c.brass }]}>
            <Text style={styles.avatarText}>{(email || '?').slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={[tx.headline, { color: c.text }]} numberOfLines={1}>{email || '…'}</Text>
            <Text style={[tx.callout, { color: c.muted }]}>{t('profile.plan', { plan: plan.charAt(0).toUpperCase() + plan.slice(1) })}</Text>
          </View>
        </View>

        {plan === 'free' && (
          <View style={[styles.pro, { backgroundColor: c.chrome, borderColor: c.brass }]}>
            <View style={styles.proHead}>
              <Ionicons name="flash" size={18} color={c.brass} />
              <Text style={[tx.headline, { color: c.onChrome }]}>{t('profile.proTitle')}</Text>
            </View>
            <Text style={[tx.callout, { color: c.chromeMuted }]}>{t('profile.proBody')}</Text>
          </View>
        )}

        <Section title={t('profile.language')}>
          <Pressable onPress={() => setLangOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: langOpen }}>
            <Row label={t('profile.language')} value={choice ? langName(choice) : `${t('profile.languageSystem')} · ${langName(lang)}`} last={!langOpen}>
              <Ionicons name={langOpen ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} />
            </Row>
          </Pressable>
          {langOpen && [null, ...LANGUAGES.map((l) => l.code)].map((code, i, all) => (
            <Pressable
              key={code ?? 'system'}
              onPress={() => { setChoice(code); setLangOpen(false); }}
              style={({ pressed }) => pressed && { backgroundColor: c.fill }}
              accessibilityRole="radio"
              accessibilityState={{ checked: choice === code }}
            >
              <Row label={code ? langName(code) : `${t('profile.languageSystem')} (${langName(pickLang(deviceLocale()))})`} last={i === all.length - 1}>
                {choice === code && <Ionicons name="checkmark" size={18} color={c.accent} />}
              </Row>
            </Pressable>
          ))}
        </Section>

        <Section title={t('profile.prices')} footer={t('profile.pricesFooter')}>
          <Row label={t('profile.showPricesIn')} last />
          <View style={styles.chips}>
            <Chips<Currency> value={currency} onChange={setCurrency} options={CURRENCIES.map((v) => ({ label: v, value: v }))} />
          </View>
        </Section>

        <Section title={t('profile.delivery')} footer={t('profile.deliveryFooter')}>
          <Row label={t('profile.shipTo')} value={countryName(country, getFormatLocale())} last />
        </Section>

        {scanTest && (
          <Section title="Szkenner-tesztmód" footer="A szkenner most nem nyit meg magától lapot: minden beolvasás után megkérdezi, jó volt-e. Kikapcsolás: koppints 7-szer a verzióra.">
            <Row label="Napló" value={logInfo} />
            <Pressable onPress={() => shareScanLog().catch(() => {})}>
              <Row label="Napló megosztása (CSV)" value={<Ionicons name="share-outline" size={16} color={c.muted} />} />
            </Pressable>
            <Pressable onPress={() => Alert.alert('Napló törlése?', 'Az összes rögzített beolvasás törlődik.', [
              { text: 'Mégse', style: 'cancel' },
              { text: 'Törlés', style: 'destructive', onPress: () => { void clearScanLog().then(refreshLog); } },
            ])}>
              <Row label="Napló törlése" last />
            </Pressable>
          </Section>
        )}

        <Section title={t('profile.about')}>
          <Pressable onPress={() => router.push('/welcome')}>
            <Row label={t('profile.walkthrough')} value={<Ionicons name="chevron-forward" size={16} color={c.muted} />} />
          </Pressable>
          <Pressable onPress={tapVersion}>
            <Row label={t('profile.version')} value={`${Constants.expoConfig?.version ?? '—'}${Updates.updateId && !Updates.isEmbeddedLaunch ? ` · ${Updates.updateId.slice(0, 8)}` : ''}`} />
          </Pressable>
          <Row label={t('profile.data')} value="TCGdex · eBay · ECB" />
          <Pressable onPress={() => openLegal('terms', lang)}>
            <Row label={t('profile.terms')} value={<Ionicons name="open-outline" size={16} color={c.muted} />} />
          </Pressable>
          <Pressable onPress={() => openLegal('privacy', lang)}>
            <Row label={t('profile.privacy')} value={<Ionicons name="open-outline" size={16} color={c.muted} />} last={enabled} />
          </Pressable>
          {!enabled && <Row label="API" value={API_URL} last />}
        </Section>

        {enabled && (
          <Pressable onPress={signOut} style={({ pressed }) => [styles.signOut, { backgroundColor: c.card, borderColor: c.outline, opacity: pressed ? 0.7 : 1 }]}>
            <Text style={{ color: c.bad, fontWeight: '700', fontSize: 16 }}>{t('profile.signOut')}</Text>
          </Pressable>
        )}
        {enabled && (
          <Pressable onPress={deleteAccount} hitSlop={8} style={{ alignSelf: 'center', padding: space.sm }}>
            <Text style={{ color: c.muted, fontWeight: '600', fontSize: 14, textDecorationLine: 'underline' }}>{t('profile.deleteAccount')}</Text>
          </Pressable>
        )}
        <Text style={[tx.caption, { color: c.muted, textAlign: 'center' }]}>{t('common.notAdvice')}</Text>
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

function countryName(code: string, locale: string) {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'region' }).of(code);
    return name && name !== code ? `${name} (${code})` : code;
  } catch {
    return code;
  }
}
