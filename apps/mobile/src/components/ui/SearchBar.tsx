import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { radius, space, useColors } from '../../lib/theme';

export function SearchBar({ value, onChangeText, ...rest }: TextInputProps & { value: string; onChangeText: (s: string) => void }) {
  const c = useColors();
  return (
    <View style={[styles.box, { backgroundColor: c.chromeFill, borderColor: c.chromeBorder }]}>
      <Ionicons name="search" size={18} color={c.chromeMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={c.chromeMuted}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        style={[styles.input, { color: c.onChrome }]}
        {...rest}
      />
      {value.length > 0 && (
        <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={18} color={c.chromeMuted} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 46, borderRadius: radius.md, paddingHorizontal: space.md, borderWidth: 1 },
  input: { flex: 1, fontSize: 16, height: '100%', outlineWidth: 0 } as object,
});
