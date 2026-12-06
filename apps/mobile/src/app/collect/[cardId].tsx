import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardImage, highRes, lowRes } from '../../components/CardImage';
import { Chips } from '../../components/Chips';
import { Row, Section } from '../../components/ui/Section';
import { useT } from '../../i18n';
import { ApiError, useCard, useCollection, useDeleteCollectionItem, useSaveCollectionItem } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { usePrefs } from '../../lib/prefs';
import { radius, space, type as tx, useColors } from '../../lib/theme';
import type { CardCondition, CardDetail } from '../../lib/types';

type Kind = 'raw' | 'PSA' | 'BGS' | 'CGC' | 'SGC';
const GRADES = [10, 9.5, 9, 8.5, 8, 7, 6, 5, 4, 3, 2, 1];
// keep in step with CONDITION_FACTOR / SELL_FEE_PCT on the server
const CONDITION_FACTOR: Record<CardCondition, number> = { nm: 1, lp: 0.8, played: 0.5 };
const SELL_FEE = 0.13;

/** What one copy is worth, from the card's reference prices (display currency when converted). */
function estimate(card: CardDetail | undefined, gradeKey: string, condition: CardCondition): { value: number; currency: string } | null {
  if (!card) return null;
  const rank = (v: string) => (v === 'normal' || v === 'holo' ? 0 : 1);
  const refs = card.referencePrices.filter((p) => (gradeKey === 'raw'
    ? p.gradeKey === 'raw' && p.source === 'cardmarket' && p.priceType === 'trend'
    : p.gradeKey === gradeKey || p.gradeKey === `G:${gradeKey.split(':')[1]}`)).sort((a, b) => rank(a.variant) - rank(b.variant));
  const p = refs[0];
  if (!p) return null;
  const v = p.display ?? { value: p.value, currency: p.currency };
  return { value: v.value * (gradeKey === 'raw' ? CONDITION_FACTOR[condition] : 1), currency: v.currency };
}

/** Add a card to the collection or edit a collection row (modal). */
export default function CollectEditor() {
  const { cardId, itemId } = useLocalSearchParams<{ cardId: string; itemId?: string }>();
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { currency } = usePrefs();
  const card = useCard(cardId);
  const collection = useCollection();
  const existing = itemId ? collection.data?.items.find((i) => i.id === itemId) ?? null : null;
  const save = useSaveCollectionItem();
  const remove = useDeleteCollectionItem();

  const [kind, setKind] = useState<Kind>('raw');
  const [grade, setGrade] = useState(10);
  const [condition, setCondition] = useState<CardCondition>('nm');
  const [quantity, setQuantity] = useState(1);
  const [paid, setPaid] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!existing) return;
    const [g, n] = existing.gradeKey.split(':');
    setKind(existing.gradeKey === 'raw' ? 'raw' : (g as Kind));
    if (n) setGrade(Number(n));
    setCondition(existing.condition ?? 'nm');
    setQuantity(existing.quantity);
    setPaid(existing.purchasePrice != null ? String(existing.purchasePrice) : '');
  }, [existing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const gradeKey = kind === 'raw' ? 'raw' : `${kind}:${grade}`;
  const paidCurrency = existing?.purchaseCurrency ?? currency;
  const paidNum = paid.trim() ? Number(paid.replace(/\s/g, '').replace(',', '.')) : null;
  const paidValid = paidNum == null || (Number.isFinite(paidNum) && paidNum > 0);
  const worth = estimate(card.data, gradeKey, condition);

  const onSave = () => {
    setError(null);
    if (!paidValid) return setError(t('watch.invalidTarget'));
    const purchase = { purchasePrice: paidNum, purchaseCurrency: paidNum != null ? paidCurrency : null };
    const input = existing
      // grade is fixed once added (it is part of what the row is); condition, count and price can change
      ? { quantity, ...(existing.gradeKey === 'raw' ? { condition } : {}), ...purchase }
      : { gradeKey, condition: kind === 'raw' ? condition : null, quantity, ...purchase };
    save.mutate({ id: existing?.id, cardId, input }, {
      onSuccess: () => router.back(),
      onError: (e) => setError(e instanceof ApiError && e.status === 403 ? t('collection.planLimit')
        : e instanceof ApiError && e.status === 409 ? t('collect.duplicate') : t('watch.saveFailed')),
    });
  };
  const onRemove = () => existing && remove.mutate(existing.id, { onSuccess: () => router.back() });
  const busy = save.isPending || remove.isPending;
  const d = card.data;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: t(existing ? 'collect.titleEdit' : 'collect.titleNew') }} />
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

        {!existing && (
          <Section title={t('collect.copy')}>
            <View style={styles.pad}>
              <Chips<Kind>
                value={kind}
                onChange={setKind}
                options={[
                  { label: t('common.raw'), value: 'raw' }, { label: 'PSA', value: 'PSA' }, { label: 'BGS', value: 'BGS' },
                  { label: 'CGC', value: 'CGC' }, { label: 'SGC', value: 'SGC' },
                ]}
              />
              {kind !== 'raw' && (
                <Chips<number> value={grade} onChange={setGrade} options={GRADES.map((g) => ({ label: String(g), value: g }))} />
              )}
            </View>
          </Section>
        )}

        {kind === 'raw' && (
          <Section title={t('collect.condition')} footer={t('collect.conditionFooter')}>
            <View style={styles.pad}>
              <Chips<CardCondition>
                value={condition}
                onChange={setCondition}
                options={[{ label: t('collect.nm'), value: 'nm' }, { label: t('collect.lp'), value: 'lp' }, { label: t('collect.played'), value: 'played' }]}
              />
            </View>
          </Section>
        )}

        <Section title={existing ? (existing.gradeKey === 'raw' ? t('common.raw') : existing.gradeKey.replace(':', ' ')) : undefined}>
          <Row label={t('collect.quantity')}>
            <View style={styles.stepper}>
              <StepButton icon="remove" onPress={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} />
              <Text style={[styles.qty, { color: c.text }]}>{quantity}</Text>
              <StepButton icon="add" onPress={() => setQuantity((q) => Math.min(99, q + 1))} disabled={quantity >= 99} />
            </View>
          </Row>
          <Row label={t('collect.paid')} last>
            <View style={[styles.inputBox, { backgroundColor: c.fill, borderColor: paidValid ? c.outline : c.bad }]}>
              <TextInput
                value={paid}
                onChangeText={setPaid}
                placeholder={t('watch.optional')}
                placeholderTextColor={c.faint}
                keyboardType="decimal-pad"
                style={[styles.input, { color: c.text }]}
              />
              <Text style={[tx.callout, { color: c.muted, fontWeight: '700' }]}>{paidCurrency}</Text>
            </View>
          </Row>
        </Section>

        <View style={[styles.estimate, { backgroundColor: c.card, borderColor: c.border }]}>
          {worth ? (
            <>
              <Text style={[tx.headline, { color: c.text }]}>{t('collect.worth', { amount: formatMoney(worth.value * quantity, worth.currency) })}</Text>
              <Text style={[tx.callout, { color: c.muted }]}>{t('collect.keep', { amount: formatMoney(worth.value * (1 - SELL_FEE) * quantity, worth.currency) })}</Text>
            </>
          ) : <Text style={[tx.callout, { color: c.muted }]}>{t('collect.noPrice')}</Text>}
        </View>

        {error && (
          <View style={[styles.error, { backgroundColor: c.badBg }]}>
            <Ionicons name="alert-circle" size={18} color={c.bad} />
            <Text style={[tx.callout, { color: c.bad, flex: 1 }]}>{error}</Text>
          </View>
        )}

        <Pressable onPress={onSave} disabled={busy} style={({ pressed }) => [styles.primary, { backgroundColor: c.brass, opacity: pressed || busy ? 0.75 : 1 }]}>
          {save.isPending ? <ActivityIndicator color={c.onBrass} /> : (
            <>
              <Ionicons name="albums" size={18} color={c.onBrass} />
              <Text style={[styles.primaryText, { color: c.onBrass }]}>{t(existing ? 'collect.save' : 'collection.add')}</Text>
            </>
          )}
        </Pressable>
        {existing && (
          <Pressable onPress={onRemove} disabled={busy} style={({ pressed }) => [styles.secondary, { borderColor: c.outline, opacity: pressed || busy ? 0.7 : 1 }]}>
            <Text style={{ color: c.bad, fontWeight: '700', fontSize: 16 }}>{t('collect.remove')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function StepButton({ icon, onPress, disabled }: { icon: 'add' | 'remove'; onPress: () => void; disabled: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} accessibilityLabel={icon === 'add' ? '+' : '−'}
      style={({ pressed }) => [styles.step, { backgroundColor: c.fill, borderColor: c.outline, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}>
      <Ionicons name={icon} size={18} color={c.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.xl },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 44, height: 61, borderRadius: 4 },
  pad: { padding: space.md, gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  step: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  qty: { fontSize: 18, fontWeight: '800', minWidth: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
  inputBox: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.md, height: 40, width: 160 },
  input: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '700', textAlign: 'right' },
  estimate: { padding: space.lg, borderRadius: radius.lg, borderWidth: 1, gap: 4 },
  error: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md },
  primary: { flexDirection: 'row', gap: space.sm, height: 54, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 17, fontWeight: '800' },
  secondary: { height: 50, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
