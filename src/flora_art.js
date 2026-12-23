// Trees and small plants (section 21): original pixel art in a WorldBox-like style, generated
// instead of hand-drawn so no two trees look the same. Each kind has a generator (broadleaf crowns
// from clumps of leaves lit from the top left, conifers in tiers, palms with curved trunks and
// drooping fronds, flat acacias, weeping willows, mangroves on arching roots, giant mushrooms,
// cactus, bamboo, bare and dead trees). Six variants per kind, palette and growth stage are baked
// once into RGBA arrays with a dark outline; the renderer stamps them into the map chunks with a
// shadow and a small brightness tint per tree.
import { BIOME, PLANT } from './data.js';

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const pal5 = (...h) => h.map(rgb);
export const VARIANTS = 6;

// five tones, deep to highlight
const LEAF = {
  oak: pal5('#1f4a22', '#2f6b2a', '#4a8f34', '#6fb042', '#9ad05a'),
  spring: pal5('#2a5a24', '#3f7f2e', '#5ea83a', '#86c84c', '#b4e070'),
  autumn: pal5('#6a2a12', '#a8461a', '#d07428', '#e8a23a', '#f6cc5a'),
  maple: pal5('#5a1a10', '#8e2a16', '#c2441e', '#e46a2a', '#f49a44'),
  birch: pal5('#3a5a22', '#58802e', '#7ea83c', '#a6c84c', '#cce070'),
  pine: pal5('#0f3026', '#1a4a36', '#266448', '#3a8058', '#58a070'),
  palm: pal5('#1f5a24', '#2e7a2c', '#4a9e36', '#70c044', '#9ade5a'),
  acacia: pal5('#3a4a1e', '#56682a', '#768a34', '#9aac44', '#c0cc5c'),
  cherry: pal5('#8a3a64', '#b8558a', '#e07aae', '#f6a6c8', '#ffd2e4'),
  plum: pal5('#4a2a6a', '#6a3e92', '#8e5abc', '#b47ed8', '#d8aaf0'),
  willow: pal5('#24421e', '#365e2a', '#4e7c36', '#6a9a44', '#8eb85a'),
  mangrove: pal5('#1e4026', '#2c5a30', '#3e763a', '#589446', '#7ab45a'),
  glow: pal5('#1e4a6a', '#2a7a9a', '#3ab4c4', '#6ae0e0', '#c0fff4'),
  cactus: pal5('#1e4a2a', '#2e6a36', '#468a44', '#66aa52', '#8ccc68'),
  bamboo: pal5('#2a5a22', '#3e7a2c', '#5e9e38', '#84be48', '#b0dc66'),
  shroom: pal5('#5a1414', '#8e1e1c', '#c42e28', '#e4503a', '#f47a58'),
  grain: pal5('#6a5a1e', '#9a8028', '#c8a438', '#e4c454', '#f6e07a'),
  bush: pal5('#1e4420', '#2c6228', '#3e8232', '#5ca23e', '#80c050'),
};
const BARK = { char: pal5('#0b0807', '#1c1512', '#2f2520', '#4a3b33'), wood: pal5('#2a1a10', '#4a3020', '#6a4630', '#8a6040'), dark: pal5('#1a1210', '#2e2420', '#463830', '#5e4c40'), birch: pal5('#2a2622', '#9a968c', '#d8d4c8', '#f4f2ea'), palm: pal5('#3a2a18', '#6a5030', '#8e6c44', '#b08c5c'), stem: pal5('#6a5a48', '#a89880', '#d8ccb4', '#f2ead8') };
const SNOW = pal5('#9ab0c0', '#c4d2dc', '#e2eaf0', '#f4f8fa', '#ffffff');

// ---------- a tiny seeded RNG and pixel grid ----------
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.c = new Array(w * h).fill(null); }
  set(x, y, col) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = col; }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.c[y * this.w + x] : null; }
}
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);

// A crown of leaf clumps: back clumps first, front ones over them; each pixel lit by its own
// clump from the top left, darker towards the bottom of the crown, with leaf speckle.
function crown(g, R, cx, top, w, h, P, n, snow) {
  const blobs = [];
  for (let k = 0; k < n; k++) {
    const r = 2.2 + R() * Math.min(w, h) * 0.22;
    blobs.push([cx + (R() - 0.5) * (w - r * 1.6), top + r + R() * Math.max(0.5, h - r * 2), r]);
  }
  blobs.sort((a, b) => a[1] - b[1]);
  for (const [bx, by, r] of blobs) {
    for (let y = Math.floor(by - r); y <= by + r; y++) for (let x = Math.floor(bx - r); x <= bx + r; x++) {
      const dx = x - bx, dy = y - by, dd = Math.hypot(dx, dy);
      if (dd > r) continue;
      let l = (-dx * 0.55 - dy * 0.85) / r * 1.5 + 2.1 - (y - top) / h * 0.9 + (R() - 0.5) * 0.9;
      if (dd > r - 1) l -= 0.9; // a darker rim separates the clumps
      const tone = clampi(Math.round(l), 0, 4);
      g.set(x, y, snow && tone >= 3 && dy < -r * 0.35 ? SNOW[tone] : P[tone]);
    }
  }
  return blobs;
}
function trunk(g, R, x, y0, y1, wdt, B) {
  for (let y = y0; y <= y1; y++) for (let k = 0; k < wdt; k++) g.set(x + k, y, B[k === 0 ? 3 : k === wdt - 1 ? 1 : 2]);
  for (let y = y0 + 1; y < y1; y += 2 + Math.floor(R() * 2)) g.set(x + Math.floor(R() * wdt), y, B[1]); // bark
  g.set(x - 1, y1, B[1]); g.set(x + wdt, y1, B[1]); // roots
}
function branches(g, R, x, y, ang, len, depth, B) {
  for (let k = 0; k < len; k++) { x += Math.cos(ang); y += Math.sin(ang); g.set(x, y, B[depth > 1 ? 2 : 1]); if (depth > 2) g.set(x + 1, y, B[1]); }
  if (depth <= 0) return;
  for (const d of [-1, 1]) if (R() < 0.9) branches(g, R, x, y, ang + d * (0.45 + R() * 0.45), Math.max(1.5, len * (0.6 + R() * 0.2)), depth - 1, B);
}

// ---------- generators: (R, size 0..1, leaf palette, bark, snow) -> Grid ----------
const GEN = {
  broad(R, s, P, B, snow, o = {}) {
    const w = Math.round((12 + R() * 6) * s + 3), ch = Math.round((10 + R() * 5) * s + 2), th = Math.round((3 + R() * 2) * s + 1);
    const g = new Grid(w + 4, ch + th + 2), cx = (w + 4) / 2;
    trunk(g, R, Math.floor(cx - (s > 0.6 ? 1 : 0.5)), ch - 1, ch + th, s > 0.6 ? 2 + (R() < 0.3 ? 1 : 0) : 1, B);
    if (s > 0.6) { branches(g, R, cx, ch, -Math.PI / 2 - 0.6, 3, 1, B); branches(g, R, cx, ch, -Math.PI / 2 + 0.6, 3, 1, B); }
    const blobs = crown(g, R, cx, 0, w, ch, P, Math.round(4 + R() * 4 * s + 2), snow);
    if (o.sparkle) for (let k = 0; k < 4; k++) { const b = blobs[Math.floor(R() * blobs.length)]; g.set(b[0] + (R() - 0.5) * b[2], b[1] + (R() - 0.5) * b[2], [255, 255, 230]); }
    if (o.fruit) for (let k = 0; k < 3; k++) { const b = blobs[Math.floor(R() * blobs.length)]; g.set(b[0] + (R() - 0.5) * b[2], b[1] + R() * b[2] * 0.6, o.fruit); }
    return g;
  },
  birch(R, s, P, B, snow) {
    const w = Math.round((7 + R() * 3) * s + 3), ch = Math.round((12 + R() * 5) * s + 2), th = Math.round((6 + R() * 3) * s + 1);
    const g = new Grid(w + 4, ch + th + 2), cx = Math.floor((w + 4) / 2);
    for (let y = Math.floor(ch * 0.3); y <= ch + th; y++) { g.set(cx, y, B[3]); g.set(cx + 1, y, B[2]); if (R() < 0.3) g.set(cx + (R() < 0.5 ? 0 : 1), y, B[0]); }
    crown(g, R, cx + 0.5, 0, w, ch, P, Math.round(5 + R() * 3), snow);
    return g;
  },
  pine(R, s, P, B, snow) {
    const H = Math.round((18 + R() * 7) * s + 4), W = Math.round((10 + R() * 4) * s + 3), th = Math.max(1, Math.round(3 * s));
    const g = new Grid(W + 2, H + th + 1), cx = (W + 2) / 2 - 0.5, tiers = Math.round(4 + R() * 2 * s);
    trunk(g, R, Math.floor(cx), H - 1, H + th, s > 0.6 ? 2 : 1, B);
    for (let k = 0; k < tiers; k++) {
      const t0 = Math.round(k * H / (tiers + 0.6)), t1 = Math.round(t0 + H / tiers * 1.5), half = 1 + (W / 2) * ((k + 1) / tiers);
      for (let y = t0; y <= Math.min(H, t1); y++) {
        const f = (y - t0) / Math.max(1, t1 - t0), hw = Math.max(0.5, half * f + (R() - 0.5) * 0.8);
        for (let x = Math.floor(cx - hw); x <= cx + hw; x++) {
          const side = (x - cx) / (hw + 0.01), l = 2.2 - side * 1.1 - f * 1.1 + (R() - 0.5) * 0.7 + (y === Math.round(t1) || f > 0.92 ? -1 : 0);
          const tone = clampi(Math.round(l), 0, 4);
          g.set(x, y, snow && f < 0.45 && tone >= 2 ? SNOW[tone] : P[tone]);
        }
      }
    }
    return g;
  },
  palm(R, s, P, B, snow) {
    const H = Math.round((14 + R() * 6) * s + 3), lean = (R() < 0.5 ? -1 : 1) * (1 + R() * 2.5) * s;
    const g = new Grid(Math.round(22 * s + 8), H + Math.round(7 * s) + 2), base = g.w / 2;
    let tx = base, ty = g.h - 1;
    for (let k = 0; k < H; k++) { const f = k / H; tx = base + lean * f * f * 2; ty = g.h - 1 - k; g.set(tx, ty, B[k % 3 === 0 ? 1 : 3]); if (s > 0.6) g.set(tx + 1, ty, B[k % 3 === 0 ? 0 : 2]); }
    const fronds = 5 + Math.floor(R() * 3);
    for (let k = 0; k < fronds; k++) {
      const a = -Math.PI / 2 + (k / (fronds - 1) - 0.5) * 3.4 + (R() - 0.5) * 0.3, len = (6 + R() * 4) * s + 2;
      let x = tx, y = ty;
      for (let j = 0; j < len; j++) {
        const f = j / len; x += Math.cos(a) * 1; y += Math.sin(a) * 1 + f * 1.1; // droop
        const tone = clampi(Math.round(3.4 - f * 2 - (Math.cos(a) > 0 ? 0.6 : 0)), 0, 4);
        g.set(x, y, P[tone]); if (j % 2 && j > 1) g.set(x, y + 1, P[Math.max(0, tone - 1)]);
      }
    }
    if (s > 0.6) { g.set(tx, ty + 1, [110, 70, 40]); g.set(tx + 1, ty + 1, [90, 55, 30]); }
    return g;
  },
  acacia(R, s, P, B, snow) {
    const w = Math.round((16 + R() * 6) * s + 4), th = Math.round((7 + R() * 3) * s + 2);
    const g = new Grid(w + 2, th + 8), cx = (w + 2) / 2;
    trunk(g, R, Math.floor(cx), 5, 5 + th, s > 0.6 ? 2 : 1, B);
    branches(g, R, cx, 6 + th * 0.4, -Math.PI / 2 - 0.7, th * 0.5, 0, B); branches(g, R, cx + 1, 6 + th * 0.4, -Math.PI / 2 + 0.7, th * 0.5, 0, B);
    for (let k = 0; k < 3; k++) {
      const ox = (R() - 0.5) * w * 0.3, rx = w * (0.32 + R() * 0.16), ry = 1.6 + R() * 1.4, cy = 2 + k * 1.2;
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx + ox - rx); x <= cx + ox + rx; x++) {
        if (((x - cx - ox) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
        g.set(x, y, P[clampi(Math.round(3.2 - (y - cy + ry) / (ry * 2) * 2.2 + (R() - 0.5) * 0.8), 0, 4)]);
      }
    }
    return g;
  },
  willow(R, s, P, B, snow) {
    const g = GEN.broad(R, s, P, B, snow), strands = Math.round(6 + R() * 6);
    let bottom = 0; for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.get(x, y) && P.includes(g.get(x, y))) bottom = Math.max(bottom, y);
    for (let k = 0; k < strands; k++) {
      const x = 1 + Math.floor(R() * (g.w - 2)); let y0 = -1;
      for (let y = 0; y < g.h; y++) if (g.get(x, y) && P.includes(g.get(x, y))) y0 = y;
      if (y0 < 0) continue;
      for (let y = y0; y < Math.min(g.h - 1, y0 + 3 + R() * 5 * s); y++) g.set(x, y, P[R() < 0.5 ? 1 : 2]);
    }
    return g;
  },
  mangrove(R, s, P, B, snow) {
    const w = Math.round((11 + R() * 4) * s + 3), ch = Math.round((8 + R() * 3) * s + 2), rh = Math.round(5 * s + 2);
    const g = new Grid(w + 4, ch + rh + 3), cx = (w + 4) / 2;
    for (let k = 0; k < 4; k++) { const ex = cx + (k - 1.5) * w * 0.22; for (let j = 0; j <= rh + 1; j++) { const f = j / (rh + 1); g.set(cx + (ex - cx) * Math.sin(f * Math.PI / 2), ch + j, B[2]); } }
    crown(g, R, cx, 0, w, ch + 1, P, 6, snow);
    return g;
  },
  mushroom(R, s, P, B, snow) {
    const caps = s > 0.6 && R() < 0.45 ? 2 : 1, g = new Grid(Math.round(18 * s + 6), Math.round(17 * s + 5));
    for (let c = 0; c < caps; c++) {
      const rx = (c ? 3.5 : 5 + R() * 2) * s + 1.5, ry = rx * (0.55 + R() * 0.15), sh = Math.round((c ? 4 : 7 + R() * 3) * s + 1);
      const cx = g.w / 2 + (c ? (R() < 0.5 ? -1 : 1) * rx * 1.4 : 0), cy = g.h - 1 - sh - ry * 0.4;
      for (let y = Math.round(cy); y < g.h; y++) for (let x = Math.round(cx - 1); x <= cx + 1; x++) g.set(x, y, BARK.stem[x < cx ? 3 : x > cx + 0.5 ? 1 : 2]);
      for (let y = Math.floor(cy - ry); y <= cy + 0.5; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
        g.set(x, y, P[clampi(Math.round(3.4 - (x - cx) / rx * 0.8 - (y - cy + ry) / ry * 1.3), 0, 4)]);
      }
      for (let x = Math.floor(cx - rx + 1); x <= cx + rx - 1; x++) g.set(x, cy + 1, BARK.stem[0]); // gills
      for (let k = 0; k < 3 + rx; k++) { const a = R() * Math.PI, rr = R() * 0.8; g.set(cx + Math.cos(a) * rx * rr, cy - Math.sin(a) * ry * rr, [250, 246, 236]); }
    }
    return g;
  },
  cactus(R, s, P, B, snow) {
    const H = Math.round((11 + R() * 5) * s + 3), g = new Grid(13, H + 1), cx = 6;
    const col = (x, y0, y1) => { for (let y = y0; y <= y1; y++) { g.set(x - 1, y, P[3]); g.set(x, y, P[y % 3 ? 2 : 1]); g.set(x + 1, y, P[1]); } g.set(x, y0 - 1, P[3]); };
    col(cx, 1, H);
    for (const side of [-1, 1]) if (s > 0.6 && R() < 0.75) {
      const ay = Math.round(H * (0.35 + R() * 0.3)), ax = cx + side * 3;
      for (let x = cx + side; x !== ax; x += side) { g.set(x, ay, P[2]); g.set(x, ay + 1, P[1]); }
      col(ax, ay - Math.round(2 + R() * 3), ay + 1);
    }
    if (R() < 0.3) g.set(cx, 0, [240, 110, 160]);
    return g;
  },
  bamboo(R, s, P, B, snow) {
    const n = 3 + Math.floor(R() * 3), g = new Grid(13, Math.round(24 * s + 4));
    for (let k = 0; k < n; k++) {
      const x = 2 + Math.floor(R() * 9), top = Math.floor(R() * g.h * 0.4);
      for (let y = top; y < g.h; y++) g.set(x, y, P[(y - top) % 4 === 0 ? 1 : 3]);
      for (let j = 0; j < 3; j++) { const ly = top + Math.floor(R() * (g.h - top) * 0.6), d = R() < 0.5 ? -1 : 1; g.set(x + d, ly, P[2]); g.set(x + d * 2, ly + 1, P[2]); }
    }
    return g;
  },
  bare(R, s, P, B) {
    const H = Math.round((16 + R() * 6) * s + 3), g = new Grid(Math.round(20 * s + 7), H + 1), cx = g.w / 2;
    trunk(g, R, Math.floor(cx - 0.5), Math.round(H * 0.55), H, s > 0.6 ? 2 : 1, B);
    const limbs = 2 + Math.floor(R() * 2);
    for (let k = 0; k < limbs; k++) branches(g, R, cx, H * 0.58, -Math.PI / 2 + (k / Math.max(1, limbs - 1) - 0.5) * 1.3 + (R() - 0.5) * 0.3, H * 0.22, 3, B);
    return g;
  },
  bush(R, s, P, B, snow, o = {}) {
    const g = new Grid(10, 8), blobs = crown(g, R, 5, 1, 7 * s + 2, 5 * s + 1.5, P, 3, snow);
    if (o.fruit) for (let k = 0; k < 4; k++) { const b = blobs[Math.floor(R() * blobs.length)]; g.set(b[0] + (R() - 0.5) * b[2], b[1] + (R() - 0.2) * b[2] * 0.6, o.fruit); }
    return g;
  },
  grain(R, s, P) {
    const g = new Grid(9, 8);
    for (let k = 0; k < 5; k++) { const x = 1 + Math.floor(R() * 7), top = Math.floor(R() * 3); for (let y = top + 2; y < 8; y++) g.set(x, y, LEAF.bush[2]); g.set(x, top, P[4]); g.set(x, top + 1, P[3]); g.set(x + 1, top + 1, P[2]); }
    return g;
  },
  reeds(R, s, P) {
    const g = new Grid(9, 10);
    for (let k = 0; k < 6; k++) { const x = Math.floor(R() * 9), top = Math.floor(R() * 4); for (let y = top; y < 10; y++) g.set(x + (y < top + 2 && R() < 0.4 ? 1 : 0), y, P[y === top ? 3 : 1 + Math.floor(R() * 2)]); if (R() < 0.5) g.set(x, top, [110, 72, 40]); }
    return g;
  },
  flowers(R) {
    const g = new Grid(9, 6), cols = [[240, 120, 176], [255, 224, 102], [250, 250, 250], [154, 127, 224], [232, 80, 70]];
    for (let k = 0; k < 4; k++) { const x = 1 + Math.floor(R() * 7), y = 1 + Math.floor(R() * 3), c = cols[Math.floor(R() * cols.length)]; g.set(x, y + 1, LEAF.bush[2]); g.set(x, y + 2, LEAF.bush[1]); g.set(x, y, c); g.set(x - 1, y, c); g.set(x + 1, y, c); g.set(x, y - 1, c); }
    return g;
  },
};

// Grid -> RGBA with a dark outline (the deepest tone halved), cropped to its pixels.
function toSprite(g) {
  let x0 = g.w, y0 = g.h, x1 = -1, y1 = -1;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.get(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const W = x1 - x0 + 3, H = y1 - y0 + 3, data = new Uint8ClampedArray(W * H * 4), leaf = new Uint8Array(W * H);
  for (let y = -1; y <= y1 - y0 + 1; y++) for (let x = -1; x <= x1 - x0 + 1; x++) {
    const c = g.get(x + x0, y + y0), k = ((y + 1) * W + x + 1) * 4;
    if (c) { data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; data[k + 3] = 255; leaf[(y + 1) * W + x + 1] = 1; continue; }
    const nb = [g.get(x + x0 + 1, y + y0), g.get(x + x0 - 1, y + y0), g.get(x + x0, y + y0 + 1), g.get(x + x0, y + y0 - 1)].find(Boolean);
    if (nb) { data[k] = nb[0] * 0.28; data[k + 1] = nb[1] * 0.28; data[k + 2] = nb[2] * 0.28; data[k + 3] = 255; }
  }
  return { w: W, h: H, data, leaf, baseX: g.w / 2 - x0 + 1 };
}

const cache = new Map();
function bake(kind, leaf, bark, stage, variant, snow, opts) {
  const key = `${kind}|${leaf}|${bark}|${stage}|${variant}|${+snow}|${opts ? JSON.stringify(opts) : ''}`;
  let sp = cache.get(key);
  if (sp) return sp;
  const R = mulberry((variant + 1) * 7919 + stage * 104729 + kind.length * 31 + leaf.length * 131);
  const size = stage === 0 ? 0.38 : stage === 1 ? 0.68 : 0.92 + R() * 0.16;
  sp = toSprite(GEN[kind](R, size, LEAF[leaf], BARK[bark], snow, opts));
  cache.set(key, sp);
  return sp;
}

const B = BIOME;
// Tree kind, leaf palette and bark for a biome and its season (0 winter .. 3 autumn).
export function treeLook(biome, season) {
  const broad = (leaf, bark = 'wood', opts) => ({ kind: 'broad', leaf, bark, opts });
  const bare = (bark = 'wood') => ({ kind: 'bare', leaf: 'oak', bark });
  const deciduous = (green, fall) => (season === 0 ? bare() : season === 3 ? broad(fall) : broad(season === 1 ? 'spring' : green));
  switch (biome) {
    case B.taiga: case B.mountain: case B.tundra: case B.glacier: case B.heath: return { kind: 'pine', leaf: 'pine', bark: 'wood' };
    case B.birch_forest: return season === 0 ? bare('birch') : { kind: 'birch', leaf: season === 3 ? 'autumn' : 'birch', bark: 'birch' };
    case B.maple_forest: return deciduous('oak', 'maple');
    case B.blossom_grove: return season === 0 ? bare('dark') : broad(season === 3 ? 'plum' : 'cherry', 'dark');
    case B.jungle: case B.beach: case B.salt_flats: return { kind: 'palm', leaf: 'palm', bark: 'palm' };
    case B.savanna: case B.steppe: case B.badlands: return { kind: 'acacia', leaf: 'acacia', bark: 'wood' };
    case B.desert: return { kind: 'cactus', leaf: 'cactus', bark: 'wood' };
    case B.bamboo_forest: return { kind: 'bamboo', leaf: 'bamboo', bark: 'wood' };
    case B.swamp: return { kind: 'willow', leaf: 'willow', bark: 'dark' };
    case B.mangrove: return { kind: 'mangrove', leaf: 'mangrove', bark: 'dark' };
    case B.mushroom_forest: return { kind: 'mushroom', leaf: 'shroom', bark: 'stem' };
    case B.enchanted_forest: return broad('glow', 'dark', { sparkle: true });
    case B.corrupted: case B.ash_wasteland: case B.volcanic: case B.bare_dirt: return { kind: 'bare', leaf: 'oak', bark: 'dark' };
    default: return deciduous('oak', 'autumn');
  }
}
// Zoomed out a tree is one small square: three tones of its crown (or bark when leafless, snow when
// snowed on), dark to light.
export function treeTones(look, snow) {
  if (snow) return [SNOW[1], SNOW[2], SNOW[4]];
  if (look.kind === 'bare') return [BARK[look.bark][1], BARK[look.bark][2], BARK[look.bark][3]];
  const P = LEAF[look.leaf];
  return [P[1], P[2], P[3]];
}
export const charredTree = (variant) => bake('bare', 'oak', 'char', variant & 1, variant % VARIANTS, false); // a burnt trunk
export const treeSprite = (look, stage, variant, snow) => bake(look.kind, look.leaf, look.bark, stage, variant % VARIANTS, snow, look.opts);

// Small plants where no tree stands: berry bushes, grain, roots, reeds, flowers, cactus.
export function plantSprite(species, season, variant, snow) {
  const v = variant % VARIANTS;
  if (species === PLANT.cactus) return bake('cactus', 'cactus', 'wood', 1, v, false);
  if (season === 0) return null; // winter: they die back
  if (species === PLANT.berry_bush) return bake('bush', 'bush', 'wood', 2, v, snow, season >= 2 ? { fruit: [216, 48, 58] } : undefined);
  if (species === PLANT.root_crop) return bake('bush', 'spring', 'wood', 1, v, snow);
  if (species === PLANT.wild_grain) return bake('grain', season === 1 ? 'spring' : 'grain', 'wood', 2, v, false);
  if (species === PLANT.reeds) return bake('reeds', 'willow', 'wood', 2, v, false);
  if (species === PLANT.flowers) return season === 1 || season === 2 ? bake('flowers', 'oak', 'wood', 2, v, false) : null;
  return null;
}

// Stamp a sprite into a chunk's RGBA buffer, base at (bx, by) in chunk pixels: first a shadow to
// the lower right, then the pixels, leaves brightened or darkened by tint (about 0.9..1.1).
export function stamp(d, size, sp, bx, by, tint = 1) {
  const x0 = Math.round(bx - sp.baseX), y0 = Math.round(by - sp.h + 1);
  const rx = Math.max(2, sp.w * 0.42), cx = bx + 2, cy = by;
  for (let y = Math.floor(cy - 2.5); y <= cy + 1.5; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    if (x < 0 || y < 0 || x >= size || y >= size || ((x - cx) / rx) ** 2 + ((y - cy) / 2.5) ** 2 > 1) continue;
    const k = (y * size + x) * 4; d[k] *= 0.7; d[k + 1] *= 0.7; d[k + 2] *= 0.72;
  }
  for (let y = 0; y < sp.h; y++) {
    const yy = y0 + y;
    if (yy < 0 || yy >= size) continue;
    for (let x = 0; x < sp.w; x++) {
      const xx = x0 + x, s = (y * sp.w + x) * 4;
      if (xx < 0 || xx >= size || !sp.data[s + 3]) continue;
      const k = (yy * size + xx) * 4, f = sp.leaf[y * sp.w + x] ? tint : 1;
      d[k] = sp.data[s] * f; d[k + 1] = sp.data[s + 1] * f; d[k + 2] = sp.data[s + 2] * f; d[k + 3] = 255;
    }
  }
}

// A sprite as a small canvas with its tint baked in (for the trees drawn over people and animals);
// cached per sprite and tint.
const canvases = new WeakMap();
export function spriteCanvas(sp, tint = 1) {
  let byTint = canvases.get(sp);
  if (!byTint) canvases.set(sp, (byTint = new Map()));
  let cv = byTint.get(tint);
  if (cv) return cv;
  cv = Object.assign(document.createElement('canvas'), { width: sp.w, height: sp.h });
  const img = new ImageData(sp.w, sp.h);
  for (let p = 0; p < sp.w * sp.h; p++) {
    const s = p * 4, f = sp.leaf[p] ? tint : 1;
    img.data[s] = sp.data[s] * f; img.data[s + 1] = sp.data[s + 1] * f; img.data[s + 2] = sp.data[s + 2] * f; img.data[s + 3] = sp.data[s + 3];
  }
  cv.getContext('2d').putImageData(img, 0, 0);
  byTint.set(tint, cv);
  return cv;
}
