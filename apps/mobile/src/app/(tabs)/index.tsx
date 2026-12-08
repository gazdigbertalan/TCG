import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { CardTile } from '../../components/CardTile';
import { DemoBanner } from '../../components/DemoBanner';
import { DEFAULT_FILTER, ListingFilters, SortToggle } from '../../components/ListingFilters';
import { ListingRow } from '../../components/ListingRow';
import { KIND_LABEL, ProductRow } from '../../components/ProductRow';
import { Chips } from '../../components/Chips';
import { EmptyState } from '../../components/ui/EmptyState';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { SearchBar } from '../../components/ui/SearchBar';
import { Segmented } from '../../components/ui/Segmented';
import { CardTileSkeleton, ListingSkeleton } from '../../components/ui/Skeleton';
import { useCardSearch, useListingSearch, useProducts, useSearchSets } from '../../lib/api';
import { usePrefs } from '../../lib/prefs';
import type { ProductKind } from '../../lib/types';
import { useDebounced } from '../../lib/format';
import { useRecentSearches } from '../../lib/recent';
import { radius, space, type as tx, useColors } from '../../lib/theme';
import { useT } from '../../i18n';

type Mode = 'cards' | 'listings' | 'sealed';
const POPULAR = ['Charizard', 'Pikachu', 'Umbreon', 'Mewtwo', 'Gengar', 'Lugia', 'Rayquaza', 'Eevee'];
const PAD = space.lg;

export default function SearchScreen() {
  const c = useColors();
  const router = useRouter();
  const t = useT();
  const [mode, setMode] = useState<Mode>('cards');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const recent = useRecentSearches();
  const { width } = useWindowDimensions();
  const tileW = Math.floor((Math.min(width, 700) - PAD * 2 - space.md) / 2);
  const debounced = useDebounced(q, mode === 'cards' ? 300 : 600);
  const active = debounced.trim().length >= 2;
  // the set chips: which set's cards to show ("Pikachu" has one in 100+ sets); a new search shows every set again
  const [setId, setSetId] = useState<string | null>(null);
  useEffect(() => { setSetId(null); }, [debounced]);
  const cards = useCardSearch(mode === 'cards' ? debounced : '', setId);
  const sets = useSearchSets(mode === 'cards' ? debounced : '');
  const listings = useListingSearch(mode === 'listings' ? debounced : '', filter);
  const [kind, setKind] = useState<ProductKind | null>(null);
  const { currency } = usePrefs();
  // sealed: the newest products show before anything is typed
  const products = useProducts(mode === 'sealed' ? debounced : '', kind);
  const current = mode === 'cards' ? cards : listings;
  const loadingFirst = active && current.isFetching && !current.data;

  const pick = (s: string) => { setQ(s); recent.add(s); };

  const idle = (
    <View style={styles.idle}>
      {recent.items.length > 0 && (
        <View style={styles.group}>
          <View style={styles.groupHead}>
            <Text style={[tx.label, { color: c.muted }]}>{t('search.recent')}</Text>
            <Pressable onPress={recent.clear} hitSlop={8}><Text style={{ color: c.accent, fontWeight: '700' }}>{t('common.clear')}</Text></Pressable>
          </View>
          <View style={[styles.recentBox, { backgroundColor: c.card, borderColor: c.border }]}>
            {recent.items.map((r, i) => (
              <Pressable
                key={r}
                onPress={() => pick(r)}
                style={({ pressed }) => [styles.recentRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }, pressed && { backgroundColor: c.fill }]}
              >
                <Ionicons name="time-outline" size={18} color={c.muted} />
                <Text style={[tx.body, { color: c.text, flex: 1 }]}>{r}</Text>
                <Ionicons name="arrow-up-outline" size={16} color={c.faint} style={{ transform: [{ rotate: '-45deg' }] }} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <View style={styles.group}>
        <Text style={[tx.label, { color: c.muted, paddingHorizontal: space.xs }]}>{t('search.popular')}</Text>
        <View style={styles.wrap}>
          {POPULAR.map((p) => (
            <Pressable key={p} onPress={() => pick(p)} style={({ pressed }) => [styles.pop, { backgroundColor: c.card, borderColor: c.outline, opacity: pressed ? 0.7 : 1 }]}>
              <Text style={{ color: c.text, fontWeight: '600' }}>{p}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <EmptyState
        icon={mode === 'cards' ? 'albums-outline' : 'pricetags-outline'}
        title={t(mode === 'cards' ? 'search.idleCardsTitle' : 'search.idleListingsTitle')}
        body={t(mode === 'cards' ? 'search.idleCardsBody' : 'search.idleListingsBody')}
      />
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <LargeHeader title={t('tabs.search')} right={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => router.push('/check')} hitSlop={8} accessibilityLabel={t('check.title')}
            style={({ pressed }) => [styles.scanBtn, { backgroundColor: c.chromeFill, borderColor: c.chromeBorder, opacity: pressed ? 0.7 : 1 }]}>
            <Ionicons name="pricetag-outline" size={20} color={c.brass} />
          </Pressable>
          <Pressable onPress={() => router.push('/scan')} hitSlop={8} accessibilityLabel={t('scan.title')}
            style={({ pressed }) => [styles.scanBtn, { backgroundColor: c.chromeFill, borderColor: c.chromeBorder, opacity: pressed ? 0.7 : 1 }]}>
            <Ionicons name="scan" size={20} color={c.brass} />
          </Pressable>
        </View>
      }>
        <SearchBar
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => recent.add(q)}
          placeholder={t(mode === 'cards' ? 'search.placeholderCards' : mode === 'sealed' ? 'sealed.placeholder' : 'search.placeholderListings')}
        />
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ label: t('search.cards'), value: 'cards' }, { label: t('sealed.tab'), value: 'sealed' }, { label: t('search.listings'), value: 'listings' }]} />
      </LargeHeader>

      {mode === 'sealed' ? (
        <FlatList
          key="sealed"
          data={products.data?.items ?? []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ProductRow product={item} currency={products.data?.currency ?? currency} />}
          ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={products.isRefetching} onRefresh={() => { void products.refetch(); }} tintColor={c.muted} />}
          ListHeaderComponent={
            <View style={styles.listHead}>
              <Chips<ProductKind | null>
                inset={PAD}
                value={kind}
                onChange={setKind}
                options={[{ label: t('sealed.all'), value: null }, ...(Object.keys(KIND_LABEL) as ProductKind[]).map((k) => ({ label: KIND_LABEL[k], value: k }))]}
              />
              {!active && <Text style={[tx.label, { color: c.muted, paddingHorizontal: space.xs }]}>{t('sealed.latest')}</Text>}
            </View>
          }
          ListEmptyComponent={
            products.isLoading ? <View style={{ gap: space.sm }}><ListingSkeleton /><ListingSkeleton /></View>
              : products.error ? <EmptyState icon="cloud-offline-outline" title={t('common.serverDown')} body={t('common.serverDownBody')} />
              : <EmptyState icon="cube-outline" title={t('sealed.noResults')} body={t('sealed.noResultsBody')} />
          }
        />
      ) : mode === 'cards' ? (
        <FlatList
          key="cards"
          data={active ? cards.data?.items ?? [] : []}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          renderItem={({ item }) => <CardTile card={item} width={tileW} />}
          ListHeaderComponent={active && (sets.data?.items.length ?? 0) > 1 ? (
            <View style={styles.listHead}>
              <Chips<string | null>
                inset={PAD}
                value={setId}
                onChange={setSetId}
                options={[{ label: t('search.allSets'), value: null }, ...sets.data!.items.map((s) => ({ label: s.count > 1 ? `${s.name} · ${s.count}` : s.name, value: s.id }))]}
              />
            </View>
          ) : undefined}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScrollBeginDrag={() => active && recent.add(debounced)}
          refreshControl={active ? <RefreshControl refreshing={cards.isRefetching} onRefresh={() => { void cards.refetch(); }} tintColor={c.muted} /> : undefined}
          ListEmptyComponent={
            !active ? idle
              : loadingFirst ? <View style={styles.gridRow}><View style={{ width: tileW }}><CardTileSkeleton /></View><View style={{ width: tileW }}><CardTileSkeleton /></View></View>
              : current.error ? <EmptyState icon="cloud-offline-outline" title={t('common.serverDown')} body={t('common.serverDownBody')} />
              : <EmptyState icon="search-outline" title={t('search.noCards')} body={t('search.noCardsBody')} />
          }
        />
      ) : (
        <FlatList
          key="listings"
          data={active ? listings.data?.items ?? [] : []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ListingRow listing={item} showCard />}
          ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={active ? <RefreshControl refreshing={listings.isRefetching} onRefresh={() => { void listings.refetch(); }} tintColor={c.muted} /> : undefined}
          ListHeaderComponent={active ? (
            <View style={styles.listHead}>
              <ListingFilters value={filter} onChange={setFilter} inset={PAD} />
              <View style={styles.countRow}>
                <Text style={[tx.caption, { color: c.muted }]}>{listings.data ? t('search.listingCount', { count: listings.data.items.length }) : ' '}</Text>
                <SortToggle value={filter} onChange={setFilter} />
              </View>
              {listings.data?.demo && <DemoBanner />}
            </View>
          ) : undefined}
          ListEmptyComponent={
            !active ? idle
              : loadingFirst ? <View style={{ gap: space.sm }}><ListingSkeleton /><ListingSkeleton /><ListingSkeleton /></View>
              : current.error ? <EmptyState icon="cloud-offline-outline" title={t('common.serverDown')} body={t('common.serverDownBody')} />
              : <EmptyState icon="pricetags-outline" title={t('search.noListings')} body={t('search.noListingsBody')} />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scanBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1 },
  list: { paddingHorizontal: PAD, paddingBottom: space.xxl, gap: space.lg },
  gridRow: { gap: space.md, flexDirection: 'row' },
  listHead: { gap: space.md, marginBottom: space.xs },
  countRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  idle: { gap: space.xl, paddingTop: space.xs },
  group: { gap: space.sm },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xs },
  recentBox: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, height: 46 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pop: { paddingHorizontal: 14, height: 36, borderRadius: radius.pill, justifyContent: 'center', borderWidth: 1 },
});
