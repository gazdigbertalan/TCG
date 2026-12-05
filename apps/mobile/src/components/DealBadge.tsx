import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '../lib/theme';
import type { Deal } from '../lib/types';

const LABEL: Record<Deal['label'], string> = { underpriced: 'Under market', fair: 'Fair price', overpriced: 'Over market' };

export function DealBadge({ deal }: { deal: Deal }) {
  const c = useColors();
  const [fg, bg] = deal.label === 'underpriced' ? [c.good, c.goodBg] : deal.label === 'overpriced' ? [c.bad, c.badBg] : [c.muted, c.bg];
  const pct = `${deal.diffPct > 0 ? '+' : deal.diffPct < 0 ? '−' : '±'}${Math.abs(deal.diffPct)}%`;
  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: fg }]}>
      <Text style={[styles.text, { color: fg }]}>{LABEL[deal.label]} {pct}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  text: { fontSize: 12, fontWeight: '800' },
});
