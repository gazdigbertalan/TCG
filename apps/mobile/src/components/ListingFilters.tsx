import { View } from 'react-native';
import type { ListingFilter } from '../lib/types';
import { Chips } from './Chips';

type Kind = 'all' | 'raw' | 'PSA' | 'BGS' | 'CGC' | 'SGC';

export const DEFAULT_FILTER: ListingFilter = { grading: 'all', grader: null, minGrade: null };

export function ListingFilters({ value, onChange }: { value: ListingFilter; onChange: (f: ListingFilter) => void }) {
  const kind: Kind = value.grading === 'raw' ? 'raw' : (value.grader as Kind | null) ?? 'all';
  const setKind = (k: Kind) => {
    if (k === 'all') onChange({ grading: 'all', grader: null, minGrade: null });
    else if (k === 'raw') onChange({ grading: 'raw', grader: null, minGrade: null });
    else onChange({ grading: 'graded', grader: k, minGrade: value.minGrade });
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
    </View>
  );
}
