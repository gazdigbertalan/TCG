import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { CardRow } from '../../components/CardRow';
import { Chips } from '../../components/Chips';
import { DemoBanner } from '../../components/DemoBanner';
import { DEFAULT_FILTER, ListingFilters } from '../../components/ListingFilters';
import { ListingRow } from '../../components/ListingRow';
import { useCardSearch, useListingSearch } from '../../lib/api';
import { useDebounced } from '../../lib/format';
import { useColors } from '../../lib/theme';

type Mode = 'cards' | 'listings';

export default function SearchScreen() {
  const c = useColors();
  const [mode, setMode] = useState<Mode>('cards');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const debounced = useDebounced(q, mode === 'cards' ? 300 : 600);
  const active = debounced.trim().length >= 2;
  const cards = useCardSearch(mode === 'cards' ? debounced : '');
  const listings = useListingSearch(mode === 'listings' ? debounced : '', filter);
  const current = mode === 'cards' ? cards : listings;

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <Chips<Mode> value={mode} onChange={setMode} options={[{ label: 'Cards', value: 'cards' }, { label: 'Listings', value: 'listings' }]} />
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={mode === 'cards' ? 'Card name or number, e.g. "Charizard 4/102"' : 'Search eBay, e.g. "Pikachu"'}
        placeholderTextColor={c.muted}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[styles.input, { backgroundColor: c.card, borderColor: c.border, color: c.text }]}
      />
      {mode === 'listings' && <ListingFilters value={filter} onChange={setFilter} />}
      {mode === 'listings' && listings.data?.demo && active && <DemoBanner />}
      {current.isFetching && <ActivityIndicator style={styles.spinner} />}
      {current.error && <Text style={[styles.empty, { color: c.accent }]}>Could not reach the server.</Text>}

      {mode === 'cards' ? (
        <FlatList
          key="cards"
          data={active ? cards.data?.items ?? [] : []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <CardRow card={item} />}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={!cards.isFetching ? (
            <Text style={[styles.empty, { color: c.muted }]}>
              {active ? 'No cards found.' : 'Search 20,000+ Pokémon cards.\nOpen a card to see live eBay listings.'}
            </Text>
          ) : undefined}
        />
      ) : (
        <FlatList
          key="listings"
          data={active ? listings.data?.items ?? [] : []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <ListingRow listing={item} showCard />}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={!listings.isFetching ? (
            <Text style={[styles.empty, { color: c.muted }]}>
              {active ? 'No matching listings.' : 'Search live eBay listings across US, UK and DE.\nFilter by grader and minimum grade.'}
            </Text>
          ) : undefined}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  input: { height: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  spinner: { marginTop: 4 },
  list: { paddingVertical: 4, paddingBottom: 24 },
  empty: { textAlign: 'center', marginTop: 40, lineHeight: 22 },
});
