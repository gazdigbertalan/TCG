import { describe, expect, it } from 'vitest';
import { detectAllCards, detectCard, scaleQuad, underLabel, warpQuad, type Quad } from './card-detect.js';

/** a grey picture with a light, slightly rotated card (63:88) and some clutter */
function scene(w: number, h: number, cx: number, cy: number, ch: number, deg: number) {
  const data = new Uint8Array(w * h).fill(60);
  const cw = (ch * 63) / 88, a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c;
    if (Math.abs(u) <= cw / 2 && Math.abs(v) <= ch / 2) {
      // a darker artwork box inside the card
      data[y * w + x] = Math.abs(u) < cw * 0.4 && v < 0 && v > -ch * 0.4 ? 120 : 210;
    }
  }
  // clutter: a bright bar that is not card-shaped
  for (let y = h - 30; y < h - 20; y++) for (let x = 10; x < w - 10; x++) data[y * w + x] = 230;
  const corners: Quad = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([du, dv]) => {
    const u = (du * cw) / 2, v = (dv * ch) / 2;
    return { x: cx + u * c - v * s, y: cy + u * s + v * c };
  }) as Quad;
  return { img: { w, h, data }, corners };
}

describe('detectCard', () => {
  it('finds a tilted card on a cluttered background', () => {
    const { img, corners } = scene(300, 400, 160, 190, 240, 6);
    const d = detectCard(img)!;
    expect(d).toBeTruthy();
    for (let i = 0; i < 4; i++) {
      expect(Math.hypot(d.quad[i]!.x - corners[i]!.x, d.quad[i]!.y - corners[i]!.y)).toBeLessThan(6);
    }
    expect(d.aspect).toBeGreaterThan(0.68);
    expect(d.aspect).toBeLessThan(0.75);
  });

  it('finds nothing in a plain picture', () => {
    expect(detectCard({ w: 200, h: 200, data: new Uint8Array(200 * 200).fill(90) })).toBeNull();
  });
});

describe('warpQuad', () => {
  it('cuts out an axis-aligned quad unchanged', () => {
    const w = 20, h = 20, data = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) data[i * 3] = i % w < 10 ? 0 : 255;
    const out = warpQuad({ w, h, data }, [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], 4, 4);
    expect([out[0], out[3], out[6], out[9]]).toEqual([0, 0, 255, 255]);
  });

  it('scales a quad about its centre', () => {
    const q = scaleQuad([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 0.5);
    expect(q[0]).toEqual({ x: 2.5, y: 2.5 });
    expect(q[2]).toEqual({ x: 7.5, y: 7.5 });
  });
});

describe('underLabel', () => {
  const rect = (l: number, t: number, r: number, b: number): Quad => [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
  it('sees a card under a grading label inside a slab window', () => {
    expect(underLabel(rect(0, 0, 100, 160), rect(10, 40, 90, 152))).toBe(true);
  });
  it('does not take a card\'s evenly inset inner frame for one', () => {
    expect(underLabel(rect(0, 0, 100, 140), rect(6, 8, 94, 132))).toBe(false);
  });
  it('needs the inner quad inside the outer one', () => {
    expect(underLabel(rect(0, 0, 100, 160), rect(10, 40, 120, 152))).toBe(false);
  });
});

describe('detectAllCards', () => {
  it('finds each card of a 2×2 layout, not the block they form', () => {
    const w = 400, h = 560, data = new Uint8Array(w * h).fill(30);
    const cw = 150, ch = Math.round((cw * 88) / 63);
    const cells = [[40, 40], [210, 40], [40, 300], [210, 300]];
    for (const [x0, y0] of cells) for (let y = y0!; y < y0! + ch; y++) for (let x = x0!; x < x0! + cw; x++) {
      // each card has a darker artwork box, like a real one
      data[y * w + x] = x - x0! > 12 && x - x0! < cw - 12 && y - y0! > 20 && y - y0! < ch / 2 ? 120 : 210;
    }
    const found = detectAllCards({ w, h, data });
    expect(found.filter((d) => !d.inferred)).toHaveLength(4);
    for (const [x0, y0] of cells) {
      expect(found.some((d) => Math.abs(d.quad[0].x - x0!) < 6 && Math.abs(d.quad[0].y - y0!) < 6)).toBe(true);
    }
  });
});
