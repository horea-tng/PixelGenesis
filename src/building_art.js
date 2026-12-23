// Pixel art for buildings (section 21), original and in a WorldBox-like style: seen from the front and
// from above, so big roofs in the kingdom's colour lead the picture; light from the top left; dark
// edges tinted by what they outline instead of black lines; a short shadow to the right; the materials
// of each era (thatch, logs, planks, plaster and timber, brick, concrete, glass) and four variants of
// everything, so no two neighbours match. Sprites are composed from a small kit of walls, roofs,
// windows and yard clutter, baked once per look and drawn with the footprint's bottom edge on the
// ground. Coordinates: x to the right from the footprint's left edge, y up from the ground.
import { BUILDINGS } from './town.js';
import { lateBuildings } from './building_late.js';

// ---------- colours: five tones per material, deep to light ----------
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * t));
const five = (...c) => c.map(rgb);
const M = {
  log: five('#34200f', '#543519', '#744b25', '#946536', '#b4854c'),
  plank: five('#3a2213', '#5c381d', '#80522b', '#a1703f', '#c0925a'),
  beam: five('#24160e', '#3a2416', '#523420', '#6c472c', '#87603f'),
  stone: five('#3b3d44', '#585b62', '#787b80', '#989a9a', '#bab9b0'),
  dark: five('#26282e', '#383b43', '#4d515a', '#666b73', '#868b90'),
  sand: five('#6b5236', '#8d7049', '#af9162', '#cdb283', '#e6d2a8'),
  marble: five('#74737f', '#9b9aa4', '#c0bfc2', '#dedcd6', '#f6f3e8'),
  brick: five('#431b17', '#672b22', '#8a3f30', '#a85642', '#c27560'),
  concrete: five('#4a4e54', '#6b6f74', '#8f9293', '#b0b1ab', '#d0cfc6'),
  white: five('#7a838c', '#a5adb4', '#cbd0d2', '#e4e6e3', '#f8f8f2'),
  metal: five('#2b3037', '#464d56', '#67707a', '#8f99a2', '#c0c9cf'),
  glass: five('#10293f', '#1b4763', '#2f7494', '#58a5c4', '#a8dcea'),
  gold: five('#5e3a0e', '#9c6616', '#d49a2a', '#f3c850', '#fff0a6'),
  thatch: five('#4a3716', '#6e5421', '#937332', '#b89446', '#d8b868'),
  hide: five('#4a3323', '#6c4d34', '#91704c', '#b5936a', '#d6b98f'),
  leaf: five('#1c4420', '#2b6228', '#418732', '#64a83f', '#93ca58'),
  water: five('#1d4f9c', '#2a6ed2', '#3f8ee6', '#74b8f4', '#c8eaff'),
  fire: five('#8a1e0c', '#d8420f', '#ff7a1c', '#ffb53a', '#fff0a0'),
  soil: five('#3a2617', '#533822', '#6d4d2f', '#87643f', '#a37f56'),
};
const PLASTER = [five('#7d6848', '#a28b62', '#c8b385', '#e2d1a6', '#f4e9cb'), five('#7c5a40', '#a47c58', '#c9a077', '#e2c39c', '#f3dec0'), five('#67706a', '#8b958c', '#b1bab0', '#d1d7ca', '#e9ecdf'), five('#80584c', '#a77a6b', '#cda093', '#e6c4b7', '#f6e0d6')];
const INK = rgb('#191110'), HOLE = rgb('#1f1613'), LIT = [rgb('#ffcf5c'), rgb('#ff9f38')], PANE = [rgb('#33506a'), rgb('#7fa9bd')];

function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const a = Math.max(r, g, b), c = Math.min(r, g, b), l = (a + c) / 2, d = a - c;
  if (!d) return [0, 0, l];
  return [(a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6, l > 0.5 ? d / (2 - a - c) : d / (a + c), l];
}
function fromHsl(h, s, l) {
  const f = (n) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}
const ramps = new Map();
// Roof tones from the kingdom's bright colour: earthier, cool in the shade and warm in the light.
export function roofRamp(color) {
  let r = ramps.get(color);
  if (r) return r;
  const [h, s] = hsl(rgb(color)), sat = Math.min(0.62, 0.2 + s * 0.42);
  r = [0.15, 0.235, 0.325, 0.42, 0.53].map((l, k) => mix(fromHsl(h, sat, l), k < 2 ? rgb('#221433') : rgb('#ffe2ae'), k < 2 ? 0.22 : (k - 1) * 0.05));
  ramps.set(color, r);
  return r;
}
// Flags and banners keep the bright colour itself.
export function flagRamp(color) { const c = rgb(color); return [mix(c, INK, 0.6), mix(c, INK, 0.4), mix(c, INK, 0.22), c, mix(c, [255, 255, 255], 0.3)]; }
const dyed = (ramp, roof, t) => ramp.map((c, k) => mix(c, roof[k], t));

// ---------- the drawing surface ----------
const ML = 4, MR = 10, MB = 2; // margins left, right (room for the shadow) and below, in sprite pixels
class Art {
  constructor(W, tall, salt) { this.W = W; this.w = W + ML + MR; this.h = tall + MB; this.c = new Array(this.w * this.h).fill(null); this.salt = salt; }
  set(x, y, col) { x = Math.round(x) + ML; y = this.h - 1 - MB - Math.round(y); if (col && x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = col; }
  get(x, y) { x += ML; y = this.h - 1 - MB - y; return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.c[y * this.w + x] : null; }
  rnd(x, y = 0) { let v = Math.imul((x + 91) * 374761393 + (y + 37) * 668265263 + this.salt * 1274126177, 1103515245); v ^= v >>> 15; return ((Math.imul(v, 2246822519) ^ (v >>> 13)) >>> 0) / 4294967296; }
  rect(x, y, w, h, col) { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, typeof col === 'function' ? col(xx - x, yy - y) : col); return this; }
  shade(x, y, w, h, f = 0.7) { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const c = this.get(xx, yy); if (c) this.set(xx, yy, c.map((v) => Math.round(v * f))); } }
}

// ---------- walls ----------
// The front of a wall: lit from the left, darker at the right edge, a line of shade under the eaves.
function wall(g, x, y, w, h, mat, o = {}) {
  const R = Array.isArray(mat) ? mat : M[mat], kind = o.tex || (Array.isArray(mat) ? 'plaster' : mat);
  g.rect(x, y, w, h, (i, j) => {
    const top = h - 1 - j;
    let t = 3;
    switch (kind) {
      case 'log': t = j % 2 ? 3 : 1; if (j % 2 && g.rnd(x + i >> 2, j) < 0.3) t = 2; if (i === 0 || i === w - 1) t = j % 2 ? 4 : 2; break;
      case 'plank': t = i % 3 === 2 ? 1 : 3; if (g.rnd(x + ((i / 3) | 0), 7) < 0.4 && i % 3 !== 2) t = 2; if (g.rnd(x + i, y + j) < 0.04) t = 1; break;
      case 'stone': { const row = (j / 2) | 0, col = i + (row % 2) * 2; t = j % 2 && g.rnd(x + ((col / 4) | 0), y + row) < 0.22 ? 4 : g.rnd(x + ((col / 4) | 0), y + row + 50) < 0.32 ? 2 : 3; if (col % 4 === 3 && g.rnd(x + i, y + row) < 0.7) t = 2; if (j % 2 === 0 && g.rnd(x + i, y + j + 5) < 0.3) t = Math.max(1, t - 1); break; }
      case 'brick': { const row = (j / 2) | 0; t = j % 2 ? 2 : 3; if ((i + (row % 2) * 2) % 4 === 3) t = 2; if (g.rnd(x + ((i / 4) | 0), y + row) < 0.18) t = t + 1; if (g.rnd(x + i, y + j + 9) < 0.05) t = 1; break; }
      case 'concrete': t = j % 6 === 5 ? 2 : 3; if (g.rnd(x + ((i / 5) | 0), (j / 6) | 0) < 0.25) t = Math.max(2, t - 1); break;
      case 'white': t = 4; if (g.rnd(x + i, y + j) < 0.05) t = 3; break;
      case 'marble': t = g.rnd(x + ((i / 3) | 0), y + ((j / 2) | 0)) < 0.25 ? 3 : 4; break;
      case 'metal': t = i % 3 === 0 ? 2 : 3; break;
      case 'glass': t = i % 4 === 3 ? 1 : (i + j * 2) % 13 < 2 ? 4 : 2 + (g.rnd(x + ((i / 4) | 0), y + ((j / 3) | 0)) < 0.45 ? 1 : 0); if (j % 3 === 2) t = Math.max(1, t - 1); break;
      default: if (g.rnd(x + i, y + j) < 0.07) t = 2; if (i < 2 && t === 3) t = 4;
    }
    if (o.timber) { const fw = o.timber; if (i % fw === 0 || i === w - 1 || j === 0 || top === 0) return M.beam[i % fw === 0 || i === w - 1 ? 2 : 1]; if (((i / fw) | 0) % 2 === (o.flip ? 1 : 0) && i % fw === 1 + (j % (fw - 1))) return M.beam[2]; }
    if (top === 0 && !o.noEave) t = Math.max(0, t - 2); else if (top === 1 && !o.noEave) t = Math.max(0, t - 1);
    if (i === w - 1) t = Math.max(0, t - 1);
    return R[t];
  });
  if (o.base) g.rect(x, y, w, o.base, (i, j) => M.stone[g.rnd(x + ((i + j) >> 1), y + j) < 0.35 ? 3 : i % 3 === 2 ? 1 : 2]);
  if (o.posts) for (const i of [x, x + w - 1]) g.rect(i, y, 1, h, M.beam[2]);
}

// ---------- roofs ----------
function tile(g, R, t, kind, a, b) { // a: along the ridge or eave, b: down the slope
  if (kind === 'thatch') { if (g.rnd(a, b) < 0.28) t--; else if (g.rnd(a + 31, b) < 0.15) t++; if (b % 4 === 3) t--; }
  else if (kind === 'plank') { if (a % 3 === 2) t--; else if (g.rnd((a / 3) | 0, 3) < 0.3) t--; }
  else if (kind === 'slate') { if (b % 2 === 1 && (a + b) % 3 === 0) t--; if (g.rnd(a, b) < 0.08) t++; }
  else if (kind === 'metal') { if (a % 4 === 3) t--; }
  else { if (b % 3 === 2) t--; else if ((a + ((b / 3) | 0) * 2) % 4 === 0 && b % 3 === 1) t--; if (g.rnd((a / 2) | 0, (b / 3) | 0) < 0.09) t++; }
  return R[Math.max(0, Math.min(4, t))];
}
// A roof whose gable looks at us: two slopes falling left and right of a ridge that runs away from us.
// (x, y): bottom left of the gable; w wide, gh high; depth: how much of the slopes shows behind it.
function gable(g, x, y, w, gh, depth, R, o = {}) {
  const kind = o.kind || 'tile', over = o.over ?? 2, x0 = x - over, x1 = x + w - 1 + over, mid = (x0 + x1) / 2, half = (x1 - x0) / 2, drop = o.drop ?? 1;
  const front = (xx) => y - drop + Math.round((1 - Math.abs(xx - mid) / half) * (gh + drop));
  // the wall under the gable, then the slopes over it
  for (let xx = x; xx < x + w; xx++) for (let yy = y; yy < front(xx); yy++) {
    const f = o.face || 'plank', RR = Array.isArray(f) ? f : M[f], deep = front(xx) - yy;
    let t = f === 'plank' || f === 'log' ? (xx % 3 === 2 ? 1 : 2) : (f === 'stone' || f === 'brick') && g.rnd((xx + ((yy >> 1) % 2) * 2) >> 2, yy >> 1) < 0.4 ? 2 : 3;
    if (deep <= 1) t = 0; else if (deep === 2) t = Math.max(0, t - 1);
    if (xx === x + w - 1) t = Math.max(0, t - 1);
    g.set(xx, yy, o.frame && (yy === y || Math.round(mid) === xx) ? M.beam[1] : RR[t]);
  }
  for (let xx = x0; xx <= x1; xx++) {
    const f = front(xx), left = xx < mid - 0.5, ridge = Math.abs(xx - mid) <= 0.5, edge = Math.abs(xx - mid) / half;
    for (let k = 0; k <= depth; k++) {
      let c = tile(g, R, left ? 3 : 1, kind, k + (left ? 0 : 40), Math.round(edge * half));
      if (ridge) c = R[4]; else if (k === depth) c = R[left ? 4 : 2];
      if (left && xx - x0 <= 1) c = R[4];
      g.set(xx, f + k, c);
    }
    g.set(xx, f, R[left ? 2 : 0]); if (o.trim) g.set(xx, f, o.trim[left ? 4 : 2]); // the board along the gable's edge
  }
}
// A roof whose long side looks at us: ridge on top, eave below, both ends a little slanted.
function slope(g, x, y, w, h, R, o = {}) {
  const kind = o.kind || 'tile', over = o.over ?? 2, lean = o.lean ?? 0.22;
  for (let k = 0; k < h; k++) {
    const inset = Math.round(k * lean), x0 = x - over + inset, x1 = x + w - 1 + over - inset;
    for (let xx = x0; xx <= x1; xx++) {
      let t = k > h * 0.62 ? 3 : 2; if (k <= 1) t = 1;
      let c = tile(g, R, t, kind, xx, h - 1 - k);
      if (k === h - 1) c = R[4]; else if (xx <= x0 + 1) c = R[Math.min(4, t + 1)]; else if (xx >= x1 - 1) c = R[Math.max(0, t - 1)];
      if (k === 0) c = R[0];
      g.set(xx, y + k, c);
    }
  }
}
// A pointed roof over a square or round tower.
function spire(g, x, y, w, h, R, o = {}) {
  const over = o.over ?? 1, x0 = x - over, W = w + over * 2;
  for (let k = 0; k < h; k++) {
    const f = 1 - k / h, inset = Math.round((1 - (o.round ? f ** 0.8 : f)) * (W / 2 - 0.4)), a = x0 + inset, b = x0 + W - 1 - inset;
    for (let xx = a; xx <= b; xx++) {
      const u = (xx - a) / Math.max(1, b - a);
      let t = u < 0.28 ? 4 : u < 0.55 ? 3 : u < 0.8 ? 2 : 1; if (k === 0) t = 0; else if ((k + (xx & 1)) % 3 === 0) t--;
      g.set(xx, y + k, R[Math.max(0, t)]);
    }
  }
  if (o.ball) g.set(x + (w >> 1), y + h, M.gold[3]);
}
// The flat roof of a block, seen from above behind its front, with a parapet.
function flat(g, x, y, w, d, R = M.concrete, o = {}) {
  g.rect(x, y, w, d, (i, j) => (j === d - 1 || i === 0 ? R[4] : j === 0 ? R[3] : i === w - 1 ? R[1] : o.floor ? o.floor[2 + ((i * 7 + j * 3) % 11 === 0 ? 1 : 0)] : R[2]));
}

// ---------- parts ----------
function win(g, x, y, w = 2, h = 3, o = {}) {
  if (o.frame !== null) g.rect(x - 1, y - 1, w + 2, h + 2, (o.frame || M.beam)[o.frame ? 3 : 2]);
  if (o.glass) g.rect(x, y, w, h, (i, j) => (i === 0 && j === h - 1 ? PANE[1] : PANE[0])); else g.rect(x, y, w, h, HOLE);
  if (o.sill) g.rect(x - 1, y - 1, w + 2, 1, o.sill[4]);
  if (o.box) { g.rect(x - 1, y - 1, w + 2, 1, M.leaf[2]); for (let i = -1; i <= w; i += 2) g.set(x + i, y, rgb(['#e8556a', '#f4d24a', '#f6f2ea'][(x + i) % 3 < 0 ? 0 : (x + i) % 3])); }
  if (o.shut) for (const i of [x - 2, x + w + 1]) g.rect(i, y, 1, h, o.shut[2]);
}
function door(g, x, y, w = 3, h = 5, o = {}) {
  g.rect(x - 1, y, w + 2, h + 1, (o.frame || M.beam)[o.frame ? 3 : 1]);
  g.rect(x, y, w, h, (i, j) => (o.open ? HOLE : (o.R || M.plank)[(i + 1) % 2 ? 2 : 1]));
  if (o.arch) { g.set(x - 1, y + h, null); g.rect(x, y + h, w, 1, (o.frame || M.stone)[4]); }
  if (!o.open && w > 2) g.set(x + w - 1, y + (h >> 1), M.gold[3]);
  if (o.step) g.rect(x - 1, y - 1, w + 2, 1, M.stone[4]);
}
function chimney(g, x, y, h = 6, R = M.stone) { g.rect(x, y, 3, h, (i, j) => R[i === 0 ? 4 : i === 1 ? 3 : 1]); g.rect(x - 1 + (h > 7 ? 1 : 0), y + h, h > 7 ? 3 : 5, 1, R[4]); g.rect(x, y + h, 3, 1, HOLE); g.vent = [x + 1, y + h + 1]; }
const barrel = (g, x, y) => { g.rect(x, y, 3, 4, (i, j) => (j === 1 ? M.metal[1] : M.plank[i === 0 ? 4 : i === 1 ? 3 : 1])); g.rect(x, y + 3, 3, 1, M.plank[4]); };
const crate = (g, x, y, s = 4) => g.rect(x, y, s, s, (i, j) => M.plank[i === 0 || j === s - 1 ? 4 : i === s - 1 || j === 0 ? 1 : i === j ? 1 : 3]);
const sack = (g, x, y) => { g.rect(x, y, 3, 3, (i, j) => M.sand[j === 2 ? 4 : i === 2 ? 2 : 3]); g.set(x + 1, y + 3, M.sand[2]); };
const woodpile = (g, x, y, w = 5) => { for (let j = 0; j < 4; j++) for (let i = 0; i < w; i++) g.set(x + i, y + j, (i + j) % 2 ? M.log[4] : M.log[1]); };
const bush = (g, x, y, w = 4, c = null) => { for (let i = 0; i < w; i++) { const h = 1 + Math.round(Math.sin((i + 0.5) / w * Math.PI) * 2); for (let j = 0; j < h; j++) g.set(x + i, y + j, M.leaf[j === h - 1 ? 3 + (i % 2) : i === w - 1 ? 1 : 2]); } if (c) { g.set(x + 1, y + 1, rgb(c)); g.set(x + w - 1, y, rgb(c)); } };
const flag = (g, x, y, h, _, w = 5) => { const R = g.flag; g.rect(x, y, 1, h, M.beam[1]); g.rect(x + 1, y + h - 4, w, 3, (i, j) => R[j === 0 ? 2 : i > w - 2 && j === 1 ? 3 : 4]); if (w > 4) g.set(x + w, y + h - 3, null); };
const banner = (g, x, y, w, h) => { const R = g.flag; g.rect(x, y, w, h, (i, j) => (j === h - 1 ? M.gold[3] : R[i === 0 ? 4 : i === w - 1 ? 2 : 3])); g.set(x + (w >> 1), y + (h >> 1), M.gold[4]); };
const awning = (g, x, y, w, R, d = 3) => { for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) g.set(x + i, y + j, ((i / 2) | 0) % 2 ? (j ? M.white[4] : M.white[2]) : R[j === d - 1 ? 4 : j ? 3 : 2]); };
const crenel = (g, x, y, w, R = M.stone) => { for (let i = 0; i < w; i++) if (i % 3 !== 2) { g.set(x + i, y, R[3]); g.set(x + i, y + 1, R[4]); } };
const lamp = (g, x, y) => { g.rect(x, y, 1, 7, M.metal[0]); g.rect(x - 1, y + 7, 3, 2, LIT[0]); g.rect(x - 1, y + 9, 3, 1, M.metal[0]); };
const disc = (g, cx, cy, rx, ry, fn) => { for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(rx); x <= rx; x++) { const d = (x / rx) ** 2 + (y / ry) ** 2; if (d <= 1) g.set(cx + x, cy + y, fn(x / rx, y / ry, d)); } };
function dome(g, cx, y, r, R, o = {}) {
  for (let j = 0; j <= r; j++) { const half = Math.sqrt(Math.max(0, 1 - (j / (r + 0.4)) ** 2)) * r; for (let i = -Math.round(half); i <= Math.round(half); i++) { const u = (i / (half + 0.5) + 1) / 2; let t = u < 0.25 ? 4 : u < 0.55 ? 3 : u < 0.82 ? 2 : 1; if (Math.abs(i) % 4 === 3) t = Math.max(0, t - 1); g.set(cx + i, y + j, R[t]); } }
  if (o.top !== false) { g.rect(cx, y + r, 1, 3, M.gold[3]); g.set(cx, y + r + 3, M.gold[4]); }
}

// What homes are made of in each era.
const HOUSE_WALL = ['log', 'log', 'plank', 0, 0, 0, 'brick', 'concrete', 'white'];
const ROOF_KIND = ['thatch', 'thatch', 'plank', 'tile', 'tile', 'tile', 'slate', 'metal', 'metal'];
const roofOf = (era, roof) => (era < 2 ? dyed(M.thatch, roof, era ? 0.5 : 0.35) : roof);
const plasterOf = (g, v) => PLASTER[((g.salt >> 3) + v) % PLASTER.length];

// ---------- the buildings ----------
// Each draws into g for an era, the roof tones R and a variant v (0-3); f: animation frame.
const DRAW = {
  hut(g, { era, R, v }) {
    const T = dyed(M.thatch, R, 0.3), H = dyed(M.hide, R, 0.18);
    if (v === 0) { // a round hut: wattle ring under a thatched cone
      wall(g, 3, 0, 10, 5, 'log'); door(g, 6, 0, 3, 5, { open: true });
      spire(g, 2, 4, 12, 12, T, { over: 2, round: true }); g.rect(7, 16, 2, 2, M.beam[2]); g.rect(1, 5, 14, 1, R[3]);
    } else if (v === 1) { // a hide tent on crossed poles
      for (let k = 0; k < 15; k++) { const half = Math.round((1 - k / 15) * 7.4); for (let i = -half; i <= half; i++) g.set(8 + i, k, i < 0 ? H[k % 5 === 4 ? 2 : i < -half + 2 ? 4 : 3] : H[k % 5 === 4 ? 0 : 1]); }
      for (let k = 0; k < 8; k++) { const half = Math.round((1 - k / 8) * 2.4); for (let i = -half; i <= half; i++) g.set(8 + i, k, HOLE); }
      for (let i = -5; i <= 5; i++) g.set(8 + i, 5 + (Math.abs(i) % 2), R[i < 0 ? 4 : 2]);
      g.set(7, 15, M.beam[3]); g.set(9, 15, M.beam[2]); g.set(6, 16, M.beam[3]); g.set(10, 16, M.beam[2]);
    } else if (v === 2) { // a little log hut
      wall(g, 3, 0, 10, 6, 'log'); door(g, 6, 0, 3, 5, { open: true });
      gable(g, 3, 6, 10, 5, 5, T, { kind: 'thatch', face: 'log', drop: 2 });
    } else { // a felt yurt with a coloured band
      dome(g, 8, 4, 7, M.hide, { top: false }); wall(g, 1, 0, 14, 5, M.hide, { tex: 'plaster', noEave: true });
      g.rect(1, 4, 14, 1, R[3]); for (let i = 1; i < 15; i += 2) g.set(i, 3, R[2]); door(g, 6, 0, 3, 4, { open: true }); g.rect(7, 11, 3, 1, M.beam[2]);
    }
  },
  house(g, { era, R, v }) {
    const m = HOUSE_WALL[era] || plasterOf(g, v), roof = roofOf(era, R), kind = ROOF_KIND[era], face = era >= 3 ? m : era === 2 ? 'plank' : 'log', base = era >= 2 ? 1 : 0, o = era >= 3 ? { timber: 5, flip: v & 1 } : {};
    if (v === 0) { // a gabled cottage with a side room under the long slope of its roof
      wall(g, 14, 0, 8, 7, m, { base }); win(g, 17, 3, 2, 2); chimney(g, 18, 12, 6); slope(g, 13, 7, 9, 7, roof, { kind, lean: 0.3 });
      wall(g, 2, 0, 13, 8, m, { base, ...o }); door(g, 5, 0, 3, 6); win(g, 11, 3, 2, 3);
      gable(g, 2, 8, 13, 8, 7, roof, { kind, face, frame: true }); win(g, 8, 10, 1, 2, { frame: null });
    } else if (v === 1) { // a longhouse, side on
      wall(g, 1, 0, 22, 8, m, { base, ...o }); door(g, 10, 0, 3, 6); win(g, 4, 3, 2, 3); win(g, 17, 3, 2, 3);
      chimney(g, 4, 16, 6); slope(g, 1, 8, 22, 12, roof, { kind });
      if (era >= 2) { g.rect(14, 11, 5, 4, M.plank[3]); win(g, 16, 12, 1, 2, { frame: null }); gable(g, 14, 14, 5, 3, 2, roof, { kind, over: 1, face }); }
      if (era < 3) woodpile(g, 18, 0, 5); else bush(g, 1, 0, 5, '#e8556a');
    } else if (v === 2) { // an L of two wings
      wall(g, 8, 3, 15, 8, m, { base }); win(g, 18, 6, 2, 3); chimney(g, 17, 18, 5); slope(g, 8, 11, 15, 11, roof, { kind });
      wall(g, 1, 0, 11, 8, m, { base, ...o }); door(g, 5, 0, 3, 6); gable(g, 1, 8, 11, 7, 8, roof, { kind, face, frame: true }); win(g, 6, 10, 1, 2, { frame: null });
      barrel(g, 14, 0); bush(g, 18, 1, 5);
    } else { // a broad gable with a porch
      wall(g, 3, 0, 17, 9, m, { base, ...o }); door(g, 10, 0, 3, 6); win(g, 5, 3, 2, 3); win(g, 16, 3, 2, 3);
      chimney(g, 16, 16, 6); gable(g, 3, 9, 17, 9, 6, roof, { kind, face, frame: true }); win(g, 11, 12, 2, 2);
      g.rect(8, 0, 1, 7, M.beam[2]); g.rect(14, 0, 1, 7, M.beam[2]); slope(g, 8, 7, 7, 3, roof, { kind, over: 1, lean: 0 });
      sack(g, 0, 0); barrel(g, 20, 0);
    }
  },
  stone_house(g, { era, R, v }) { // stone below, timber frame above
    const p = plasterOf(g, v), kind = 'tile', up = era >= 6 ? 'brick' : p, o = era >= 6 ? {} : { timber: 5, flip: v & 1 };
    if (v === 0) {
      wall(g, 14, 0, 8, 9, 'stone'); door(g, 17, 0, 3, 5, { open: true, frame: M.stone }); slope(g, 13, 9, 9, 8, R, { kind, lean: 0.3 });
      wall(g, 2, 0, 13, 7, 'stone'); wall(g, 1, 7, 15, 8, up, o); door(g, 5, 0, 3, 5, { arch: 1 }); win(g, 11, 2, 2, 3, { frame: M.stone }); win(g, 4, 9, 2, 3, { box: 1 }); win(g, 11, 9, 2, 3);
      chimney(g, 17, 14, 9); gable(g, 1, 15, 15, 9, 7, R, { kind, face: up, frame: true }); win(g, 8, 18, 1, 2, { frame: null });
    } else if (v === 1) {
      wall(g, 1, 0, 22, 7, 'stone'); wall(g, 0, 7, 24, 7, up, o); door(g, 10, 0, 4, 5, { arch: 1 }); for (const x of [4, 18]) win(g, x, 2, 2, 3, { frame: M.stone }); for (const x of [3, 9, 14, 20]) win(g, x, 9, 2, 3, { box: x === 9 });
      chimney(g, 18, 22, 7); slope(g, 0, 14, 24, 12, R, { kind }); for (const x of [4, 14]) { g.rect(x, 17, 4, 4, p[3]); win(g, x + 1, 18, 2, 2, { frame: null }); gable(g, x, 20, 4, 3, 2, R, { kind, over: 1, face: p }); }
    } else if (v === 2) { // a corner house with a round stair tower
      wall(g, 7, 0, 16, 7, 'stone'); wall(g, 7, 7, 16, 7, up, o); win(g, 11, 2, 2, 3, { frame: M.stone }); win(g, 18, 2, 2, 3, { frame: M.stone }); win(g, 12, 9, 2, 3); win(g, 18, 9, 2, 3, { box: 1 });
      chimney(g, 17, 22, 6); slope(g, 7, 14, 16, 11, R, { kind }); wall(g, 1, 0, 8, 18, 'stone'); door(g, 4, 0, 3, 5, { arch: 1 }); win(g, 4, 11, 1, 3, { frame: M.stone }); spire(g, 1, 18, 8, 12, R, { ball: 1 });
    } else { // an inn: two gables side by side, a hanging sign
      wall(g, 1, 0, 22, 7, 'stone'); wall(g, 1, 7, 22, 6, up, o); door(g, 11, 0, 3, 5); for (const x of [4, 18]) win(g, x, 2, 2, 3, { frame: M.stone }); for (const x of [5, 17]) win(g, x, 8, 2, 3);
      chimney(g, 10, 20, 6); gable(g, 12, 13, 11, 8, 6, R, { kind, face: up, frame: true }); gable(g, 1, 13, 11, 8, 6, R, { kind, face: up, frame: true }); g.rect(15, 6, 4, 1, M.beam[1]); g.rect(17, 3, 3, 3, M.gold[2]); barrel(g, 20, 0); barrel(g, 0, 0);
    }
  },
  townhouse(g, { era, R, v }) { // two narrow houses sharing a wall, stepped or curved gables
    const one = (x, w, h, p, dark, s) => {
      wall(g, x, 0, w, h, p, { noEave: true }); g.rect(x, 0, w, 1, M.stone[2]); g.rect(x, 8, w, 1, M.stone[4]);
      for (let y = 10; y < h - 3; y += 6) for (let i = x + 2; i < x + w - 2; i += 4) win(g, i, y, 2, 3, { sill: M.stone, frame: null });
      if (s === 0) { slope(g, x, h, w, 8, R, { over: 0, lean: 0.1 }); for (let k = 0; k < 4; k++) { const a = x + k * 1.4, b = x + w - k * 1.4; g.rect(Math.round(a), h + k * 2, Math.round(b - a), 2, (i, j) => p[j ? 4 : 3]); } g.rect(x + (w >> 1) - 1, h + 2, 2, 3, HOLE); }
      else if (s === 1) gable(g, x, h, w, 7, 5, R, { face: p, over: 1, trim: M.marble });
      else { slope(g, x, h, w, 10, R, { over: 0, lean: 0.18 }); g.rect(x + (w >> 1) - 2, h + 2, 4, 4, p[4]); g.rect(x + (w >> 1) - 1, h + 3, 2, 2, HOLE); g.rect(x + (w >> 1) - 2, h + 6, 4, 1, R[1]); }
      if (dark) door(g, x + 3, 0, 3, 6, { frame: M.stone, R: R }); else { g.rect(x + 1, 1, w - 2, 5, (i, j) => (i % 3 === 2 ? M.beam[2] : PANE[j > 3 ? 1 : 0])); awning(g, x, 6, w, R); }
    };
    const a = PLASTER[(g.salt + v) % 4], b = era >= 6 ? M.brick : PLASTER[(g.salt + v + 1 + (v & 1)) % 4], w1 = v & 1 ? 12 : 10;
    chimney(g, v & 1 ? 17 : 3, 30, 8); one(1 + w1, 22 - w1, v & 2 ? 27 : 22, b, v & 1, (v + 1) % 3); one(1, w1, v & 2 ? 21 : 27, a, !(v & 1), v % 3);
  },
  tenement(g, { era, R, v }) { // brick floors over a row of shops, a flat roof with tanks and washing
    const W = 22, h = [31, 35, 27, 31][v];
    wall(g, 1, 0, W, h, v === 2 ? M.sand : 'brick', { noEave: true, tex: 'brick' });
    for (let y = 9; y < h - 3; y += 6) for (let x = 3; x < 22; x += 5) win(g, x, y, 2, 3, { sill: M.marble, frame: null });
    g.rect(0, h - 1, W + 2, 2, M.marble[3]); g.rect(0, h - 1, W + 2, 1, M.marble[1]); g.rect(1, 7, W, 1, M.marble[2]);
    g.rect(2, 0, 7, 6, (i, j) => (i % 3 === 2 ? M.beam[1] : PANE[j > 3 ? 1 : 0])); g.rect(15, 0, 7, 6, (i, j) => (i % 3 === 0 ? M.beam[1] : PANE[j > 3 ? 1 : 0])); door(g, 11, 0, 2, 6, { frame: M.marble }); awning(g, 1, 6, 9, R); awning(g, 14, 6, 9, R);
    flat(g, 1, h + 1, W, 7, v === 2 ? M.sand : M.brick, { floor: M.dark });
    if (v & 1) for (let y = 10, k = 0; y < h - 4; y += 6, k++) { g.rect(16, y - 1, 6, 1, M.metal[1]); for (let i = 0; i < 5; i++) g.set(16 + (k % 2 ? i : 5 - i), y + i, M.metal[1]); }
    g.rect(14, h + 4, 5, 6, (i, j) => M.plank[i === 0 ? 4 : i === 4 ? 1 : 3]); spire(g, 14, h + 10, 5, 3, M.metal, { over: 0 }); chimney(g, 4, h + 3, 6, M.brick); if (v !== 2) { g.rect(8, h + 5, 5, 1, M.white[2]); g.rect(9, h + 3, 2, 2, R[4]); g.rect(12, h + 3, 1, 2, M.white[4]); }
  },
  apartment(g, { R, v }) { // a slab of flats: balconies in the kingdom's colour
    const h = [41, 47, 37, 43][v], W = 22, m = v & 1 ? 'white' : 'concrete';
    wall(g, 1, 0, W, h, m, { noEave: true });
    for (let y = 8; y < h - 3; y += 5) { for (const x of v & 1 ? [3, 13] : [3, 9, 15]) g.rect(x, y, v & 1 ? 7 : 5, 3, (i, j) => (i % 3 === 2 ? M.metal[1] : PANE[j === 2 ? 1 : 0])); for (const x of v & 1 ? [3, 13] : [3, 15]) g.rect(x - 1, y - 1, v & 1 ? 9 : 7, 1, (y / 5 + x) % 2 < 1 ? R[4] : M.white[4]); }
    g.rect(8, 0, 8, 6, (i, j) => (i === 3 || i === 4 ? PANE[1] : PANE[0])); g.rect(6, 6, 12, 1, R[4]); g.rect(6, 5, 12, 1, R[2]); bush(g, 1, 0, 5); bush(g, 18, 0, 5);
    flat(g, 1, h, W, 8, M[m], { floor: M.concrete }); g.rect(4, h + 3, 5, 4, (i, j) => M.metal[j === 3 ? 4 : i === 4 ? 1 : 2]); g.rect(14, h + 2, 6, 5, (i, j) => M.concrete[j === 4 ? 4 : i === 5 ? 1 : 3]); g.rect(11, h + 3, 1, 8, M.metal[2]); g.rect(9, h + 9, 5, 1, M.metal[3]);
  },
  tower(g, { R, v }) { // glass flats with sky gardens
    const h = [66, 76, 58, 70][v], W = 20, x = 2;
    wall(g, x, 0, W, h, 'glass', { noEave: true });
    if (v & 1) for (let y = 7; y < h; y += 4) g.rect(x, y, W, 1, (i) => M.white[i > W - 4 ? 2 : 4]); else for (let i = x; i < x + W; i += 5) g.rect(i, 0, 1, h, M.white[3]);
    for (let y = 14 + v * 3; y < h - 8; y += 17) g.rect(v & 2 ? x : x + W - 8, y, 8, 3, (i, j) => (j ? M.leaf[2 + ((i + j) % 2)] : M.white[4]));
    g.rect(x, 0, 2, h, M.glass[4]); g.rect(x + 5, 0, 10, 6, (i, j) => (i % 4 === 3 ? M.metal[1] : LIT[0])); g.rect(x + 3, 6, 14, 1, R[4]);
    flat(g, x, h, W, 7, M.white, { floor: v & 1 ? M.leaf : M.concrete }); wall(g, x + 4, h + 3, 11, v & 2 ? 10 : 6, 'glass', { noEave: true }); g.rect(x + 4, h + (v & 2 ? 13 : 9), 11, 1, R[4]); g.rect(x + 9, h + (v & 2 ? 14 : 10), 1, 7, M.metal[3]); g.set(x + 9, h + (v & 2 ? 21 : 17), rgb('#ff4a3a'));
  },
  storage_pit(g, { R, v }) { // a thatched store on posts over sacks and baskets
    g.rect(1, 0, 14, 3, (i, j) => M.soil[(i + j) % 5 === 0 ? 1 : 2]); sack(g, 3, 1); sack(g, 6, 1); sack(g, 5, 4); crate(g, 10, 1, 4); for (const x of [1, 14]) g.rect(x, 0, 1, 10, M.beam[2]);
    slope(g, 1, 9, 14, 7, dyed(M.thatch, R, 0.25), { kind: 'thatch', over: 1, lean: 0.3 });
  },
  granary(g, { era, R, v }) { // a barn: big doors, hay in the loft
    const m = era >= 3 ? 'stone' : 'plank';
    for (const x of [3, 10, 18]) g.rect(x, 0, 2, 3, M.stone[2]); wall(g, 2, 2, 19, 10, m, { posts: 1 }); wall(g, 2, 2, 19, 10, m === 'stone' ? 'stone' : five('#3e1712', '#612419', '#843625', '#a34d36', '#bd6b50'), { tex: m, posts: 1 });
    g.rect(7, 2, 9, 8, (i, j) => (i === 0 || i === 8 || j === 7 || i === 4 ? M.plank[4] : i === j || 8 - i === j ? M.plank[4] : M.plank[1]));
    gable(g, 2, 12, 19, 10, 8, roofOf(era, R), { kind: ROOF_KIND[era], face: m, frame: true }); g.rect(9, 14, 5, 4, HOLE); g.rect(9, 14, 5, 2, (i, j) => M.thatch[3 + ((i + j) % 2)]);
    for (let k = 0; k < 4; k++) g.rect(19 + (k === 3 ? 1 : 0), k, k === 3 ? 3 : 5, 1, M.thatch[k === 3 ? 4 : 3 - (k % 2)]); sack(g, 0, 0);
  },
  warehouse(g, { R }) {
    wall(g, 1, 0, 30, 14, 'brick'); for (const x of [4, 18]) g.rect(x, 0, 9, 9, (i, j) => (j === 8 || i === 0 || i === 8 ? M.beam[2] : M.metal[j % 2 ? 2 : 3]));
    for (let k = 0; k < 3; k++) gable(g, 1 + k * 10, 14, 10, 6, 7, R, { kind: 'slate', over: 0, face: 'brick', drop: 0 }); for (let k = 0; k < 3; k++) win(g, 5 + k * 10, 15, 2, 2, { glass: 1 }); crate(g, 13, 0, 5); crate(g, 14, 5, 4); barrel(g, 28, 0);
  },
  well(g, { era, R }) {
    disc(g, 8, 3, 6.4, 3.6, (x, y, d) => (d > 0.5 ? M.stone[y > 0 ? 4 : x < 0 ? 3 : 2] : M.water[y > 0 ? 1 : 2])); g.rect(2, 0, 13, 2, (i) => M.stone[i % 4 === 3 ? 1 : i < 5 ? 3 : 2]);
    g.rect(2, 3, 1, 9, M.beam[3]); g.rect(14, 3, 1, 9, M.beam[2]); g.rect(3, 10, 11, 1, M.beam[1]); g.rect(8, 5, 1, 5, M.sand[4]); g.rect(7, 4, 3, 2, M.plank[3]); gable(g, 3, 11, 11, 4, 4, roofOf(era, R), { kind: ROOF_KIND[era], over: 2 });
  },
  windmill(g, { era, R, f }) {
    const m = era >= 3 ? 'white' : 'plank', RR = M[m];
    for (let k = 0; k < 24; k++) { const inset = Math.round(k * 0.13); for (let x = 4 + inset; x < 20 - inset; x++) { const u = (x - 4 - inset) / (16 - inset * 2); g.set(x, k, k < 3 ? M.stone[u < 0.5 ? 3 : 1 + (x % 2)] : RR[u < 0.2 ? 4 : u < 0.6 ? (k % 4 === 3 ? 2 : 3) : u < 0.85 ? 2 : 1]); } }
    door(g, 10, 0, 3, 6); win(g, 11, 12, 2, 3); spire(g, 6, 24, 12, 9, roofOf(era, R), { over: 1, round: true });
    const cx = 12, cy = 25, L = 13;
    for (let q = 0; q < 4; q++) { const a = (q / 4 + f / 16) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a); for (let k = 1; k <= L; k++) { for (let s = 1; s <= 3; s++) if (k > 3) g.set(cx + dx * k - dy * s, cy + dy * k + dx * s, k % 3 === 0 || s === 3 ? M.sand[2] : M.white[4]); g.set(cx + dx * k, cy + dy * k, M.beam[2]); } }
    g.rect(cx - 1, cy - 1, 3, 3, M.beam[1]); g.set(cx, cy, M.beam[4]);
  },
  dock(g, { era, R, v }) { // a pier on piles with a boathouse and a boat
    for (const x of [1, 8, 15, 22]) g.rect(x, -2, 1, 5, M.beam[1]);
    g.rect(0, 2, 24, 9, (i, j) => (j === 0 ? M.plank[0] : j === 1 ? M.plank[1] : i % 4 === 3 ? M.plank[1] : g.rnd(i >> 2, 2) < 0.4 ? M.plank[2] : M.plank[3]));
    wall(g, 1, 8, 11, 7, era >= 4 ? 'stone' : 'plank'); door(g, 5, 8, 3, 5); gable(g, 1, 15, 11, 6, 6, roofOf(era, R), { kind: ROOF_KIND[era] }); crate(g, 13, 7, 4); barrel(g, 18, 6); sack(g, 13, 3); lamp(g, 22, 8);
    if (v & 1) { g.rect(15, -2, 9, 3, (i, j) => M.log[j === 2 ? 4 : i === 0 || i === 8 ? 1 : 2]); g.rect(19, 1, 1, 13, M.beam[2]); for (let k = 0; k < 9; k++) g.rect(20, 3 + k, Math.max(1, Math.round((9 - k) * 0.6)), 1, k % 3 === 1 ? R[4] : M.white[4]); }
  },
  mine(g, { R }) {
    for (let k = 0; k < 17; k++) { const half = 12 - k * k * 0.034 - (k > 12 ? (k - 12) * 1.1 : 0); for (let x = Math.round(12 - half); x < 12 + half; x++) { const u = (x - 12 + half) / (half * 2), n = g.rnd(x >> 1, k >> 1); g.set(x, k, M.dark[Math.max(0, Math.min(4, (u < 0.3 ? 4 : u < 0.65 ? 3 : 2) - (n < 0.35 ? 1 : 0) + (k > 13 ? 1 : 0)))]); } }
    g.rect(7, 0, 9, 9, HOLE); g.rect(6, 0, 2, 10, M.plank[3]); g.rect(15, 0, 2, 10, M.plank[2]); g.rect(5, 9, 13, 2, (i, j) => M.plank[j ? 4 : 2]); g.rect(11, 6, 1, 2, LIT[0]);
    g.rect(8, 0, 7, 1, M.metal[2]); g.rect(16, 1, 7, 4, (i, j) => M.metal[j === 3 ? 3 : i === 0 ? 3 : 1]); for (let i = 0; i < 7; i++) g.set(16 + i, 5, [M.gold[3], M.stone[3], M.gold[2], rgb('#c8703a')][i % 4]); g.set(17, 0, INK); g.set(21, 0, INK); flag(g, 3, 9, 9, R, 4);
  },
  bonfire(g, { f }) {
    disc(g, 8, 4, 7, 4, (x, y, d) => (d > 0.62 ? M.stone[(Math.round(Math.atan2(y, x) * 3) & 1) ? 3 : 2] : M.soil[1])); for (let i = 0; i < 9; i++) { g.set(4 + i, 3 + (i >> 1), M.log[3]); g.set(12 - i, 3 + (i >> 1), M.log[2]); g.set(4 + i, 2 + (i >> 1), M.log[1]); }
    const H = [10, 12, 9, 11][f % 4], s = [0, 1, 0, -1][f % 4];
    for (let k = 0; k < H; k++) { const half = Math.sin(Math.min(1, (k + 2) / H) * Math.PI) * 3.6; for (let i = -Math.round(half); i <= Math.round(half); i++) { const d = Math.abs(i) / (half + 0.6) + k / H * 0.6; g.set(8 + i + (k > H * 0.55 ? s : 0), 4 + k, M.fire[d < 0.4 ? 4 : d < 0.7 ? 3 : d < 1 ? 2 : 1]); } }
  },
  fountain(g, { era, f }) {
    disc(g, 12, 6, 11.6, 6.4, (x, y, d) => (d > 0.72 ? M.marble[y > 0.2 ? 3 : x < 0 ? 4 : 2] : M.water[(Math.round((x + y) * 9) + f) % 4 === 0 ? 3 : y > 0 ? 1 : 2])); g.rect(1, 2, 23, 1, (i) => M.marble[i < 11 ? 2 : 1]);
    g.rect(10, 6, 4, 6, (i) => M.marble[i === 0 ? 4 : i === 3 ? 1 : 3]); disc(g, 12, 12, 5.4, 2.2, (x, y, d) => (d > 0.5 ? M.marble[y > 0 ? 3 : 4] : M.water[3])); g.rect(11, 13, 2, 5, (i) => M.marble[i ? 2 : 4]); g.rect(11, 18, 2, 2, era >= 5 ? M.gold[3] : M.marble[4]);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) g.set(12 + s * (1 + k), 19 - ((k * k) >> 1) + ((f + k) % 2), M.water[4]); for (const s of [-1, 1]) for (let k = 0; k < 4; k++) g.set(12 + s * 6, 11 - k - (f % 2), M.water[k % 2 ? 4 : 3]);
  },
  shrine(g, { era, R, v }) {
    if (era < 3) { // a carved pole among standing stones
      for (const [x, h] of [[1, 6], [13, 7], [4, 4], [11, 4]]) g.rect(x, 0, 2, h, (i, j) => M.stone[j === h - 1 ? 4 : i ? 1 : 3]); g.rect(6, 0, 4, 17, (i, j) => M.log[i === 0 ? 4 : i === 3 ? 1 : 3]); for (const y of [4, 9, 14]) { g.rect(6, y, 4, 2, R[3]); g.set(7, y + 2, INK); g.set(9, y + 2, INK); } g.rect(3, 13, 10, 2, R[2]); g.rect(3, 14, 10, 1, R[4]); g.set(7, 17, M.gold[3]); g.set(8, 17, M.gold[3]);
    } else { wall(g, 3, 0, 10, 8, 'stone'); door(g, 6, 0, 3, 6, { arch: 1 }); gable(g, 3, 8, 10, 6, 6, R); g.rect(7, 19, 2, 5, M.gold[3]); g.rect(6, 21, 4, 1, M.gold[3]); bush(g, 0, 0, 3, '#f4d24a'); bush(g, 13, 0, 3, '#e8556a'); }
  },
  temple(g, { R }) {
    for (let k = 0; k < 3; k++) g.rect(k, k, 32 - k * 2, 1, M.marble[k === 0 ? 1 : 2 + k]); wall(g, 4, 3, 24, 13, 'marble'); g.rect(4, 3, 24, 13, (i, j) => M.marble[1 + (j > 9 ? 0 : 1)]); door(g, 14, 3, 5, 9, { open: true, frame: M.gold });
    for (let x = 2; x < 31; x += 5) { g.rect(x, 3, 3, 13, (i) => M.marble[i === 0 ? 4 : i === 1 ? 3 : 1]); g.rect(x - 1, 15, 5, 1, M.marble[4]); g.rect(x - 1, 3, 5, 1, M.marble[3]); }
    g.rect(1, 16, 30, 2, (i, j) => M.marble[j ? 4 : 2]); gable(g, 1, 18, 30, 9, 9, R, { face: M.marble, over: 1, trim: M.marble, drop: 0 }); disc(g, 16, 21, 2.6, 2.2, () => M.gold[3]); g.rect(15, 36, 3, 3, M.gold[3]);
  },
  cathedral(g, { R }) {
    slope(g, 8, 24, 24, 18, R, { over: 0, lean: 0.06 }); wall(g, 9, 0, 22, 30, 'stone', { noEave: true }); gable(g, 9, 30, 22, 13, 12, R, { face: 'stone', over: 0 });
    door(g, 17, 0, 6, 11, { arch: 1, frame: M.marble }); g.rect(16, 11, 8, 2, M.marble[4]); disc(g, 20, 21, 5.2, 5.2, (x, y, d) => (d > 0.78 ? M.marble[4] : [rgb('#c8443a'), rgb('#3a6ac8'), rgb('#e8b83a'), rgb('#3a9a6a')][(Math.floor((Math.atan2(y, x) / Math.PI + 1) * 4) + (d > 0.3 ? 1 : 0)) % 4]));
    for (const x of [0, 31]) { wall(g, x, 0, 9, 42, 'stone', { noEave: true }); for (const y of [8, 20, 31]) { win(g, x + 3, y, 3, 6, { frame: M.marble }); } g.rect(x - 1, 41, 11, 2, M.marble[3]); crenel(g, x, 43, 9); spire(g, x, 43, 9, 22, R); g.rect(x + 4, 65, 1, 4, M.gold[3]); g.rect(x + 3, 67, 3, 1, M.gold[3]); }
    for (const x of [10, 28]) banner(g, x, 12, 2, 8, R);
  },
  market(g, { R, v }) {
    g.rect(0, 0, 32, 30, (i, j) => ((i ^ j) & 3 ? null : M.sand[1])); const goods = [['#d8443a', '#e88a3a'], ['#e8c43a', '#8ab83a'], ['#4a8ad0', '#c8d8e0'], ['#a86ad0', '#e8c8a0']];
    for (let k = 3; k >= 0; k--) { // back row first
      const x = (k % 2) * 16 + 1, y = (k >> 1) * 15, G = goods[(k + v) % 4];
      g.rect(x + 1, y, 1, 10, M.beam[2]); g.rect(x + 12, y, 1, 10, M.beam[1]); g.rect(x + 1, y + 1, 12, 4, (i, j) => (j === 3 ? M.plank[4] : M.plank[i % 4 === 3 ? 1 : 2])); for (let i = 0; i < 10; i++) g.set(x + 2 + i, y + 5 + (i % 3 === 1 ? 1 : 0), rgb(G[(i / 5) | 0]));
      const C = k % 3 === 0 ? R : k % 3 === 1 ? M.white : dyed(R, M.white, 0.5); for (let j = 0; j < 7; j++) for (let i = 0; i < 14; i++) { const s = ((i / 2) | 0) % 2; if (j === 0 && i % 4 > 1) continue; g.set(x + i, y + 8 + j, s ? M.white[j === 6 ? 4 : j < 2 ? 2 : 3] : C === M.white ? R[j < 2 ? 1 : 2] : C[j === 6 ? 4 : j < 2 ? 2 : 3]); }
    }
    crate(g, 14, 0, 4); barrel(g, 29, 13); sack(g, 14, 14);
  },
  blacksmith(g, { era, R, f }) {
    wall(g, 12, 0, 11, 10, 'stone'); win(g, 18, 3, 2, 3, { frame: M.stone }); wall(g, 1, 0, 12, 9, 'stone'); g.rect(2, 0, 9, 8, HOLE); g.rect(4, 0, 6, 4, (i, j) => (j < 2 ? M.stone[2] : M.fire[(i + f) % 3 ? 2 : 3])); g.rect(5, 4, 3, 2, M.fire[1 + (f % 2)]);
    chimney(g, 15, 16, 12); slope(g, 1, 9, 22, 11, roofOf(era, R), { kind: ROOF_KIND[era] }); g.rect(12, 0, 6, 1, M.metal[1]); g.rect(11, 2, 7, 2, (i, j) => M.metal[j ? 4 : 2]); g.rect(13, 1, 3, 1, M.metal[1]); g.rect(21, 0, 1, 8, M.beam[3]); g.rect(20, 6, 3, 2, M.metal[4]); woodpile(g, 0, 0, 2);
  },
  watchtower(g, { era, R }) {
    if (era < 4) { for (const x of [2, 12]) g.rect(x, 0, 2, 26, (i) => M.log[i ? 1 : 4]); for (let y = 2; y < 24; y += 8) for (let k = 0; k < 9; k++) { g.set(3 + k, y + k * 0.8, M.log[2]); g.set(12 - k, y + k * 0.8, M.log[1]); } g.rect(6, 0, 3, 25, (i, j) => (i === 1 ? (j % 3 === 0 ? M.plank[4] : null) : M.plank[2])); g.rect(0, 24, 16, 3, (i, j) => M.plank[j === 2 ? 4 : i % 3 === 2 ? 1 : 3]); }
    else { wall(g, 2, 0, 12, 26, 'stone', { noEave: true }); door(g, 6, 0, 3, 6, { arch: 1 }); win(g, 7, 13, 1, 4, { frame: M.stone }); g.rect(1, 25, 14, 2, M.stone[4]); }
    g.rect(1, 27, 14, 4, (i, j) => (j < 2 || i < 1 || i > 12 ? (era < 4 ? M.plank[i % 3 === 2 ? 1 : 3] : M.stone[3]) : HOLE)); spire(g, 1, 31, 14, 10, roofOf(era, R)); flag(g, 8, 40, 8, R);
  },
  barracks(g, { era, R }) {
    wall(g, 1, 0, 30, 9, 'stone'); wall(g, 1, 9, 30, 6, era >= 6 ? 'brick' : PLASTER[0], era >= 6 ? {} : { timber: 6 }); door(g, 14, 0, 4, 7, { arch: 1 }); for (const x of [4, 9, 21, 26]) { win(g, x, 3, 2, 3, { frame: M.stone }); win(g, x, 10, 2, 3); }
    slope(g, 1, 15, 30, 12, R); for (const x of [6, 22]) { g.rect(x, 18, 5, 4, M.stone[3]); g.rect(x + 1, 19, 3, 2, HOLE); gable(g, x, 21, 5, 3, 2, R, { over: 1, face: 'stone' }); } for (const x of [12, 19]) banner(g, x, 7, 2, 6, R); flag(g, 2, 25, 11, R); flag(g, 29, 25, 11, R);
    g.rect(30, 0, 1, 7, M.beam[3]); g.rect(28, 4, 5, 1, M.beam[2]); disc(g, 30, 7, 1.6, 1.6, () => M.thatch[3]);
  },
  castle(g, { R }) {
    // the keep behind, then the wall, gatehouse and corner towers
    wall(g, 17, 18, 22, 30, 'stone', { noEave: true }); crenel(g, 17, 48, 22); for (const x of [21, 27, 33]) for (const y of [30, 40]) win(g, x, y, 2, 4, { frame: M.stone }); spire(g, 22, 50, 12, 15, R); flag(g, 28, 64, 9, R, 7); banner(g, 24, 24, 3, 10, R); banner(g, 30, 24, 3, 10, R);
    for (const x of [6, 42]) { wall(g, x, 16, 8, 30, 'stone', { noEave: true }); g.rect(x - 1, 45, 10, 2, M.stone[4]); spire(g, x, 47, 8, 13, R); win(g, x + 3, 36, 2, 4, { frame: M.stone }); }
    wall(g, 5, 0, 46, 20, 'stone', { noEave: true }); g.rect(5, 19, 46, 2, (i, j) => M.stone[j ? 2 : 4]); crenel(g, 5, 21, 46); for (const x of [15, 39]) for (const y of [9]) win(g, x, y, 1, 4, { frame: M.stone });
    wall(g, 19, 0, 18, 27, 'stone', { noEave: true }); crenel(g, 19, 27, 18); g.rect(18, 26, 20, 1, M.stone[4]); door(g, 24, 0, 8, 13, { open: true, frame: M.stone, arch: 1 }); for (let x = 25; x < 32; x += 2) g.rect(x, 4, 1, 9, M.metal[2]); g.rect(24, 8, 8, 1, M.metal[2]); banner(g, 20, 13, 3, 9, R); banner(g, 33, 13, 3, 9, R); disc(g, 28, 20, 2.6, 2.6, () => M.gold[2]);
    for (const x of [0, 46]) { wall(g, x, 0, 10, 29, 'stone', { noEave: true }); g.rect(x - 1, 28, 12, 2, M.stone[4]); crenel(g, x, 30, 10); spire(g, x, 31, 10, 15, R); win(g, x + 4, 18, 2, 4, { frame: M.stone }); win(g, x + 4, 7, 2, 4, { frame: M.stone }); flag(g, x + 5, 45, 7, R, 4); }
    bush(g, 11, 0, 6); bush(g, 40, 0, 6);
  },
  town_hall(g, { era, R }) {
    const p = era >= 6 ? 'brick' : PLASTER[0]; wall(g, 1, 0, 30, 20, p, { noEave: true }); g.rect(1, 0, 30, 9, (i, j) => (i % 6 < 4 && j < 7 && !(j === 6 && (i % 6 === 0 || i % 6 === 3)) ? HOLE : M.marble[i % 6 === 4 ? 4 : j > 6 ? 3 : 2])); for (let x = 4; x < 30; x += 6) win(g, x, 12, 2, 4, { sill: M.marble, shut: R });
    g.rect(0, 9, 32, 1, M.marble[4]); g.rect(0, 20, 32, 1, M.marble[4]); slope(g, 1, 21, 30, 10, R, { over: 0, lean: 0.5 });
    wall(g, 12, 20, 9, 21, p, { noEave: true }); g.rect(11, 40, 11, 2, M.marble[4]); disc(g, 16, 34, 3.4, 3.4, (x, y, d) => (d > 0.7 ? M.gold[2] : M.white[4])); g.rect(16, 34, 1, 3, INK); g.rect(16, 34, 2, 1, INK); spire(g, 12, 42, 9, 13, R); flag(g, 16, 54, 9, R); door(g, 14, 0, 5, 7, { frame: M.marble, R }); banner(g, 9, 11, 2, 7, R); banner(g, 21, 11, 2, 7, R);
  },
  school(g, { era, R }) {
    const m = era >= 6 ? 'brick' : era >= 3 ? PLASTER[0] : 'plank'; wall(g, 1, 0, 22, 11, m, { base: 2 }); for (const x of [3, 7, 16, 20]) win(g, x, 4, 2, 4, { sill: M.marble }); door(g, 11, 0, 3, 7, { R }); slope(g, 1, 11, 22, 10, R);
    wall(g, 9, 17, 6, 8, M.white, { tex: 'white', noEave: true }); g.rect(11, 19, 2, 4, HOLE); g.rect(11, 20, 2, 2, M.gold[3]); spire(g, 9, 25, 6, 7, R); g.rect(17, 0, 6, 3, (i, j) => (j === 2 ? M.plank[4] : null)); bush(g, 1, 0, 4, '#f4d24a');
  },
  library(g, { R }) {
    for (let k = 0; k < 3; k++) g.rect(k, k, 32 - k * 2, 1, M.marble[2 + (k >> 1)]); wall(g, 3, 3, 26, 13, 'sand', { noEave: true }); for (let x = 4; x < 29; x += 5) g.rect(x, 3, 3, 13, (i) => M.marble[i === 0 ? 4 : i === 1 ? 3 : 1]); door(g, 14, 3, 4, 8, { frame: M.gold, R }); g.rect(2, 16, 28, 2, (i, j) => M.marble[j ? 4 : 2]); flat(g, 3, 18, 26, 4, M.marble); wall(g, 9, 20, 14, 4, 'marble', { noEave: true }); dome(g, 16, 24, 7, R); for (const x of [4, 26]) g.rect(x, 22, 2, 4, M.marble[4]);
  },
  university(g, { era, R }) {
    const m = era >= 6 ? 'brick' : 'sand'; for (const x of [1, 34]) { wall(g, x, 0, 13, 19, m, { base: 2, noEave: true }); for (let i = x + 2; i < x + 12; i += 4) for (const y of [4, 12]) win(g, i, y, 2, 4, { sill: M.marble }); g.rect(x - 1, 19, 15, 1, M.marble[4]); gable(g, x, 20, 13, 7, 7, R, { face: m, over: 1, trim: M.marble, drop: 0 }); }
    wall(g, 12, 0, 24, 21, m, { base: 2, noEave: true }); for (const i of [14, 31]) for (const y of [4, 12]) win(g, i, y, 2, 4, { sill: M.marble }); g.rect(11, 21, 26, 1, M.marble[4]); slope(g, 12, 22, 24, 5, R, { over: 0, lean: 0.6 });
    for (let k = 0; k < 2; k++) g.rect(17 + k, k, 14 - k * 2, 1, M.marble[3 + k]); g.rect(18, 2, 12, 14, HOLE); for (let x = 18; x < 30; x += 4) g.rect(x, 2, 2, 14, (i) => M.marble[i ? 2 : 4]); gable(g, 17, 16, 14, 5, 3, R, { face: M.marble, over: 1, trim: M.marble, drop: 0 }); wall(g, 18, 26, 12, 6, 'marble', { noEave: true }); for (let x = 20; x < 29; x += 3) g.rect(x, 28, 1, 3, PANE[0]); dome(g, 24, 32, 7, R);
  },
  hospital(g, { era, R }) {
    const m = era >= 7 ? 'white' : 'brick', h = era >= 7 ? 32 : 24; wall(g, 1, 0, 30, h, m, { noEave: true }); for (let y = 10; y < h - 3; y += 6) for (let x = 3; x < 29; x += 5) win(g, x, y, 3, 3, { glass: 1, frame: null }); g.rect(9, 0, 14, 7, (i, j) => (i % 5 === 4 ? M.metal[1] : PANE[j > 4 ? 1 : 0])); g.rect(7, 7, 18, 1, rgb('#2f9e58')); g.rect(7, 8, 18, 1, M.white[4]);
    flat(g, 1, h, 30, 8, M[m], { floor: M.concrete }); g.rect(11, h - 11, 9, 9, M.white[4]); g.rect(14, h - 10, 3, 7, rgb('#2f9e58')); g.rect(12, h - 8, 7, 3, rgb('#2f9e58')); if (era >= 7) disc(g, 23, h + 4, 5, 2.6, (x, y, d) => (d > 0.7 ? M.gold[3] : M.dark[2])); g.rect(4, h + 2, 6, 4, (i, j) => M.white[j === 3 ? 4 : 3]); g.rect(24, 0, 8, 4, (i, j) => (j === 3 && i > 5 ? null : M.white[4])); g.rect(24, 1, 8, 1, rgb('#2f9e58')); g.set(26, 0, INK); g.set(30, 0, INK); g.rect(29, 2, 2, 1, PANE[1]); flag(g, 2, h + 4, 9, R);
  },
  factory(g, { R }) {
    for (const x of [28, 34]) { g.rect(x, 10, 5, 36, (i, j) => (j > 28 && j < 33 ? R[i < 2 ? 4 : 2] : M.brick[i === 0 ? 4 : i < 3 ? 3 : 1])); g.rect(x - 1, 45, 7, 2, M.brick[1]); }
    wall(g, 1, 0, 38, 15, 'brick', { noEave: true }); for (let x = 3; x < 26; x += 6) win(g, x, 6, 4, 5, { glass: 1, frame: M.metal }); g.rect(28, 0, 9, 10, (i, j) => (j === 9 || i === 0 || i === 8 ? M.beam[1] : M.metal[j % 2 ? 2 : 3]));
    for (let k = 0; k < 4; k++) { const x = 1 + k * 7; for (let i = 0; i < 7; i++) for (let j = 0; j < 8; j++) { const top = 8 - Math.round(i * 1.0); if (j < top) g.set(x + i, 15 + j, j === top - 1 ? R[4] : R[(i + j) % 3 ? 2 : 1]); } g.rect(x, 15, 1, 8, PANE[1]); } flat(g, 29, 15, 10, 6, M.brick, { floor: M.dark }); crate(g, 20, 0, 5); crate(g, 25, 0, 4); barrel(g, 16, 0); g.vent = [30, 48];
  },
  power_plant(g, { R }) {
    for (const cx of [10, 25]) for (let k = 0; k < 38; k++) { const half = 9 - Math.sin(Math.min(1, k / 34) * Math.PI * 0.62) * 3.6; for (let i = -Math.round(half); i <= Math.round(half); i++) { const u = (i / half + 1) / 2; g.set(cx + i, 6 + k, k > 35 ? M.concrete[1] : k > 26 && k < 30 ? R[u < 0.4 ? 4 : 2] : M.concrete[u < 0.2 ? 4 : u < 0.55 ? 3 : u < 0.8 ? 2 : 1]); } }
    wall(g, 14, 0, 25, 13, 'concrete', { noEave: true }); for (let x = 17; x < 36; x += 5) g.rect(x, 5, 3, 4, PANE[0]); flat(g, 14, 13, 25, 5, M.concrete); g.rect(14, 11, 25, 1, R[4]); for (const x of [2, 6, 10]) { g.rect(x, 0, 1, 11, M.metal[3]); g.rect(x - 1, 8, 3, 1, M.metal[2]); g.rect(x - 1, 10, 3, 1, M.metal[2]); } g.vent = [10, 45];
  },
  office(g, { era, R, v }) {
    const h = [46, 54, 42, 50][v], m = v & 1 ? 'concrete' : 'glass'; wall(g, 1, 0, 22, h, m, { noEave: true }); if (m === 'concrete') for (let y = 8; y < h - 2; y += 4) g.rect(3, y, 18, 2, (i, j) => (i % 5 === 4 ? M.metal[1] : PANE[j])); else for (let y = 9; y < h; y += 6) g.rect(1, y, 22, 1, M.metal[3]);
    g.rect(5, 0, 14, 6, (i, j) => (i % 4 === 3 ? M.metal[1] : PANE[j > 3 ? 1 : 0])); g.rect(4, 6, 16, 1, R[4]); flat(g, 1, h, 22, 7, M.concrete, { floor: M.dark }); g.rect(5, h + 2, 12, 6, (i, j) => (j === 5 || j === 0 ? M.white[4] : i > 1 && i < 10 && j > 1 && j < 4 ? M.white[4] : R[3])); g.rect(19, h + 2, 1, 10, M.metal[3]);
  },
  skyscraper(g, { R, v }) {
    const steps = v & 1 ? [[1, 30, 44], [5, 22, 24], [9, 14, 18]] : [[2, 28, 58], [7, 18, 28]]; let y = 0;
    for (const [x, w, h] of steps) { wall(g, x, y, w, h, 'glass', { noEave: true }); for (let i = x; i < x + w; i += v & 1 ? 3 : 7) g.rect(i, y, 1, h, M[v & 1 ? 'sand' : 'white'][i > x + w * 0.7 ? 1 : 3]); g.rect(x, y, 2, h, M.glass[4]); g.rect(x, y + h, w, 1, R[4]); flat(g, x, y + h + 1, w, 5, M.white); y += h + 1; }
    const cx = 16; g.rect(cx - 1, y + 4, 3, 8, M.metal[2]); g.rect(cx, y + 12, 1, 9, M.metal[4]); g.set(cx, y + 21, rgb('#ff4a3a')); g.rect(9, 0, 14, 8, (i, j) => (i % 5 === 4 ? M.metal[1] : j > 6 ? R[4] : LIT[0])); g.rect(7, 8, 18, 1, M.white[4]);
  },
  stadium(g, { R }) {
    disc(g, 28, 22, 28, 21, (x, y, d) => { const i = (x / 0.66) ** 2 + (y / 0.58) ** 2; if (i <= 1) return Math.abs(x) < 0.02 || (i > 0.86 && i < 0.94) ? M.white[4] : M.leaf[Math.floor((x + 1) * 9) % 2 ? 3 : 2]; if (d > 0.93) return M.concrete[y > 0 ? 4 : 2]; const s = Math.round(d * 26); return s % 3 === 0 ? M.concrete[2] : (Math.round(Math.atan2(y, x) * 12) & 3) ? R[y > 0 ? 3 : 2] : M.white[4]; });
    for (let x = -26; x <= 26; x++) { const yy = 22 - Math.sqrt(1 - (x / 28) ** 2) * 21; for (let k = 1; k < 7; k++) g.set(28 + x, yy - k + 3, (x & 3) === 0 ? M.concrete[1] : M.concrete[k < 3 ? 3 : 2]); } for (const x of [3, 52]) { g.rect(x, 30, 1, 18, M.metal[2]); g.rect(x - 2, 47, 5, 3, LIT[0]); }
  },
  park(g, { v }) {
    g.rect(0, 0, 32, 32, (i, j) => M.leaf[(i * 7 + j * 5) % 13 === 0 ? 4 : 3]); for (let i = 0; i < 32; i++) { const y = 14 + Math.round(Math.sin(i / 5) * 3); g.rect(i, y, 1, 3, M.sand[3]); g.set(i, y, M.sand[2]); } g.rect(14, 16, 3, 16, (i) => M.sand[i ? 3 : 2]);
    disc(g, 24, 7, 6.4, 4.4, (x, y, d) => (d > 0.8 ? M.stone[3] : M.water[y > 0 ? 2 : 3])); const tree = (x, y, c = M.leaf) => { g.rect(x + 3, y, 2, 4, M.beam[2]); disc(g, x + 4, y + 8, 4.4, 5, (a, b, d) => c[d > 0.8 ? 1 : a + b * -1 < 0 && d < 0.6 ? 4 : 2]); }; tree(1, 20); tree(21, 19, v & 1 ? five('#8a3a64', '#b8558a', '#e07aae', '#f6a6c8', '#ffd2e4') : M.leaf); tree(3, 1); g.rect(13, 9, 6, 1, M.plank[4]); g.rect(13, 8, 1, 1, M.plank[1]); g.rect(18, 8, 1, 1, M.plank[1]); lamp(g, 19, 18);
  },
};

// ---------- baking ----------
// Height of each sprite over the ground is measured while baking; frames: how many pictures it has.
const FRAMES = { bonfire: 4, fountain: 3, windmill: 4, blacksmith: 3 };
export const framesOf = (type) => FRAMES[type] || 1;
export const variantOf = (b) => ((b.id || 0) * 2654435761 >>> 0) % 4;
const cache = new Map();
// The sprite of a building: { cv: canvas, dx, dy: where the footprint's bottom left corner is in it,
// vent: where smoke leaves }.
// a parked car, for the later ages
const CARS = ['#d8443a', '#ecebe4', '#3a7ad8', '#e0b030'].map((c) => rgb(c));
const LATE = lateBuildings({ M, PLASTER, PANE, LIT, HOLE, five, rgb, dyed, wall, gable, slope, spire, flat, win, door, chimney, crate, barrel, bush, flag, awning, lamp, disc,
  drawThing: (g, _, x, y, v) => { const c = CARS[v % 4]; g.rect(x, y + 1, 9, 2, c); g.rect(x + 2, y + 3, 5, 2, (i) => (i === 2 ? c : PANE[1])); g.set(x + 1, y, INK); g.set(x + 2, y, INK); g.set(x + 6, y, INK); g.set(x + 7, y, INK); } });
export function buildingSprite(type, era, color, variant = 0, frame = 0, salt = 0) {
  const key = `${type}|${era}|${color}|${variant}|${frame}|${salt & 15}`;
  let sp = cache.get(key);
  if (sp) return sp;
  const d = BUILDINGS[type], g = new Art(d.w * 8, 112, (salt & 15) + variant * 16 + type.length * 7);
  g.flag = flagRamp(color);
  let draw = DRAW[type];
  for (let e = 6; e <= era; e++) draw = LATE[type]?.[e] || draw; // the later ages build many things their own way
  draw(g, { era, R: roofRamp(color), v: variant, f: frame });
  sp = finish(g, type);
  cache.set(key, sp);
  if (cache.size > 1500) cache.delete(cache.keys().next().value); // ponytail: FIFO cap, an LRU if colours churn
  return sp;
}
const FLAT = new Set(['park', 'market', 'bonfire', 'stadium', 'dock']); // nothing tall enough for a long shadow
function finish(g, type) {
  let top = g.h - 1;
  for (let y = 0; y < g.h && top === g.h - 1; y++) for (let x = 0; x < g.w; x++) if (g.c[y * g.w + x]) { top = Math.min(top, y); break; }
  top = Math.max(0, top - 1);
  const W = g.w, H = g.h - top, cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), D = img.data;
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? g.c[(y + top) * W + x] : null), put = (x, y, c, a) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const k = (y * W + x) * 4; D[k] = c[0]; D[k + 1] = c[1]; D[k + 2] = c[2]; D[k + 3] = a; };
  const ground = H - 1 - MB, tall = ground;
  if (!FLAT.has(type)) for (let y = 0; y <= ground; y++) { // the shadow to the right: widest at the foot
    let right = -1; for (let x = W - 1; x >= 0; x--) if (at(x, y)) { right = x; break; }
    if (right < 0) continue;
    const up = (ground - y) / (tall * 0.75), n = Math.round((1 - up) * 6);
    for (let k = 1; k <= n; k++) put(right + k, y, INK, 80);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y);
    if (c) { put(x, y, c, 255); continue; }
    const n = at(x, y + 1) || at(x + 1, y) || at(x - 1, y) || at(x, y - 1);
    if (n) put(x, y, y > ground ? INK : n.map((v) => v * 0.3), y > ground ? 90 : 255);
  }
  ctx.putImageData(img, 0, 0);
  return { cv, dx: ML, dy: ground + 1, vent: g.vent || null };
}
