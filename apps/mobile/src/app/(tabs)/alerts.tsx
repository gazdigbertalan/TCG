import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { DemoBanner } from '../../components/DemoBanner';
import { ListingRow } from '../../components/ListingRow';
import { EmptyState } from '../../components/ui/EmptyState';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { Segmented } from '../../components/ui/Segmented';
import { ListingSkeleton } from '../../components/ui/Skeleton';
import { useAlerts, useDealLabels, useDeleteAlerts, useHotDeals, useMarkRead, useMe } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { radius, space, type as tx, useColors } from '../../lib/theme';
import type { AlertItem } from '../../lib/types';
import { CardImage } from '../../components/CardImage';
import { useT } from '../../i18n';

type Tab = 'mine' | 'hot';

function AlertRow({ a, onOpen, onLongPress, selecting, selected }: { a: AlertItem; onOpen: (a: AlertItem) => void; onLongPress: (a: AlertItem) => void; selecting: boolean; selected: boolean }) {
  const c = useColors();
  const t = useT();
  const hot = a.kind === 'hot_deal';
  return (
    <PressableScale onPress={() => onOpen(a)} onLongPress={() => onLongPress(a)} delayLongPress={350}
      style={[styles.alert, { backgroundColor: selected ? c.fill : c.card, borderColor: selected ? c.accent : a.read ? c.border : hot ? c.brass : c.outline }]}>
      {selecting && <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? c.accent : c.faint} />}
      <View style={[styles.alertThumb, { backgroundColor: c.fill }]}>
        {a.data.imageUrl ? <CardImage sources={[a.data.imageUrl as string]} style={StyleSheet.absoluteFill} /> : (
          <Ionicons name={hot ? 'flame' : 'notifications'} size={22} color={hot ? c.brass : c.muted} />
        )}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[tx.callout, { color: c.text, fontWeight: a.read ? '600' : '800' }]} numberOfLines={2}>{a.title}</Text>
        <Text style={[tx.caption, { color: c.muted }]} numberOfLines={2}>{a.body}</Text>
        <Text style={[tx.caption, { color: c.faint }]}>{timeAgo(a.createdAt)}{a.data.demo ? ` · ${t('common.demo')}` : ''}</Text>
      </View>
      {!selecting && !a.read && <View style={[styles.dot, { backgroundColor: hot ? c.brass : c.accent }]} />}
    </PressableScale>
  );
}

export default function AlertsScreen() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('mine');
  const alerts = useAlerts();
  const hot = useHotDeals();
  const me = useMe();
  const dealLabels = useDealLabels();
  const markRead = useMarkRead();
  const del = useDeleteAlerts();
  // selection mode (long press an alert): tap to pick, then delete the picked ones
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const toggle = (a: AlertItem) => setSelected((s) => { const n = new Set(s ?? []); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; });
  const items = alerts.data?.items ?? [];
  const confirmDelete = () => {
    const ids = [...(selected ?? [])];
    if (!ids.length) return;
    Alert.alert(t('alerts.deleteTitle', { count: ids.length }), undefined, [
      { text: t('alerts.cancel'), style: 'cancel' },
      { text: t('alerts.delete'), style: 'destructive', onPress: () => del.mutate(ids, { onSuccess: () => setSelected(null) }) },
    ]);
  };
  const premium = me.data?.user.plan === 'pro' || me.data?.user.plan === 'dealer';
  const unread = alerts.data?.unread ?? 0;

  const open = (a: AlertItem) => {
    if (selected) return toggle(a);
    if (!a.read) markRead.mutate([a.id]);
    if (a.data.url) void WebBrowser.openBrowserAsync(a.data.url);
    else if (a.cardId) router.push({ pathname: '/card/[id]', params: { id: a.cardId } });
  };

  const header = (
    <LargeHeader
      title={t('tabs.alerts')}
      right={tab !== 'mine' ? undefined : selected ? (
        <View style={styles.actions}>
          <Pressable onPress={() => setSelected(selected.size === items.length ? new Set() : new Set(items.map((a) => a.id)))} hitSlop={8}>
            <Text style={{ color: c.brass, fontWeight: '700' }}>{t(selected.size === items.length ? 'alerts.selectNone' : 'alerts.selectAll')}</Text>
          </Pressable>
          <Pressable onPress={() => setSelected(null)} hitSlop={8}>
            <Text style={{ color: c.muted, fontWeight: '700' }}>{t('alerts.cancel')}</Text>
          </Pressable>
        </View>
      ) : items.length > 0 ? (
        <View style={styles.actions}>
          {unread > 0 && (
            <Pressable onPress={() => markRead.mutate(undefined)} hitSlop={8}>
              <Text style={{ color: c.brass, fontWeight: '700' }}>{t('alerts.markAllRead')}</Text>
            </Pressable>
          )}
          <Pressable onPress={() => setSelected(new Set())} hitSlop={8}>
            <Text style={{ color: c.brass, fontWeight: '700' }}>{t('alerts.select')}</Text>
          </Pressable>
        </View>
      ) : undefined}
    >
      <Segmented<Tab> value={tab} onChange={setTab} options={[
        { label: unread ? t('alerts.mineCount', { count: unread }) : t('alerts.mine'), value: 'mine' },
        ...(dealLabels ? [{ label: t('alerts.hot'), value: 'hot' as Tab }] : []),
      ]} />
    </LargeHeader>
  );

  if (tab === 'mine' || !dealLabels) {
    return (
      <View style={[styles.flex, { backgroundColor: c.bg }]}>
        {header}
        <FlatList
          data={alerts.data?.items ?? []}
          keyExtractor={(a) => a.id}
          renderItem={({ item }) => (
            <AlertRow a={item} onOpen={open} onLongPress={(a) => { if (!selected) setSelected(new Set([a.id])); else toggle(a); }}
              selecting={!!selected} selected={!!selected?.has(item.id)} />
          )}
          ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={alerts.isRefetching} onRefresh={() => { void alerts.refetch(); }} tintColor={c.muted} />}
          ListEmptyComponent={alerts.isLoading ? <ListingSkeleton /> : (
            <EmptyState icon="notifications-outline" title={t('alerts.emptyTitle')} body={t('alerts.emptyBody')} />
          )}
        />
        {selected && (
          <Pressable onPress={confirmDelete} disabled={!selected.size || del.isPending}
            style={({ pressed }) => [styles.deleteBar, { backgroundColor: selected.size ? c.bad : c.fill, opacity: pressed ? 0.8 : 1 }]}>
            <Ionicons name="trash-outline" size={18} color={selected.size ? '#fff' : c.muted} />
            <Text style={{ color: selected.size ? '#fff' : c.muted, fontWeight: '800', fontSize: 16 }}>{t('alerts.deleteCount', { count: selected.size })}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  const deals = hot.data;
  return (
    <View style={[styles.flex, { backgroundColor: c.bg }]}>
      {header}
      {deals?.locked ? (
        <View style={styles.list}>
          <View style={[styles.locked, { backgroundColor: c.chrome, borderColor: c.brass }]}>
            <View style={[styles.lockIcon, { backgroundColor: c.brass }]}>
              <Ionicons name="flame" size={26} color={c.onBrass} />
            </View>
            <Text style={[tx.title, { color: c.onChrome, textAlign: 'center' }]}>
              {deals.count > 0 ? t('alerts.hotCount', { count: deals.count }) : t('alerts.hotTitle')}
            </Text>
            {deals.bestDiffPct != null && (
              <Text style={[tx.headline, { color: c.brass }]}>{t('alerts.upTo', { pct: Math.abs(deals.bestDiffPct) })}</Text>
            )}
            <Text style={[tx.callout, { color: c.chromeMuted, textAlign: 'center' }]}>
              {t('alerts.lockedBody')}
            </Text>
            <View style={[styles.proBtn, { backgroundColor: c.brass }]}>
              <Text style={{ color: c.onBrass, fontWeight: '800', fontSize: 16 }}>{t('alerts.proSoon')}</Text>
            </View>
          </View>
        </View>
      ) : (
        <FlatList
          data={deals?.items ?? []}
          keyExtractor={(l) => l.id}
          renderItem={({ item }) => (
            <View style={{ gap: 4 }}>
              <Text style={[tx.caption, { color: c.muted, paddingHorizontal: space.xs }]}>{t('alerts.found', { ago: timeAgo(item.foundAt) })}</Text>
              <ListingRow listing={item} showCard />
            </View>
          )}
          ItemSeparatorComponent={() => <View style={{ height: space.md }} />}
          contentContainerStyle={styles.list}
          ListHeaderComponent={deals?.items.some((d) => d.demo) ? <View style={{ marginBottom: space.md }}><DemoBanner /></View> : undefined}
          refreshControl={<RefreshControl refreshing={hot.isRefetching} onRefresh={() => { void hot.refetch(); }} tintColor={c.muted} />}
          ListEmptyComponent={hot.isLoading ? <ListingSkeleton /> : (
            <EmptyState
              icon="flame-outline"
              title={t('alerts.noHot')}
              body={t(premium ? 'alerts.noHotPremium' : 'alerts.noHotFree')}
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  alert: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1, alignItems: 'center' },
  alertThumb: { width: 48, height: 64, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: space.lg, alignItems: 'center' },
  deleteBar: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, height: 52, borderRadius: radius.lg, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  locked: { borderRadius: radius.xl, borderWidth: 1, padding: space.xl, alignItems: 'center', gap: space.md },
  lockIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  proBtn: { height: 50, alignSelf: 'stretch', borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
});
