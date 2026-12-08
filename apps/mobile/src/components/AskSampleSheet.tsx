import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { Fragment, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { useAskSample } from '../lib/api';
import { formatMoney } from '../lib/format';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { Listing } from '../lib/types';
import { ImagePreview } from './ImagePreview';

const FLAG: Record<string, string> = { ebay_us: '🇺🇸', ebay_gb: '🇬🇧', ebay_de: '🇩🇪', ebay_fr: '🇫🇷', ebay_it: '🇮🇹', ebay_es: '🇪🇸', ebay_nl: '🇳🇱' };

/** Every listing a "median ask" was taken from, cheapest first, with this one and the median marked. */
export function AskSampleSheet({ listing, visible, onClose }: { listing: Listing; visible: boolean; onClose: () => void }) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const ref = listing.deal?.reference;
  const q = useAskSample(listing, visible);
  const [preview, setPreview] = useState<Listing | null>(null);
  const items = (q.data ?? []).slice().sort((a, b) => price(a) - price(b));
  const median = ref?.displayValue ?? 0;
  // the median line sits after the last listing at or under it
  const split = items.findIndex((l) => price(l) > median);
  const medianAt = split < 0 ? items.length : split;
  const missing = (ref?.sampleSize ?? 0) - items.length;

  const medianLine = (
    <View style={styles.median}>
      <View style={[styles.rule, { backgroundColor: c.accent }]} />
      <Text style={[tx.caption, { color: c.accent, fontWeight: '800' }]}>
        {t('listing.medianLine', { price: ref ? formatMoney(ref.displayValue, ref.displayCurrency) : '' })}
      </Text>
      <View style={[styles.rule, { backgroundColor: c.accent }]} />
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: c.bg, paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[tx.headline, { color: c.text }]}>{t('listing.sampleTitle', { count: ref?.sampleSize ?? items.length })}</Text>
            <Text style={[tx.caption, { color: c.muted }]}>{t('listing.sampleBody')}</Text>
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={c.muted} />
          </Pressable>
        </View>
        {q.isLoading && <ActivityIndicator color={c.accent} style={{ marginVertical: space.xl }} />}
        {q.error && <Text style={[tx.callout, { color: c.bad }]}>{t('card.loadFailed')}</Text>}
        <ScrollView contentContainerStyle={{ gap: space.sm }}>
          {items.map((l, i) => {
            const me = l.id === listing.id;
            return (
              <Fragment key={l.id}>
                {i === medianAt && medianLine}
                <Pressable onPress={() => WebBrowser.openBrowserAsync(l.url)} onLongPress={() => setPreview(l)} delayLongPress={350}
                  style={({ pressed }) => [styles.row, { backgroundColor: me ? c.goodBg : c.card, borderColor: me ? c.good : c.border, opacity: pressed ? 0.8 : 1 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    {me && <Text style={[tx.caption, { color: c.good, fontWeight: '800' }]}>{t('listing.thisOne')}</Text>}
                    <Text style={[tx.callout, { color: c.text }]} numberOfLines={2}>{l.title}</Text>
                    <Text style={[tx.caption, { color: c.muted }]}>{FLAG[l.marketplace] ?? ''} {t('listing.inclShipping')}</Text>
                  </View>
                  <Text style={[tx.headline, { color: c.text, fontVariant: ['tabular-nums'] }]}>{formatMoney(price(l), l.converted?.currency ?? l.currency)}</Text>
                </Pressable>
              </Fragment>
            );
          })}
          {items.length > 0 && medianAt === items.length && medianLine}
          {!q.isLoading && missing > 0 && <Text style={[tx.caption, { color: c.muted }]}>{t('listing.sampleGone', { count: missing })}</Text>}
        </ScrollView>
      </View>
      {preview && <ImagePreview uri={preview.imageUrl} fallback={preview.card.imageUrl} title={preview.title} onClose={() => setPreview(null)} />}
    </Modal>
  );
}

// the median is taken on item prices without postage
const price = (l: Listing) => l.converted?.price ?? l.price;

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { maxHeight: '80%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1 },
  median: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginVertical: 2 },
  rule: { flex: 1, height: 1 },
});
