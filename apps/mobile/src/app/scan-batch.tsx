import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardImage, lowRes } from '../components/CardImage';
import { useT } from '../i18n';
import { ApiError, useImageMatch, useImageMatchMulti, useSaveCollectionItem, useScanMatch, useScanRerank, useScanWarmUp } from '../lib/api';
import { formatMoney } from '../lib/format';
import { addScanLog, isScanTestMode, type ScanVerdict } from '../lib/scanlog';
import { canMatchImage, cardCutouts, cardPhoto, pickPictures, readPicture, smallCardPhoto } from '../lib/scanner';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { ScanMatch } from '../lib/types';

type Item = {
  key: string;
  uri: string;
  name: string;
  /** the card's place in a picture of several: k of n (reading order) */
  k?: number;
  n?: number;
  state: 'waiting' | 'reading' | 'done' | 'failed';
  m?: ScanMatch;
  read?: string;
  /** the candidate the user marked as right (0 = the first) */
  pick: number;
  added?: boolean;
  verdict?: ScanVerdict;
  /** the page match failed and the single match stood in (why, for the test log) */
  fellBack?: string;
  /** test mode: the tester marked the picture's own first guess (before the text moved one) as the exact card */
  beforeRight?: boolean;
  /** the card's own text moved another guess to the top */
  reranked?: boolean;
  /** the first guess before the text moved one (test log) */
  before?: string;
  /** the text named the card, the picture picked its printing */
  named?: boolean;
  /** test log: the first lines the phone read off the card, raw */
  rawLines?: string;
  /** what the card's text agreed with when it changed the order, and where that guess stood in the picture's list */
  why?: string;
  fromRank?: number;
  /** this card's own time (its share of the request plus its reading), and the whole picture's, ms */
  ms?: number;
  batchMs?: number;
};

/** picture guesses per card the card's own text may choose from (only the first 3 are shown) */
const GUESSES = 50;

/** test mode: the exact printing (name, set, number) at that place; or only the name right; or nothing */
const VERDICTS: [ScanVerdict, string][] = [
  ['first', '1. pontos'], ['second', '2. pontos'], ['third', '3. pontos'],
  ['name1', 'Név jó (1.), kiadás nincs'], ['name', 'Név a 3 között, kiadás nincs'], ['none', 'Nincs köztük'],
];
const label = (x: { name: string; set: { name: string }; number: string }) => `${x.name} | ${x.set.name} ${x.number}`;

/**
 * Several gallery pictures at once: the user picks up to 30, they are recognised one after the other, and the list
 * shows the best guesses to check, correct and add to the collection. A picture may hold several cards (a binder
 * page, cards laid out on a table): each gets its own row.
 * In scanner test mode every row asks how it did instead, and the answer goes to the test log with the file name.
 */
export default function ScanBatchScreen() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const imageMatch = useImageMatch();
  const multiMatch = useImageMatchMulti();
  const rerank = useScanRerank();
  const textMatch = useScanMatch();
  const warmUp = useScanWarmUp();
  const save = useSaveCollectionItem();
  const [items, setItems] = useState<Item[]>([]);
  const [picking, setPicking] = useState(true);
  const [testMode, setTestMode] = useState(false);
  const alive = useRef(true);

  const patch = (key: string, p: Partial<Item>) => setItems((all) => all.map((x) => (x.key === key ? { ...x, ...p } : x)));
  /** the picture's placeholder row becomes one row per card found in it */
  const replace = (key: string, rows: Item[]) => setItems((all) => all.flatMap((x) => (x.key === key ? rows : [x])));
  const batch = useRef(0);

  const pick = async () => {
    setPicking(true);
    if (canMatchImage) warmUp();
    const pics = await pickPictures(30).catch(() => []);
    setPicking(false);
    if (!pics.length) { if (!items.length) router.back(); return; }
    // read the switch here: the first pick starts before the screen's own test-mode state has loaded
    const debug = await isScanTestMode().catch(() => false);
    const b = ++batch.current;
    const keys = pics.map((_, k) => `${b}:${k}`);
    setItems((all) => [...all, ...pics.map((p, k) => ({ ...p, key: keys[k]!, state: 'waiting' as const, pick: 0 }))]);
    // one at a time: the server matches one picture after the other anyway, and the list fills in order
    for (let k = 0; k < pics.length && alive.current; k++) {
      const key = keys[k]!, pic = pics[k]!;
      patch(key, { state: 'reading' });
      try {
        const [lines, image] = await Promise.all([
          readPicture(pic.uri).catch(() => [] as string[]),
          // 1024 px: a binder page holds up to 16 small cards (8 real binder photos: 75% right at 768 px, 80% at 1024)
          canMatchImage ? cardPhoto(pic.uri, undefined, 2048) : Promise.resolve(null),
        ]);
        if (!image && !lines.length) { patch(key, { state: 'failed' }); continue; }
        const readOf = (m: ScanMatch) => {
          const p = m.parsed;
          return [p?.names?.[0], p?.number ? `${p.number}${p.setTotal ? `/${p.setTotal}` : ''}` : ''].filter(Boolean).join(' · ');
        };
        // every card in the picture; an older server without it: the single match
        // (the test log says when the page match failed and the single match stood in: a server restarting, …)
        let fellBack = '';
        const found = image ? await multiMatch(image, lines, GUESSES, debug).catch(async (e: unknown) => {
          fellBack = `több lapos felismerés hiba (${e instanceof Error ? e.message.slice(0, 60) : 'ismeretlen'}), egy lapos tartalék`;
          return [await imageMatch(image, lines, false)];
        }) : [await textMatch(lines)];
        const cards = found.filter((m) => m.candidates.length);
        if (!cards.length) { patch(key, { state: 'failed' }); continue; }
        const reqMs = cards[0]?.ms;
        replace(key, cards.map((m, j) => ({
          ...pic, key: `${key}:${j}`, state: 'done' as const, m, pick: 0,
          before: m.candidates[0] ? label(m.candidates[0]) : undefined, batchMs: reqMs, ms: reqMs != null ? Math.round(reqMs / cards.length) : undefined,
          read: cards.length > 1 ? '' : readOf(m), ...(cards.length > 1 ? { k: j + 1, n: cards.length } : {}), fellBack,
        })));
        // a binder page: the picture's text cannot be split by card, so each unsure card is cut out of the full
        // photo and read on its own; that text decides among the card's own picture guesses
        if (cards.length > 1) {
          const cuts = await cardCutouts(pic.uri, cards.map((m) => m.quad)).catch(() => cards.map(() => null));
          for (const [j, m] of cards.entries()) {
            if (!alive.current) break;
            if (m.confident || !cuts[j]) continue;
            const t1 = Date.now();
            try {
              const cardLines = await readPicture(cuts[j]!);
              if (!cardLines.length) continue;
              const r = await rerank(m.candidates.slice(0, GUESSES).map((c) => c.id), cardLines, await smallCardPhoto(cuts[j]!));
              // cards the text named that the picture had missed come with the answer
              const byId = new Map([...(r.added ?? []), ...m.candidates].map((c) => [c.id, c]));
              const ordered = r.changed ? r.order.map((id) => byId.get(id)!).filter(Boolean) : m.candidates;
              patch(`${key}:${j}`, {
                m: { ...m, candidates: ordered }, read: r.read, reranked: r.changed, named: !!r.added?.length, rawLines: cardLines.slice(0, 60).join(' / '), why: r.why, fromRank: r.fromRank,
                ms: reqMs != null ? Math.round(reqMs / cards.length + Date.now() - t1) : undefined,
              });
            } catch { /* keep the picture's order */ }
          }
        }
      } catch {
        patch(key, { state: 'failed' });
      }
    }
  };

  useEffect(() => {
    isScanTestMode().then(setTestMode).catch(() => {});
    void pick();
    return () => { alive.current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addOne = async (key: string) => {
    const it = items.find((x) => x.key === key);
    const card = it?.m?.candidates[it.pick];
    if (!it || !card || it.added) return true;
    try {
      await save.mutateAsync({ cardId: card.id, input: { gradeKey: 'raw', condition: 'nm', quantity: 1 } });
      patch(key, { added: true });
      return true;
    } catch (e) {
      Alert.alert(e instanceof ApiError && e.status === 403 ? t('collection.planLimit') : t('watch.saveFailed'));
      return false;
    }
  };
  const addable = items.filter((x) => x.state === 'done' && !x.added);
  const addAll = () => Alert.alert(t('scan.batchAddAllTitle', { count: addable.length }), t('scan.batchAddAllBody'), [
    { text: t('scan.batchCancel'), style: 'cancel' },
    { text: t('scan.batchAdd'), onPress: async () => { for (const x of addable) if (!(await addOne(x.key))) break; } },
  ]);

  const judge = async (key: string, verdict: ScanVerdict) => {
    const it = items.find((x) => x.key === key);
    if (!it?.m || it.verdict) return;
    await addScanLog({
      at: new Date().toISOString(), source: 'gallery', read: it.read ?? '', confident: it.m.confident,
      similarity: it.m.similarity ?? null, via: it.m.via, ms: it.ms ?? it.m.ms, batchMs: it.batchMs, before: it.before, beforeRight: it.beforeRight, verdict,
      basis: it.m.via === 'text' ? 'csak szoveg' : it.named ? 'szoveg (nev) + kep (kiadas)' : it.reranked ? 'kep+szoveg' : 'kep',
      textWhy: it.reranked ? ({ number: 'lapszam', name: 'nev', 'hp+moves': 'HP+tamadas', named: 'nev (kepes tippek kozott nem volt)' } as Record<string, string>)[it.why ?? ''] ?? it.why : undefined,
      fromRank: it.reranked ? it.fromRank : undefined,
      candidates: it.m.candidates.slice(0, 3).map(label),
      price1: it.m.candidates[0]?.priceHint ? `${it.m.candidates[0].priceHint.value.toFixed(2)} ${it.m.candidates[0].priceHint.currency} ${it.m.candidates[0].priceHint.source ?? ''}`.trim() : '',
      note: [it.name, it.n ? `${it.k}/${it.n}. lap` : '', it.reranked ? 'a lap szövege átrendezte' : '', it.m?.debugId ? `kép: ${it.m.debugId}` : '', it.fellBack ?? '', it.rawLines ? `olvasott: ${it.rawLines}` : ''].filter(Boolean).join(' · '),
    }).catch(() => {});
    patch(key, { verdict });
  };

  /** test mode: a card in the picture that got no row (the scanner did not find it) still counts */
  const [missed, setMissed] = useState(0);
  const addMissed = async () => {
    const last = [...items].reverse().find((x) => x.state === 'done');
    await addScanLog({ at: new Date().toISOString(), source: 'gallery', read: '', confident: false, similarity: null, verdict: 'missed', candidates: [], note: [last?.name, 'kimaradt lap'].filter(Boolean).join(' · ') }).catch(() => {});
    setMissed((x) => x + 1);
  };

  const done = items.filter((x) => x.state === 'done' || x.state === 'failed').length;
  // what the recognised cards are worth together (market trend of the highlighted card), when all in one currency
  // cards still to check are counted apart, so one wrong expensive guess cannot hide in the total
  const priced = items.flatMap((x) => (x.state === 'done' && x.m?.candidates[x.pick]?.priceHint ? [{ h: x.m.candidates[x.pick]!.priceHint!, sure: x.m.confident || x.pick > 0 }] : []));
  const cur = priced[0]?.h.currency;
  const oneCurrency = priced.length > 0 && priced.every((p) => p.h.currency === cur);
  const sum = (sure: boolean) => priced.filter((p) => p.sure === sure).reduce((a, p) => a + p.h.value, 0);
  const total = oneCurrency ? formatMoney(sum(true) + sum(false), cur!) : null;
  const toCheck = oneCurrency && priced.some((p) => !p.sure) ? formatMoney(sum(false), cur!) : null;
  const busy = done < items.length;

  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      <Stack.Screen options={{ title: t('scan.batchTitle') }} />
      <View style={[styles.head, { borderColor: c.border }]}>
        {busy && <ActivityIndicator color={c.brass} size="small" />}
        <Text style={[tx.callout, { color: c.text, fontWeight: '700', flex: 1 }]}>
          {items.length ? t('scan.batchProgress', { done, total: items.length }) : t('scan.reading')}
        </Text>
        {!testMode && total && (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: c.text, fontWeight: '700' }}>{t('scan.batchTotal', { total })}</Text>
            {toCheck && <Text style={[tx.caption, { color: c.muted }]}>{t('scan.batchTotalCheck', { total: toCheck })}</Text>}
          </View>
        )}
        {testMode && (
          <Pressable onPress={addMissed} hitSlop={8} disabled={busy}>
            <Text style={{ color: '#B8860B', fontWeight: '800', fontSize: 12 }}>TESZTMÓD · + kimaradt lap{missed ? ` (${missed})` : ''}</Text>
          </Pressable>
        )}
      </View>
      {!testMode && items.length > 0 && <Text style={[tx.caption, { color: c.muted, paddingHorizontal: space.lg, paddingTop: space.sm }]}>{t('scan.batchTapToPick')}</Text>}
      <Text style={[tx.caption, { color: c.muted, paddingHorizontal: space.lg, paddingTop: space.sm }]}>{t('scan.batchTips')}</Text>
      <FlatList
        data={items}
        keyExtractor={(x) => x.key}
        contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: insets.bottom + 120 }}
        renderItem={({ item: it }) => (
          <View style={[styles.row, { backgroundColor: c.card, borderColor: c.border }]}>
            <Image source={{ uri: it.uri }} style={styles.photo} resizeMode="cover" />
            <View style={{ flex: 1, gap: space.xs }}>
              <View style={styles.inline}>
                {it.state === 'reading' && <ActivityIndicator size="small" color={c.brass} />}
                {it.state === 'done' && (
                  <Text style={{ color: it.m?.confident ? '#2E8B57' : '#B8860B', fontWeight: '800', fontSize: 12 }}>
                    {it.m?.confident ? t('scan.batchSure') : t('scan.batchCheck')}
                  </Text>
                )}
                <Text numberOfLines={1} style={[tx.caption, { color: c.muted, flex: 1 }]}>
                  {it.state === 'failed' ? t('scan.batchFailed') : [it.n ? t('scan.batchNth', { k: it.k ?? 1, n: it.n }) : '', it.read ? `„${it.read}”` : ''].filter(Boolean).join(' · ') || it.name}
                </Text>
              </View>
              {it.m?.candidates.slice(0, 3).map((x, k) => (
                <Pressable key={x.id} disabled={testMode || it.added} onPress={() => patch(it.key, { pick: k })}
                  style={[styles.cand, { borderColor: k === it.pick && !testMode ? c.brass : 'transparent' }]}>
                  <CardImage sources={[lowRes(x.imageUrl)]} style={styles.candImg} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: c.text, fontWeight: k === 0 ? '800' : '600' }}>{k + 1}. {x.name}</Text>
                    <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
                      {x.set.name} · #{x.set.officialCount ? `${x.number}/${x.set.officialCount}` : x.number}
                    </Text>
                  </View>
                  {x.priceHint && <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{formatMoney(x.priceHint.value, x.priceHint.currency)}</Text>}
                </Pressable>
              ))}
              {it.state === 'done' && !testMode && (
                <View style={styles.inline}>
                  <Pressable onPress={() => addOne(it.key)} disabled={it.added}
                    style={[styles.btn, { backgroundColor: it.added ? c.border : c.brass }]}>
                    <Text style={{ color: it.added ? c.muted : c.onBrass, fontWeight: '700' }}>{it.added ? t('scan.batchAdded') : t('scan.batchAdd')}</Text>
                  </Pressable>
                  {/* the card page: prices, the live listings to buy from, collection and alert buttons */}
                  <Pressable onPress={() => router.push({ pathname: '/card/[id]', params: { id: it.m!.candidates[it.pick]!.id } })} hitSlop={8}>
                    <Text style={{ color: c.brass, fontWeight: '700' }}>{t('scan.batchOpen')}</Text>
                  </Pressable>
                  <Pressable onPress={() => router.push({ pathname: '/watch/[cardId]', params: { cardId: it.m!.candidates[it.pick]!.id } })} hitSlop={8}>
                    <Text style={{ color: c.brass, fontWeight: '700' }}>{t('scan.batchWatch')}</Text>
                  </Pressable>
                </View>
              )}
              {it.state === 'done' && testMode && (
                <View style={[styles.inline, { flexWrap: 'wrap' }]}>
                  {/* the text moved another card first: was the picture's own first guess the exact card? (then the
                      text spoiled it, whatever the answer below) */}
                  {it.reranked && it.before && it.m && it.before !== label(it.m.candidates[0]!) && (
                    <Pressable disabled={!!it.verdict} onPress={() => patch(it.key, { beforeRight: !it.beforeRight })}
                      style={[styles.btn, { backgroundColor: it.beforeRight ? '#5A4A1A' : c.border, opacity: it.verdict && !it.beforeRight ? 0.5 : 1 }]}>
                      <Text style={{ color: '#fff', fontWeight: '700' }}>{`${it.beforeRight ? '✓ ' : ''}Szöveg előtt ez volt, és pontos: ${it.before}`}</Text>
                    </Pressable>
                  )}
                  {VERDICTS.filter(([v], k) => k >= 3 || k < (it.m?.candidates.length ?? 0)).map(([v, label]) => (
                    <Pressable key={v} disabled={!!it.verdict} onPress={() => judge(it.key, v)}
                      style={[styles.btn, { backgroundColor: it.verdict === v ? '#2A4A35' : it.verdict ? c.border : v === 'none' ? '#5A2A2A' : '#2A4A35', opacity: it.verdict && it.verdict !== v ? 0.5 : 1 }]}>
                      <Text style={{ color: '#fff', fontWeight: '700' }}>{it.verdict === v ? `✓ ${label}` : label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          </View>
        )}
      />
      <View style={[styles.foot, { paddingBottom: insets.bottom + space.md, backgroundColor: c.bg, borderColor: c.border }]}>
        <Pressable onPress={pick} disabled={picking || busy} style={[styles.btn, styles.footBtn, { borderColor: c.brass, borderWidth: 1, opacity: picking || busy ? 0.5 : 1 }]}>
          <Ionicons name="images-outline" size={16} color={c.brass} />
          <Text style={{ color: c.brass, fontWeight: '700' }}>{t('scan.batchPick')}</Text>
        </Pressable>
        {!testMode && addable.length > 0 && !busy && (
          <Pressable onPress={addAll} style={[styles.btn, styles.footBtn, { backgroundColor: c.brass }]}>
            <Text style={{ color: c.onBrass, fontWeight: '700' }}>{t('scan.batchAddAll', { count: addable.length })}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth },
  photo: { width: 64, height: 90, borderRadius: radius.sm, backgroundColor: '#222' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cand: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 2, borderRadius: radius.sm, padding: 2 },
  candImg: { width: 30, height: 42, borderRadius: 3 },
  btn: { paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', gap: 6 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: space.sm, padding: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  footBtn: { flex: 1, justifyContent: 'center', paddingVertical: space.sm },
});
