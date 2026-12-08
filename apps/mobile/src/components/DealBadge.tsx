import { useT, type TKey } from '../i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '../lib/theme';
import type { Deal } from '../lib/types';

const LABEL = { underpriced: 'deal.underMarket', fair: 'deal.fair', overpriced: 'deal.overMarket' } as const satisfies Record<Deal['label'], TKey>;
// compared with other sellers' asking prices, not with what the card sells for
const ASK_LABEL = { underpriced: 'deal.belowAsks', fair: 'deal.fair', overpriced: 'deal.aboveAsks' } as const satisfies Record<Deal['label'], TKey>;

/** Price vs reference; for an auction ending soon it rates the current bid, not a price. */
export function DealBadge({ deal, bid = false }: { deal: Deal; bid?: boolean }) {
  const c = useColors();
  const t = useT();
  const label = deal.suspicious ? t('deal.suspicious') : t((deal.reference.priceType === 'ask_median' ? ASK_LABEL : LABEL)[deal.label]);
  const thin = !deal.suspicious && deal.thin;
  const [fg, bg] = deal.suspicious ? [c.warnText, c.warnBg] : thin ? [c.muted, c.fill] : deal.label === 'underpriced' ? [c.good, c.goodBg] : deal.label === 'overpriced' ? [c.bad, c.badBg] : [c.muted, c.fill];
  const pct = `${deal.diffPct > 0 ? '+' : deal.diffPct < 0 ? '−' : '±'}${Math.abs(deal.diffPct)}%`;
  const icon = deal.suspicious ? 'alert-circle' : thin ? 'help-circle' : deal.label === 'underpriced' ? 'trending-down' : deal.label === 'overpriced' ? 'trending-up' : 'remove';
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={12} color={fg} />
      <Text style={[styles.text, { color: fg }]}>{bid ? t('deal.bid', { pct }) : thin ? `${pct} · ${t('deal.thin', { count: deal.reference.sampleSize ?? 0 })}` : `${pct} ${label}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  text: { fontSize: 12, fontWeight: '800' },
});
