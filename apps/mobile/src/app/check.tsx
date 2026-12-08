import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CardImage, lowRes } from '../components/CardImage';
import { useT } from '../i18n';
import { usePriceCheck } from '../lib/api';
import { formatMoney, gradeLabel } from '../lib/format';
import { usePrefs } from '../lib/prefs';
import { canReadPictures, pickAndReadPicture, readPicture } from '../lib/scanner';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { PriceCheckCard, PriceCheckInput, PriceCheckItem, PriceCheckResult } from '../lib/types';

const SOURCE: Record<string, string> = { cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer', pricecharting: 'PriceCharting' };

/** a shared link with nothing else: the post itself stays on the other site, and we do not fetch it */
const onlyLink = (text: string) => /^\s*https?:\/\/\S+\s*$/.test(text);

/** "120 000", "120.000", "89,90" → number */
function parseAmount(s: string): number | null {
  let t = s.replace(/[\s ]/g, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * "Is this a good price?": a sale post or screenshot shared to the app (or picked / pasted here) → the card,
 * its grade and the asked price → compared with the market. The text is sent for the check and not kept.
 */
export default function CheckScreen() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ text?: string; imageUri?: string }>();
  const check = usePriceCheck();
  const [text, setText] = useState('');
  const [status, setStatus] = useState<'idle' | 'reading' | 'checking'>('idle');
  const [result, setResult] = useState<PriceCheckResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [linkOnly, setLinkOnly] = useState(false);
  const handled = useRef('');

  const run = async (input: PriceCheckInput) => {
    setStatus('checking'); setFailed(false);
    try { return await check(input); } catch { setFailed(true); return null; } finally { setStatus('idle'); }
  };

  const start = async (body: string) => {
    setText(body); setResult(null); setLinkOnly(false);
    if (onlyLink(body)) { setLinkOnly(true); return; }
    if (!body.trim()) return;
    const r = await run({ text: body });
    if (r) setResult(r);
  };

  const fromPicture = async (read: () => Promise<string[] | null>) => {
    setStatus('reading'); setResult(null); setFailed(false); setLinkOnly(false);
    try {
      const lines = await read();
      if (lines == null) { setStatus('idle'); return; } // picker cancelled
      await start(lines.join('\n'));
      if (!lines.length) setResult({ currency: '', fxDate: null, items: [], alternatives: [], prices: [], language: 'en' });
    } catch {
      setStatus('idle'); setFailed(true);
    }
  };

  // something shared from another app
  useEffect(() => {
    const key = `${params.imageUri ?? ''}|${params.text ?? ''}`;
    if (key === '|' || handled.current === key) return;
    handled.current = key;
    if (params.imageUri && canReadPictures) fromPicture(() => readPicture(params.imageUri!));
    else if (params.text) start(params.text);
  }, [params.imageUri, params.text]); // eslint-disable-line react-hooks/exhaustive-deps

  /** re-check one item (another card, or a price typed in) and put the answer in its place */
  const recheck = async (index: number | null, input: Omit<PriceCheckInput, 'text'>) => {
    const r = await run({ text, ...input });
    if (!r) return;
    if (index == null || !result) return setResult(r);
    const item = r.items[0];
    if (item) setResult({ ...result, items: result.items.map((x, i) => (i === index ? item : x)) });
  };

  const busy = status !== 'idle';
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: t('check.title') }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xl * 2 }} keyboardShouldPersistTaps="handled">
        <Text style={[tx.body, { color: c.muted }]}>{t('check.intro')}</Text>

        {Platform.OS !== 'web' && (
          canReadPictures
            ? (
              <Pressable onPress={() => fromPicture(async () => (await pickAndReadPicture())?.lines ?? null)} disabled={busy}
                style={({ pressed }) => [styles.secondary, { borderColor: c.outline, backgroundColor: c.card, opacity: pressed || busy ? 0.7 : 1 }]}>
                <Ionicons name="image-outline" size={20} color={c.accent} />
                <Text style={[tx.headline, { color: c.accent }]}>{t('check.pickImage')}</Text>
              </Pressable>
            )
            : <Note icon="information-circle" text={t('check.needsUpdate')} />
        )}

        <View style={{ gap: space.sm }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t('check.pastePlaceholder')}
            placeholderTextColor={c.faint}
            multiline
            textAlignVertical="top"
            style={[styles.paste, { color: c.text, backgroundColor: c.card, borderColor: c.outline }]}
          />
          <Pressable onPress={() => start(text)} disabled={busy || !text.trim()}
            style={({ pressed }) => [styles.primary, { backgroundColor: c.brass, opacity: pressed || busy || !text.trim() ? 0.6 : 1 }]}>
            <Text style={[styles.primaryText, { color: c.onBrass }]}>{t('check.check')}</Text>
          </Pressable>
        </View>

        {busy && (
          <View style={styles.statusRow}>
            <ActivityIndicator color={c.accent} />
            <Text style={[tx.callout, { color: c.muted }]}>{t(status === 'reading' ? 'check.reading' : 'check.checking')}</Text>
          </View>
        )}
        {failed && <Text style={[tx.callout, { color: c.bad }]}>{t('card.loadFailed')}</Text>}
        {linkOnly && <Note icon="link" text={t('check.onlyLink')} />}

        {result && !busy && (
          <View style={{ gap: space.md }}>
            {result.language !== 'en' && <Note icon="language" text={t('check.notEnglish')} />}
            {result.bundle && <BundleCard b={result.bundle} />}
            {result.items.map((item, i) => (
              <ItemCard key={`${item.card.id}|${item.gradeKey}|${i}`} item={item}
                onPrice={(price) => recheck(i, { cardId: item.card.id, gradeKey: item.gradeKey, price })}
                onOpen={() => router.push({ pathname: '/card/[id]', params: { id: item.card.id } })} />
            ))}
            {result.alternatives.length > 0 && (
              <View style={{ gap: space.sm }}>
                <Text style={[tx.callout, { color: c.muted, fontWeight: '700' }]}>{t('check.pickPrinting')}</Text>
                {result.alternatives.map((a) => (
                  <CardChoice key={a.id} card={a} onPress={() => recheck(null, { cardId: a.id })} />
                ))}
              </View>
            )}
            {result.items.length === 0 && result.alternatives.length === 0 && (
              <View style={{ gap: 4 }}>
                <Text style={[tx.headline, { color: c.text }]}>{t('check.nothing')}</Text>
                <Text style={[tx.callout, { color: c.muted }]}>{t('check.nothingBody')}</Text>
              </View>
            )}
          </View>
        )}
        <Text style={[tx.caption, { color: c.faint }]}>{t('check.footnote')}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function BundleCard({ b }: { b: NonNullable<PriceCheckResult['bundle']> }) {
  const c = useColors();
  const t = useT();
  const v = b.verdict;
  const [fg, bg, word] = !v ? [c.muted, c.fill, ''] : v.label === 'underpriced' ? [c.good, c.goodBg, t('check.verdictGood')]
    : v.label === 'overpriced' ? [c.bad, c.badBg, t('check.verdictHigh')] : [c.text, c.fill, t('check.verdictFair')];
  const pct = v ? `${v.diffPct > 0 ? '+' : v.diffPct < 0 ? '−' : '±'}${Math.abs(v.diffPct)}%` : '';
  return (
    <View style={[styles.item, { backgroundColor: c.card, borderColor: c.border }]}>
      <Text style={[tx.headline, { color: c.text }]}>{t('check.bundleTitle', { count: b.count })}</Text>
      {v && (
        <View style={[styles.verdict, { backgroundColor: bg }]}>
          <Text style={[tx.title, { color: fg }]}>{word}</Text>
          <Text style={[tx.callout, { color: fg, fontWeight: '700' }]}>{pct}</Text>
        </View>
      )}
      <View style={{ gap: 6 }}>
        <Line label={t('check.asked')} value={formatMoney(b.asked.display ?? b.asked.value, b.asked.display != null ? b.currency : b.asked.currency)} />
        {b.marketSum != null
          ? <Line label={t('check.bundleMarket')} value={formatMoney(b.marketSum, b.currency)} />
          : <Text style={[tx.callout, { color: c.muted }]}>{t('check.noMarket')}</Text>}
        {b.marketSum != null && b.pricedCount < b.count && (
          <Text style={[tx.caption, { color: c.muted }]}>{t('check.bundlePartial', { priced: b.pricedCount, count: b.count })}</Text>
        )}
      </View>
    </View>
  );
}

function Part({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[tx.caption, { color: c.muted }]}>{label}</Text>
      <Text style={[tx.caption, { color: c.muted }]}>{value}</Text>
    </View>
  );
}

function ItemCard({ item, onPrice, onOpen }: { item: PriceCheckItem; onPrice: (p: { value: number; currency: string }) => void; onOpen: () => void }) {
  const c = useColors();
  const t = useT();
  const { currency } = usePrefs();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState('');
  const { card, asked, market, verdict, lowestAsk } = item;
  const number = card.setOfficialCount ? `${card.number}/${card.setOfficialCount}` : card.number;
  const askBased = market?.priceType === 'ask_median';
  const [fg, bg, word] = !verdict ? [c.muted, c.fill, '']
    : verdict.label === 'underpriced' ? [c.good, c.goodBg, t('check.verdictGood')]
    : verdict.label === 'overpriced' ? [c.bad, c.badBg, t('check.verdictHigh')]
    : [c.text, c.fill, t('check.verdictFair')];
  const pct = verdict ? `${verdict.diffPct > 0 ? '+' : verdict.diffPct < 0 ? '−' : '±'}${Math.abs(verdict.diffPct)}%` : '';
  const diffLabel = verdict ? t(askBased
    ? (verdict.label === 'underpriced' ? 'deal.belowAsks' : verdict.label === 'overpriced' ? 'deal.aboveAsks' : 'deal.fair')
    : (verdict.label === 'underpriced' ? 'deal.underMarket' : verdict.label === 'overpriced' ? 'deal.overMarket' : 'deal.fair')) : '';
  const submit = () => {
    const v = parseAmount(amount);
    if (v == null) return;
    setEditing(false);
    onPrice({ value: v, currency });
  };

  return (
    <View style={[styles.item, { backgroundColor: c.card, borderColor: c.border }]}>
      <Pressable onPress={onOpen} style={({ pressed }) => [styles.itemHead, { opacity: pressed ? 0.8 : 1 }]}>
        <CardImage sources={[lowRes(card.imageUrl)]} style={styles.itemImg} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[tx.headline, { color: c.text }]} numberOfLines={2}>{card.name}</Text>
          <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>{card.setName} · #{number}</Text>
          <View style={[styles.grade, { backgroundColor: c.fill }]}>
            <Text style={[tx.caption, { color: c.text, fontWeight: '800' }]}>{gradeLabel(item.gradeKey)}</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.faint} />
      </Pressable>
      {item.match === 'guess' && <Note icon="help-circle" text={t('check.guess')} />}

      {verdict && (
        <View style={[styles.verdict, { backgroundColor: bg }]}>
          <Text style={[tx.title, { color: fg }]}>{word}</Text>
          <Text style={[tx.callout, { color: fg, fontWeight: '700' }]}>{pct} {diffLabel}</Text>
        </View>
      )}

      <View style={{ gap: 6 }}>
        {asked && (
          <Line label={t('check.asked')}
            value={formatMoney(asked.display ?? asked.value, asked.display != null ? currency : asked.currency)}
            hint={asked.currency !== currency ? formatMoney(asked.value, asked.currency) : undefined}
            action={{ label: t('check.changePrice'), onPress: () => setEditing(true) }} />
        )}
        {market
          ? <Line label={askBased ? t('sealed.typicalAsk') : t('check.market')} value={formatMoney(market.value, market.currency)}
              hint={askBased ? undefined : SOURCE[market.source] ?? market.source} />
          : <Text style={[tx.callout, { color: c.muted }]}>{t('check.noMarket')}</Text>}
        {lowestAsk && (
          <View style={[styles.cheapest, { borderColor: c.border }]}>
            <Line label={t('check.lowestEbay')} value={formatMoney(lowestAsk.value, lowestAsk.currency)}
              action={{ label: 'eBay', onPress: () => Linking.openURL(lowestAsk.url) }} />
            {lowestAsk.price != null && (
              <View style={{ gap: 2 }}>
                <Part label={t('check.partItem')} value={formatMoney(lowestAsk.price, lowestAsk.currency)} />
                {lowestAsk.shipping != null && <Part label={t('check.partShipping')} value={formatMoney(lowestAsk.shipping, lowestAsk.currency)} />}
                {!!lowestAsk.vat && <Part label={t('check.partVat', { rate: lowestAsk.vatRate ?? 0 })} value={formatMoney(lowestAsk.vat, lowestAsk.currency)} />}
                {!!lowestAsk.duty && <Part label={t('check.partDuty')} value={formatMoney(lowestAsk.duty, lowestAsk.currency)} />}
              </View>
            )}
            {lowestAsk.askedDiffPct != null && (
              <Text style={[tx.callout, { color: lowestAsk.askedDiffPct <= 0 ? c.good : c.bad, fontWeight: '700' }]}>
                {t(lowestAsk.askedDiffPct <= 0 ? 'check.cheaperThanEbay' : 'check.dearerThanEbay', { pct: Math.abs(lowestAsk.askedDiffPct) })}
              </Text>
            )}
          </View>
        )}
      </View>

      {(!asked || editing) && (
        <View style={{ gap: 6 }}>
          {!asked && <Text style={[tx.callout, { color: c.text, fontWeight: '600' }]}>{t('check.noPrice')}</Text>}
          <View style={[styles.priceRow, { borderColor: c.outline, backgroundColor: c.bg }]}>
            <TextInput value={amount} onChangeText={setAmount} onSubmitEditing={submit} keyboardType="decimal-pad" returnKeyType="done"
              placeholder={t('check.enterPrice', { currency })} placeholderTextColor={c.faint} style={[styles.priceInput, { color: c.text }]} />
            <Pressable onPress={submit} style={({ pressed }) => [styles.priceBtn, { backgroundColor: c.brass, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={{ color: c.onBrass, fontWeight: '800' }}>{t('check.check')}</Text>
            </Pressable>
          </View>
        </View>
      )}

      <Pressable onPress={onOpen} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
        <Text style={[tx.callout, { color: c.accent, fontWeight: '700' }]}>{t('check.openCard')}</Text>
      </Pressable>
    </View>
  );
}

function Line({ label, value, hint, action }: { label: string; value: string; hint?: string; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  return (
    <View style={styles.line}>
      <Text style={[tx.callout, { color: c.muted, flex: 1 }]}>{label}{hint ? ` · ${hint}` : ''}</Text>
      <Text style={[tx.callout, { color: c.text, fontWeight: '800', fontVariant: ['tabular-nums'] }]}>{value}</Text>
      {action && (
        <Pressable onPress={action.onPress} hitSlop={8}>
          <Text style={[tx.caption, { color: c.accent, fontWeight: '700' }]}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

function CardChoice({ card, onPress }: { card: PriceCheckCard; onPress: () => void }) {
  const c = useColors();
  const number = card.setOfficialCount ? `${card.number}/${card.setOfficialCount}` : card.number;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.choice, { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.8 : 1 }]}>
      <CardImage sources={[lowRes(card.imageUrl)]} style={styles.choiceImg} />
      <View style={{ flex: 1 }}>
        <Text style={[tx.headline, { color: c.text }]} numberOfLines={1}>{card.name}</Text>
        <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>{card.setName} · #{number}{card.releaseDate ? ` · ${card.releaseDate.slice(0, 4)}` : ''}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.faint} />
    </Pressable>
  );
}

function Note({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const c = useColors();
  return (
    <View style={[styles.note, { backgroundColor: c.warnBg }]}>
      <Ionicons name={icon} size={18} color={c.warnText} />
      <Text style={[tx.callout, { color: c.warnText, flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cheapest: { gap: 6, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  secondary: { height: 52, borderRadius: radius.lg, borderWidth: 1, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center' },
  paste: { minHeight: 110, maxHeight: 220, borderWidth: 1, borderRadius: radius.lg, padding: space.md, fontSize: 15 },
  primary: { height: 52, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 17, fontWeight: '800' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  note: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.md, alignItems: 'center' },
  item: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.md },
  itemHead: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  itemImg: { width: 64, height: 89, borderRadius: 5 },
  grade: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginTop: 2 },
  verdict: { borderRadius: radius.md, padding: space.md, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  priceRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md, overflow: 'hidden', height: 48 },
  priceInput: { flex: 1, minWidth: 0, fontSize: 16, paddingHorizontal: space.md },
  priceBtn: { height: 48, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, borderWidth: 1 },
  choiceImg: { width: 40, height: 56, borderRadius: 4 },
});
