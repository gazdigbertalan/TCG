/**
 * Finds the card in a photo (on a stand, in a hand, in a slab, in a screenshot) and straightens it.
 *
 * Pure JS: edges (Sobel) → near-horizontal and near-vertical straight lines (a small Hough transform) →
 * every top/bottom/left/right combination is a candidate quadrilateral → the best one is card-shaped (63:88),
 * has edge pixels along all four sides and is large. That quad is perspective-warped to an upright card.
 */

export type Pt = { x: number; y: number };
export type Quad = [Pt, Pt, Pt, Pt]; // top-left, top-right, bottom-right, bottom-left

export interface Gray { w: number; h: number; data: Uint8Array | Uint8ClampedArray }
export interface Detection { quad: Quad; score: number; support: number; aspect: number; area: number; inferred?: boolean }

const CARD_ASPECT = 63 / 88;
const MAX_ANGLE = 22; // degrees a side may lean from horizontal / vertical
const PEAKS = 22;

interface Edges { w: number; h: number; mag: Float32Array; gx: Float32Array; gy: Float32Array; t: number }

export function sobel(g: Gray): Edges {
  const { w, h, data } = g;
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h), mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const a = data[i - w - 1]!, b = data[i - w]!, c = data[i - w + 1]!, d = data[i - 1]!, f = data[i + 1]!;
    const p = data[i + w - 1]!, q = data[i + w]!, r = data[i + w + 1]!;
    const sx = c + 2 * f + r - a - 2 * d - p, sy = p + 2 * q + r - a - 2 * b - c;
    gx[i] = sx; gy[i] = sy; mag[i] = Math.hypot(sx, sy);
  }
  // edge threshold: the strongest ~12% of pixels, but never below a faint-edge floor
  const hist = new Uint32Array(256);
  for (let i = 0; i < mag.length; i++) hist[Math.min(255, mag[i]! >> 2)]!++;
  let acc = 0, k = 255;
  for (; k > 0; k--) { acc += hist[k]!; if (acc >= mag.length * 0.12) break; }
  return { w, h, gx, gy, mag, t: Math.max(40, k * 4) };
}

interface Line { dir: 'h' | 'v'; ang: number; rho: number; votes: number }

/**
 * Hough transform restricted to near-horizontal lines (y = rho + x·tan a) and near-vertical lines (x = rho + y·tan a).
 * Each edge pixel votes only at the angles its gradient direction allows.
 */
export function houghLines(e: Edges, maxPeaks = PEAKS): Line[] {
  const { w, h, gx, gy, mag, t } = e;
  const nA = 2 * MAX_ANGLE + 1;
  const tans = Array.from({ length: nA }, (_, i) => Math.tan(((i - MAX_ANGLE) * Math.PI) / 180));
  const off = Math.ceil(Math.max(w, h) * Math.tan((MAX_ANGLE * Math.PI) / 180)) + 2;
  const nRh = h + 2 * off, nRv = w + 2 * off;
  const accH = new Float32Array(nA * nRh), accV = new Float32Array(nA * nRv);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const m = mag[i]!;
    if (m < t) continue;
    const wt = Math.min(m, 4 * t) / t;
    const ax = Math.abs(gx[i]!), ay = Math.abs(gy[i]!);
    if (ay > ax) {
      // horizontal-ish edge: slope dy/dx = -gx/gy
      const a = (Math.atan(-gx[i]! / gy[i]!) * 180) / Math.PI;
      const a0 = Math.max(-MAX_ANGLE, Math.round(a) - 6), a1 = Math.min(MAX_ANGLE, Math.round(a) + 6);
      for (let ai = a0; ai <= a1; ai++) {
        const k = ai + MAX_ANGLE;
        const rho = Math.round(y - x * tans[k]!) + off;
        if (rho >= 0 && rho < nRh) accH[k * nRh + rho]! += wt;
      }
    } else {
      const a = (Math.atan(-gy[i]! / gx[i]!) * 180) / Math.PI;
      const a0 = Math.max(-MAX_ANGLE, Math.round(a) - 6), a1 = Math.min(MAX_ANGLE, Math.round(a) + 6);
      for (let ai = a0; ai <= a1; ai++) {
        const k = ai + MAX_ANGLE;
        const rho = Math.round(x - y * tans[k]!) + off;
        if (rho >= 0 && rho < nRv) accV[k * nRv + rho]! += wt;
      }
    }
  }
  const peaks = (acc: Float32Array, nR: number, dir: 'h' | 'v'): Line[] => {
    // light smoothing along rho so a slightly blurred edge is one peak
    const out: Line[] = [];
    const used = new Uint8Array(acc.length);
    const order = Array.from(acc.keys()).filter((i) => acc[i]! > 0).sort((p, q) => acc[q]! - acc[p]!);
    const span = dir === 'h' ? w : h;
    for (const i of order) {
      if (out.length >= maxPeaks || acc[i]! < span * 0.08) break;
      if (used[i]) continue;
      const k = Math.floor(i / nR), r = i % nR;
      for (let dk = -4; dk <= 4; dk++) for (let dr = -7; dr <= 7; dr++) {
        const kk = k + dk, rr = r + dr;
        if (kk >= 0 && kk < nA && rr >= 0 && rr < nR) used[kk * nR + rr] = 1;
      }
      out.push({ dir, ang: k - MAX_ANGLE, rho: r - off, votes: acc[i]! });
    }
    return out;
  };
  return [...peaks(accH, nRh, 'h'), ...peaks(accV, nRv, 'v')];
}

/** where a near-horizontal line and a near-vertical line cross */
function cross(hl: Line, vl: Line): Pt {
  const th = Math.tan((hl.ang * Math.PI) / 180), tv = Math.tan((vl.ang * Math.PI) / 180);
  // y = hr + x·th, x = vr + y·tv
  const y = (hl.rho + vl.rho * th) / (1 - th * tv);
  return { x: vl.rho + y * tv, y };
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** share of points along a→b that sit on an edge running the same way */
function sideSupport(e: Edges, a: Pt, b: Pt): number {
  const L = dist(a, b);
  const n = Math.max(12, Math.min(80, Math.round(L / 3)));
  const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L; // along the side; the normal is (-uy, ux)
  let hit = 0;
  for (let s = 0; s < n; s++) {
    const f = (s + 0.5) / n;
    const px = a.x + (b.x - a.x) * f, py = a.y + (b.y - a.y) * f;
    let found = false;
    for (let d = -2; d <= 2 && !found; d++) {
      const x = Math.round(px - uy * d), y = Math.round(py + ux * d);
      if (x < 1 || y < 1 || x >= e.w - 1 || y >= e.h - 1) continue;
      const i = y * e.w + x;
      const m = e.mag[i]!;
      if (m < e.t * 0.6) continue;
      // gradient across the side, not along it
      if (Math.abs(e.gx[i]! * -uy + e.gy[i]! * ux) / m > 0.85) found = true;
    }
    if (found) hit++;
  }
  return hit / n;
}

/** The most card-like quadrilateral in a greyscale picture, or null when nothing looks like a card. */
export function detectCard(g: Gray): Detection | null {
  return detectCards(g, 1)[0] ?? null;
}

/**
 * The k most card-like quadrilaterals that are clearly different from each other, best first
 * (in a slab both the whole window and the card inside it look card-shaped).
 */
export function detectCards(g: Gray, k = 3): Detection[] {
  const all = candidates(g);
  const diag = Math.hypot(g.w, g.h);
  const out: Detection[] = [];
  for (const d of all) {
    if (out.length >= k) break;
    if (out.some((o) => Math.max(...o.quad.map((p, i) => dist(p, d.quad[i]!))) < diag * 0.06)) continue;
    out.push(d);
  }
  return out;
}

interface CandidateOptions { peaks?: number; minArea?: number; minH?: number; minW?: number }

/** every card-shaped quadrilateral made of the picture's straight lines, most card-like first */
export function candidates(g: Gray, o: CandidateOptions = {}): Detection[] {
  const { peaks = PEAKS, minArea = 0.04, minH = 0.15, minW = 0.1 } = o;
  const e = sobel(g);
  const lines = houghLines(e, peaks);
  const H = lines.filter((l) => l.dir === 'h'), V = lines.filter((l) => l.dir === 'v');
  const imgArea = g.w * g.h;
  const slack = 0.02 * Math.max(g.w, g.h);
  const all: Detection[] = [];
  const supportCache = new Map<string, number>();
  for (let i = 0; i < H.length; i++) for (let j = 0; j < H.length; j++) {
    const top = H[i]!, bot = H[j]!;
    if (bot.rho - top.rho < g.h * minH || Math.abs(top.ang - bot.ang) > 12) continue;
    for (let m = 0; m < V.length; m++) for (let l = 0; l < V.length; l++) {
      const left = V[m]!, right = V[l]!;
      if (right.rho - left.rho < g.w * minW || Math.abs(left.ang - right.ang) > 12) continue;
      const q: Quad = [cross(top, left), cross(top, right), cross(bot, right), cross(bot, left)];
      if (q.some((p) => p.x < -slack || p.y < -slack || p.x > g.w + slack || p.y > g.h + slack)) continue;
      const wTop = dist(q[0], q[1]), wBot = dist(q[3], q[2]), hL = dist(q[0], q[3]), hR = dist(q[1], q[2]);
      const aspect = (wTop + wBot) / (hL + hR);
      const dev = Math.log(aspect / CARD_ASPECT);
      if (Math.abs(dev) > 0.25) continue;
      // perspective from a phone held over the card stays mild
      if (Math.max(wTop, wBot) / Math.min(wTop, wBot) > 1.3 || Math.max(hL, hR) / Math.min(hL, hR) > 1.3) continue;
      const area = 0.5 * Math.abs(
        (q[0].x * q[1].y - q[1].x * q[0].y) + (q[1].x * q[2].y - q[2].x * q[1].y) +
        (q[2].x * q[3].y - q[3].x * q[2].y) + (q[3].x * q[0].y - q[0].x * q[3].y)) / imgArea;
      if (area < minArea) continue;
      const sup = (key: string, a: Pt, b: Pt) => {
        let s = supportCache.get(key);
        if (s === undefined) { s = sideSupport(e, a, b); supportCache.set(key, s); }
        return s;
      };
      const s = [sup(`t${i},${m},${l}`, q[0], q[1]), sup(`r${l},${i},${j}`, q[1], q[2]), sup(`b${j},${m},${l}`, q[3], q[2]), sup(`l${m},${i},${j}`, q[0], q[3])];
      // a hand or a stand may cover part of one side: the weakest side counts, but does not veto
      const support = 0.7 * (s[0]! + s[1]! + s[2]! + s[3]!) / 4 + 0.3 * Math.min(...s);
      const score = support * support * Math.exp(-((dev / 0.12) ** 2)) * Math.pow(area, 0.35);
      if (score > 0.05) all.push({ quad: q, score, support, aspect, area });
    }
  }
  return all.sort((a, b) => b.score - a.score);
}

const bbox = (q: Quad) => ({
  l: Math.min(q[0].x, q[3].x), r: Math.max(q[1].x, q[2].x), t: Math.min(q[0].y, q[1].y), b: Math.max(q[2].y, q[3].y),
});
/** how much of the smaller box lies inside the bigger one (0 = apart, 1 = one inside the other) */
function overlap(a: Quad, b: Quad): number {
  const p = bbox(a), q = bbox(b);
  const w = Math.min(p.r, q.r) - Math.max(p.l, q.l), h = Math.min(p.b, q.b) - Math.max(p.t, q.t);
  if (w <= 0 || h <= 0) return 0;
  const area = (x: typeof p) => (x.r - x.l) * (x.b - x.t);
  return (w * h) / Math.min(area(p), area(q));
}

/**
 * Every card in a picture of several (a binder page, cards laid out on a table), best first. Two kinds of
 * card-shaped quads are not cards: a block of cards (a 2×2 or 3×3 block is 63:88 too: it holds two or more
 * smaller card quads side by side) and a card's inner frame (inside a card already taken).
 */
export function detectAllCards(g: Gray, max = 16): Detection[] {
  const pool = cardPool(g);
  if (!pool.length) return [];
  // checked lazily, best first: a block test looks at every candidate inside, which adds up on a busy picture
  let top = 0;
  const out: Detection[] = [];
  for (const d of pool.wide) {
    if (out.length >= max || (top && d.score < top * Number(process.env.MULTI_KEEP ?? 0.45))) break;
    if (out.some((o) => overlap(o.quad, d.quad) > 0.3)) continue;
    if (pool.isBlock(d)) continue;
    top ||= d.score;
    out.push(d);
  }
  return withGridGaps(out, g);
}

/** cards in one picture are about the same size (a much smaller pick is part of a card); then the grid's gaps */
export function withGridGaps(out: Detection[], g: Gray): Detection[] {
  const sizes = out.map((d) => d.area).sort((x, y) => x - y);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const kept = out.filter((d) => d.area >= median * 0.5);
  return [...kept, ...gridGaps(kept, g)];
}

/**
 * The card-shaped quads of a picture of several cards, most card-like first, blocks of cards left out: the
 * candidates to choose from when the edges alone cannot (cards laid edge to edge: the line under each card's
 * artwork makes a quad of half one card and half the next that is just as card-shaped).
 */
export function cardCandidates(g: Gray, n = 60): Detection[] {
  const pool = cardPool(g);
  if (!pool.length) return [];
  const top = pool.wide.find((d) => !pool.isBlock(d))?.score ?? 0;
  const out: Detection[] = [];
  for (const d of pool.wide) {
    if (out.length >= n || d.score < top * 0.3) break;
    if (out.some((o) => overlap(o.quad, d.quad) > 0.9 && Math.abs(o.area - d.area) < 0.1 * d.area)) continue;
    if (!pool.isBlock(d)) out.push(d);
  }
  return out;
}

export { overlap as quadOverlap };

function cardPool(g: Gray) {
  const raw = candidates(g, { peaks: Number(process.env.MULTI_PEAKS ?? 40), minArea: 0.012, minH: 0.06, minW: 0.05 });
  if (!raw.length) return { length: 0, wide: [] as Detection[], isBlock: (_: Detection) => false };
  // judged without the single-card preference for big quads (cards on a page are small), and near-copies of one
  // quad (a pocket edge a few pixels from the card edge) collapsed, so small cards are not crowded out
  const fit = (d: Detection) => d.score / Math.pow(d.area, 0.35);
  const cell = Math.max(g.w, g.h) * 0.02;
  const seen = new Set<string>();
  const all = raw.map((d) => ({ d, f: fit(d) })).sort((a, b) => b.f - a.f).flatMap(({ d, f }) => {
    const c = centre(d.quad), w = dist(d.quad[0], d.quad[1]);
    const k = `${Math.round(c.x / cell)},${Math.round(c.y / cell)},${Math.round(w / cell)}`;
    if (seen.has(k)) return [];
    seen.add(k);
    return [{ ...d, score: f }];
  });
  // blocks score high (big, straight edges all round), so the cards are judged among the non-blocks
  const wide = all.filter((d) => d.score >= all[0]!.score * 0.15).slice(0, 1500);
  const isBlock = (d: Detection) => {
    const inside = wide.filter((x) => x !== d && x.area <= d.area * 0.6 && x.area >= d.area * 0.08 && overlap(d.quad, x.quad) > 0.9);
    for (let i = 0; i < inside.length; i++) for (let j = i + 1; j < inside.length; j++) {
      if (overlap(inside[i]!.quad, inside[j]!.quad) < 0.1) return true;
    }
    return false;
  };
  return { length: wide.length, wide, isBlock };
}

const centre = (q: Quad) => ({ x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 });
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

/** group values that lie within tol of each other; the mean of each group */
function clusters(xs: number[], tol: number): number[] {
  const out: number[][] = [];
  for (const x of [...xs].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && x - last.at(-1)! <= tol) last.push(x); else out.push([x]);
  }
  return out.map((c) => c.reduce((a, b) => a + b, 0) / c.length);
}

/**
 * Cards in a binder sit in a grid: when the found cards fill most of a grid, the empty cells are probably cards
 * the edge search missed (a dark card on a dark page). Their quads are inferred from the grid (score 0, flagged
 * `inferred`); whoever uses them should check that a card really looks back (an empty pocket does not).
 */
function gridGaps(found: Detection[], g: Gray): Detection[] {
  if (found.length < 3) return [];
  const cs = found.map((d) => centre(d.quad));
  const w = mid(found.map((d) => (dist(d.quad[0], d.quad[1]) + dist(d.quad[3], d.quad[2])) / 2));
  const h = mid(found.map((d) => (dist(d.quad[0], d.quad[3]) + dist(d.quad[1], d.quad[2])) / 2));
  const rows = clusters(cs.map((c) => c.y), h * 0.4), cols = clusters(cs.map((c) => c.x), w * 0.4);
  if (rows.length * cols.length <= found.length || rows.length * cols.length > found.length * 2 || rows.length * cols.length > 20) return [];
  // the page's tilt: the median slope of the found cards' top edges
  const ang = mid(found.map((d) => Math.atan2(d.quad[1].y - d.quad[0].y, d.quad[1].x - d.quad[0].x)));
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const out: Detection[] = [];
  for (const y of rows) for (const x of cols) {
    if (cs.some((c) => Math.abs(c.x - x) < w * 0.5 && Math.abs(c.y - y) < h * 0.5)) continue;
    const q = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => {
      const dx = (u * w) / 2, dy = (v * h) / 2;
      return { x: x + dx * ca - dy * sa, y: y + dx * sa + dy * ca };
    }) as Quad;
    if (q.some((p) => p.x < 0 || p.y < 0 || p.x > g.w || p.y > g.h)) continue;
    out.push({ quad: q, score: 0, support: 0, aspect: w / h, area: (w * h) / (g.w * g.h), inferred: true });
  }
  return out;
}

/** perspective transform taking the unit square (0,0)(1,0)(1,1)(0,1) onto the quad */
function squareToQuad(q: Quad) {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x, c = p0.x;
  const d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y, f = p0.y;
  return (u: number, v: number): Pt => {
    const z = g * u + h * v + 1;
    return { x: (a * u + b * v + c) / z, y: (d * u + e * v + f) / z };
  };
}

/** Cut the quad out of an RGB picture and straighten it into an upright outW×outH card (bilinear). */
export function warpQuad(rgb: { w: number; h: number; data: Uint8Array | Uint8ClampedArray }, q: Quad, outW: number, outH: number): Uint8Array {
  const map = squareToQuad(q);
  const out = new Uint8Array(outW * outH * 3);
  const { w, h, data } = rgb;
  for (let y = 0; y < outH; y++) for (let x = 0; x < outW; x++) {
    const p = map((x + 0.5) / outW, (y + 0.5) / outH);
    const fx = Math.min(w - 1.001, Math.max(0, p.x - 0.5)), fy = Math.min(h - 1.001, Math.max(0, p.y - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    const i00 = (y0 * w + x0) * 3, i10 = i00 + 3, i01 = i00 + w * 3, i11 = i01 + 3;
    const o = (y * outW + x) * 3;
    for (let c = 0; c < 3; c++) {
      out[o + c] = Math.round(
        (data[i00 + c]! * (1 - ax) + data[i10 + c]! * ax) * (1 - ay) + (data[i01 + c]! * (1 - ax) + data[i11 + c]! * ax) * ay);
    }
  }
  return out;
}

/** the quad grown (f > 1) or shrunk (f < 1) about its centre */
export function scaleQuad(q: Quad, f: number): Quad {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4, cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return q.map((p) => ({ x: cx + (p.x - cx) * f, y: cy + (p.y - cy) * f })) as Quad;
}

/** the inner quad sits in the outer one like a card in a slab: inside it, with a tall band (the label) above */
export function underLabel(outer: Quad, inner: Quad): boolean {
  const box = (q: Quad) => ({
    l: Math.min(q[0].x, q[3].x), r: Math.max(q[1].x, q[2].x), t: Math.min(q[0].y, q[1].y), b: Math.max(q[2].y, q[3].y),
  });
  const o = box(outer), i = box(inner);
  const oh = o.b - o.t, ow = o.r - o.l;
  const tol = 0.02 * oh;
  if (i.l < o.l - tol || i.r > o.r + tol || i.t < o.t - tol || i.b > o.b + tol) return false;
  const top = i.t - o.t, side = Math.max(i.l - o.l, o.r - i.r, 0), bottom = Math.max(o.b - i.b, 0);
  return top >= 0.12 * oh && top >= 2 * bottom && top >= 1.5 * side && (i.r - i.l) >= 0.5 * ow;
}

/**
 * A card found too small next to its neighbours on a page or a table is an inner frame of the card (the artwork and
 * text box), not the card: its name and an edge are cut off and it cannot be matched. Its box is widened to the
 * edges its row and column share (the median edges of the other cards there), or to the typical card size around
 * its centre. Cards of normal size, and pages of fewer than four cards, are left alone.
 */
const SHRINK = process.env.SHRINK !== '0';

export function fitToNeighbours(dets: Detection[]): Detection[] {
  if (dets.length < 4) return dets;
  const box = (q: Quad) => ({
    l: (q[0].x + q[3].x) / 2, r: (q[1].x + q[2].x) / 2, t: (q[0].y + q[1].y) / 2, b: (q[2].y + q[3].y) / 2,
  });
  const boxes = dets.map((d) => box(d.quad));
  const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
  const W = med(boxes.map((b) => b.r - b.l)), H = med(boxes.map((b) => b.b - b.t));
  return dets.map((d, i) => {
    const b = boxes[i]!;
    const cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2;
    // a box much larger than the typical card both ways took in its pocket or a neighbour's edge: cut it back to the
    // typical card around its centre
    if (SHRINK && b.r - b.l > 1.18 * W && b.b - b.t > 1.12 * H) {
      const quad: Quad = [{ x: cx - W / 2, y: cy - H / 2 }, { x: cx + W / 2, y: cy - H / 2 }, { x: cx + W / 2, y: cy + H / 2 }, { x: cx - W / 2, y: cy + H / 2 }];
      return { ...d, quad, aspect: W / H };
    }
    // the cards of its row share its size and its top and bottom edges (columns do not: in a photo taken at a slight
    // angle a near row is wider and shifted sideways)
    const row = boxes.filter((o, k) => k !== i && Math.abs((o.t + o.b) / 2 - cy) < H / 2);
    if (row.length < 2) return d;
    // the row's typical card, itself included (so one card cut wide, with its case, does not set the size)
    const rw = med([...row, b].map((o) => o.r - o.l)), rh = med([...row, b].map((o) => o.b - o.t));
    if (b.r - b.l >= 0.8 * rw && b.b - b.t >= 0.8 * rh) return d;
    // the inner frame sits about centred across the card: widen around its centre, top and bottom from the row
    const t = Math.min(med(row.map((o) => o.t)), b.t), bt = Math.max(med(row.map((o) => o.b)), b.b);
    const l = Math.min(cx - rw / 2, b.l), r = Math.max(cx + rw / 2, b.r);
    if (bt - t > 1.15 * rh || r - l > 1.15 * rw) return d;
    const quad: Quad = [{ x: l, y: t }, { x: r, y: t }, { x: r, y: bt }, { x: l, y: bt }];
    return { ...d, quad, aspect: (r - l) / (bt - t) };
  });
}

const SNAP = process.env.SNAP !== '0';

/**
 * Each found card's sides moved onto the strongest edges near them, keeping the card's shape: a box that stopped
 * at the artwork frame (the name above it lost), or ran on into the next card in the binder (its name read as this
 * card's), lands on the card's own border. Top and bottom move together, then left and right, each pair only to
 * a card-shaped size, and only when the new sides lie clearly better on edges than the old ones.
 */
export function snapToEdges(dets: Detection[], g: Gray): Detection[] {
  if (!SNAP || !dets.length) return dets;
  const e = sobel(g);
  return dets.map((d) => (d.inferred ? d : snapOne(d, e)));
}

function snapOne(d: Detection, e: Edges): Detection {
  const [tl, tr, br, bl] = d.quad;
  const unit = (x: number, y: number) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
  const add = (p: Pt, v: Pt, k: number): Pt => ({ x: p.x + v.x * k, y: p.y + v.y * k });
  const w0 = (dist(tl, tr) + dist(bl, br)) / 2, h0 = (dist(tl, bl) + dist(tr, br)) / 2;
  type Side = { k1: number; k2: number; s: number };
  // the best placements of one side: each end moved on its own along the card's axis (so a leaning side can
  // straighten), at most a tenth of the side's length apart
  const places = (a: Pt, b: Pt, v: Pt, span: number, len: number): Side[] => {
    const R = Math.round(0.15 * span), tilt = Math.max(2, Math.round(0.1 * len));
    const all: Side[] = [];
    for (let k1 = -R; k1 <= R; k1 += 1) for (let k2 = Math.max(-R, k1 - tilt); k2 <= Math.min(R, k1 + tilt); k2 += 1) {
      all.push({ k1, k2, s: sideSupport(e, add(a, v, k1), add(b, v, k2)) - 0.002 * (Math.abs(k1) + Math.abs(k2)) / 2 });
    }
    all.sort((x, y) => y.s - x.s);
    const out: Side[] = [{ k1: 0, k2: 0, s: sideSupport(e, a, b) }];
    for (const c of all) { if (out.length >= 8) break; if (!out.some((o) => Math.abs(o.k1 - c.k1) + Math.abs(o.k2 - c.k2) <= 2)) out.push(c); }
    return out;
  };
  // a pair of opposite sides: the best two placements whose distance is card-like (near `want`)
  const pair = (A: Side[], B: Side[], span: number, want: number) => {
    const now = A[0]!.s + B[0]!.s;
    const ok: { a: Side; b: Side; s: number; len: number }[] = [];
    for (const a of A) for (const b of B) {
      const len = span + (b.k1 + b.k2) / 2 - (a.k1 + a.k2) / 2;
      if (Math.abs(len - want) <= 0.08 * want) ok.push({ a, b, s: a.s + b.s, len });
    }
    const top = Math.max(-1, ...ok.map((o) => o.s));
    if (top < now + 0.15) return null;
    // the card's own border is the outermost strong pair: the artwork frame inside it is just as straight
    return ok.filter((o) => o.s >= top - 0.1).sort((x, y) => y.len - x.len)[0]!;
  };
  const down = unit((bl.x - tl.x + br.x - tr.x) / 2, (bl.y - tl.y + br.y - tr.y) / 2);
  const right = unit((tr.x - tl.x + br.x - bl.x) / 2, (tr.y - tl.y + br.y - bl.y) / 2);
  let q: Quad = [tl, tr, br, bl];
  const v = pair(places(tl, tr, down, h0, w0), places(bl, br, down, h0, w0), h0, w0 / CARD_ASPECT);
  if (v) q = [add(q[0], down, v.a.k1), add(q[1], down, v.a.k2), add(q[2], down, v.b.k2), add(q[3], down, v.b.k1)];
  const h1 = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  const hz = pair(places(q[0], q[3], right, w0, h1), places(q[1], q[2], right, w0, h1), w0, h1 * CARD_ASPECT);
  if (hz) q = [add(q[0], right, hz.a.k1), add(q[1], right, hz.b.k1), add(q[2], right, hz.b.k2), add(q[3], right, hz.a.k2)];
  if (!v && !hz) return d;
  return { ...d, quad: q, aspect: (dist(q[0], q[1]) + dist(q[3], q[2])) / (dist(q[0], q[3]) + dist(q[1], q[2])) };
}
