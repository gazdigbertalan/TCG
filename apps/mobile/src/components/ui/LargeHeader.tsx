import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, type as t, useColors } from '../../lib/theme';

/** Large-title header for tab roots (instead of a small navigation bar). */
export function LargeHeader({ title, right, children }: { title: string; right?: ReactNode; children?: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space.sm, backgroundColor: c.bg }]}>
      <View style={styles.row}>
        <Text style={[t.largeTitle, { color: c.text }]}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
