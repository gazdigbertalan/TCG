import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { radius, space, useColors } from '../lib/theme';

/** Shown whenever listings come from the offline demo source instead of eBay. */
export function DemoBanner() {
  const c = useColors();
  return (
    <View style={[styles.box, { backgroundColor: c.warnBg }]}>
      <Ionicons name="flask-outline" size={16} color={c.warnText} />
      <Text style={[styles.text, { color: c.warnText }]}>Demo data: sample listings, not live eBay results.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10 },
  text: { flex: 1, fontSize: 13, fontWeight: '600' },
});
