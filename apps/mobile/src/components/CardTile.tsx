import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { formatMoney } from '../lib/format';
import { radius, shadow, space, useColors } from '../lib/theme';
import type { CardSummary } from '../lib/types';
import { PressableScale } from './ui/PressableScale';

/** Grid tile: card art first, the way collectors scan for a card. */
export function CardTile({ card, width }: { card: CardSummary; width: number }) {
  const c = useColors();
  const router = useRouter();
  const number = card.set.officialCount ? `${card.number}/${card.set.officialCount}` : card.number;
  return (
    <PressableScale
      style={[styles.root, { width }]}
      onPress={() => router.push({ pathname: '/card/[id]', params: { id: card.id } })}
      accessibilityLabel={`${card.name}, ${card.set.name} ${number}`}
    >
      <View style={[styles.art, { backgroundColor: c.fill }, shadow(c)]}>
        {card.imageUrl
          ? <Image source={card.imageUrl.replace('/high.webp', '/low.webp')} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} recyclingKey={card.id} />
          : <Text style={[styles.noArt, { color: c.faint }]}>{card.name}</Text>}
        {card.priceHint && (
          <View style={[styles.price, { backgroundColor: c.chrome, borderColor: c.brass }]}>
            <Text style={[styles.priceText, { color: c.onChrome }]}>{formatMoney(card.priceHint.value, card.priceHint.currency)}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{card.name}</Text>
      <Text style={[styles.meta, { color: c.muted }]} numberOfLines={1}>{card.set.name} · {number}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { gap: 2 },
  art: { aspectRatio: 0.716, borderRadius: radius.md, overflow: 'hidden', marginBottom: space.sm, justifyContent: 'center' },
  noArt: { textAlign: 'center', padding: space.sm, fontWeight: '700' },
  price: { position: 'absolute', right: 6, bottom: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1 },
  priceText: { fontSize: 12, fontWeight: '800' },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12 },
});
