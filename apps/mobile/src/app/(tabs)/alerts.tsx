import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { DemoBanner } from '../../components/DemoBanner';
import { ListingRow } from '../../components/ListingRow';
import { EmptyState } from '../../components/ui/EmptyState';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { Segmented } from '../../components/ui/Segmented';
import { ListingSkeleton } from '../../components/ui/Skeleton';
import { useAlerts, useHotDeals, useMarkRead, useMe } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { radius, space, type as t, useColors } from '../../lib/theme';
import type { AlertItem } from '../../lib/types';
import { CardImage } from '../../components/CardImage';

type Tab = 'mine' | 'hot';

function AlertRow({ a, onOpen }: { a: AlertItem; onOpen: (a: AlertItem) => void }) {
  const c = useColors();
  const hot = a.kind === 'hot_deal';
  return (
    <PressableScale onPress={() => onOpen(a)} style={[styles.alert, { backgroundColor: c.card, borderColor: a.read ? c.border : hot ? c.brass : c.outline }]}>
      <View style={[styles.alertThumb, { backgroundColor: c.fill }]}>
        {a.data.imageUrl ? <CardImage sources={[a.data.imageUrl as string]} style={StyleSheet.absoluteFill} /> : (
          <Ionicons name={hot ? 'flame' : 'notifications'} size={22} color={hot ? c.brass : c.muted} />
        )}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[t.callout, { color: c.text, fontWeight: a.read ? '600' : '800' }]} numberOfLines={2}>{a.title}</Text>
        <Text style={[t.caption, { color: c.muted }]} numberOfLines={2}>{a.body}</Text>
        <Text style={[t.caption, { color: c.faint }]}>{timeAgo(a.createdAt)}{a.data.demo ? ' · demo' : ''}</Text>
      </View>
      {!a.read && <View style={[styles.dot, { backgroundColor: hot ? c.brass : c.accent }]} />}
    </PressableScale>
  );
}

export default function AlertsScreen() {
  const c = useColors();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('mine');
  const alerts = useAlerts();
  const hot = useHotDeals();
  const me = useMe();
  const markRead = useMarkRead();
  const premium = me.data?.user.plan === 'pro' || me.data?.user.plan === 'dealer';
  const unread = alerts.data?.unread ?? 0;

  const open = (a: AlertItem) => {
    if (!a.read) markRead.mutate([a.id]);
    if (a.data.url) void WebBrowser.openBrowserAsync(a.data.url);
    else if (a.cardId) router.push({ pathname: '/card/[id]', params: { id: a.cardId } });
  };

  const header = (
    <LargeHeader
      title="Alerts"
      right={tab === 'mine' && unread > 0 ? (
        <Pressable onPress={() => markRead.mutate(undefined)} hitSlop={8}>
          <Text style={{ color: c.brass, fontWeight: '700' }}>Mark all read</Text>
        </Pressable>
      ) : undefined}
    >
      <Segmented<Tab> value={tab} onChange={setTab} options={[
        { label: unread ? `My alerts · ${unread}` : 'My alerts', value: 'mine' },
        { label: '🔥 Hot deals', value: 'hot' },
      ]} />
    </LargeHeader>
  );

  if (tab === 'mine') {
    return (
      <View style={[styles.flex, { backgroundColor: c.bg }]}>
        {header}
        <FlatList
          data={alerts.data?.items ?? []}
          keyExtractor={(a) => a.id}
          renderItem={({ item }) => <AlertRow a={item} onOpen={open} />}
          ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={alerts.isRefetching} onRefresh={() => { void alerts.refetch(); }} tintColor={c.muted} />}
          ListEmptyComponent={alerts.isLoading ? <ListingSkeleton /> : (
            <EmptyState icon="notifications-outline" title="No alerts yet" body="Watch a card and we’ll tell you when its price drops to your target or a listing shows up under market." />
          )}
        />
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
            <Text style={[t.title, { color: c.onChrome, textAlign: 'center' }]}>
              {deals.count > 0 ? `${deals.count} hot deal${deals.count > 1 ? 's' : ''} right now` : 'Hot deals'}
            </Text>
            {deals.bestDiffPct != null && (
              <Text style={[t.headline, { color: c.brass }]}>up to {Math.abs(deals.bestDiffPct)}% under market</Text>
            )}
            <Text style={[t.callout, { color: c.chromeMuted, textAlign: 'center' }]}>
              Pro members get an instant push for every listing far below market — on any card, not just their watchlist.
            </Text>
            <View style={[styles.proBtn, { backgroundColor: c.brass }]}>
              <Text style={{ color: c.onBrass, fontWeight: '800', fontSize: 16 }}>Pro is coming soon</Text>
            </View>
          </View>
        </View>
      ) : (
        <FlatList
          data={deals?.items ?? []}
          keyExtractor={(l) => l.id}
          renderItem={({ item }) => (
            <View style={{ gap: 4 }}>
              <Text style={[t.caption, { color: c.muted, paddingHorizontal: space.xs }]}>🔥 found {timeAgo(item.foundAt)}</Text>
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
              title="No hot deals right now"
              body={premium ? 'We scan the most valuable cards around the clock and push you every listing 35%+ under market.' : 'Hot deals are listings 35%+ under market.'}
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
  dot: { width: 10, height: 10, borderRadius: 5 },
  locked: { borderRadius: radius.xl, borderWidth: 1, padding: space.xl, alignItems: 'center', gap: space.md },
  lockIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  proBtn: { height: 50, alignSelf: 'stretch', borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
});
