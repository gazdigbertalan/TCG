import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DemoBanner } from '../../components/DemoBanner';
import { DEFAULT_FILTER, ListingFilters } from '../../components/ListingFilters';
import { ListingRow } from '../../components/ListingRow';
import { useCard, useCardListings } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { useColors } from '../../lib/theme';
import type { ReferencePrice } from '../../lib/types';

const SOURCE_LABEL: Record<string, string> = { cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer', pricecharting: 'PriceCharting' };
const TYPE_LABEL: Record<string, string> = { trend: 'Trend', avg30: '30-day avg', avg7: '7-day avg', market: 'Market', low: 'Lowest', sold_median: 'Sold median' };
const gradeLabel = (k: string) => (k.startsWith('G:') ? `Grade ${k.slice(2)} (any grader)` : k.replace(':', ' '));
const TYPE_ORDER = ['trend', 'market', 'avg30', 'avg7', 'low'];

export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const { data: card, isLoading, error } = useCard(id);
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const listings = useCardListings(id, filter);

  if (isLoading) return <ActivityIndicator style={{ marginTop: 40 }} />;
  if (error || !card) return <Text style={[styles.center, { color: c.muted }]}>Card not found.</Text>;

  // group raw prices: variant → source → rows
  const groups = new Map<string, ReferencePrice[]>();
  for (const p of card.referencePrices.filter((p) => p.gradeKey === 'raw')) {
    const k = `${p.variant}|${p.source}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const graded = card.referencePrices.filter((p) => p.gradeKey !== 'raw')
    .sort((a, b) => Number(b.gradeKey.split(':')[1] ?? 0) - Number(a.gradeKey.split(':')[1] ?? 0));
  const number = card.set.officialCount ? `${card.number}/${card.set.officialCount}` : card.number;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.root}>
      <Stack.Screen options={{ title: card.name }} />
      <Image source={card.imageUrl} style={styles.image} contentFit="contain" transition={200} />
      <View style={styles.header}>
        <Text style={[styles.name, { color: c.text }]}>{card.name}</Text>
        <Text style={[styles.meta, { color: c.muted }]}>{card.set.name} · #{number}</Text>
        <Text style={[styles.meta, { color: c.muted }]}>
          {[card.rarity, card.set.series, card.set.releaseDate, card.illustrator && `Illus. ${card.illustrator}`].filter(Boolean).join(' · ')}
        </Text>
      </View>

      <Text style={[styles.section, { color: c.text }]}>Live listings</Text>
      <ListingFilters value={filter} onChange={setFilter} />
      {listings.data?.demo && <DemoBanner />}
      {listings.isLoading && <ActivityIndicator style={{ marginVertical: 12 }} />}
      {listings.error && <Text style={{ color: c.accent }}>Could not load listings.</Text>}
      {listings.data && listings.data.items.length === 0 && (
        <Text style={{ color: c.muted }}>No matching listings on eBay right now.</Text>
      )}
      {listings.data?.items.map((l) => <ListingRow key={l.id} listing={l} />)}
      {listings.data && listings.data.items.length > 0 && (
        <Text style={[styles.asOf, { color: c.muted }]}>
          Prices incl. shipping to {listings.data.deliveryCountry}, converted at ECB rates of {listings.data.fxDate ?? 'n/a'}.
          “Delivered” adds the import VAT and customs fee you pay for items from outside the EU (estimate).
          Deal labels compare item + shipping with the market price of the same grade: Cardmarket trend for raw cards,
          sold prices for slabs where we have them, otherwise the median of current asks.
        </Text>
      )}

      <Text style={[styles.section, { color: c.text }]}>Market reference (ungraded)</Text>
      {groups.size === 0 && <Text style={{ color: c.muted }}>No price data yet — it refreshes daily.</Text>}
      {[...groups.entries()].map(([k, rows]) => {
        const [variant, source] = k.split('|') as [string, string];
        rows.sort((a, b) => TYPE_ORDER.indexOf(a.priceType) - TYPE_ORDER.indexOf(b.priceType));
        return (
          <View key={k} style={[styles.box, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[styles.boxTitle, { color: c.text }]}>{SOURCE_LABEL[source] ?? source} · {variant}</Text>
            {rows.map((p) => (
              <View key={p.priceType} style={styles.priceRow}>
                <Text style={{ color: c.muted }}>{TYPE_LABEL[p.priceType] ?? p.priceType}</Text>
                <Text style={[styles.priceValue, { color: c.text }]}>{formatMoney(p.value, p.currency)}</Text>
              </View>
            ))}
            <Text style={[styles.asOf, { color: c.muted }]}>as of {rows[0]?.asOfDate.slice(0, 10)}</Text>
          </View>
        );
      })}

      {graded.length > 0 && (
        <>
          <Text style={[styles.section, { color: c.text }]}>Market reference (graded)</Text>
          <View style={[styles.box, { backgroundColor: c.card, borderColor: c.border }]}>
            {graded.map((p) => (
              <View key={`${p.gradeKey}|${p.source}|${p.priceType}`} style={styles.priceRow}>
                <Text style={{ color: c.muted }}>{gradeLabel(p.gradeKey)} · {SOURCE_LABEL[p.source] ?? p.source}</Text>
                <Text style={[styles.priceValue, { color: c.text }]}>{formatMoney(p.value, p.currency)}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      <Text style={[styles.disclaimer, { color: c.muted }]}>
        Estimates only — not financial advice. Import charges depend on the carrier; check the total at checkout.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, gap: 12 },
  center: { textAlign: 'center', marginTop: 40 },
  image: { width: '100%', aspectRatio: 0.716, maxHeight: 420 },
  header: { gap: 4 },
  name: { fontSize: 24, fontWeight: '800' },
  meta: { fontSize: 14 },
  section: { fontSize: 17, fontWeight: '700', marginTop: 8 },
  box: { padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: 6 },
  boxTitle: { fontWeight: '700', textTransform: 'capitalize' },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  priceValue: { fontWeight: '600' },
  asOf: { fontSize: 11 },
  disclaimer: { fontSize: 12, textAlign: 'center', marginTop: 12 },
});
