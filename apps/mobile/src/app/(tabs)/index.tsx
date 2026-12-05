import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { CardTile } from '../../components/CardTile';
import { DemoBanner } from '../../components/DemoBanner';
import { DEFAULT_FILTER, ListingFilters, SortToggle } from '../../components/ListingFilters';
import { ListingRow } from '../../components/ListingRow';
import { EmptyState } from '../../components/ui/EmptyState';
import { LargeHeader } from '../../components/ui/LargeHeader';
import { SearchBar } from '../../components/ui/SearchBar';
import { Segmented } from '../../components/ui/Segmented';
import { CardTileSkeleton, ListingSkeleton } from '../../components/ui/Skeleton';
import { useCardSearch, useListingSearch } from '../../lib/api';
import { useDebounced } from '../../lib/format';
import { useRecentSearches } from '../../lib/recent';
import { radius, space, type as t, useColors } from '../../lib/theme';

type Mode = 'cards' | 'listings';
const POPULAR = ['Charizard', 'Pikachu', 'Umbreon', 'Mewtwo', 'Gengar', 'Lugia', 'Rayquaza', 'Eevee'];
const PAD = space.lg;

export default function SearchScreen() {
  const c = useColors();
  const [mode, setMode] = useState<Mode>('cards');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const recent = useRecentSearches();
  const { width } = useWindowDimensions();
  const tileW = Math.floor((Math.min(width, 700) - PAD * 2 - space.md) / 2);
  const debounced = useDebounced(q, mode === 'cards' ? 300 : 600);
  const active = debounced.trim().length >= 2;
  const cards = useCardSearch(mode === 'cards' ? debounced : '');
  const listings = useListingSearch(mode === 'listings' ? debounced : '', filter);
  const current = mode === 'cards' ? cards : listings;
  const loadingFirst = active && current.isFetching && !current.data;

  const pick = (s: string) => { setQ(s); recent.add(s); };

  const idle = (
    <View style={styles.idle}>
      {recent.items.length > 0 && (
        <View style={styles.group}>
          <View style={styles.groupHead}>
            <Text style={[t.label, { color: c.muted }]}>Recent</Text>
            <Pressable onPress={recent.clear} hitSlop={8}><Text style={{ color: c.accent, fontWeight: '700' }}>Clear</Text></Pressable>
          </View>
          <View style={[styles.recentBox, { backgroundColor: c.card, borderColor: c.border }]}>
            {recent.items.map((r, i) => (
              <Pressable
                key={r}
                onPress={() => pick(r)}
                style={({ pressed }) => [styles.recentRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }, pressed && { backgroundColor: c.fill }]}
              >
                <Ionicons name="time-outline" size={18} color={c.muted} />
                <Text style={[t.body, { color: c.text, flex: 1 }]}>{r}</Text>
                <Ionicons name="arrow-up-outline" size={16} color={c.faint} style={{ transform: [{ rotate: '-45deg' }] }} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <View style={styles.group}>
        <Text style={[t.label, { color: c.muted, paddingHorizontal: space.xs }]}>Popular</Text>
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
        title={mode === 'cards' ? 'Search 20,000+ Pokémon cards' : 'Search live eBay listings'}
        body={mode === 'cards' ? 'Try a name and number, e.g. “Charizard 4/102”. Open a card to see live listings and deals.' : 'US, UK and DE marketplaces, matched to the right card, with delivered cost to your door.'}
      />
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <LargeHeader title="Search">
        <SearchBar
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => recent.add(q)}
          placeholder={mode === 'cards' ? 'Card name or number' : 'Search eBay listings'}
        />
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ label: 'Cards', value: 'cards' }, { label: 'Listings', value: 'listings' }]} />
      </LargeHeader>

      {mode === 'cards' ? (
        <FlatList
          key="cards"
          data={active ? cards.data?.items ?? [] : []}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          renderItem={({ item }) => <CardTile card={item} width={tileW} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScrollBeginDrag={() => active && recent.add(debounced)}
          refreshControl={active ? <RefreshControl refreshing={cards.isRefetching} onRefresh={() => { void cards.refetch(); }} tintColor={c.muted} /> : undefined}
          ListEmptyComponent={
            !active ? idle
              : loadingFirst ? <View style={styles.gridRow}><View style={{ width: tileW }}><CardTileSkeleton /></View><View style={{ width: tileW }}><CardTileSkeleton /></View></View>
              : current.error ? <EmptyState icon="cloud-offline-outline" title="Can’t reach the server" body="Check that the API is running and your phone is on the same Wi-Fi." />
              : <EmptyState icon="search-outline" title="No cards found" body="Check the spelling or try just the Pokémon’s name." />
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
                <Text style={[t.caption, { color: c.muted }]}>{listings.data ? `${listings.data.items.length} listings` : ' '}</Text>
                <SortToggle value={filter} onChange={setFilter} />
              </View>
              {listings.data?.demo && <DemoBanner />}
            </View>
          ) : undefined}
          ListEmptyComponent={
            !active ? idle
              : loadingFirst ? <View style={{ gap: space.sm }}><ListingSkeleton /><ListingSkeleton /><ListingSkeleton /></View>
              : current.error ? <EmptyState icon="cloud-offline-outline" title="Can’t reach the server" body="Check that the API is running and your phone is on the same Wi-Fi." />
              : <EmptyState icon="pricetags-outline" title="No matching listings" body="Try fewer filters or another card." />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
