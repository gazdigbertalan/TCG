import { Image } from 'expo-image';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatMoney } from '../lib/format';
import { useColors } from '../lib/theme';
import type { Listing } from '../lib/types';

const MARKET: Record<string, string> = { ebay_us: 'eBay US', ebay_gb: 'eBay UK', ebay_de: 'eBay DE' };

export function GradeBadge({ listing }: { listing: Pick<Listing, 'grader' | 'grade' | 'gradeKey'> }) {
  const c = useColors();
  const graded = listing.grader && listing.grade != null;
  const label = graded ? `${listing.grader} ${listing.grade}` : listing.gradeKey === 'unknown' ? 'Graded ?' : 'Raw';
  return (
    <View style={[styles.badge, { backgroundColor: graded ? c.accent : c.bg, borderColor: graded ? c.accent : c.border }]}>
      <Text style={[styles.badgeText, { color: graded ? c.accentText : c.muted }]}>{label}</Text>
    </View>
  );
}

export function ListingRow({ listing, showCard = false }: { listing: Listing; showCard?: boolean }) {
  const c = useColors();
  const conv = listing.converted;
  const main = conv ? formatMoney(conv.total ?? conv.price, conv.currency) : formatMoney(listing.total ?? listing.price, listing.currency);
  const original = `${formatMoney(listing.price, listing.currency)}${listing.shipping != null ? ` + ${formatMoney(listing.shipping, listing.currency)} ship` : ' + shipping ?'}`;
  const card = listing.card;
  const cardLine = `${card.name} · ${card.setName} #${card.setOfficialCount ? `${card.number}/${card.setOfficialCount}` : card.number}`;

  return (
    <Pressable
      onPress={() => Linking.openURL(listing.url)}
      style={({ pressed }) => [styles.row, { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.8 : 1 }]}
    >
      {listing.imageUrl
        ? <Image source={listing.imageUrl} style={styles.thumb} contentFit="cover" />
        : <View style={[styles.thumb, { backgroundColor: c.bg }]} />}
      <View style={styles.info}>
        <View style={styles.top}>
          <GradeBadge listing={listing} />
          <Text style={[styles.market, { color: c.muted }]}>
            {MARKET[listing.marketplace] ?? listing.marketplace}{listing.listingType === 'auction' ? ' · Auction' : listing.listingType === 'best_offer' ? ' · Best offer' : ''}
          </Text>
        </View>
        {showCard && <Text style={[styles.card, { color: c.text }]} numberOfLines={1}>{cardLine}</Text>}
        <Text style={[styles.title, { color: showCard ? c.muted : c.text }]} numberOfLines={2}>{listing.title}</Text>
        <View style={styles.priceRow}>
          <Text style={[styles.price, { color: c.text }]}>{main}</Text>
          <Text style={[styles.orig, { color: c.muted }]} numberOfLines={1}>{original}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 64, height: 86, borderRadius: 6 },
  info: { flex: 1, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  market: { fontSize: 12 },
  card: { fontSize: 14, fontWeight: '700' },
  title: { fontSize: 13, lineHeight: 18 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  price: { fontSize: 17, fontWeight: '800' },
  orig: { fontSize: 12, flexShrink: 1 },
});
