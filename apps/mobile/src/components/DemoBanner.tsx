import { useT } from '../i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { radius, space, useColors } from '../lib/theme';

/** Shown whenever listings come from the offline demo source instead of eBay. */
export function DemoBanner() {
  const c = useColors();
  const t = useT();
  return (
    <View style={[styles.box, { backgroundColor: c.warnBg }]}>
      <Ionicons name="flask-outline" size={16} color={c.warnText} />
      <Text style={[styles.text, { color: c.warnText }]}>{t('listing.demoBanner')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10 },
  text: { flex: 1, fontSize: 13, fontWeight: '600' },
});
