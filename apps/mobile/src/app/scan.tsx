import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardImage, lowRes } from '../components/CardImage';
import { useT } from '../i18n';
import { useImageMatch, useScanMatch, useScanWarmUp } from '../lib/api';
import { formatMoney } from '../lib/format';
import { addScanLog, isScanTestMode, type ScanVerdict } from '../lib/scanlog';
import { canMatchImage, canReadPictures, canScan, cameraModule, cardPhoto, ocrModule, pickAndReadPicture } from '../lib/scanner';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { ScanCandidate, ScanMatch } from '../lib/types';

/** Scan a card with the camera (on-device OCR → catalog match), or type what is printed on it. */
export default function ScanScreen() {
  const router = useRouter();
  const t = useT();
  const [manual, setManual] = useState(!canScan);
  const open = (c: ScanCandidate) => router.replace({ pathname: '/card/[id]', params: { id: c.id, scanned: '1' } });
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {manual
        ? <ManualEntry onOpen={open} onCamera={canScan ? () => setManual(false) : undefined} onClose={() => router.back()} />
        : <CameraScanner onOpen={open} onType={() => setManual(true)} onClose={() => router.back()} />}
      {/* keep the screen title for accessibility */}
      <Text style={styles.srOnly}>{t('scan.title')}</Text>
    </>
  );
}

// ───────────────────────── camera ─────────────────────────

function CameraScanner({ onOpen, onType, onClose }: { onOpen: (c: ScanCandidate) => void; onType: () => void; onClose: () => void }) {
  const router = useRouter();
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { CameraView, useCameraPermissions } = cameraModule!;
  const [permission, requestPermission] = useCameraPermissions();
  const ref = useRef<InstanceType<typeof CameraView>>(null);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [status, setStatus] = useState<'looking' | 'reading' | 'unsure' | 'nothing'>('looking');
  const [candidates, setCandidates] = useState<ScanCandidate[]>([]);
  // what the OCR made of the card, shown when unsure, so a misread name or number is visible
  const [read, setRead] = useState('');
  const rawMatch = useScanMatch();
  const imageMatch = useImageMatch();
  const warmUp = useScanWarmUp();
  // the server unloads the image model when idle; ask it to load now, while the user aims or picks a photo
  useEffect(() => { if (canMatchImage) warmUp(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // scanner test mode: never open by itself, ask how the scan did and log it
  const [testMode, setTestMode] = useState(false);
  useEffect(() => { isScanTestMode().then(setTestMode).catch(() => {}); }, []);
  const [pending, setPending] = useState<null | { source: 'camera' | 'gallery'; m: ScanMatch; read: string }>(null);
  const [logged, setLogged] = useState(0);
  const judge = async (verdict: ScanVerdict) => {
    if (!pending) return;
    await addScanLog({
      at: new Date().toISOString(), source: pending.source, read: pending.read, confident: pending.m.confident,
      similarity: pending.m.similarity ?? null, via: pending.m.via, ms: pending.m.ms, verdict,
      candidates: pending.m.candidates.slice(0, 3).map((x) => `${x.name} | ${x.set.name} ${x.number}`),
    }).catch(() => {});
    setLogged((n) => n + 1);
    setPending(null); setCandidates([]); setStatus('looking');
  };
  const win = useWindowDimensions();
  // the scan frame: 72% of the screen width, card-shaped, centred (styles.frame)
  const frame = { w: win.width * 0.72, h: (win.width * 0.72 * 88) / 63, viewW: win.width, viewH: win.height };
  // by the look of the card when this build can send the photo, else by the text read off it
  const match = async (lines: string[], image?: string | null, framed = true) => {
    const m = image ? await imageMatch(image, lines, framed) : await rawMatch(lines);
    const p = m.parsed;
    const r = [p?.names?.[0], p?.number ? `${p.number}${p.setTotal ? `/${p.setTotal}` : ''}` : ''].filter(Boolean).join(' · ');
    setRead(r);
    return { ...m, read: r };
  };
  const done = useRef(false);

  // a photo already in the gallery: same matching, once
  const fromGallery = async () => {
    try {
      const pic = await pickAndReadPicture();
      if (!pic) return;
      setStatus('reading');
      const image = canMatchImage ? await cardPhoto(pic.uri) : null;
      if (!image && !pic.lines.length) { setStatus('nothing'); return; }
      const m = await match(pic.lines, image, false);
      if (testMode) { setPending({ source: 'gallery', m, read: m.read }); setCandidates(m.candidates); setStatus(m.candidates.length ? 'unsure' : 'nothing'); return; }
      if (m.confident && m.candidates[0]) { done.current = true; return onOpen(m.candidates[0]); }
      setCandidates(m.candidates);
      setStatus(m.candidates.length ? 'unsure' : 'nothing');
    } catch {
      setStatus('nothing');
    }
  };

  // one photo per tap (a loop that kept shooting every few seconds was distracting): photo → OCR → match
  const busy = useRef(false);
  const shoot = async () => {
    if (!ready || busy.current || done.current) return;
    busy.current = true;
    setStatus('reading');
    try {
      const pic = await ref.current?.takePictureAsync({ quality: 0.7, shutterSound: false, skipProcessing: true });
      if (!pic) { setStatus('looking'); return; }
      const [lines, image] = await Promise.all([
        ocrModule!.extractTextFromImage(pic.uri).catch(() => [] as string[]),
        canMatchImage ? cardPhoto(pic.uri, frame) : Promise.resolve(null),
      ]);
      if (!image && lines.join('').replace(/\s/g, '').length < 4) { setStatus('nothing'); return; }
      const m = await match(lines, image);
      if (testMode) { setPending({ source: 'camera', m, read: m.read }); setCandidates(m.candidates); setStatus(m.candidates.length ? 'unsure' : 'nothing'); return; }
      if (m.confident && m.candidates[0]) { done.current = true; onOpen(m.candidates[0]); return; }
      if (m.candidates.length) { setCandidates(m.candidates); setStatus('unsure'); } else setStatus('nothing');
    } catch {
      setStatus('nothing');
    } finally {
      busy.current = false;
    }
  };

  if (!permission) return <View style={[styles.flex, { backgroundColor: '#000' }]} />;
  if (!permission.granted) {
    return (
      <View style={[styles.flex, styles.center, { backgroundColor: c.bg, padding: space.xl, gap: space.lg }]}>
        <CloseButton onPress={onClose} top={insets.top} />
        <Ionicons name="camera-outline" size={44} color={c.accent} />
        <Text style={[tx.title, { color: c.text, textAlign: 'center' }]}>{t('scan.allowTitle')}</Text>
        <Text style={[tx.body, { color: c.muted, textAlign: 'center' }]}>{t('scan.allowBody')}</Text>
        <Pressable
          onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
          style={({ pressed }) => [styles.primary, { backgroundColor: c.brass, opacity: pressed ? 0.8 : 1 }]}
        >
          <Text style={[styles.primaryText, { color: c.onBrass }]}>{t(permission.canAskAgain ? 'scan.allow' : 'scan.openSettings')}</Text>
        </Pressable>
        <Pressable onPress={onType} hitSlop={8}><Text style={[tx.callout, { color: c.accent, fontWeight: '700' }]}>{t('scan.typeInstead')}</Text></Pressable>
      </View>
    );
  }

  const statusText = { looking: `${t('scan.tapToScan')}\n${t('scan.glare')}`, reading: t('scan.reading'), unsure: t('scan.unsure'), nothing: t('scan.nothing') }[status];
  return (
    <View style={[styles.flex, { backgroundColor: '#000' }]}>
      <CameraView ref={ref} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} autofocus="on" onCameraReady={() => setReady(true)} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
        <View style={[styles.frame, { borderColor: c.brass }]} />
      </View>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <RoundButton icon="close" onPress={onClose} label="Close" />
        <RoundButton icon={torch ? 'flashlight' : 'flashlight-outline'} onPress={() => setTorch((v) => !v)} label={t('scan.torch')} active={torch} />
      </View>
      <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg, backgroundColor: 'rgba(14,18,21,0.88)' }]}>
        <View style={styles.statusRow}>
          {status === 'reading' && <ActivityIndicator color={c.brass} size="small" />}
          <Text style={[tx.callout, { color: '#EEF1F3', fontWeight: '600', flex: 1 }]}>{statusText}</Text>
        </View>
        {(status === 'unsure' || status === 'nothing') && (
          <Text style={[tx.caption, { color: '#C9D1D6', marginTop: -space.sm }]}>{t('scan.tips')}</Text>
        )}
        {(status === 'unsure' || status === 'nothing') && !!read && (
          <View style={[styles.statusRow, { marginTop: -space.sm }]}>
            <Ionicons name="eye-outline" size={14} color="#9AA4AB" />
            <Text numberOfLines={1} style={[tx.caption, { color: "#9AA4AB", flex: 1 }]}>„{read}”</Text>
          </View>
        )}
        <Pressable onPress={shoot} disabled={!ready || status === 'reading' || !!pending} accessibilityRole="button" accessibilityLabel={t('scan.shutter')}
          style={({ pressed }) => [styles.shutter, { borderColor: c.brass, opacity: !ready || status === 'reading' ? 0.5 : pressed ? 0.7 : 1 }]}>
          <View style={[styles.shutterInner, { backgroundColor: c.brass }]}>
            {status === 'reading' ? <ActivityIndicator color={c.onBrass} /> : <Ionicons name="scan" size={26} color={c.onBrass} />}
          </View>
        </Pressable>
        {testMode && (
          <View style={{ gap: space.xs }}>
            <Text style={[tx.caption, { color: '#F2C14E', fontWeight: '700' }]}>
              TESZTMÓD · {logged} rögzítve{pending ? ` · ${pending.m.confident ? 'magától megnyitotta volna' : 'bizonytalan'}${pending.m.similarity != null ? ` · ${pending.m.similarity.toFixed(2)}` : ''}` : ''}
            </Text>
            {pending && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                {([['first', '1. jó'], ['second', '2. jó'], ['third', '3. jó'], ['none', 'Nincs köztük']] as [ScanVerdict, string][])
                  .filter(([v]) => v === 'none' || ({ first: 0, second: 1, third: 2 } as Record<string, number>)[v]! < pending.m.candidates.length)
                  .map(([v, label]) => (
                    <Pressable key={v} onPress={() => judge(v)} style={({ pressed }) => [styles.testBtn, { backgroundColor: v === 'none' ? '#5A2A2A' : '#2A4A35', opacity: pressed ? 0.7 : 1 }]}>
                      <Text style={{ color: '#fff', fontWeight: '700' }}>{label}</Text>
                    </Pressable>
                  ))}
              </View>
            )}
          </View>
        )}
        {candidates.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {candidates.map((x, i) => <CandidateChip key={x.id} c={x} rank={testMode ? i + 1 : undefined} onPress={() => { if (testMode) return; done.current = true; onOpen(x); }} />)}
          </ScrollView>
        )}
        <View style={styles.links}>
          {canReadPictures && (
            <Pressable onPress={fromGallery} hitSlop={8} style={styles.inline}>
              <Ionicons name="image-outline" size={18} color={c.brass} />
              <Text style={[tx.callout, { color: c.brass, fontWeight: '700' }]}>{t('scan.fromGallery')}</Text>
            </Pressable>
          )}
          {canReadPictures && (
            <Pressable onPress={() => router.push('/scan-batch')} hitSlop={8} style={styles.inline}>
              <Ionicons name="images-outline" size={18} color={c.brass} />
              <Text style={[tx.callout, { color: c.brass, fontWeight: '700' }]}>{t('scan.fromGalleryMany')}</Text>
            </Pressable>
          )}
          <Pressable onPress={onType} hitSlop={8}>
            <Text style={[tx.callout, { color: c.brass, fontWeight: '700' }]}>{t('scan.typeInstead')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function CandidateChip({ c: x, rank, onPress }: { c: ScanCandidate; rank?: number; onPress: () => void }) {
  const number = x.set.officialCount ? `${x.number}/${x.set.officialCount}` : x.number;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.candidate, { opacity: pressed ? 0.75 : 1 }]}>
      <CardImage sources={[lowRes(x.imageUrl)]} style={styles.candidateImg} />
      <View style={{ flexShrink: 1, maxWidth: 150 }}>
        <Text style={{ color: '#EEF1F3', fontWeight: '800' }} numberOfLines={1}>{rank ? `${rank}. ` : ''}{x.name}</Text>
        <Text style={{ color: '#95A1AC', fontSize: 12 }} numberOfLines={1}>{x.set.name}</Text>
        <Text style={{ color: '#95A1AC', fontSize: 12 }}>#{number}</Text>
      </View>
    </Pressable>
  );
}

// ───────────────────────── typing ─────────────────────────

function ManualEntry({ onOpen, onCamera, onClose }: { onOpen: (c: ScanCandidate) => void; onCamera?: () => void; onClose: () => void }) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const match = useScanMatch();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanMatch | null>(null);
  const [failed, setFailed] = useState(false);

  const find = async (lines?: string[]) => {
    if (!lines && text.trim().length < 2) return;
    setBusy(true); setFailed(false);
    try {
      const m = await match(lines ?? [text.trim()], 8);
      if (m.confident && m.candidates[0]) return onOpen(m.candidates[0]);
      setResult(m);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: c.bg }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + 64, gap: space.lg }} keyboardShouldPersistTaps="handled">
        <Text style={[tx.title, { color: c.text }]}>{t('scan.typeTitle')}</Text>
        {!canScan && (
          <View style={[styles.note, { backgroundColor: c.warnBg }]}>
            <Ionicons name="information-circle" size={18} color={c.warnText} />
            <Text style={[tx.callout, { color: c.warnText, flex: 1 }]}>{t(Platform.OS === 'web' ? 'scan.webOnly' : 'scan.needUpdate')}</Text>
          </View>
        )}
        <View style={[styles.inputRow, { backgroundColor: c.card, borderColor: c.outline }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => find()}
            placeholder={t('scan.typePlaceholder')}
            placeholderTextColor={c.faint}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            style={[styles.input, { color: c.text }]}
          />
          <Pressable onPress={() => find()} disabled={busy} style={({ pressed }) => [styles.findBtn, { backgroundColor: c.brass, opacity: pressed || busy ? 0.75 : 1 }]}>
            {busy ? <ActivityIndicator color={c.onBrass} /> : <Text style={{ color: c.onBrass, fontWeight: '800' }}>{t('scan.find')}</Text>}
          </Pressable>
        </View>
        {failed && <Text style={[tx.callout, { color: c.bad }]}>{t('card.loadFailed')}</Text>}
        {result && result.candidates.length === 0 && <Text style={[tx.callout, { color: c.muted }]}>{t('scan.noMatch')}</Text>}
        {result && result.candidates.length > 0 && (
          <View style={{ gap: space.sm }}>
            <Text style={[tx.callout, { color: c.muted, fontWeight: '700' }]}>{t('scan.unsure')}</Text>
            {result.candidates.map((x) => (
              <Pressable key={x.id} onPress={() => onOpen(x)} style={({ pressed }) => [styles.resultRow, { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.8 : 1 }]}>
                <CardImage sources={[lowRes(x.imageUrl)]} style={styles.resultImg} />
                <View style={{ flex: 1 }}>
                  <Text style={[tx.headline, { color: c.text }]} numberOfLines={1}>{x.name}</Text>
                  <Text style={[tx.caption, { color: c.muted }]} numberOfLines={1}>
                    {x.set.name} · #{x.set.officialCount ? `${x.number}/${x.set.officialCount}` : x.number}
                  </Text>
                </View>
                {x.priceHint && <Text style={[tx.callout, { color: c.text, fontWeight: '700' }]}>{formatMoney(x.priceHint.value, x.priceHint.currency)}</Text>}
              </Pressable>
            ))}
          </View>
        )}
        {canReadPictures && (
          <Pressable hitSlop={8} style={styles.inline} disabled={busy}
            onPress={async () => { const pic = await pickAndReadPicture().catch(() => null); if (pic) find(pic.lines); }}>
            <Ionicons name="image-outline" size={18} color={c.accent} />
            <Text style={[tx.callout, { color: c.accent, fontWeight: '700' }]}>{t('scan.fromGallery')}</Text>
          </Pressable>
        )}
        {onCamera && (
          <Pressable onPress={onCamera} hitSlop={8} style={styles.inline}>
            <Ionicons name="camera-outline" size={18} color={c.accent} />
            <Text style={[tx.callout, { color: c.accent, fontWeight: '700' }]}>{t('scan.useCamera')}</Text>
          </Pressable>
        )}
      </ScrollView>
      <CloseButton onPress={onClose} top={insets.top} />
    </KeyboardAvoidingView>
  );
}

// ───────────────────────── bits ─────────────────────────

function RoundButton({ icon, onPress, label, active }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string; active?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={8}
      style={[styles.round, { backgroundColor: active ? c.brass : 'rgba(14,18,21,0.6)' }]}>
      <Ionicons name={icon} size={22} color={active ? c.onBrass : '#fff'} />
    </Pressable>
  );
}

function CloseButton({ onPress, top }: { onPress: () => void; top: number }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityLabel="Close" hitSlop={8} style={[styles.round, styles.closeAbs, { top: top + space.sm, backgroundColor: c.fill }]}>
      <Ionicons name="close" size={22} color={c.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  testBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 8 },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  frame: { width: '72%', aspectRatio: 63 / 88, borderWidth: 3, borderRadius: 16 },
  topBar: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.lg },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  closeAbs: { position: 'absolute', left: space.lg },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: space.lg, paddingHorizontal: space.lg, gap: space.md, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  candidate: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.sm, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.08)' },
  candidateImg: { width: 40, height: 56, borderRadius: 4 },
  primary: { height: 52, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, alignSelf: 'stretch' },
  primaryText: { fontSize: 17, fontWeight: '800' },
  note: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.md, alignItems: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.lg, paddingLeft: space.md, gap: space.sm, height: 54, overflow: 'hidden' },
  input: { flex: 1, minWidth: 0, fontSize: 17 },
  findBtn: { height: 54, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, borderWidth: 1 },
  resultImg: { width: 44, height: 61, borderRadius: 4 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center' },
  shutter: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, borderWidth: 3, padding: 4 },
  shutterInner: { flex: 1, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: space.xl, rowGap: space.sm },
});
