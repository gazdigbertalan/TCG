import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { getFormatLocale, useT } from '../i18n';
import { useCardHistory } from '../lib/api';
import { formatMoney } from '../lib/format';
import { radius, space, type as tx, useColors } from '../lib/theme';
import type { HistoryPoint } from '../lib/types';
import { Chips } from './Chips';
import { Skeleton } from './ui/Skeleton';

const RANGES = [7, 30, 90, 365] as const;
type Range = (typeof RANGES)[number];
const CHART_H = 150;
const DAY = 86_400_000;

const dayMs = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
const shortDate = (d: string) => {
  try {
    return new Intl.DateTimeFormat(getFormatLocale(), { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  } catch {
    return d.slice(5);
  }
};

/** Price history of a card: market line and lowest ask, 7 days to 1 year, tap and drag to read a day. */
export function PriceHistory({ cardId, inset }: { cardId: string; inset: number }) {
  const c = useColors();
  const t = useT();
  const [days, setDays] = useState<Range>(30);
  const [grade, setGrade] = useState('raw');
  const q = useCardHistory(cardId, grade, days);
  const h = q.data;
  const [width, setWidth] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);

  const points = h?.points ?? [];
  const end = points.length ? dayMs(points.at(-1)!.date) : Date.now();
  const start = end - (days - 1) * DAY;
  const values = points.flatMap((p) => [p.market, p.lowestAsk]).filter((v): v is number => v != null);
  const lo = values.length ? Math.min(...values) : 0;
  const hi = values.length ? Math.max(...values) : 1;
  const pad = (hi - lo) * 0.12 || hi * 0.05 || 1;
  const yMin = lo - pad;
  const yMax = hi + pad;
  const x = (d: string) => (days <= 1 ? 0 : ((dayMs(d) - start) / ((days - 1) * DAY)) * width);
  const y = (v: number) => CHART_H - ((v - yMin) / (yMax - yMin)) * CHART_H;

  // headline: the market line if there is one, else the lowest ask; change from the first to the last value in range
  const key: keyof HistoryPoint = points.some((p) => p.market != null) ? 'market' : 'lowestAsk';
  const series = points.filter((p) => p[key] != null);
  const first = series[0]?.[key] as number | undefined;
  const last = series.at(-1)?.[key] as number | undefined;
  const changePct = first && last && series.length > 1 ? ((last - first) / first) * 100 : null;
  const shown = cursor != null ? points[cursor] : null;
  const money = (v: number | null | undefined) => (v != null && h ? formatMoney(v, h.currency) : '—');

  const onTouch = (e: GestureResponderEvent) => {
    if (!width || !points.length) return;
    const px = e.nativeEvent.locationX;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best]!.date) - px)) best = i; });
    setCursor(best);
  };

  const rangeLabel = (r: Range) => t(`history.range${r}`);
  const gradeLabel = (g: string) => (g === 'raw' ? t('common.raw') : g.replace(':', ' '));

  return (
    <View style={[styles.box, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.label, { color: c.muted }]}>
            {shown ? shortDate(shown.date) : `${t('history.title')} · ${t(key === 'market' ? 'history.market' : 'history.lowestAsk')}`}
          </Text>
          <View style={styles.valueRow}>
            <Text style={[styles.value, { color: c.text, flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{money(shown ? shown[key] : last)}</Text>
            {!shown && changePct != null && (
              <Text style={[styles.change, { color: changePct >= 0 ? c.good : c.bad }]}>
                {`${changePct >= 0 ? '+' : '−'}${Math.abs(changePct).toFixed(1)}%`}
              </Text>
            )}
          </View>
          {shown && key === 'market' && (
            <Text style={[tx.caption, { color: c.muted }]}>{`${t('history.lowestAsk')}: ${money(shown.lowestAsk)}`}</Text>
          )}
        </View>
      </View>

      <View
        style={{ height: CHART_H + 18 }}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => points.length > 1}
        onMoveShouldSetResponder={() => points.length > 1}
        onResponderTerminationRequest={() => false}
        onResponderGrant={onTouch}
        onResponderMove={onTouch}
        onResponderRelease={() => setCursor(null)}
        onResponderTerminate={() => setCursor(null)}
      >
        {q.isLoading && <Skeleton height={CHART_H} />}
        {/* one day is a dot, not a chart: say the history is building instead */}
        {!q.isLoading && points.length < 2 && (
          <View style={[styles.empty, { height: CHART_H }]}>
            <Text style={[tx.callout, { color: c.muted, textAlign: 'center' }]}>{t(points.length && !h?.demo ? 'history.building' : 'history.noData')}</Text>
          </View>
        )}
        {width > 0 && points.length > 1 && (
          <View pointerEvents="none" style={{ height: CHART_H }}>
            {[0.25, 0.5, 0.75].map((f) => (
              <View key={f} style={[styles.grid, { top: CHART_H * f, backgroundColor: c.border }]} />
            ))}
            <Line points={points} pick={(p) => p.lowestAsk} x={x} y={y} color={c.muted} thin />
            <Line points={points} pick={(p) => p.market} x={x} y={y} color={c.accent} />
            {shown && (
              <>
                <View style={[styles.cursor, { left: x(shown.date), backgroundColor: c.outline }]} />
                {shown.market != null && <Dot cx={x(shown.date)} cy={y(shown.market)} color={c.accent} ring={c.card} />}
                {shown.lowestAsk != null && <Dot cx={x(shown.date)} cy={y(shown.lowestAsk)} color={c.muted} ring={c.card} />}
              </>
            )}
            <Text style={[styles.axis, { top: 0, color: c.faint }]}>{money(hi)}</Text>
            <Text style={[styles.axis, { bottom: 0, color: c.faint }]}>{money(lo)}</Text>
          </View>
        )}
        {width > 0 && points.length > 1 && (
          <View style={styles.dates} pointerEvents="none">
            <Text style={[tx.caption, { color: c.faint }]}>{shortDate(new Date(start).toISOString().slice(0, 10))}</Text>
            <Text style={[tx.caption, { color: c.faint }]}>{shortDate(new Date(end).toISOString().slice(0, 10))}</Text>
          </View>
        )}
      </View>

      <View style={[styles.ranges, { backgroundColor: c.fill }]}>
        {RANGES.map((r) => (
          <Pressable key={r} onPress={() => { setDays(r); setCursor(null); }} hitSlop={4}
            accessibilityRole="button" accessibilityState={{ selected: r === days }}
            style={[styles.range, r === days && { backgroundColor: c.primary }]}>
            <Text style={[styles.rangeText, { color: r === days ? c.onPrimary : c.muted }]}>{rangeLabel(r)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.legend}>
        <Legend color={c.accent} label={t('history.market')} />
        <Legend color={c.muted} label={t('history.lowestAsk')} />
      </View>

      {h && h.grades.length > 1 && (
        <Chips<string> inset={inset} value={grade} onChange={(g) => { setGrade(g); setCursor(null); }}
          options={h.grades.map((g) => ({ label: gradeLabel(g), value: g }))} />
      )}

      {h?.averages && (h.averages.avg7 != null || h.averages.avg30 != null) && (
        <Text style={[tx.caption, { color: c.muted }]}>
          {`Cardmarket · ${t('history.avg7')} ${money(h.averages.avg7)} · ${t('history.avg30')} ${money(h.averages.avg30)}`}
        </Text>
      )}
      {h?.demo && <Text style={[tx.caption, { color: c.warnText }]}>{t('history.demo')}</Text>}
      {h && !h.demo && points.length === 2 && (
        <Text style={[tx.caption, { color: c.muted }]}>{t('history.building')}</Text>
      )}
    </View>
  );
}

/** A polyline from thin rotated views (no SVG module needed). Days without a value are skipped. */
function Line({ points, pick, x, y, color, thin }: {
  points: HistoryPoint[]; pick: (p: HistoryPoint) => number | null; x: (d: string) => number; y: (v: number) => number; color: string; thin?: boolean;
}) {
  const pts = points.flatMap((p) => { const v = pick(p); return v == null ? [] : [{ cx: x(p.date), cy: y(v) }]; });
  const w = thin ? 1.5 : 2.5;
  if (pts.length === 1) return <Dot cx={pts[0]!.cx} cy={pts[0]!.cy} color={color} />;
  return (
    <>
      {pts.slice(1).map((b, i) => {
        const a = pts[i]!;
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const len = Math.sqrt(dx * dx + dy * dy);
        return (
          <View key={i} style={{
            position: 'absolute', left: (a.cx + b.cx) / 2 - (len + w) / 2, top: (a.cy + b.cy) / 2 - w / 2,
            width: len + w, height: w, borderRadius: w, backgroundColor: color,
            transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
          }} />
        );
      })}
    </>
  );
}

function Dot({ cx, cy, color, ring }: { cx: number; cy: number; color: string; ring?: string }) {
  const s = 9;
  return <View style={{ position: 'absolute', left: cx - s / 2, top: cy - s / 2, width: s, height: s, borderRadius: s, backgroundColor: color, borderWidth: ring ? 2 : 0, borderColor: ring }} />;
}

function Legend({ color, label }: { color: string; label: string }) {
  const c = useColors();
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Text style={[tx.caption, { color: c.muted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  value: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  change: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  ranges: { flexDirection: 'row', borderRadius: radius.pill, padding: 3 },
  range: { flex: 1, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  rangeText: { fontSize: 12, fontWeight: '700' },
  grid: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  cursor: { position: 'absolute', top: 0, bottom: 0, width: 1 },
  axis: { position: 'absolute', right: 0, fontSize: 10, fontVariant: ['tabular-nums'] },
  dates: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.lg },
  legend: { flexDirection: 'row', gap: space.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 12, height: 3, borderRadius: 2 },
});
