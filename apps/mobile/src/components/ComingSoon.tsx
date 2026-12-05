import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radius, space, type as t, useColors } from '../lib/theme';
import { LargeHeader } from './ui/LargeHeader';

export function ComingSoon({ icon, title, body, bullets = [] }: {
  icon: ComponentProps<typeof Ionicons>['name']; title: string; body: string; bullets?: string[];
}) {
  const c = useColors();
  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <LargeHeader title={title} />
      <View style={styles.content}>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[styles.icon, { backgroundColor: c.accentSoft }]}>
            <Ionicons name={icon} size={30} color={c.accent} />
          </View>
          <View style={[styles.pill, { backgroundColor: c.fill }]}>
            <Text style={[t.caption, { color: c.muted, fontWeight: '700' }]}>COMING SOON</Text>
          </View>
          <Text style={[t.body, { color: c.text, textAlign: 'center' }]}>{body}</Text>
          {bullets.map((b) => (
            <View key={b} style={styles.bullet}>
              <Ionicons name="checkmark-circle" size={18} color={c.good} />
              <Text style={[t.callout, { color: c.muted, flex: 1 }]}>{b}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: space.lg },
  card: { borderRadius: radius.xl, padding: space.xl, alignItems: 'center', gap: space.md, borderWidth: StyleSheet.hairlineWidth },
  icon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  bullet: { flexDirection: 'row', gap: space.sm, alignSelf: 'stretch', alignItems: 'flex-start' },
});
