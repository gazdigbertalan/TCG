import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { CardImage, highRes, lowRes } from '../../components/CardImage';
import { EmptyState } from '../../components/ui/EmptyState';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { ListingSkeleton } from '../../components/ui/Skeleton';
import { useT } from '../../i18n';
import { useCollection } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { radius, space, type as tx, useColors } from '../../lib/theme';
import type { CollectionItem, CollectionResponse } from '../../lib/types';

const signed = (v: number, currency: string) => `${v >= 0 ? '+' : '−'}${formatMoney(Math.abs(v), currency)}`;

function ScanButton() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push('/scan')} accessibilityLabel={t('collection.scan')} hitSlop={8}
      style={({ pressed }) => [styles.scanBtn, { backgroundColor: c.brass, opacity: pressed ? 0.8 : 1 }]}>
      <Ionicons name="scan" size={18} color={c.onBrass} />
      <Text style={{ color: c.onBrass, fontWeight: '800' }}>{t('collection.scan')}</Text>
    </Pressable>
  );
}

function Summary({ s }: { s: CollectionResponse['summary'] }) {
  const c = useColors();
  const t = useT();
  const up = (s.weekChange ?? 0) >= 0;
  return (
    <View style={[styles.summary, { backgroundColor: c.card, borderColor: c.border }]}>
      <Text style={[styles.label, { color: c.muted }]}>{t('collection.totalValue')}</Text>
      <Text style={[styles.total, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit>{formatMoney(s.totalValue, s.currency)}</Text>
      {s.weekChange != null && (
        <Text style={[tx.callout, { color: up ? c.good : c.bad, fontWeight: '700' }]}>
          {t('collection.thisWeek', { change: `${signed(s.weekChange, s.currency)}${s.weekChangePct != null ? ` (${up ? '+' : '−'}${Math.abs(s.weekChangePct)}%)` : ''}` })}
        </Text>
      )}
      <View style={styles.facts}>
        <Text style={[tx.caption, { color: c.muted }]}>{t('collection.cards', { count: s.limit != null ? `${s.count}/${s.limit}` : String(s.count) })}</Text>
        {s.invested != null && <Text style={[tx.caption, { color: c.muted }]}>{t('collection.invested', { amount: formatMoney(s.invested, s.currency) })}</Text>}
        {s.unpriced > 0 && <Text style={[tx.caption, { color: c.muted }]}>{t('collection.unpriced', { count: s.unpriced })}</Text>}
      </View>
    </View>
  );
}

function ItemRow({ item, currency }: { item: CollectionItem; currency: string }) {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const number = item.card.setOfficialCount ? `${item.card.number}/${item.card.setOfficialCount}` : item.card.number;
  const what = item.gradeKey === 'raw' ? t(`collect.${item.condition ?? 'nm'}Short`) : item.gradeKey.replace(':', ' ');
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/card/[id]', params: { id: item.cardId } })}
      style={[styles.row, { backgroundColor: c.card, borderColor: c.border }]}
    >
      <CardImage sources={[lowRes(item.card.imageUrl), highRes(item.card.imageUrl)]} style={[styles.thumb, { backgroundColor: c.fill }]} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[tx.headline, { color: c.text }]} numberOfLines={1}>{item.card.name}</Text>
        <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>{item.card.setName} · {number}</Text>
        <View style={styles.tags}>
          <View style={[styles.tag, { backgroundColor: item.gradeKey === 'raw' ? c.fill : c.slab }]}>
            <Text style={[styles.tagText, { color: item.gradeKey === 'raw' ? c.text : c.onSlab }]}>{what}</Text>
          </View>
          {item.quantity > 1 && <View style={[styles.tag, { backgroundColor: c.fill }]}><Text style={[styles.tagText, { color: c.text }]}>×{item.quantity}</Text></View>}
        </View>
      </View>
      <View style={styles.right}>
        <Text style={[styles.price, { color: c.text }]}>{item.value != null ? formatMoney(item.value, currency) : '—'}</Text>
        {item.sellKeep != null && <Text style={[tx.caption, { color: c.muted }]}>{t('collection.keep', { amount: formatMoney(item.sellKeep * item.quantity, currency) })}</Text>}
        <Pressable onPress={() => router.push({ pathname: '/collect/[cardId]', params: { cardId: item.cardId, itemId: item.id } })}
          hitSlop={10} accessibilityLabel={t('collect.titleEdit')} style={styles.edit}>
          <Ionicons name="create-outline" size={18} color={c.muted} />
        </Pressable>
      </View>
    </PressableScale>
  );
}

export default function CollectionScreen() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const q = useCollection();
  const items = q.data?.items ?? [];
  // item values come in the summary's currency
  const currency = q.data?.summary.currency ?? 'EUR';

  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      <LargeHeader title={t('tabs.collection')} right={<ScanButton />} />
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => <ItemRow item={item} currency={currency} />}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={c.muted} />}
        ListHeaderComponent={q.data && items.length > 0 ? <Summary s={q.data.summary} /> : undefined}
        ListEmptyComponent={q.isLoading ? <View style={{ gap: space.sm }}><ListingSkeleton /><ListingSkeleton /></View> : (
          <EmptyState icon="albums-outline" title={t('collection.emptyTitle')} body={t('collection.emptyBody')}>
            <Pressable onPress={() => router.push('/scan')} style={({ pressed }) => [styles.cta, { backgroundColor: c.brass, opacity: pressed ? 0.8 : 1 }]}>
              <Ionicons name="scan" size={16} color={c.onBrass} />
              <Text style={{ color: c.onBrass, fontWeight: '800' }}>{t('collection.scan')}</Text>
            </Pressable>
          </EmptyState>
        )}
        ListFooterComponent={items.length > 0 ? (
          <Text style={[tx.caption, { color: c.muted, textAlign: 'center', marginTop: space.md }]}>{t('collection.footer')}</Text>
        ) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  scanBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, height: 38, borderRadius: radius.pill },
  summary: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: 4, marginBottom: space.md },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  total: { fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 2, marginTop: 4 },
  row: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1, alignItems: 'center' },
  thumb: { width: 54, height: 75, borderRadius: 6, overflow: 'hidden' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  tagText: { fontSize: 11, fontWeight: '700' },
  right: { alignItems: 'flex-end', gap: 1, minWidth: 84 },
  price: { fontSize: 16, fontWeight: '800' },
  edit: { marginTop: 4, padding: 2 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, height: 44, borderRadius: radius.pill, marginTop: space.md },
});
