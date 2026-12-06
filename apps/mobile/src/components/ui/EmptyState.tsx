import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radius, space, type as tx, useColors } from '../../lib/theme';

export function EmptyState({ icon, title, body, children }: {
  icon: ComponentProps<typeof Ionicons>['name']; title: string; body?: string; children?: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={styles.root}>
      <View style={[styles.icon, { backgroundColor: c.accentSoft }]}>
        <Ionicons name={icon} size={28} color={c.accent} />
      </View>
      <Text style={[tx.headline, { color: c.text, textAlign: 'center' }]}>{title}</Text>
      {body && <Text style={[tx.callout, { color: c.muted, textAlign: 'center' }]}>{body}</Text>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.xl },
  icon: { width: 60, height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
});
