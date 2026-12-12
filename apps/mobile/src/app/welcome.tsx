import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import { markWelcomeSeen } from '../lib/welcome';
import { radius, space, type as tx, useColors } from '../lib/theme';

type Slide = { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; tips?: string[] };

/** First-run walkthrough: what the app does and how to photograph cards. Reopened from the profile. */
export default function Welcome() {
  const c = useColors();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);

  const slides: Slide[] = [
    { icon: 'sparkles-outline', title: t('welcome.s1Title'), body: t('welcome.s1Body') },
    { icon: 'scan-outline', title: t('welcome.s2Title'), body: t('welcome.s2Body'), tips: [t('welcome.tipLight'), t('welcome.tipAbove'), t('welcome.tipGlare'), t('welcome.tipFill')] },
    { icon: 'images-outline', title: t('welcome.s3Title'), body: t('welcome.s3Body') },
    { icon: 'notifications-outline', title: t('welcome.s4Title'), body: t('welcome.s4Body') },
  ];
  const last = page === slides.length - 1;

  const finish = (scan: boolean) => {
    void markWelcomeSeen();
    if (scan) router.replace('/scan');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const go = (i: number) => pager.current?.scrollTo({ x: i * width, animated: true });
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / width));

  return (
    <View style={[styles.flex, { backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.top}>
        {!last && (
          <Pressable onPress={() => finish(false)} hitSlop={12} accessibilityRole="button">
            <Text style={[tx.callout, { color: c.muted, fontWeight: '700' }]}>{t('welcome.skip')}</Text>
          </Pressable>
        )}
      </View>
      <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll} style={styles.flex}>
        {slides.map((s) => (
          <ScrollView key={s.title} style={{ width }} contentContainerStyle={styles.slide}>
            <View style={[styles.badge, { backgroundColor: c.card, borderColor: c.border }]}>
              <Ionicons name={s.icon} size={52} color={c.brass} />
            </View>
            <Text style={[tx.largeTitle, { color: c.text, textAlign: 'center' }]}>{s.title}</Text>
            <Text style={[tx.body, { color: c.muted, textAlign: 'center', fontSize: 17, lineHeight: 24 }]}>{s.body}</Text>
            {s.tips && (
              <View style={[styles.tips, { backgroundColor: c.card, borderColor: c.border }]}>
                {s.tips.map((tip) => (
                  <View key={tip} style={styles.tip}>
                    <Ionicons name="checkmark-circle" size={20} color={c.brass} />
                    <Text style={[tx.body, { color: c.text, flex: 1 }]}>{tip}</Text>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        ))}
      </ScrollView>
      <View style={styles.dots}>
        {slides.map((s, i) => (
          <View key={s.title} style={[styles.dot, { backgroundColor: i === page ? c.brass : c.border, width: i === page ? 22 : 8 }]} />
        ))}
      </View>
      <View style={styles.actions}>
        {last ? (
          <>
            <Pressable onPress={() => finish(true)} accessibilityRole="button" style={({ pressed }) => [styles.btn, { backgroundColor: c.brass, opacity: pressed ? 0.8 : 1 }]}>
              <Ionicons name="scan" size={20} color={c.onBrass} />
              <Text style={[tx.headline, { color: c.onBrass }]}>{t('welcome.scanFirst')}</Text>
            </Pressable>
            <Pressable onPress={() => finish(false)} accessibilityRole="button" hitSlop={8} style={styles.later}>
              <Text style={[tx.callout, { color: c.muted, fontWeight: '700' }]}>{t('welcome.later')}</Text>
            </Pressable>
          </>
        ) : (
          <Pressable onPress={() => go(page + 1)} accessibilityRole="button" style={({ pressed }) => [styles.btn, { backgroundColor: c.brass, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={[tx.headline, { color: c.onBrass }]}>{t('welcome.next')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { height: 44, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: space.xl },
  slide: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: space.lg, paddingHorizontal: space.xl, paddingVertical: space.lg },
  badge: { width: 112, height: 112, borderRadius: radius.xl * 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  tips: { alignSelf: 'stretch', borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  tip: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: space.lg },
  dot: { height: 8, borderRadius: 4 },
  actions: { paddingHorizontal: space.xl, gap: space.sm },
  btn: { height: 54, borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  later: { alignSelf: 'center', paddingVertical: space.sm },
});
