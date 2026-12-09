import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DemoBanner } from '../../components/DemoBanner';
import { DEFAULT_FILTER, ListingFilters, SortToggle } from '../../components/ListingFilters';
import { ListingRow } from '../../components/ListingRow';
import { PriceHistory } from '../../components/PriceHistory';
import { EmptyState } from '../../components/ui/EmptyState';
import { Row, Section } from '../../components/ui/Section';
import { ListingSkeleton, Skeleton } from '../../components/ui/Skeleton';
import { useCard, useCardListings, useCollection, useForceRefreshCard, useWatches, useDealLabels } from '../../lib/api';
import { formatMoney, timeAgo } from '../../lib/format';
import { radius, shadow, space, type as tx, useColors } from '../../lib/theme';
import type { CardDetail, ReferencePrice } from '../../lib/types';
import { CardImage, highRes, lowRes } from '../../components/CardImage';
import { useT, type TKey } from '../../i18n';

const SOURCE_LABEL: Record<string, string> = { cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer', pricecharting: 'PriceCharting' };
const PRICE_TYPES = { trend: 1, avg30: 1, avg7: 1, market: 1, low: 1, sold_median: 1 };
const TYPE_ORDER = ['trend', 'market', 'avg30', 'avg7', 'low'];
const PAD = space.lg;

/** A reference price in the user's currency when the server converted it, else in its own. */
const refMoney = (p: ReferencePrice) => (p.display ? formatMoney(p.display.value, p.display.currency) : formatMoney(p.value, p.currency));

/** The headline raw price: Cardmarket trend of the main printing. */
function rawTrend(card: CardDetail): ReferencePrice | null {
  const rank = (v: string) => (v === 'normal' || v === 'holo' ? 0 : 1);
  return card.referencePrices
    .filter((p) => p.gradeKey === 'raw' && p.source === 'cardmarket' && p.priceType === 'trend')
    .sort((a, b) => rank(a.variant) - rank(b.variant))[0] ?? null;
}

export default function CardScreen() {
  const { id, scanned } = useLocalSearchParams<{ id: string; scanned?: string }>();
  const c = useColors();
  const t = useT();
  const dealLabels = useDealLabels();
  const typeLabel = (k: string) => (k in PRICE_TYPES ? t(`card.priceType.${k}` as TKey) : k);
  const gradeLabel = (k: string) => (k.startsWith('G:') ? t('card.anyGrader', { grade: k.slice(2) }) : k.replace(':', ' '));
  const insets = useSafeAreaInsets();
  const { data: card, isLoading, error } = useCard(id);
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const [showRefs, setShowRefs] = useState(false);
  const listings = useCardListings(id, filter);
  const router = useRouter();
  const watched = (useWatches(id).data?.items.length ?? 0) > 0;
  const owned = (useCollection().data?.items ?? []).filter((i) => i.cardId === id).reduce((n, i) => n + i.quantity, 0);
  const forceRefresh = useForceRefreshCard(id, filter);
  const [refreshing, setRefreshing] = useState(false);
  // the header is see-through over the hero; once the hero has scrolled away it turns solid, so the filters and
  // listings do not run under the status bar and the heart
  const [solid, setSolid] = useState(false);
  const onRefresh = () => { setRefreshing(true); forceRefresh().catch(() => {}).finally(() => setRefreshing(false)); };

  const header = (
    <Stack.Screen options={{
      title: solid ? card?.name ?? '' : '', headerTransparent: true, headerShadowVisible: false, headerTintColor: c.onChrome,
      headerTitleStyle: { color: c.onChrome }, headerStyle: { backgroundColor: solid ? c.chrome : 'transparent' },
      headerRight: () => (
        <Pressable
          onPress={() => router.push({ pathname: '/watch/[cardId]', params: { cardId: id } })}
          hitSlop={10}
          accessibilityLabel={t(watched ? 'card.editWatch' : 'card.watch')}
          style={[styles.heart, { backgroundColor: watched ? c.brass : c.chromeFill, borderColor: watched ? c.brass : c.chromeBorder }]}
        >
          <Ionicons name={watched ? 'heart' : 'heart-outline'} size={20} color={watched ? c.onBrass : c.onChrome} />
        </Pressable>
      ),
    }} />
  );

  if (isLoading) {
    return (
      <View style={[styles.flex, { backgroundColor: c.bg, alignItems: 'center', gap: space.lg }]}>
        {header}
        <View style={[styles.hero, { paddingTop: insets.top + 56, backgroundColor: c.chrome, alignSelf: 'stretch' }]}>
          <View style={[styles.heroCard, { backgroundColor: c.chromeFill }]} />
        </View>
        <Skeleton width="50%" height={24} />
        <Skeleton width="35%" />
      </View>
    );
  }
  if (error || !card) {
    return (
      <View style={[styles.flex, { backgroundColor: c.bg }]}>
        {header}
        <View style={{ height: insets.top + 56, backgroundColor: c.chrome }} />
        <EmptyState icon="alert-circle-outline" title={t('card.notFound')} />
      </View>
    );
  }

  const items = listings.data?.items ?? [];
  // eBay's licence: show how old the listing data is (the last look at eBay; the server drops copies 6 h older)
  const oldestSeen = items.reduce<string | null>((m, l) => (l.lastSeenAt && (!m || l.lastSeenAt > m) ? l.lastSeenAt : m), null);
  const trend = rawTrend(card);
  // a current bid is not a price you can pay now: stats use fixed-price listings only
  const buyable = items.filter((l) => l.listingType !== 'auction');
  const cheapest = buyable.length ? buyable.reduce((m, l) => ((l.converted?.total ?? l.converted?.price ?? Infinity) < (m.converted?.total ?? m.converted?.price ?? Infinity) ? l : m)) : null;
  const best = buyable.filter((l) => l.deal).sort((a, b) => a.deal!.diffPct - b.deal!.diffPct)[0] ?? null;
  const number = card.set.officialCount ? `${card.number}/${card.set.officialCount}` : card.number;

  const groups = new Map<string, ReferencePrice[]>();
  for (const p of card.referencePrices.filter((p) => p.gradeKey === 'raw')) {
    const k = `${p.variant}|${p.source}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const graded = card.referencePrices.filter((p) => p.gradeKey !== 'raw')
    .sort((a, b) => Number(b.gradeKey.split(':')[1] ?? 0) - Number(a.gradeKey.split(':')[1] ?? 0));

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
      scrollEventThrottle={32}
      onScroll={(e) => { const s = e.nativeEvent.contentOffset.y > 240; if (s !== solid) setSolid(s); }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.muted} progressViewOffset={insets.top + 44} />}
    >
      {header}

      {/* Hero: blurred art behind the card */}
      <View style={[styles.hero, { paddingTop: insets.top + 56, backgroundColor: c.chrome }]}>
        <CardImage sources={[lowRes(card.imageUrl)]} style={[StyleSheet.absoluteFill, { opacity: 0.55 }]} blurRadius={40} transition={0} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: c.chrome, opacity: 0.55 }]} />
        <View style={[styles.heroCard, shadow(c, 2)]}>
          <CardImage sources={[highRes(card.imageUrl), lowRes(card.imageUrl)]} placeholder={lowRes(card.imageUrl)} style={styles.heroImage} contentFit="contain" transition={250} label={card.name} />
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.titleBlock}>
          <Text style={[tx.title, { color: c.text, fontSize: 28 }]}>{card.name}</Text>
          <Text style={[tx.body, { color: c.muted }]}>{card.set.name} · #{number}</Text>
          <Text style={[tx.caption, { color: c.muted }]}>
            {[card.rarity, card.set.releaseDate?.slice(0, 4), card.illustrator && t('card.illustrator', { name: card.illustrator })].filter(Boolean).join(' · ')}
          </Text>
        </View>

        {/* Collection: after a scan this is the main action */}
        <Pressable
          onPress={() => router.push({ pathname: '/collect/[cardId]', params: { cardId: id } })}
          style={({ pressed }) => [styles.collect, scanned
            ? { backgroundColor: c.brass, borderColor: c.brass }
            : { backgroundColor: c.card, borderColor: c.outline }, { opacity: pressed ? 0.8 : 1 }]}
        >
          <Ionicons name={owned ? 'albums' : 'add-circle-outline'} size={18} color={scanned ? c.onBrass : c.accent} />
          <Text style={[styles.collectText, { color: scanned ? c.onBrass : c.text }]}>{t('collection.add')}</Text>
          {owned > 0 && (
            <View accessibilityLabel={t('collection.inCollection', { count: owned })}
              style={[styles.ownedBadge, { backgroundColor: scanned ? c.onBrass : c.accentSoft }]}>
              <Text style={{ color: scanned ? c.brass : c.accent, fontWeight: '800', fontSize: 12 }}>×{owned}</Text>
            </View>
          )}
        </Pressable>

        {/* Key numbers */}
        <View style={styles.stats}>
          <Stat label={t('card.rawMarket')} value={trend ? refMoney(trend) : '—'} hint={t(trend ? 'card.cardmarketTrend' : 'card.noData')} />
          {dealLabels && <Stat label={t('card.lowestNow')} value={cheapest?.converted ? formatMoney(cheapest.converted.total ?? cheapest.converted.price, cheapest.converted.currency) : '—'} hint={cheapest ? (cheapest.grader ? `${cheapest.grader} ${cheapest.grade}` : t('common.raw')) : t('search.listingCount', { count: items.length })} />}
          {dealLabels && (
          <Stat
              label={t('card.bestDeal')}
              value={best ? `${best.deal!.diffPct > 0 ? '+' : '−'}${Math.abs(best.deal!.diffPct)}%` : '—'}
              hint={best ? (best.grader ? `${best.grader} ${best.grade}` : t('common.raw')) : t('card.vsMarket')}
              tone={best?.deal!.label === 'underpriced' ? 'good' : undefined}
            />
          )}
        </View>

        <PriceHistory cardId={card.id} inset={PAD} />

        <Section title={`${t('card.liveListings')}${items.length ? ` · ${items.length}` : ''}`} right={<SortToggle value={filter} onChange={setFilter} />} plain>
          <View style={{ gap: space.md }}>
            <ListingFilters value={filter} onChange={setFilter} inset={PAD} />
            {oldestSeen && (
              <Text style={[tx.caption, { color: c.muted, paddingHorizontal: space.xs }]}>{t('card.fromEbay', { ago: timeAgo(oldestSeen) })}</Text>
            )}
            {listings.data?.demo && <DemoBanner />}
            {listings.isLoading && <><ListingSkeleton /><ListingSkeleton /></>}
            {listings.updating && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs }}>
                <ActivityIndicator size="small" color={c.muted} />
                <Text style={[tx.caption, { color: c.muted }]}>{t('card.updating')}</Text>
              </View>
            )}
            {listings.error && <EmptyState icon="cloud-offline-outline" title={t('card.loadFailed')} body={t('card.pullToRetry')} />}
            {listings.data && items.length === 0 && <EmptyState icon="pricetags-outline" title={t('card.noListings')} body={t('card.noListingsBody')} />}
            {items.map((l) => <ListingRow key={l.id} listing={l} />)}
            {items.length > 0 && (
              <Text style={[tx.caption, { color: c.muted, paddingHorizontal: space.xs }]}>
                {t('card.footnote', { country: listings.data!.deliveryCountry, date: listings.data!.fxDate ?? '—' })}
              </Text>
            )}
          </View>
        </Section>

        <Pressable onPress={() => setShowRefs((v) => !v)} style={[styles.disclosure, { backgroundColor: c.card, borderColor: c.outline }]}>
          <Ionicons name="stats-chart-outline" size={18} color={c.accent} />
          <Text style={[tx.body, { color: c.text, flex: 1, fontWeight: '600' }]}>{t('card.referencePrices')}</Text>
          <Ionicons name={showRefs ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
        </Pressable>

        {showRefs && (
          <View style={{ gap: space.lg }}>
            {groups.size === 0 && graded.length === 0 && <Text style={[tx.callout, { color: c.muted }]}>{t('card.noPriceData')}</Text>}
            {[...groups.entries()].map(([k, rows]) => {
              const [variant, source] = k.split('|') as [string, string];
              rows.sort((a, b) => TYPE_ORDER.indexOf(a.priceType) - TYPE_ORDER.indexOf(b.priceType));
              return (
                <Section key={k} title={`${SOURCE_LABEL[source] ?? source} · ${variant}`} footer={t('card.asOf', { date: rows[0]?.asOfDate.slice(0, 10) ?? '' })}>
                  {rows.map((p, i) => <Row key={p.priceType} label={typeLabel(p.priceType)} value={refMoney(p)} last={i === rows.length - 1} />)}
                </Section>
              );
            })}
            {graded.length > 0 && (
              <Section title={t('card.gradedSection')}>
                {graded.map((p, i) => (
                  <Row key={`${p.gradeKey}|${p.source}|${p.priceType}`} label={`${gradeLabel(p.gradeKey)} · ${SOURCE_LABEL[p.source] ?? p.source}`} value={refMoney(p)} last={i === graded.length - 1} />
                ))}
              </Section>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: 'good' }) {
  const c = useColors();
  return (
    <View style={[styles.stat, { backgroundColor: tone === 'good' ? c.goodBg : c.card, borderColor: tone === 'good' ? c.good : c.border }]}>
      <Text style={[styles.statLabel, { color: c.muted }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
      <Text style={[styles.statValue, { color: tone === 'good' ? c.good : c.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[tx.caption, { color: c.muted }]} numberOfLines={2}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  collect: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, height: 46, borderRadius: radius.lg, borderWidth: 1 },
  collectText: { fontSize: 15, fontWeight: '800' },
  ownedBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill },
  flex: { flex: 1 },
  heart: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  hero: { alignItems: 'center', paddingBottom: space.xl, overflow: 'hidden', borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl, marginBottom: space.lg },
  heroCard: { width: '60%', maxWidth: 300, aspectRatio: 0.716, borderRadius: radius.md },
  heroImage: { width: '100%', height: '100%', borderRadius: radius.md },
  body: { paddingHorizontal: PAD, gap: space.xl },
  titleBlock: { gap: 2, alignItems: 'center' },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, padding: space.md, borderRadius: radius.lg, gap: 2, borderWidth: 1 },
  statLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.3 },
  statValue: { fontSize: 18, fontWeight: '800' },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, borderWidth: 1 },
});
