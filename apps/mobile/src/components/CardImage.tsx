import { Image, type ImageContentFit } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useT } from '../i18n';
import { useColors } from '../lib/theme';

/** TCGdex serves each card image in two sizes: `…/low.webp` (~250 px) and `…/high.webp` (~600 px). */
export const lowRes = (uri: string | null | undefined) => (uri ? uri.replace('/high.webp', '/low.webp') : null);
export const highRes = (uri: string | null | undefined) => (uri ? uri.replace('/low.webp', '/high.webp') : null);

interface Props {
  /** Tried in order; null/undefined entries are skipped. When all fail, a card back is drawn. */
  sources: (string | null | undefined)[];
  /** Shown while the first source loads (e.g. the low-res image under a high-res one) */
  placeholder?: string | null;
  style?: StyleProp<ViewStyle>;
  contentFit?: ImageContentFit;
  recyclingKey?: string;
  transition?: number;
  blurRadius?: number;
  /** Small text on the card back, e.g. the card name in a grid */
  label?: string;
}

/**
 * Card art with fallbacks: next source on error, then a gunmetal card back instead of a grey box.
 * Images are cached in memory and on disk, so scrolling back and reopening the app doesn't re-download them.
 */
export function CardImage({ sources, placeholder, style, contentFit = 'cover', recyclingKey, transition = 200, blurRadius, label }: Props) {
  const list = sources.filter((s): s is string => !!s);
  const key = list.join('|');
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [key]);
  const uri = list[i];

  return (
    <View style={[styles.root, style]}>
      {uri ? (
        <Image
          source={uri}
          placeholder={placeholder && placeholder !== uri ? placeholder : undefined}
          placeholderContentFit={contentFit}
          style={StyleSheet.absoluteFill}
          contentFit={contentFit}
          transition={transition}
          recyclingKey={recyclingKey}
          blurRadius={blurRadius}
          cachePolicy="memory-disk"
          onError={() => setI((n) => n + 1)}
        />
      ) : (
        blurRadius ? null : <CardBack label={label} />
      )}
    </View>
  );
}

/** Stand-in for missing card art: gunmetal face, brass frame and radar mark. */
export function CardBack({ label }: { label?: string }) {
  const c = useColors();
  const t = useT();
  return (
    <View style={[StyleSheet.absoluteFill, styles.back, { backgroundColor: c.chrome }]} accessibilityLabel={t('listing.noImage')}>
      <View style={[styles.frame, { borderColor: c.brass }]}>
        <View style={[styles.ring, { borderColor: c.brass }]}>
          <View style={[styles.ringInner, { borderColor: c.brass }]}>
            <View style={[styles.dot, { backgroundColor: c.brass }]} />
          </View>
        </View>
        <Text style={[styles.brand, { color: c.brass }]}>HOLO HUNTER</Text>
        {label ? <Text style={[styles.label, { color: c.chromeMuted }]} numberOfLines={2}>{label}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden' },
  back: { padding: '6%' },
  frame: { flex: 1, borderWidth: 1.5, borderRadius: 6, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 4, opacity: 0.85 },
  ring: { width: '46%', aspectRatio: 1, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  ringInner: { width: '55%', aspectRatio: 1, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: '28%', aspectRatio: 1, borderRadius: 999 },
  brand: { fontSize: 9, fontWeight: '800', letterSpacing: 2 },
  label: { fontSize: 10, fontWeight: '600', textAlign: 'center' },
});
