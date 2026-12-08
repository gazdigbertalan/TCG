import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../i18n';
import type { SearchSet } from '../lib/api';
import { radius, space, type as tx, useColors } from '../lib/theme';

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Which set's cards to show: a dropdown button that opens a searchable list of the search's sets. */
export function SetPicker({ sets, value, onChange }: { sets: SearchSet[]; value: string | null; onChange: (id: string | null) => void }) {
  const c = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = sets.find((s) => s.id === value);
  const shown = useMemo(() => {
    const f = fold(q.trim());
    return f ? sets.filter((s) => fold(`${s.name} ${s.series ?? ''}`).includes(f)) : sets;
  }, [sets, q]);
  const pick = (id: string | null) => { onChange(id); setOpen(false); setQ(''); };

  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button"
        style={({ pressed }) => [styles.button, { backgroundColor: value ? c.primary : c.card, borderColor: value ? c.primary : c.outline, opacity: pressed ? 0.7 : 1 }]}>
        <Ionicons name="albums-outline" size={16} color={value ? c.onPrimary : c.muted} />
        <Text style={[styles.buttonText, { color: value ? c.onPrimary : c.text }]} numberOfLines={1}>{current ? current.name : t('search.allSets')}</Text>
        <Ionicons name="chevron-down" size={16} color={value ? c.onPrimary : c.muted} />
      </Pressable>
      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: c.bg, paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.head}>
            <Text style={[tx.headline, { color: c.text, flex: 1 }]}>{t('search.pickSet')}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10}><Ionicons name="close" size={24} color={c.muted} /></Pressable>
          </View>
          <View style={[styles.search, { backgroundColor: c.card, borderColor: c.outline }]}>
            <Ionicons name="search" size={16} color={c.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={t('search.findSet')} placeholderTextColor={c.faint}
              autoCorrect={false} style={[styles.input, { color: c.text }]} />
          </View>
          <FlatList
            data={shown}
            keyExtractor={(s) => s.id}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={q.trim() ? undefined : <Row label={t('search.allSets')} active={value == null} onPress={() => pick(null)} />}
            renderItem={({ item }) => (
              <Row label={item.name} hint={[item.series, item.releaseDate?.slice(0, 4)].filter(Boolean).join(' · ')}
                count={item.count} active={item.id === value} onPress={() => pick(item.id)} />
            )}
          />
        </View>
      </Modal>
    </>
  );
}

function Row({ label, hint, count, active, onPress }: { label: string; hint?: string; count?: number; active: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, { borderBottomColor: c.border, opacity: pressed ? 0.6 : 1 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[tx.callout, { color: c.text, fontWeight: active ? '800' : '500' }]}>{label}</Text>
        {!!hint && <Text style={[tx.caption, { color: c.muted }]}>{hint}</Text>}
      </View>
      {count != null && count > 1 && <Text style={[tx.caption, { color: c.muted }]}>{count}</Text>}
      {active && <Ionicons name="checkmark" size={18} color={c.accent} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%', paddingHorizontal: 14, height: 36, borderRadius: radius.pill, borderWidth: 1 },
  buttonText: { fontWeight: '600', fontSize: 14, flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { maxHeight: '80%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, height: 44 },
  input: { flex: 1, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
