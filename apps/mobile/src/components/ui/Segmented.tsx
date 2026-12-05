import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, useColors } from '../../lib/theme';

/** Segmented control for the gunmetal header: brass thumb on the active option. */
export function Segmented<T extends string>({ options, value, onChange }: {
  options: { label: string; value: T }[]; value: T; onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.track, { backgroundColor: c.chromeFill, borderColor: c.chromeBorder }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.seg, active && { backgroundColor: c.brass }]}
          >
            <Text style={[styles.text, { color: active ? c.onBrass : c.chromeMuted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: 3, borderRadius: radius.md, height: 38, borderWidth: 1 },
  seg: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  text: { fontSize: 14, fontWeight: '700' },
});
