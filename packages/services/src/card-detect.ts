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
export interface Detection { quad: Quad; score: number; support: number; aspect: number; area: number }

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
export function houghLines(e: Edges): Line[] {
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
      if (out.length >= PEAKS || acc[i]! < span * 0.08) break;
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
  const e = sobel(g);
  const lines = houghLines(e);
  const H = lines.filter((l) => l.dir === 'h'), V = lines.filter((l) => l.dir === 'v');
  const imgArea = g.w * g.h;
  const slack = 0.02 * Math.max(g.w, g.h);
  const all: Detection[] = [];
  const supportCache = new Map<string, number>();
  for (let i = 0; i < H.length; i++) for (let j = 0; j < H.length; j++) {
    const top = H[i]!, bot = H[j]!;
    if (bot.rho - top.rho < g.h * 0.15 || Math.abs(top.ang - bot.ang) > 12) continue;
    for (let m = 0; m < V.length; m++) for (let l = 0; l < V.length; l++) {
      const left = V[m]!, right = V[l]!;
      if (right.rho - left.rho < g.w * 0.1 || Math.abs(left.ang - right.ang) > 12) continue;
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
      if (area < 0.04) continue;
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
  all.sort((a, b) => b.score - a.score);
  const diag = Math.hypot(g.w, g.h);
  const out: Detection[] = [];
  for (const d of all) {
    if (out.length >= k) break;
    if (out.some((o) => Math.max(...o.quad.map((p, i) => dist(p, d.quad[i]!))) < diag * 0.06)) continue;
    out.push(d);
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
