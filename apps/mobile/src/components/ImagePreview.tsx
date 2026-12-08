import { Modal, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { CardImage, highRes } from './CardImage';

/** eBay serves the same photo at several sizes: "…/s-l225.jpg" → "…/s-l1600.jpg" */
export const bigPhoto = (uri: string | null | undefined) => (uri ? uri.replace(/\/s-l\d+\.(jpg|jpeg|png|webp)/i, '/s-l1600.$1') : null);

/** A listing's photo full screen (long press on a listing): fakes and wrong cards show at a glance. Tap to close. */
export function ImagePreview({ uri, fallback, title, onClose }: { uri: string | null | undefined; fallback?: string | null; title?: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width - 24, (height - 160) * 0.72);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <CardImage sources={[bigPhoto(uri), uri, highRes(fallback)]} style={{ width: w, height: w / 0.72, borderRadius: 12 }} contentFit="contain" />
        {!!title && <Text style={styles.title} numberOfLines={3}>{title}</Text>}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 12 },
  title: { color: '#fff', fontSize: 15, fontWeight: '600', textAlign: 'center', paddingHorizontal: 12 },
});
