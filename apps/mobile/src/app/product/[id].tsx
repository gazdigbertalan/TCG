import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardImage } from '../../components/CardImage';
import { Chips } from '../../components/Chips';
import { DemoBanner } from '../../components/DemoBanner';
import { DEFAULT_FILTER, SortToggle } from '../../components/ListingFilters';
import { ListingRow } from '../../components/ListingRow';
import { KindBadge } from '../../components/ProductRow';
import { EmptyState } from '../../components/ui/EmptyState';
import { Section } from '../../components/ui/Section';
import { ListingSkeleton, Skeleton } from '../../components/ui/Skeleton';
import { useT } from '../../i18n';
import { useProduct, useProductListings, useDealLabels } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { radius, space, type as tx, useColors } from '../../lib/theme';
import type { ListingFilter } from '../../lib/types';

const PAD = space.lg;

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const t = useT();
  const dealLabels = useDealLabels();
  const insets = useSafeAreaInsets();
  const { data: product, isLoading, error } = useProduct(id);
  const [filter, setFilter] = useState<ListingFilter>(DEFAULT_FILTER);
  const listings = useProductListings(id, filter);
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => { setRefreshing(true); listings.forceRefresh().catch(() => {}).finally(() => setRefreshing(false)); };
  const header = <Stack.Screen options={{ title: '' }} />;

  if (isLoading) {
    return (
      <View style={[styles.flex, { backgroundColor: c.bg, padding: PAD, gap: space.lg }]}>
        {header}
        <Skeleton width="100%" height={120} />
        <Skeleton width="60%" height={24} />
      </View>
    );
  }
  if (error || !product) {
    return <View style={[styles.flex, { backgroundColor: c.bg }]}>{header}<EmptyState icon="alert-circle-outline" title={t('sealed.noResults')} /></View>;
  }

  const items = listings.data?.items ?? [];
  const buyable = items.filter((l) => l.listingType !== 'auction');
  const total = (l: (typeof items)[number]) => l.converted?.total ?? l.converted?.price ?? Infinity;
  const cheapest = buyable.length ? buyable.reduce((m, l) => (total(l) < total(m) ? l : m)) : null;
  const ref = buyable.find((l) => l.deal)?.deal?.reference ?? null;
  const best = buyable.filter((l) => l.deal).sort((a, b) => a.deal!.diffPct - b.deal!.diffPct)[0] ?? null;
  const setType = (type: ListingFilter['type']) =>
    setFilter((f) => ({ ...f, type, sort: type === 'auction' ? 'ending' : f.sort === 'ending' ? 'price' : f.sort }));

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl, gap: space.xl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.muted} />}
    >
      {header}
      <View style={[styles.hero, { backgroundColor: c.chrome }]}>
        <CardImage sources={[product.logoUrl]} style={styles.logo} contentFit="contain" transition={200} label={product.setName} />
      </View>

      <View style={styles.body}>
        <View style={styles.titleBlock}>
          <KindBadge kind={product.kind} />
          <Text style={[tx.title, { color: c.text, textAlign: 'center' }]}>{product.name}</Text>
          <Text style={[tx.caption, { color: c.muted }]}>{[product.series, product.releaseDate?.slice(0, 4)].filter(Boolean).join(' · ')}</Text>
        </View>

        <View style={styles.stats}>
          <Stat label={t('card.lowestNow')} value={cheapest?.converted ? formatMoney(total(cheapest), cheapest.converted.currency) : '—'} hint={t('search.listingCount', { count: items.length })} />
          {dealLabels && <Stat label={t('sealed.typicalAsk')} value={ref ? formatMoney(ref.displayValue, ref.displayCurrency) : '—'} hint={ref ? t('search.listingCount', { count: ref.sampleSize ?? 0 }) : t('card.noData')} />}
          {dealLabels && (
          <Stat
              label={t('card.bestDeal')}
              value={best ? `${best.deal!.diffPct > 0 ? '+' : '−'}${Math.abs(best.deal!.diffPct)}%` : '—'}
              hint={best?.hotDeal ? t('sealed.hotDeal') : t('sealed.typicalAsk')}
              tone={best?.deal!.label === 'underpriced' ? 'good' : undefined}
            />
          )}
        </View>

        <Section title={`${t('card.liveListings')}${items.length ? ` · ${items.length}` : ''}`} right={<SortToggle value={filter} onChange={setFilter} />} plain>
          <View style={{ gap: space.md }}>
            <Chips<ListingFilter['type']>
              inset={PAD}
              value={filter.type}
              onChange={setType}
              options={[{ label: t('filters.anyType'), value: 'all' }, { label: t('filters.buyNow'), value: 'buyNow' }, { label: t('filters.auctions'), value: 'auction' }]}
            />
            {listings.data?.demo && <DemoBanner />}
            {listings.isLoading && <><ListingSkeleton /><ListingSkeleton /></>}
            {listings.updating && (
              <View style={styles.updating}>
                <ActivityIndicator size="small" color={c.muted} />
                <Text style={[tx.caption, { color: c.muted }]}>{t('card.updating')}</Text>
              </View>
            )}
            {listings.error && <EmptyState icon="cloud-offline-outline" title={t('card.loadFailed')} body={t('card.pullToRetry')} />}
            {listings.data && items.length === 0 && <EmptyState icon="pricetags-outline" title={t('card.noListings')} body={t('sealed.noResultsBody')} />}
            {items.map((l) => <ListingRow key={l.id} listing={l} />)}
            {items.length > 0 && (
              <Text style={[tx.caption, { color: c.muted, paddingHorizontal: space.xs }]}>
                {t('sealed.footnote', { country: listings.data!.deliveryCountry, date: listings.data!.fxDate ?? '—' })}
              </Text>
            )}
          </View>
        </Section>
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
  flex: { flex: 1 },
  hero: { height: 150, alignItems: 'center', justifyContent: 'center', padding: space.xl, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
  logo: { width: '80%', height: '100%' },
  body: { paddingHorizontal: PAD, gap: space.xl },
  titleBlock: { gap: 6, alignItems: 'center' },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, padding: space.md, borderRadius: radius.lg, gap: 2, borderWidth: 1 },
  statLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.3 },
  statValue: { fontSize: 18, fontWeight: '800' },
  updating: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
});
