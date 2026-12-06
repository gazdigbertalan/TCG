import type { PropsWithChildren, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radius, space, type as tx, useColors } from '../../lib/theme';

/** Grouped section: small caps header + rounded content block, like native settings lists. */
export function Section({ title, right, footer, children, plain = false }: PropsWithChildren<{
  title?: string; right?: ReactNode; footer?: string; plain?: boolean;
}>) {
  const c = useColors();
  return (
    <View style={styles.root}>
      {(title || right) && (
        <View style={styles.header}>
          {title && <Text style={[tx.label, { color: c.muted }]}>{title}</Text>}
          {right}
        </View>
      )}
      {plain ? children : <View style={[styles.block, { backgroundColor: c.card, borderColor: c.border }]}>{children}</View>}
      {footer && <Text style={[tx.caption, styles.footer, { color: c.muted }]}>{footer}</Text>}
    </View>
  );
}

export function Row({ label, value, last = false, children }: PropsWithChildren<{ label: string; value?: ReactNode; last?: boolean }>) {
  const c = useColors();
  return (
    <View style={[styles.row, !last && { borderBottomColor: c.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Text style={[tx.body, { color: c.text, flexShrink: 1 }]}>{label}</Text>
      {typeof value === 'string' ? <Text style={[tx.body, { color: c.muted, fontWeight: '600' }]}>{value}</Text> : value}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.xs },
  block: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  footer: { paddingHorizontal: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: 48, paddingHorizontal: space.lg, paddingVertical: space.sm },
});
