import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useT } from '../i18n';
import { formatMoney } from '../lib/format';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { Product, ProductKind } from '../lib/types';
import { CardImage } from './CardImage';
import { PressableScale } from './ui/PressableScale';

/** Trade names: collectors use them in English everywhere. */
export const KIND_LABEL: Record<ProductKind, string> = {
  booster_box: 'Booster Box', etb: 'Elite Trainer Box', booster_bundle: 'Booster Bundle', booster_pack: 'Booster Pack',
};
export const KIND_ICON: Record<ProductKind, keyof typeof Ionicons.glyphMap> = {
  booster_box: 'cube', etb: 'gift', booster_bundle: 'layers', booster_pack: 'albums',
};

export function KindBadge({ kind }: { kind: ProductKind }) {
  const c = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: c.fill, borderColor: c.outline }]}>
      <Text style={[styles.badgeText, { color: c.muted }]}><Ionicons name={KIND_ICON[kind]} size={11} color={c.muted} /> {KIND_LABEL[kind]}</Text>
    </View>
  );
}

export function ProductRow({ product, currency }: { product: Product; currency: string }) {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
      style={[styles.row, { backgroundColor: c.card, borderColor: c.border }]}
      accessibilityRole="button"
      accessibilityLabel={product.name}
    >
      <View style={[styles.logoBox, { backgroundColor: c.fill }]}>
        <CardImage sources={[product.logoUrl]} style={styles.logo} contentFit="contain" transition={150} recyclingKey={product.id} />
      </View>
      <View style={styles.info}>
        <KindBadge kind={product.kind} />
        <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>{product.setName}</Text>
        <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>
          {[product.series, product.releaseDate?.slice(0, 4)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={styles.right}>
        {product.lowestAsk != null ? (
          <>
            <Text style={[styles.from, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit>{t('sealed.from', { price: formatMoney(product.lowestAsk, currency) })}</Text>
            <Text style={[tx.caption, { color: c.muted }]}>{t('search.listingCount', { count: product.listingCount ?? 0 })}</Text>
          </>
        ) : (
          <Text style={[tx.caption, { color: c.faint, textAlign: 'right' }]}>{t('sealed.notChecked')}</Text>
        )}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  logoBox: { width: 84, height: 56, borderRadius: radius.sm, padding: 6, alignItems: 'center', justifyContent: 'center' },
  logo: { width: '100%', height: '100%' },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontWeight: '800' },
  from: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  right: { alignItems: 'flex-end', maxWidth: 110 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1 },
  badgeText: { fontSize: 11, fontWeight: '800' },
});
