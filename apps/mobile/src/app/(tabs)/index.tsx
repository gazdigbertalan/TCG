import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { CardRow } from '../../components/CardRow';
import { useCardSearch } from '../../lib/api';
import { useDebounced } from '../../lib/format';
import { useColors } from '../../lib/theme';

export default function SearchScreen() {
  const c = useColors();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 300);
  const { data, isFetching, error } = useCardSearch(debounced);

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder='Card name or number, e.g. "Charizard 4/102"'
        placeholderTextColor={c.muted}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[styles.input, { backgroundColor: c.card, borderColor: c.border, color: c.text }]}
      />
      {isFetching && <ActivityIndicator style={styles.spinner} />}
      {error && <Text style={[styles.empty, { color: c.accent }]}>Could not reach the server.</Text>}
      <FlatList
        data={debounced.trim().length >= 2 ? data?.items ?? [] : []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <CardRow card={item} />}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={!isFetching ? (
          <Text style={[styles.empty, { color: c.muted }]}>
            {debounced.trim().length < 2 ? 'Search 20,000+ Pokémon cards.\nGraded eBay listings and price alerts are coming next.' : 'No cards found.'}
          </Text>
        ) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 12 },
  input: { height: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  spinner: { marginTop: 12 },
  list: { paddingVertical: 12 },
  empty: { textAlign: 'center', marginTop: 40, lineHeight: 22 },
});
