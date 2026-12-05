import { StyleSheet, Text, View } from 'react-native';

/** Shown whenever listings come from the offline demo source instead of eBay. */
export function DemoBanner() {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>DEMO DATA: sample listings, not live eBay results. Add eBay API keys on the server to go live.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#FFF4CC', borderColor: '#E0B400', borderWidth: 1, borderRadius: 8, padding: 8 },
  text: { color: '#5C4A00', fontSize: 12, fontWeight: '600' },
});
