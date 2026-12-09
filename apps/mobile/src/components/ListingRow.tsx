import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { ApiError, useReportListing, type MatchReportReason } from '../lib/api';
import { formatMoney, highShippingPct, timeLeft } from '../lib/format';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { Listing } from '../lib/types';
import { AskSampleSheet } from './AskSampleSheet';
import { DealBadge } from './DealBadge';
import { PressableScale } from './ui/PressableScale';
import { CardImage, lowRes } from './CardImage';
import { ImagePreview } from './ImagePreview';

const MARKET: Record<string, { label: string; flag: string }> = {
  ebay_us: { label: 'eBay US', flag: '🇺🇸' }, ebay_gb: { label: 'eBay UK', flag: '🇬🇧' }, ebay_de: { label: 'eBay DE', flag: '🇩🇪' },
  ebay_fr: { label: 'eBay FR', flag: '🇫🇷' }, ebay_it: { label: 'eBay IT', flag: '🇮🇹' }, ebay_es: { label: 'eBay ES', flag: '🇪🇸' }, ebay_nl: { label: 'eBay NL', flag: '🇳🇱' },
};
/** "GB" → 🇬🇧 */
const flagOf = (cc: string) => cc.toUpperCase().replace(/[A-Z]/g, (ch) => String.fromCodePoint(0x1f1e6 + ch.charCodeAt(0) - 65));
const MARKET_COUNTRY: Record<string, string> = { ebay_us: 'US', ebay_gb: 'GB', ebay_de: 'DE', ebay_fr: 'FR', ebay_it: 'IT', ebay_es: 'ES', ebay_nl: 'NL' };
const REF_SOURCE: Record<string, string> = { cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer', pricecharting: 'PriceCharting', listings: 'median ask' };

export function GradeBadge({ listing }: { listing: Pick<Listing, 'grader' | 'grade' | 'gradeKey'> }) {
  const c = useColors();
  const t = useT();
  const graded = listing.grader && listing.grade != null;
  const label = graded ? `${listing.grader} ${listing.grade}` : listing.gradeKey === 'unknown' ? t('common.gradedUnknown') : t('common.raw');
  return (
    <View style={[styles.badge, { backgroundColor: graded ? c.slab : c.fill, borderColor: graded ? c.brass : c.outline }]}>
      <Text style={[styles.badgeText, { color: graded ? c.onSlab : c.muted }]}>{label}</Text>
    </View>
  );
}

function deliveredNote(l: Listing, t: ReturnType<typeof useT>): string | null {
  const x = l.landed;
  if (!x || x.regime === 'unknown') return null;
  if (x.regime === 'eu') return t('listing.euSeller');
  if (x.regime === 'ioss') return t('listing.plusVat', { rate: x.vatRate });
  return t('listing.plusVatCustoms', { rate: x.vatRate });
}

/** "Not this card": a small flag that asks what is wrong and sends it (testers' reports fix the matching). */
function ReportButton({ listingId }: { listingId: string }) {
  const c = useColors();
  const t = useT();
  const report = useReportListing();
  const [sent, setSent] = useState(false);
  const send = (reason: MatchReportReason) => report.mutate({ listingId, reason }, {
    onSuccess: () => { setSent(true); Alert.alert(t('report.thanksTitle'), t('report.thanksBody')); },
    onError: (e) => Alert.alert(t('report.title'), t(e instanceof ApiError && e.status === 401 ? 'report.signIn' : 'report.failed')),
  });
  const ask = () => Alert.alert(t('report.title'), t('report.body'), [
    { text: t('report.wrongCard'), onPress: () => send('wrong_card') },
    { text: t('report.wrongPrinting'), onPress: () => send('wrong_printing') },
    { text: t('report.wrongGrade'), onPress: () => send('wrong_grade') },
    { text: t('report.cancel'), style: 'cancel' },
  ]);
  return (
    <Pressable onPress={ask} disabled={sent || report.isPending} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('report.title')}>
      <Ionicons name={sent ? 'flag' : 'flag-outline'} size={14} color={sent ? c.accent : c.muted} />
    </Pressable>
  );
}

export function ListingRow({ listing, showCard = false }: { listing: Listing; showCard?: boolean }) {
  const c = useColors();
  const t = useT();
  const conv = listing.converted;
  const shipKnown = listing.shipping != null;
  const price = conv ? formatMoney(conv.total ?? conv.price, conv.currency) : formatMoney(listing.total ?? listing.price, listing.currency);
  const landed = listing.landed && listing.landed.regime !== 'unknown' ? listing.landed : null;
  const market = MARKET[listing.marketplace] ?? { label: listing.marketplace, flag: '' };
  const auction = listing.listingType === 'auction';
  const left = timeLeft(listing.endsAt);
  const kind = auction ? null : listing.listingType === 'best_offer' ? t('listing.bestOffer') : null;
  const shipPct = highShippingPct(listing.price, listing.shipping, auction);
  const ref = listing.deal?.reference;
  const asks = ref?.priceType === 'ask_median';
  const canShowSample = asks && !!ref?.sampleIds?.length;
  const [sampleOpen, setSampleOpen] = useState(false);
  const card = listing.card;
  const [preview, setPreview] = useState(false);
  const cardLine = `${card.name} · ${card.setName} ${card.setOfficialCount ? `${card.number}/${card.setOfficialCount}` : card.number}`;

  return (
    <>
    <PressableScale
      onPress={() => WebBrowser.openBrowserAsync(listing.url)}
      onLongPress={() => setPreview(true)}
      delayLongPress={350}
      style={[styles.row, { backgroundColor: c.card, borderColor: c.border }]}
      accessibilityRole="link"
      accessibilityLabel={`${listing.title}, ${price}`}
    >
      {/* seller's photo, else the catalog art, else a card back */}
      <View>
        <CardImage sources={[listing.imageUrl, lowRes(card.imageUrl)]} style={[styles.thumb, { backgroundColor: c.fill }]} transition={150} recyclingKey={listing.id} />
        {/* long press opens the photo large: the small magnifier says so */}
        <View style={[styles.zoom, { backgroundColor: c.chromeFill }]} pointerEvents="none">
          <Ionicons name="expand-outline" size={11} color={c.onChrome} />
        </View>
      </View>
      <View style={styles.info}>
        <View style={styles.badges}>
          {listing.product ? null : <GradeBadge listing={listing} />}
          {listing.hotDeal && (
            <View style={[styles.badge, { borderColor: c.good, backgroundColor: c.goodBg }]}>
              <Text style={[styles.badgeText, { color: c.good }]}><Ionicons name="flame" size={11} color={c.good} /> {t('sealed.hotDeal')}</Text>
            </View>
          )}
          {auction && (
            // a current bid is not a price: no "under market" until the last hours, and then labelled as a bid
            <View style={[styles.badge, { borderColor: c.accent, backgroundColor: c.accentSoft }]}>
              <Text style={[styles.badgeText, { color: c.accent }]}>
                <Ionicons name="hammer-outline" size={11} color={c.accent} /> {t('listing.currentBid')}{left ? ` · ${left}` : ''}
              </Text>
            </View>
          )}
          {listing.deal && <DealBadge deal={listing.deal} bid={auction} />}
          {shipPct != null && (
            // the delivered total already counts the postage; this says how much of it is postage
            <View style={[styles.badge, { borderColor: c.warnText, backgroundColor: c.warnBg }]}>
              <Text style={[styles.badgeText, { color: c.warnText }]}>
                <Ionicons name="cube-outline" size={11} color={c.warnText} /> {t('listing.highShipping', { pct: shipPct })}
              </Text>
            </View>
          )}
        </View>
        {showCard && <Text style={[styles.card, { color: c.text }]} numberOfLines={1}>{cardLine}</Text>}
        <Text style={[tx.callout, { color: showCard ? c.muted : c.text }]} numberOfLines={2}>{listing.title}</Text>

        <View style={styles.bottom}>
          <View style={{ flex: 1 }}>
            <Text style={[tx.price, { color: c.text }]}>{price}</Text>
            <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>
              {t(auction ? (shipKnown ? 'listing.bidInclShipping' : 'listing.bidPlusShipping') : shipKnown ? 'listing.inclShipping' : 'listing.plusShipping')}{listing.currency !== conv?.currency ? ` · ${t('listing.original', { price: formatMoney(listing.price, listing.currency) })}` : ''}
            </Text>
          </View>
          <View style={styles.right}>
            {/* where the card ships from counts (VAT, customs, postage); the site it was found on comes second */}
            <Text style={[tx.caption, { color: c.muted }]}>
              {listing.itemCountry && /^[A-Za-z]{2}$/.test(listing.itemCountry) && listing.itemCountry.toUpperCase() !== MARKET_COUNTRY[listing.marketplace]
                ? `${flagOf(listing.itemCountry)} ${listing.itemCountry.toUpperCase()} · ${market.label}`
                : `${market.flag} ${market.label}`}
            </Text>
            {kind && <Text style={[tx.caption, { color: c.muted, fontWeight: '700' }]}>{kind}</Text>}
            {!listing.product && <ReportButton listingId={listing.id} />}
          </View>
        </View>

        {(landed || listing.deal) && (
          <View style={[styles.footer, { borderTopColor: c.border }]}>
            {landed && (
              <Text style={[tx.caption, { color: c.text }]} numberOfLines={2}>
                <Ionicons name="home-outline" size={11} color={c.muted} /> {t('listing.delivered')} <Text style={{ fontWeight: '800' }}>{formatMoney(landed.total, landed.currency)}</Text>
                <Text style={{ color: c.muted }}>  {deliveredNote(listing, t)}{auction ? ` · ${t('listing.bidNote')}` : ''}</Text>
              </Text>
            )}
            {ref && !canShowSample && (
              <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>
                {asks
                  ? t('listing.medianAsk', { price: formatMoney(ref.displayValue, ref.displayCurrency), count: ref.sampleSize ?? '' })
                  : t('listing.market', { price: formatMoney(ref.displayValue, ref.displayCurrency), source: REF_SOURCE[ref.source] ?? ref.source })}
              </Text>
            )}
            {ref && canShowSample && (
              // tap to see every listing behind the median
              <Pressable onPress={() => setSampleOpen(true)} hitSlop={6} accessibilityRole="button" style={styles.sampleLink}>
                <Text style={[tx.caption, { color: c.accent, fontWeight: '700', flexShrink: 1 }]} numberOfLines={1}>
                  {t('listing.medianAsk', { price: formatMoney(ref.displayValue, ref.displayCurrency), count: ref.sampleSize ?? '' })}
                </Text>
                <Ionicons name="chevron-forward" size={12} color={c.accent} />
              </Pressable>
            )}
          </View>
        )}
      </View>
    </PressableScale>
    {canShowSample && sampleOpen && <AskSampleSheet listing={listing} visible onClose={() => setSampleOpen(false)} />}
    {preview && <ImagePreview uri={listing.imageUrl} fallback={card.imageUrl} title={`${cardLine}\n${price}`} onClose={() => setPreview(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 76, height: 102, borderRadius: radius.sm, overflow: 'hidden' },
  zoom: { position: 'absolute', right: 3, bottom: 3, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', opacity: 0.85 },
  info: { flex: 1, gap: 6 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  card: { fontSize: 14, fontWeight: '700' },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  right: { alignItems: 'flex-end', gap: 2 },
  sampleLink: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, gap: 2 },
});
