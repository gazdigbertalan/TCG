import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, shadow, useColors } from '../../lib/theme';

/** iOS-style segmented control. */
export function Segmented<T extends string>({ options, value, onChange }: {
  options: { label: string; value: T }[]; value: T; onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.track, { backgroundColor: c.fill }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.seg, active && [{ backgroundColor: c.elevated }, shadow(c)]]}
          >
            <Text style={[styles.text, { color: active ? c.text : c.muted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: 3, borderRadius: radius.md - 2, height: 36 },
  seg: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  text: { fontSize: 14, fontWeight: '700' },
});
