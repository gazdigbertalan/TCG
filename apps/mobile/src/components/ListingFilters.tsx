import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, useColors } from '../lib/theme';
import type { ListingFilter } from '../lib/types';
import { Chips } from './Chips';

type Kind = 'all' | 'raw' | 'PSA' | 'BGS' | 'CGC' | 'SGC';

export const DEFAULT_FILTER: ListingFilter = { grading: 'all', grader: null, minGrade: null, sort: 'price', buyNow: false };

export function ListingFilters({ value, onChange, inset = 0 }: { value: ListingFilter; onChange: (f: ListingFilter) => void; inset?: number }) {
  const kind: Kind = value.grading === 'raw' ? 'raw' : (value.grader as Kind | null) ?? 'all';
  const setKind = (k: Kind) => {
    if (k === 'all') onChange({ ...value, grading: 'all', grader: null, minGrade: null });
    else if (k === 'raw') onChange({ ...value, grading: 'raw', grader: null, minGrade: null });
    else onChange({ ...value, grading: 'graded', grader: k });
  };
  return (
    <View style={{ gap: 8 }}>
      <Chips<Kind>
        inset={inset}
        value={kind}
        onChange={setKind}
        options={[
          { label: 'All', value: 'all' }, { label: 'Raw', value: 'raw' },
          { label: 'PSA', value: 'PSA' }, { label: 'BGS', value: 'BGS' }, { label: 'CGC', value: 'CGC' }, { label: 'SGC', value: 'SGC' },
        ]}
      />
      {kind !== 'raw' && (
        <Chips<number | null>
          inset={inset}
          value={value.minGrade}
          onChange={(minGrade) => onChange({ ...value, grading: minGrade != null ? 'graded' : value.grading, minGrade })}
          options={[
            { label: 'Any grade', value: null }, { label: '7+', value: 7 }, { label: '8+', value: 8 },
            { label: '9+', value: 9 }, { label: '10', value: 10 },
          ]}
        />
      )}
    </View>
  );
}

/** Compact "Buy It Now only" + sort switches for a section header. */
export function SortToggle({ value, onChange }: { value: ListingFilter; onChange: (f: ListingFilter) => void }) {
  const c = useColors();
  const deal = value.sort === 'deal';
  const bin = value.buyNow;
  return (
    <View style={styles.pills}>
    <Pressable
      onPress={() => onChange({ ...value, buyNow: !bin })}
      hitSlop={8}
      style={({ pressed }) => [styles.sort, { backgroundColor: bin ? c.accentSoft : c.card, borderColor: bin ? c.accent : c.outline, opacity: pressed ? 0.7 : 1 }]}
      accessibilityRole="switch"
      accessibilityState={{ checked: bin }}
      accessibilityLabel="Buy It Now only, hide auctions"
    >
      <Ionicons name={bin ? 'checkmark' : 'pricetag-outline'} size={14} color={bin ? c.accent : c.text} />
      <Text style={[styles.sortText, { color: c.text }]}>Buy now</Text>
    </Pressable>
    <Pressable
      onPress={() => onChange({ ...value, sort: deal ? 'price' : 'deal' })}
      hitSlop={8}
      style={({ pressed }) => [styles.sort, { backgroundColor: deal ? c.accentSoft : c.card, borderColor: deal ? c.accent : c.outline, opacity: pressed ? 0.7 : 1 }]}
      accessibilityLabel={`Sort: ${deal ? 'best deal' : 'cheapest'} first`}
    >
      <Ionicons name={deal ? 'flame' : 'swap-vertical'} size={14} color={deal ? c.accent : c.text} />
      <Text style={[styles.sortText, { color: c.text }]}>{deal ? 'Best deal' : 'Cheapest'}</Text>
    </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', gap: 6 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: radius.pill, borderWidth: 1 },
  sortText: { fontSize: 13, fontWeight: '700' },
});
