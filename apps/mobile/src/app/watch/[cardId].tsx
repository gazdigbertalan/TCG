import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chips } from '../../components/Chips';
import { Row, Section } from '../../components/ui/Section';
import { ApiError, useCard, useDeleteWatch, useSaveWatch, useWatches, useDealLabels } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { usePrefs } from '../../lib/prefs';
import { radius, space, type as tx, useColors } from '../../lib/theme';
import { CardImage, highRes, lowRes } from '../../components/CardImage';
import { useT } from '../../i18n';

type Kind = 'all' | 'raw' | 'PSA' | 'BGS' | 'CGC' | 'SGC';

/** Create or edit the watch on one card (modal). */
export default function WatchEditor() {
  const { cardId } = useLocalSearchParams<{ cardId: string }>();
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { currency } = usePrefs();
  const card = useCard(cardId);
  const watches = useWatches(cardId);
  const existing = watches.data?.items[0] ?? null;
  const save = useSaveWatch();
  const remove = useDeleteWatch();

  const [kind, setKind] = useState<Kind>('all');
  const [minGrade, setMinGrade] = useState<number | null>(null);
  const [target, setTarget] = useState('');
  const dealLabels = useDealLabels();
  const [underpriced, setUnderpriced] = useState(true);
  const [dropPct, setDropPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // load the existing watch once
  useEffect(() => {
    if (!existing) return;
    const q = existing.query;
    setKind(q.grading === 'raw' ? 'raw' : ((q.grader as Kind | null) ?? 'all'));
    setMinGrade(q.minGrade);
    setTarget(existing.targetPrice != null ? String(existing.targetPrice) : '');
    setUnderpriced(existing.notifyUnderpriced);
    setDropPct(existing.dropPct ?? null);
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const targetCurrency = existing?.targetCurrency ?? currency;
  const targetNum = target.trim() ? Number(target.replace(/\s/g, '').replace(',', '.')) : null;
  const targetValid = targetNum == null || (Number.isFinite(targetNum) && targetNum > 0);

  const onSave = () => {
    setError(null);
    if (!targetValid) return setError(t('watch.invalidTarget'));
    if (targetNum == null && !(underpriced && dealLabels) && dropPct == null) return setError(t('watch.needRule'));
    const input = {
      grading: kind === 'raw' ? 'raw' as const : kind === 'all' ? (minGrade != null ? 'graded' as const : 'all' as const) : 'graded' as const,
      grader: kind === 'all' || kind === 'raw' ? null : kind,
      minGrade: kind === 'raw' ? null : minGrade,
      targetPrice: targetNum,
      targetCurrency: targetNum != null ? targetCurrency : null,
      notifyUnderpriced: underpriced && dealLabels,
      dropPct,
    };
    save.mutate({ id: existing?.id, cardId, input }, {
      onSuccess: () => router.back(),
      onError: (e) => setError(e instanceof ApiError && e.status === 403
        ? t('watch.planLimit')
        : t('watch.saveFailed')),
    });
  };

  const onRemove = () => existing && remove.mutate(existing.id, { onSuccess: () => router.back() });
  const busy = save.isPending || remove.isPending;
  const d = card.data;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: t(existing ? 'watch.titleEdit' : 'watch.titleNew') }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }]} keyboardShouldPersistTaps="handled">
        {d && (
          <View style={[styles.cardRow, { backgroundColor: c.card, borderColor: c.border }]}>
            <CardImage sources={[lowRes(d.imageUrl), highRes(d.imageUrl)]} style={styles.thumb} />
            <View style={{ flex: 1 }}>
              <Text style={[tx.headline, { color: c.text }]}>{d.name}</Text>
              <Text style={[tx.callout, { color: c.muted }]}>{d.set.name} · #{d.set.officialCount ? `${d.number}/${d.set.officialCount}` : d.number}</Text>
            </View>
          </View>
        )}

        <Section title={t('watch.whichCopies')} footer={t('watch.whichCopiesFooter')}>
          <View style={styles.pad}>
            <Chips<Kind>
              value={kind}
              onChange={(k) => { setKind(k); if (k === 'raw') setMinGrade(null); }}
              options={[
                { label: t('common.any'), value: 'all' }, { label: t('common.raw'), value: 'raw' }, { label: 'PSA', value: 'PSA' },
                { label: 'BGS', value: 'BGS' }, { label: 'CGC', value: 'CGC' }, { label: 'SGC', value: 'SGC' },
              ]}
            />
            {kind !== 'raw' && (
              <Chips<number | null>
                value={minGrade}
                onChange={setMinGrade}
                options={[{ label: t('common.anyGrade'), value: null }, { label: '7+', value: 7 }, { label: '8+', value: 8 }, { label: '9+', value: 9 }, { label: '10', value: 10 }]}
              />
            )}
          </View>
        </Section>

        <Section title={t('watch.alertWhen')} footer={t('watch.alertWhenFooter')}>
          <Row label={t('watch.priceAtOrBelow')}>
            <View style={[styles.inputBox, { backgroundColor: c.fill, borderColor: targetValid ? c.outline : c.bad }]}>
              <TextInput
                value={target}
                onChangeText={setTarget}
                placeholder={t('watch.optional')}
                placeholderTextColor={c.faint}
                keyboardType="decimal-pad"
                style={[styles.input, { color: c.text }]}
              />
              <Text style={[tx.callout, { color: c.muted, fontWeight: '700' }]}>{targetCurrency}</Text>
            </View>
          </Row>
          {dealLabels && (<Row label={t('watch.underMarket')}>
            <Switch
              value={underpriced}
              onValueChange={setUnderpriced}
              trackColor={{ true: c.brass, false: c.outline }}
              thumbColor={Platform.OS === 'android' ? (underpriced ? c.onChrome : c.card) : undefined}
            />
          </Row>)}
          <View style={styles.pad}>
            <Text style={[tx.body, { color: c.text }]}>{t('watch.priceCut')}</Text>
            <Chips<number | null>
              value={dropPct}
              onChange={setDropPct}
              options={[{ label: t('watch.off'), value: null }, { label: '10%', value: 10 }, { label: '20%', value: 20 }, { label: '30%', value: 30 }]}
            />
          </View>
        </Section>
        {targetNum != null && targetValid && (
          <Text style={[tx.caption, { color: c.muted, paddingHorizontal: space.xs }]}>
            {t('watch.targetNote', { price: formatMoney(targetNum, targetCurrency) })}
          </Text>
        )}

        {error && (
          <View style={[styles.error, { backgroundColor: c.badBg }]}>
            <Ionicons name="alert-circle" size={18} color={c.bad} />
            <Text style={[tx.callout, { color: c.bad, flex: 1 }]}>{error}</Text>
          </View>
        )}

        <Pressable onPress={onSave} disabled={busy} style={({ pressed }) => [styles.primary, { backgroundColor: c.brass, opacity: pressed || busy ? 0.75 : 1 }]}>
          {save.isPending ? <ActivityIndicator color={c.onBrass} /> : (
            <>
              <Ionicons name="heart" size={18} color={c.onBrass} />
              <Text style={[styles.primaryText, { color: c.onBrass }]}>{t(existing ? 'watch.save' : 'watch.create')}</Text>
            </>
          )}
        </Pressable>
        {existing && (
          <Pressable onPress={onRemove} disabled={busy} style={({ pressed }) => [styles.secondary, { borderColor: c.outline, opacity: pressed || busy ? 0.7 : 1 }]}>
            <Text style={{ color: c.bad, fontWeight: '700', fontSize: 16 }}>{t('watch.remove')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.xl },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 44, height: 61, borderRadius: 4 },
  pad: { padding: space.md, gap: space.sm },
  inputBox: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.md, height: 40, width: 160 },
  input: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '700', textAlign: 'right' },
  error: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md },
  primary: { flexDirection: 'row', gap: space.sm, height: 54, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 17, fontWeight: '800' },
  secondary: { height: 50, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
