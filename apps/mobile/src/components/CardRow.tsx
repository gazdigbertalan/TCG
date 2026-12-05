import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatMoney } from '../lib/format';
import { useColors } from '../lib/theme';
import type { CardSummary } from '../lib/types';

export function CardRow({ card }: { card: CardSummary }) {
  const c = useColors();
  const number = card.set.officialCount ? `${card.number}/${card.set.officialCount}` : card.number;
  return (
    <Link href={{ pathname: '/card/[id]', params: { id: card.id } }} asChild>
      <Pressable style={({ pressed }) => [styles.row, { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.8 : 1 }]}>
        <Image source={card.imageUrl?.replace('/high.webp', '/low.webp')} style={styles.thumb} contentFit="contain" transition={150} />
        <View style={styles.info}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{card.name}</Text>
          <Text style={[styles.meta, { color: c.muted }]} numberOfLines={1}>{card.set.name} · #{number}</Text>
          <Text style={[styles.meta, { color: c.muted }]} numberOfLines={1}>
            {[card.rarity, card.set.releaseDate?.slice(0, 4)].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {card.priceHint && (
          <View style={styles.price}>
            <Text style={[styles.priceValue, { color: c.text }]}>{formatMoney(card.priceHint.value, card.priceHint.currency)}</Text>
            <Text style={[styles.priceLabel, { color: c.muted }]}>raw trend</Text>
          </View>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  thumb: { width: 48, height: 67, borderRadius: 4 },
  info: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13 },
  price: { alignItems: 'flex-end' },
  priceValue: { fontSize: 15, fontWeight: '700' },
  priceLabel: { fontSize: 11 },
});
