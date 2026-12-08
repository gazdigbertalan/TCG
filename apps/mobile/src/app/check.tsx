import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CardImage, lowRes } from '../components/CardImage';
import { useT } from '../i18n';
import { usePriceCheck } from '../lib/api';
import { gradeLabel } from '../lib/format';
import { canReadPictures, pickAndReadPicture, readPicture } from '../lib/scanner';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { PriceCheckCard, PriceCheckInput, PriceCheckItem, PriceCheckResult } from '../lib/types';

/** a shared link with nothing else: the post itself stays on the other site, and we do not fetch it */
const onlyLink = (text: string) => /^\s*https?:\/\/\S+\s*$/.test(text);

/**
 * Card identification from text: typed, pasted, shared to the app or read from a screenshot → the card(s) and
 * grade, each opening its card page. No prices are read or compared. The text is sent for the check and not kept.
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

  /** re-check with the printing the user picked */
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
            {result.items.map((item, i) => (
              <ItemCard key={`${item.card.id}|${item.gradeKey}|${i}`} item={item}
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

function ItemCard({ item, onOpen }: { item: PriceCheckItem; onOpen: () => void }) {
  const c = useColors();
  const t = useT();
  const { card } = item;
  const number = card.setOfficialCount ? `${card.number}/${card.setOfficialCount}` : card.number;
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
      <Pressable onPress={onOpen} style={({ pressed }) => [styles.open, { borderColor: c.outline, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={[tx.headline, { color: c.accent }]}>{t('check.openCard')}</Text>
      </Pressable>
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
  open: { height: 44, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, borderWidth: 1 },
  choiceImg: { width: 40, height: 56, borderRadius: 4 },
});
