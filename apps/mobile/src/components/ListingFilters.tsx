import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, useColors } from '../lib/theme';
import { useT, type TKey } from '../i18n';
import type { ListingFilter } from '../lib/types';
import { Chips } from './Chips';

type Kind = 'all' | 'raw' | 'PSA' | 'BGS' | 'CGC' | 'SGC';

export const DEFAULT_FILTER: ListingFilter = { grading: 'all', grader: null, minGrade: null, sort: 'price', type: 'all' };

export function ListingFilters({ value, onChange, inset = 0 }: { value: ListingFilter; onChange: (f: ListingFilter) => void; inset?: number }) {
  const t = useT();
  const kind: Kind = value.grading === 'raw' ? 'raw' : (value.grader as Kind | null) ?? 'all';
  const setKind = (k: Kind) => {
    if (k === 'all') onChange({ ...value, grading: 'all', grader: null, minGrade: null });
    else if (k === 'raw') onChange({ ...value, grading: 'raw', grader: null, minGrade: null });
    else onChange({ ...value, grading: 'graded', grader: k });
  };
  // auctions: soonest-ending first by default; leaving auctions drops that order
  const setType = (type: ListingFilter['type']) =>
    onChange({ ...value, type, sort: type === 'auction' ? 'ending' : value.sort === 'ending' ? 'price' : value.sort });
  return (
    <View style={{ gap: 8 }}>
      <Chips<ListingFilter['type']>
        inset={inset}
        value={value.type}
        onChange={setType}
        options={[{ label: t('filters.anyType'), value: 'all' }, { label: t('filters.buyNow'), value: 'buyNow' }, { label: t('filters.auctions'), value: 'auction' }]}
      />
      <Chips<Kind>
        inset={inset}
        value={kind}
        onChange={setKind}
        options={[
          { label: t('filters.anyGrader'), value: 'all' }, { label: t('common.raw'), value: 'raw' },
          { label: 'PSA', value: 'PSA' }, { label: 'BGS', value: 'BGS' }, { label: 'CGC', value: 'CGC' }, { label: 'SGC', value: 'SGC' },
        ]}
      />
      {kind !== 'raw' && (
        <Chips<number | null>
          inset={inset}
          value={value.minGrade}
          onChange={(minGrade) => onChange({ ...value, grading: minGrade != null ? 'graded' : value.grading, minGrade })}
          options={[
            { label: t('common.anyGrade'), value: null }, { label: '7+', value: 7 }, { label: '8+', value: 8 },
            { label: '9+', value: 9 }, { label: '10', value: 10 },
          ]}
        />
      )}
    </View>
  );
}

const SORTS: Record<ListingFilter['type'], ListingFilter['sort'][]> = {
  all: ['price', 'deal'], buyNow: ['price', 'deal'], auction: ['ending', 'price', 'deal'],
};
const SORT_UI: Record<ListingFilter['sort'], { label: TKey; icon: keyof typeof Ionicons.glyphMap }> = {
  price: { label: 'filters.sortCheapest', icon: 'swap-vertical' },
  deal: { label: 'filters.sortDeal', icon: 'flame' },
  ending: { label: 'filters.sortEnding', icon: 'time-outline' },
};

/** Compact sort switch for a section header: tap to cycle through the orders that fit the listing type. */
export function SortToggle({ value, onChange }: { value: ListingFilter; onChange: (f: ListingFilter) => void }) {
  const c = useColors();
  const t = useT();
  const options = SORTS[value.type];
  const current = options.includes(value.sort) ? value.sort : options[0]!;
  const next = options[(options.indexOf(current) + 1) % options.length]!;
  const on = current !== 'price';
  const ui = SORT_UI[current];
  return (
    <Pressable
      onPress={() => onChange({ ...value, sort: next })}
      hitSlop={8}
      style={({ pressed }) => [styles.sort, { backgroundColor: on ? c.accentSoft : c.card, borderColor: on ? c.accent : c.outline, opacity: pressed ? 0.7 : 1 }]}
      accessibilityLabel={t('filters.sortA11y', { current: t(ui.label), next: t(SORT_UI[next].label) })}
    >
      <Ionicons name={ui.icon} size={14} color={on ? c.accent : c.text} />
      <Text style={[styles.sortText, { color: c.text }]}>{t(ui.label)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: radius.pill, borderWidth: 1 },
  sortText: { fontSize: 13, fontWeight: '700' },
});
