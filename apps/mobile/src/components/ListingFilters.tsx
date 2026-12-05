import { View } from 'react-native';
import type { ListingFilter } from '../lib/types';
import { Chips } from './Chips';

type Kind = 'all' | 'raw' | 'PSA' | 'BGS' | 'CGC' | 'SGC';

export const DEFAULT_FILTER: ListingFilter = { grading: 'all', grader: null, minGrade: null, sort: 'price' };

export function ListingFilters({ value, onChange }: { value: ListingFilter; onChange: (f: ListingFilter) => void }) {
  const kind: Kind = value.grading === 'raw' ? 'raw' : (value.grader as Kind | null) ?? 'all';
  const setKind = (k: Kind) => {
    if (k === 'all') onChange({ ...value, grading: 'all', grader: null, minGrade: null });
    else if (k === 'raw') onChange({ ...value, grading: 'raw', grader: null, minGrade: null });
    else onChange({ ...value, grading: 'graded', grader: k });
  };
  return (
    <View style={{ gap: 8 }}>
      <Chips<Kind>
        value={kind}
        onChange={setKind}
        options={[
          { label: 'All', value: 'all' }, { label: 'Raw', value: 'raw' },
          { label: 'PSA', value: 'PSA' }, { label: 'BGS', value: 'BGS' }, { label: 'CGC', value: 'CGC' }, { label: 'SGC', value: 'SGC' },
        ]}
      />
      {kind !== 'raw' && (
        <Chips<number | null>
          value={value.minGrade}
          onChange={(minGrade) => onChange({ ...value, grading: minGrade != null ? 'graded' : value.grading, minGrade })}
          options={[
            { label: 'Any grade', value: null }, { label: '5+', value: 5 }, { label: '7+', value: 7 },
            { label: '8+', value: 8 }, { label: '9+', value: 9 }, { label: '10', value: 10 },
          ]}
        />
      )}
      <Chips<'price' | 'deal'>
        value={value.sort}
        onChange={(sort) => onChange({ ...value, sort })}
        options={[{ label: 'Cheapest first', value: 'price' }, { label: 'Best deal first', value: 'deal' }]}
      />
    </View>
  );
}
