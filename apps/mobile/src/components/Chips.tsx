import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { radius, space, useColors } from '../lib/theme';

export function Chips<T extends string | number | null>({ options, value, onChange, inset = 0 }: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
  /** horizontal padding so chips can scroll edge to edge */
  inset?: number;
}) {
  const c = useColors();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.scroll, inset ? { marginHorizontal: -inset } : null]}
      contentContainerStyle={[styles.row, { paddingHorizontal: inset }]}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [styles.chip, { backgroundColor: active ? c.text : c.card, borderColor: active ? c.text : c.border, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={[styles.text, { color: active ? c.bg : c.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: { gap: space.sm, paddingVertical: 2 },
  chip: { paddingHorizontal: 14, height: 34, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  text: { fontWeight: '600', fontSize: 14 },
});
