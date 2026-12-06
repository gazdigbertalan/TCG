import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DemoBanner } from '../../components/DemoBanner';
import { DEFAULT_FILTER, ListingFilters, SortToggle } from '../../components/ListingFilters';
import { ListingRow } from '../../components/ListingRow';
import { EmptyState } from '../../components/ui/EmptyState';
import { Row, Section } from '../../components/ui/Section';
import { ListingSkeleton, Skeleton } from '../../components/ui/Skeleton';
import { useCard, useCardListings, useForceRefreshCard, useWatches } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { radius, shadow, space, type as t, useColors } from '../../lib/theme';
import type { CardDetail, ReferencePrice } from '../../lib/types';
import { CardImage, highRes, lowRes } from '../../components/CardImage';

const SOURCE_LABEL: Record<string, string> = { cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer', pricecharting: 'PriceCharting' };
const TYPE_LABEL: Record<string, string> = { trend: 'Trend', avg30: '30-day avg', avg7: '7-day avg', market: 'Market', low: 'Lowest', sold_median: 'Sold median' };
const TYPE_ORDER = ['trend', 'market', 'avg30', 'avg7', 'low'];
const gradeLabel = (k: string) => (k.startsWith('G:') ? `Grade ${k.slice(2)} (any grader)` : k.replace(':', ' '));
const PAD = space.lg;

/** The headline raw price: Cardmarket trend of the main printing. */
function rawTrend(card: CardDetail): ReferencePrice | null {
  const rank = (v: string) => (v === 'normal' || v === 'holo' ? 0 : 1);
  return card.referencePrices
    .filter((p) => p.gradeKey === 'raw' && p.source === 'cardmarket' && p.priceType === 'trend')
    .sort((a, b) => rank(a.variant) - rank(b.variant))[0] ?? null;
}

export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { data: card, isLoading, error } = useCard(id);
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const [showRefs, setShowRefs] = useState(false);
  const listings = useCardListings(id, filter);
  const router = useRouter();
  const watched = (useWatches(id).data?.items.length ?? 0) > 0;
  const forceRefresh = useForceRefreshCard(id, filter);
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => { setRefreshing(true); forceRefresh().catch(() => {}).finally(() => setRefreshing(false)); };

  const header = (
    <Stack.Screen options={{
      title: '', headerTransparent: true, headerShadowVisible: false, headerTintColor: c.onChrome, headerStyle: { backgroundColor: 'transparent' },
      headerRight: () => (
        <Pressable
          onPress={() => router.push({ pathname: '/watch/[cardId]', params: { cardId: id } })}
          hitSlop={10}
          accessibilityLabel={watched ? 'Edit watch' : 'Watch this card'}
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
        <EmptyState icon="alert-circle-outline" title="Card not found" />
      </View>
    );
  }

  const items = listings.data?.items ?? [];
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
          <Text style={[t.title, { color: c.text, fontSize: 28 }]}>{card.name}</Text>
          <Text style={[t.body, { color: c.muted }]}>{card.set.name} · #{number}</Text>
          <Text style={[t.caption, { color: c.muted }]}>
            {[card.rarity, card.set.releaseDate?.slice(0, 4), card.illustrator && `Illus. ${card.illustrator}`].filter(Boolean).join(' · ')}
          </Text>
        </View>

        {/* Key numbers */}
        <View style={styles.stats}>
          <Stat label="Raw market" value={trend ? formatMoney(trend.value, trend.currency) : '—'} hint={trend ? 'Cardmarket trend' : 'no data'} />
          <Stat label="Lowest now" value={cheapest?.converted ? formatMoney(cheapest.converted.total ?? cheapest.converted.price, cheapest.converted.currency) : '—'} hint={cheapest ? (cheapest.grader ? `${cheapest.grader} ${cheapest.grade}` : 'raw') : `${items.length} listings`} />
          <Stat
            label="Best deal"
            value={best ? `${best.deal!.diffPct > 0 ? '+' : '−'}${Math.abs(best.deal!.diffPct)}%` : '—'}
            hint={best ? (best.grader ? `${best.grader} ${best.grade}` : 'raw') : 'vs market'}
            tone={best?.deal!.label === 'underpriced' ? 'good' : undefined}
          />
        </View>

        <Section title={`Live listings${items.length ? ` · ${items.length}` : ''}`} right={<SortToggle value={filter} onChange={setFilter} />} plain>
          <View style={{ gap: space.md }}>
            <ListingFilters value={filter} onChange={setFilter} inset={PAD} />
            {listings.data?.demo && <DemoBanner />}
            {listings.isLoading && <><ListingSkeleton /><ListingSkeleton /></>}
            {listings.error && <EmptyState icon="cloud-offline-outline" title="Couldn’t load listings" body="Pull down to try again." />}
            {listings.data && items.length === 0 && <EmptyState icon="pricetags-outline" title="No listings right now" body="Try another grade filter, or check back later." />}
            {items.map((l) => <ListingRow key={l.id} listing={l} />)}
            {items.length > 0 && (
              <Text style={[t.caption, { color: c.muted, paddingHorizontal: space.xs }]}>
                Item + shipping to {listings.data!.deliveryCountry}, ECB rates of {listings.data!.fxDate ?? 'n/a'}. “Delivered” adds the import VAT and
                customs fee for items from outside the EU. Deal labels compare with the market price of the same grade. Estimates, not financial advice.
              </Text>
            )}
          </View>
        </Section>

        <Pressable onPress={() => setShowRefs((v) => !v)} style={[styles.disclosure, { backgroundColor: c.card, borderColor: c.outline }]}>
          <Ionicons name="stats-chart-outline" size={18} color={c.accent} />
          <Text style={[t.body, { color: c.text, flex: 1, fontWeight: '600' }]}>Market reference prices</Text>
          <Ionicons name={showRefs ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
        </Pressable>

        {showRefs && (
          <View style={{ gap: space.lg }}>
            {groups.size === 0 && graded.length === 0 && <Text style={[t.callout, { color: c.muted }]}>No price data yet — it refreshes daily.</Text>}
            {[...groups.entries()].map(([k, rows]) => {
              const [variant, source] = k.split('|') as [string, string];
              rows.sort((a, b) => TYPE_ORDER.indexOf(a.priceType) - TYPE_ORDER.indexOf(b.priceType));
              return (
                <Section key={k} title={`${SOURCE_LABEL[source] ?? source} · ${variant}`} footer={`as of ${rows[0]?.asOfDate.slice(0, 10)}`}>
                  {rows.map((p, i) => <Row key={p.priceType} label={TYPE_LABEL[p.priceType] ?? p.priceType} value={formatMoney(p.value, p.currency)} last={i === rows.length - 1} />)}
                </Section>
              );
            })}
            {graded.length > 0 && (
              <Section title="Graded">
                {graded.map((p, i) => (
                  <Row key={`${p.gradeKey}|${p.source}|${p.priceType}`} label={`${gradeLabel(p.gradeKey)} · ${SOURCE_LABEL[p.source] ?? p.source}`} value={formatMoney(p.value, p.currency)} last={i === graded.length - 1} />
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
      <Text style={[styles.statLabel, { color: c.muted }]} numberOfLines={1}>{label}</Text>
      <Text style={[styles.statValue, { color: tone === 'good' ? c.good : c.text }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[t.caption, { color: c.muted }]} numberOfLines={1}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
