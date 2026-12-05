import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '../lib/theme';
import type { Deal } from '../lib/types';

const LABEL: Record<Deal['label'], string> = { underpriced: 'Under market', fair: 'Fair', overpriced: 'Over market' };

export function DealBadge({ deal }: { deal: Deal }) {
  const c = useColors();
  const [fg, bg] = deal.label === 'underpriced' ? [c.good, c.goodBg] : deal.label === 'overpriced' ? [c.bad, c.badBg] : [c.muted, c.fill];
  const pct = `${deal.diffPct > 0 ? '+' : deal.diffPct < 0 ? '−' : '±'}${Math.abs(deal.diffPct)}%`;
  const icon = deal.label === 'underpriced' ? 'trending-down' : deal.label === 'overpriced' ? 'trending-up' : 'remove';
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={12} color={fg} />
      <Text style={[styles.text, { color: fg }]}>{pct} {LABEL[deal.label]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  text: { fontSize: 12, fontWeight: '800' },
});
