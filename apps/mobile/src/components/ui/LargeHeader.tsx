import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type as tx, useColors } from '../../lib/theme';

/** Gunmetal header band with a large title, used on tab roots. */
export function LargeHeader({ title, right, children }: { title: string; right?: ReactNode; children?: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space.sm, backgroundColor: c.chrome, borderBottomColor: c.chromeBorder }]}>
      <View style={styles.row}>
        <View>
          <Text style={[styles.eyebrow, { color: c.brass }]}>HOLO HUNTER</Text>
          <Text style={[tx.largeTitle, { color: c.onChrome }]}>{title}</Text>
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md, marginBottom: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 2.5 },
});
