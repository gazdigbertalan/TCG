import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { EmptyState } from '../../components/ui/EmptyState';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { ListingSkeleton } from '../../components/ui/Skeleton';
import { useDealLabels, useWatches } from '../../lib/api';
import { formatMoney, gradeLabel } from '../../lib/format';
import { radius, space, type as tx, useColors } from '../../lib/theme';
import type { Watch } from '../../lib/types';
import { CardImage, highRes, lowRes } from '../../components/CardImage';
import { tr, useT } from '../../i18n';

function filterLabel(w: Watch): string {
  const q = w.query;
  if (q.grading === 'raw') return tr('watchlist.rawOnly');
  const who = q.grader ?? tr(q.grading === 'graded' ? 'common.graded' : 'common.anyGrade');
  return q.minGrade != null ? `${who} ${q.minGrade}${q.minGrade < 10 ? '+' : ''}` : who;
}

function WatchRow({ w }: { w: Watch }) {
  const dealLabels = useDealLabels();
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const hit = w.targetPrice != null && w.lowest != null && w.lowest.currency === w.targetCurrency && w.lowest.total <= w.targetPrice;
  const number = w.card.setOfficialCount ? `${w.card.number}/${w.card.setOfficialCount}` : w.card.number;
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/card/[id]', params: { id: w.cardId } })}
      style={[styles.row, { backgroundColor: c.card, borderColor: hit ? c.good : c.border }]}
    >
      <CardImage sources={[lowRes(w.card.imageUrl), highRes(w.card.imageUrl)]} style={[styles.thumb, { backgroundColor: c.fill }]} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[tx.headline, { color: c.text }]} numberOfLines={1}>{w.card.name}</Text>
        <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>{w.card.setName} · {number}</Text>
        <View style={styles.tags}>
          <View style={[styles.tag, { backgroundColor: c.fill }]}><Text style={[styles.tagText, { color: c.text }]}>{filterLabel(w)}</Text></View>
          {w.targetPrice != null && (
            <View style={[styles.tag, { backgroundColor: c.accentSoft }]}>
              <Ionicons name="flag" size={11} color={c.accent} />
              <Text style={[styles.tagText, { color: c.accent }]}>≤ {formatMoney(w.targetPrice, w.targetCurrency ?? 'EUR')}</Text>
            </View>
          )}
          {dealLabels && w.notifyUnderpriced && (
            <View style={[styles.tag, { backgroundColor: c.fill }]}>
              <Ionicons name="trending-down" size={11} color={c.muted} />
              <Text style={[styles.tagText, { color: c.muted }]}>{t('watchlist.deals')}</Text>
            </View>
          )}
        </View>
      </View>
      <View style={styles.right}>
        <Text style={[tx.caption, { color: c.muted }]}>{t('watchlist.lowest')}</Text>
        <Text style={[styles.price, { color: hit ? c.good : c.text }]}>{w.lowest ? formatMoney(w.lowest.total, w.lowest.currency) : '—'}</Text>
        {w.lowest && <Text style={[tx.caption, { color: c.muted }]}>{gradeLabel(w.lowest.grade)}</Text>}
        {dealLabels && w.bestDeal?.label === 'underpriced' && (
          <Text style={[tx.caption, { color: c.good, fontWeight: '800' }]}>{t('watchlist.dealPct', { pct: w.bestDeal.diffPct })}</Text>
        )}
      </View>
    </PressableScale>
  );
}

export default function WatchlistScreen() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const q = useWatches();
  const items = q.data?.items ?? [];
  const limit = q.data?.limit;

  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      <LargeHeader title={t('tabs.watchlist')} right={limit != null && items.length > 0 ? (
        <Text style={[tx.callout, { color: c.chromeMuted, fontWeight: '700' }]}>{items.length}/{limit}</Text>
      ) : undefined} />
      <FlatList
        data={items}
        keyExtractor={(w) => w.id}
        renderItem={({ item }) => <WatchRow w={item} />}
        ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={c.muted} />}
        ListEmptyComponent={q.isLoading ? <View style={{ gap: space.sm }}><ListingSkeleton /><ListingSkeleton /></View> : (
          <EmptyState icon="heart-outline" title={t('watchlist.emptyTitle')} body={t('watchlist.emptyBody')}>
            <Pressable onPress={() => router.navigate('/')} style={({ pressed }) => [styles.cta, { backgroundColor: c.brass, opacity: pressed ? 0.8 : 1 }]}>
              <Ionicons name="search" size={16} color={c.onBrass} />
              <Text style={{ color: c.onBrass, fontWeight: '800' }}>{t('watchlist.findCard')}</Text>
            </Pressable>
          </EmptyState>
        )}
        ListFooterComponent={items.length > 0 ? (
          <Text style={[tx.caption, { color: c.muted, textAlign: 'center', marginTop: space.md }]}>
            {t('watchlist.footer')}
          </Text>
        ) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  row: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1, alignItems: 'center' },
  thumb: { width: 54, height: 75, borderRadius: 6, overflow: 'hidden' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  tagText: { fontSize: 11, fontWeight: '700' },
  right: { alignItems: 'flex-end', gap: 1, minWidth: 84 },
  price: { fontSize: 16, fontWeight: '800' },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, height: 44, borderRadius: radius.pill, marginTop: space.md },
});
