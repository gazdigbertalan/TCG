import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, Text, View } from 'react-native';
import { formatMoney } from '../lib/format';
import { radius, space, type as t, useColors } from '../lib/theme';
import type { Listing } from '../lib/types';
import { DealBadge } from './DealBadge';
import { PressableScale } from './ui/PressableScale';
import { CardImage, lowRes } from './CardImage';

const MARKET: Record<string, { label: string; flag: string }> = {
  ebay_us: { label: 'eBay US', flag: '🇺🇸' }, ebay_gb: { label: 'eBay UK', flag: '🇬🇧' }, ebay_de: { label: 'eBay DE', flag: '🇩🇪' },
  ebay_fr: { label: 'eBay FR', flag: '🇫🇷' }, ebay_it: { label: 'eBay IT', flag: '🇮🇹' }, ebay_es: { label: 'eBay ES', flag: '🇪🇸' }, ebay_nl: { label: 'eBay NL', flag: '🇳🇱' },
};
const REF_SOURCE: Record<string, string> = { cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer', pricecharting: 'PriceCharting', listings: 'median ask' };

export function GradeBadge({ listing }: { listing: Pick<Listing, 'grader' | 'grade' | 'gradeKey'> }) {
  const c = useColors();
  const graded = listing.grader && listing.grade != null;
  const label = graded ? `${listing.grader} ${listing.grade}` : listing.gradeKey === 'unknown' ? 'Graded ?' : 'Raw';
  return (
    <View style={[styles.badge, { backgroundColor: graded ? c.slab : c.fill, borderColor: graded ? c.brass : c.outline }]}>
      <Text style={[styles.badgeText, { color: graded ? c.onSlab : c.muted }]}>{label}</Text>
    </View>
  );
}

function deliveredNote(l: Listing): string | null {
  const x = l.landed;
  if (!x || x.regime === 'unknown') return null;
  if (x.regime === 'eu') return 'EU seller, no VAT';
  if (x.regime === 'ioss') return `+${x.vatRate}% VAT`;
  return `+${x.vatRate}% VAT + customs`;
}

function timeLeft(endsAt: string | null): string | null {
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - Date.now();
  if (ms <= 0) return 'ended';
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return `${Math.floor(h / 24)}d left`;
  if (h >= 1) return `${h}h left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

export function ListingRow({ listing, showCard = false }: { listing: Listing; showCard?: boolean }) {
  const c = useColors();
  const conv = listing.converted;
  const shipKnown = listing.shipping != null;
  const price = conv ? formatMoney(conv.total ?? conv.price, conv.currency) : formatMoney(listing.total ?? listing.price, listing.currency);
  const landed = listing.landed && listing.landed.regime !== 'unknown' ? listing.landed : null;
  const market = MARKET[listing.marketplace] ?? { label: listing.marketplace, flag: '' };
  const auction = listing.listingType === 'auction';
  const left = timeLeft(listing.endsAt);
  const kind = auction ? null : listing.listingType === 'best_offer' ? 'Best offer' : null;
  const ref = listing.deal?.reference;
  const asks = ref?.priceType === 'ask_median';
  const card = listing.card;
  const cardLine = `${card.name} · ${card.setName} ${card.setOfficialCount ? `${card.number}/${card.setOfficialCount}` : card.number}`;

  return (
    <PressableScale
      onPress={() => WebBrowser.openBrowserAsync(listing.url)}
      style={[styles.row, { backgroundColor: c.card, borderColor: c.border }]}
      accessibilityRole="link"
      accessibilityLabel={`${listing.title}, ${price}`}
    >
      {/* seller's photo, else the catalog art, else a card back */}
      <CardImage sources={[listing.imageUrl, lowRes(card.imageUrl)]} style={[styles.thumb, { backgroundColor: c.fill }]} transition={150} recyclingKey={listing.id} />
      <View style={styles.info}>
        <View style={styles.badges}>
          <GradeBadge listing={listing} />
          {auction && (
            // a current bid is not a price: no "under market" until the last hours, and then labelled as a bid
            <View style={[styles.badge, { borderColor: c.accent, backgroundColor: c.accentSoft }]}>
              <Text style={[styles.badgeText, { color: c.accent }]}>
                <Ionicons name="hammer-outline" size={11} color={c.accent} /> Current bid{left ? ` · ${left}` : ''}
              </Text>
            </View>
          )}
          {listing.deal && <DealBadge deal={listing.deal} bid={auction} />}
        </View>
        {showCard && <Text style={[styles.card, { color: c.text }]} numberOfLines={1}>{cardLine}</Text>}
        <Text style={[t.callout, { color: showCard ? c.muted : c.text }]} numberOfLines={2}>{listing.title}</Text>

        <View style={styles.bottom}>
          <View style={{ flex: 1 }}>
            <Text style={[t.price, { color: c.text }]}>{price}</Text>
            <Text style={[t.caption, { color: c.muted }]} numberOfLines={1}>
              {auction ? (shipKnown ? 'bid incl. shipping' : 'bid + shipping') : shipKnown ? 'incl. shipping' : '+ shipping'}{listing.currency !== conv?.currency ? ` · ${formatMoney(listing.price, listing.currency)}` : ''}
            </Text>
          </View>
          <View style={styles.right}>
            <Text style={[t.caption, { color: c.muted }]}>{market.flag} {market.label}</Text>
            {kind && <Text style={[t.caption, { color: c.muted, fontWeight: '700' }]}>{kind}</Text>}
          </View>
        </View>

        {(landed || listing.deal) && (
          <View style={[styles.footer, { borderTopColor: c.border }]}>
            {landed && (
              <Text style={[t.caption, { color: c.text }]} numberOfLines={1}>
                <Ionicons name="home-outline" size={11} color={c.muted} /> Delivered ≈ <Text style={{ fontWeight: '800' }}>{formatMoney(landed.total, landed.currency)}</Text>
                <Text style={{ color: c.muted }}>  {deliveredNote(listing)}</Text>
              </Text>
            )}
            {ref && (
              <Text style={[t.caption, { color: c.muted }]} numberOfLines={1}>
                {asks
                  ? `Median ask ${formatMoney(ref.displayValue, ref.displayCurrency)} · ${ref.sampleSize ?? ''} listings`
                  : `Market ${formatMoney(ref.displayValue, ref.displayCurrency)} · ${REF_SOURCE[ref.source] ?? ref.source}`}
              </Text>
            )}
          </View>
        )}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 76, height: 102, borderRadius: radius.sm, overflow: 'hidden' },
  info: { flex: 1, gap: 6 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  card: { fontSize: 14, fontWeight: '700' },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  right: { alignItems: 'flex-end', gap: 2 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, gap: 2 },
});
