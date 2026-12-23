// Ships and carts (section 21), original and drawn in the same pixels as the houses: from the raft of the stone age to
// the container ship, from a man with a sack to the lorry. Each is seen from the side; one that sails up or down the
// map shows its bow or its stern. Sails, flags and funnels carry the colour of the country. Oars beat, paddles turn,
// funnels smoke, a wake follows, a ship in port rocks at its moorings, and one that is lost goes down before your eyes.
// Seen from above come the trade routes of the map view. All of it is read from trade.js, nothing here changes it.
import { CONFIG } from './config.js';
import { hash01 } from './rng.js';
import { flagRamp } from './building_art.js';
import { art } from './war_art.js';
import { kindOf, goldOf } from './trade.js';
import { TICKS_PER_DAY } from './world.js';

const T = CONFIG.TILE_PX;
const WOOD = ['#3a2213', '#5c381d', '#80522b', '#a1703f', '#c0925a'], DARK = ['#1d1512', '#2f211a', '#463226', '#5f4633', '#7d6046'], IRON = ['#1b1f25', '#2b3038', '#3f464f', '#59626c', '#7a848e'], CLOTH = ['#9a8a66', '#bfae86', '#dccfa6', '#efe5c6', '#fbf5e0'], WHITE = ['#8d969c', '#b8c0c4', '#dadfe0', '#eff1ee', '#ffffff'], RUST = '#8e3324', GLASS = '#2f5a74', SKIN = '#dba982', FOAM = '#eef9ff';
const css = (c) => `rgb(${c.join(',')})`, BOXES = ['#c8502e', '#2f7f9e', '#d9a02e', '#4f8f4a', '#e6e2d6', '#7a4a8a'];
const rect = (set, x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, typeof c === 'function' ? c(i, j) : c); };
const line = (set, x0, y0, x1, y1, c) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let k = 0; k <= n; k++) set(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, c); };
// A hull from the side, bow to the right: x0..x1 along the rail, y the rail amidships, d deep; how far stern and bow
// rise above the rail (up), and how far they are cut away below (cut).
function hull(set, x0, x1, y, d, up, cut, c, o = {}) {
  for (let x = x0; x <= x1; x++) {
    const u = (x - x0) / (x1 - x0) * 2 - 1, k = u < 0 ? 0 : 1, a = Math.abs(u), top = y - Math.round(up[k] * a ** (o.pw || 2.4)), low = y + d - Math.round(cut[k] * a ** (o.pc || 3));
    for (let yy = top; yy <= low; yy++) { const j = yy - top; set(x, yy, j === 0 ? c[4] : o.red && yy > y + d - o.red ? RUST : j === 1 ? c[3] : yy === low ? c[0] : u > 0.55 ? c[j % 2 ? 1 : 2] : o.flat ? c[u < -0.7 ? 3 : 2] : c[j % 2 ? 2 : 3 - (hash01(x >> 2, yy, 5) < 0.3 ? 1 : 0)]); }
  }
}
// A square sail full of wind; band: stripes or a broad band in the country's colour.
function sail(set, x, y, w, h, belly, K, band = 'mid') {
  for (let j = 0; j < h; j++) { const t = j / (h - 1), b = Math.round(Math.sin((0.15 + t * 0.85) * Math.PI) * belly), l = x - (w >> 1) + Math.round(b * 0.5), r = x + ((w - 1) >> 1) + b;
    for (let i = l; i <= r; i++) { const q = (i - l) / Math.max(1, r - l), kin = band === 'mid' ? q > 0.34 && q < 0.7 : band === 'stripes' ? ((i - l) % 4) > 1 : band === 'top' ? j < h * 0.3 : false; const s = j === 0 ? 2 : i === l || j === h - 1 ? 1 : i > r - 2 ? 4 : 3; set(i, y + j, kin ? css(K[s]) : CLOTH[s]); } }
}
const mast = (set, x, y0, y1, c = WOOD) => { for (let y = y0; y <= y1; y++) set(x, y, c[2]); };
const pennant = (set, x, y, K, f, n = 5) => { for (let i = 0; i < n; i++) for (let j = 0; j < (i < n - 2 ? 2 : 1); j++) set(x - 1 - i, y + j + (((i + f) >> 1) & 1), css(K[j ? 2 : 4])); }; // it blows back from the bow
const man = (set, x, y, c) => { set(x, y, SKIN); set(x, y + 1, c); set(x, y + 2, c); set(x + 1, y + 1, SKIN); };
const oars = (set, x0, x1, y, f) => { for (let x = x0; x <= x1; x += 3) line(set, x, y, x - 2 + f * 2, y + 4 - (f & 1), '#d0a468'); };
const box = (set, x, y, c, w = 4, h = 3) => rect(set, x, y, w, h, (i, j) => (i === w - 1 ? shade(c, 0.55) : j === 0 ? shade(c, 1.25) : j === h - 1 ? shade(c, 0.75) : c)); // a container
const shade = (h, f) => `rgb(${[1, 3, 5].map((k) => Math.max(0, Math.min(255, Math.round(parseInt(h.slice(k, k + 2), 16) * f)))).join(',')})`;
const crates = (set, x, y, n) => { for (let k = 0; k < n; k++) rect(set, x + k * 4, y - (k % 2), 3, 3 + (k % 2), (i, j) => (j === 0 ? '#d8ae70' : i === 2 ? '#7a5228' : '#a8763e')); };
const funnel = (set, x, y, w, h, K) => rect(set, x, y, w, h, (i, j) => (j > 1 && j < 5 ? css(K[i === 0 ? 4 : i === w - 1 ? 2 : 3]) : IRON[i === 0 ? 3 : i === w - 1 ? 0 : 1]));

// ---------- the ships: [width, height, row of the water, where the smoke comes out, drawing] ----------
// K: the country's colour in five tones, f: 0 or 1, for what moves, full: is there a load on board
const SIDE = {
  raft: [18, 17, 14, null, (set, K, f, full) => { rect(set, 1, 12, 15, 3, (i, j) => (i % 5 === 2 ? '#d8bd86' : WOOD[j === 0 ? 4 : j === 1 ? 3 : 1])); mast(set, 8, 2, 11); sail(set, 8, 3, 6, 7, 1, K, 'mid'); man(set, 3, 9, css(K[3])); line(set, 4, 9, 1, 16, '#8a6a40'); if (full) crates(set, 11, 9, 1); }],
  boat: [24, 24, 20, null, (set, K, f, full) => { hull(set, 2, 21, 17, 4, [4, 5], [3, 3], WOOD); mast(set, 11, 2, 16); sail(set, 11, 4, 10, 10, 2, K, 'stripes'); pennant(set, 11, 1, K, f, 4); man(set, 4, 13, css(K[2])); line(set, 4, 15, 1, 21, '#8a6a40'); if (full) crates(set, 14, 14, 1); }],
  galley: [36, 27, 22, null, (set, K, f, full) => { hull(set, 3, 32, 19, 4, [6, 4], [3, 1], DARK); line(set, 32, 21, 35, 21, '#c9a24a'); for (let x = 8; x < 28; x += 3) rect(set, x, 19, 2, 2, (i, j) => (i + j ? css(K[3]) : css(K[4]))); mast(set, 16, 2, 18); sail(set, 16, 4, 14, 11, 2, K, 'stripes'); pennant(set, 16, 1, K, f); man(set, 5, 13, css(K[2])); oars(set, 9, 27, 21, f); if (full) crates(set, 22, 16, 1); }],
  merchantman: [34, 30, 26, null, (set, K, f, full) => { hull(set, 3, 29, 21, 6, [6, 4], [4, 4], WOOD); line(set, 3, 15, 1, 12, WOOD[4]); set(2, 12, WOOD[4]); rect(set, 5, 17, 6, 4, (i, j) => (j === 0 ? css(K[4]) : j === 1 ? css(K[2]) : i === 2 ? '#2a1a10' : '#cdb283')); mast(set, 16, 2, 20); sail(set, 16, 4, 15, 12, 2, K, 'mid'); line(set, 27, 18, 32, 11, WOOD[2]); sail(set, 31, 12, 4, 5, 1, K, 'none'); pennant(set, 16, 1, K, f); line(set, 5, 21, 2, 28, '#8a6a40'); if (full) crates(set, 20, 18, 2); }],
  cog: [32, 34, 30, null, (set, K, f, full) => { hull(set, 3, 28, 24, 7, [3, 4], [3, 5], WOOD); for (const [x, y] of [[2, 17], [23, 18]]) rect(set, x, y, 7, 4, (i, j) => (j === 0 ? (i % 2 ? null : WOOD[4]) : j === 1 ? WOOD[4] : i % 3 === 2 ? WOOD[1] : WOOD[3])); mast(set, 15, 2, 23); rect(set, 14, 3, 3, 3, WOOD[3]); sail(set, 15, 7, 17, 13, 2, K, 'mid'); pennant(set, 15, 1, K, f, 6); if (full) crates(set, 12, 21, 2); }],
  galleon: [46, 42, 37, null, (set, K, f, full) => {
    hull(set, 4, 39, 30, 8, [8, 3], [3, 5], WOOD, { pw: 3 }); rect(set, 7, 32, 30, 2, (i, j) => (i % 4 === 2 ? '#1d130c' : j ? '#c9a95e' : '#f0dca0')); rect(set, 3, 20, 8, 8, (i, j) => (j === 0 ? css(K[4]) : j === 1 ? css(K[2]) : j === 4 && i % 3 === 1 ? '#ffcf5c' : j === 7 ? '#c9a24a' : WOOD[i === 0 ? 4 : 3])); line(set, 38, 28, 45, 22, WOOD[2]);
    mast(set, 10, 8, 20); mast(set, 20, 1, 29); mast(set, 31, 5, 29); sail(set, 10, 10, 7, 7, 1, K, 'none'); sail(set, 20, 3, 9, 7, 2, K, 'none'); sail(set, 20, 11, 13, 14, 3, K, 'mid'); sail(set, 31, 6, 8, 6, 2, K, 'none'); sail(set, 31, 13, 11, 12, 3, K, 'none'); line(set, 40, 26, 44, 23, CLOTH[3]); pennant(set, 20, 0, K, f, 6); pennant(set, 10, 7, K, f, 4); pennant(set, 31, 4, K, f, 4); if (full) crates(set, 23, 27, 2);
  }],
  steamer: [48, 38, 32, [27, 3], (set, K, f, full) => {
    hull(set, 3, 43, 27, 7, [3, 2], [2, 3], IRON, { red: 2, flat: 1, pw: 3 }); rect(set, 9, 28, 27, 1, '#e8dcc0'); rect(set, 12, 22, 22, 5, (i, j) => (j === 0 ? WHITE[4] : j === 2 && i % 3 === 1 ? GLASS : WHITE[3])); rect(set, 28, 18, 6, 4, (i, j) => (j === 0 ? css(K[3]) : j === 2 && i % 2 ? GLASS : WHITE[3]));
    funnel(set, 24, 6, 4, 16, K); for (const x of [10, 38]) { mast(set, x, 7, 26); line(set, x - 5, 10, x + 5, 10, WOOD[2]); rect(set, x - 4, 11, 9, 2, (i, j) => CLOTH[j ? 2 : 4]); } pennant(set, 10, 6, K, f);
    for (let a = 0; a < 8; a++) { const q = (a + f * 0.5) * Math.PI / 4; line(set, 20, 28, 20 + Math.cos(q) * 5, 28 + Math.sin(q) * 5, a % 2 ? '#c8502e' : '#a53c22'); } rect(set, 15, 23, 11, 1, css(K[3])); set(20, 28, '#f0dca0'); if (full) crates(set, 35, 24, 1); // the paddle wheel
  }],
  freighter: [54, 34, 29, [13, 5], (set, K, f, full) => {
    hull(set, 3, 50, 23, 8, [1, 3], [1, 3], IRON, { red: 3, flat: 1, pw: 5 }); rect(set, 6, 12, 11, 11, (i, j) => (j === 0 ? WHITE[4] : (j === 2 || j === 6) && i % 2 ? GLASS : WHITE[i > 8 ? 2 : 3])); rect(set, 6, 10, 12, 2, (i, j) => (j ? WHITE[2] : WHITE[4])); funnel(set, 11, 5, 5, 7, K); rect(set, 19, 23, 30, 1, css(K[3]));
    for (const x of [26, 39]) { mast(set, x, 6, 22, IRON.slice().reverse()); line(set, x, 8, x - 7, 17, '#d9a02e'); line(set, x, 8, x + 7, 17, '#d9a02e'); } if (full) for (const [x, c] of [[20, 0], [28, 2], [33, 3], [41, 1]]) box(set, x, 20, BOXES[c], 5, 3); pennant(set, 5, 12, K, f, 3); set(49, 18, '#ffcf5c');
  }],
  container: [62, 36, 31, [9, 4], (set, K, f, full) => {
    hull(set, 3, 58, 25, 8, [0, 3], [1, 4], K.map(css), { red: 3, flat: 1, pw: 7, pc: 5 }); rect(set, 11, 8, 6, 17, (i, j) => (j === 0 ? WHITE[4] : j === 2 ? GLASS : j % 3 === 1 && i % 2 ? '#9fb6c0' : WHITE[i > 4 ? 2 : 3])); rect(set, 9, 9, 10, 1, WHITE[2]); funnel(set, 6, 14, 4, 11, K); line(set, 14, 3, 14, 7, IRON[3]); set(13, 4, IRON[4]); set(15, 4, IRON[4]);
    const n = full ? 4 : 2; for (let c = 0; c < 7; c++) for (let r = 0; r < n - (c === 6 ? 1 : 0); r++) box(set, 19 + c * 5, 22 - r * 3, BOXES[(c * 5 + r * 3 + (c * r)) % 6], 5, 3); rect(set, 24, 27, 22, 1, '#ffffff'); set(57, 20, '#ffcf5c');
  }],
  // what fishes
  canoe: [16, 12, 9, null, (set, K, f) => { hull(set, 1, 14, 8, 2, [2, 2], [2, 2], WOOD); man(set, 6, 5, css(K[3])); line(set, 8, 5, 12, 2, '#d0a468'); }],
  dinghy: [18, 19, 16, null, (set, K, f, full) => { hull(set, 1, 16, 13, 4, [2, 3], [2, 3], WOOD); mast(set, 8, 1, 12); for (let j = 0; j < 9; j++) for (let i = 0; i <= Math.round(j * 0.7); i++) set(9 + i, 2 + j, i === Math.round(j * 0.7) ? CLOTH[4] : CLOTH[3]); for (let j = 0; j < 7; j++) for (let i = 0; i <= Math.round(j * 0.6); i++) set(7 - i, 4 + j, css(K[i ? 3 : 2])); man(set, 3, 10, css(K[2])); if (full) rect(set, 11, 12, 3, 1, '#b9d4e0'); }],
  trawler: [26, 23, 19, [9, 4], (set, K, f, full) => { hull(set, 2, 23, 15, 5, [1, 4], [1, 3], [css(K[1]), css(K[2]), css(K[3]), css(K[4]), WHITE[4]], { red: 1, flat: 1, pw: 3 }); rect(set, 10, 9, 7, 6, (i, j) => (j === 0 ? WHITE[4] : j === 2 && i % 2 ? GLASS : WHITE[3])); funnel(set, 8, 6, 2, 9, K); mast(set, 5, 3, 14, WOOD); line(set, 5, 4, 0, 11, '#d9a02e'); line(set, 0, 11, 0, 15, '#8aa0a8'); if (full) rect(set, 4, 13, 4, 2, (i, j) => (j ? '#8a5f35' : '#b9d4e0')); }],
};
// The same from the bow or the stern: narrow, sails square to you. [width, height, water row, smoke, hull half width, drawing]
const ENDS = {};
const stem = (set, cx, y, w, d, c, o = {}) => { for (let j = 0; j <= d; j++) { const half = Math.round(w * (1 - (j / d) ** (o.p || 2.2) * 0.6)); for (let i = -half; i <= half; i++) set(cx + i, y + j, j === 0 ? c[4] : o.red && j > d - o.red ? RUST : i === 0 && !o.stern ? c[1] : i < 0 ? c[j % 2 ? 2 : 3] : c[j % 2 ? 1 : 2]); } };
const front = (set, cx, y, w, h, K, band) => { for (let j = 0; j < h; j++) { const half = Math.round(w / 2 - (j === 0 ? 0 : Math.sin(j / h * Math.PI) * 0.8)); for (let i = -half; i <= half; i++) { const kin = band === 'stripes' ? (Math.abs(i) % 4) > 1 : band === 'mid' ? Math.abs(i) < w * 0.2 : false, s = j === 0 ? 2 : j === h - 1 || i === -half ? 2 : i > half - 2 ? 2 : i < 0 ? 4 : 3; set(cx + i, y + j, kin ? css(K[s]) : CLOTH[s]); } } };
const endOf = (id, W, H, sea, smoke, fn) => { ENDS[id] = [W, H, sea, smoke, fn]; };
endOf('raft', 13, 16, 13, null, (s, K, f, b, n) => { rect(s, 1, 10, 11, 4, (i, j) => (i % 3 === 2 ? WOOD[1] : WOOD[j === 0 ? 4 : 3])); mast(s, 6, 1, 10); front(s, 6, 2, 7, 6, K, 'mid'); if (n) crates(s, 8, 8, 1); });
endOf('boat', 13, 23, 19, null, (s, K, f, b) => { stem(s, 6, 15, 3, 5, WOOD, { stern: b }); s(6, 13, WOOD[4]); s(6, 14, WOOD[3]); mast(s, 6, 1, 14); front(s, 6, 3, 10, 9, K, 'stripes'); });
endOf('galley', 21, 26, 22, null, (s, K, f, b) => { stem(s, 10, 18, 4, 5, DARK, { stern: b }); for (const d of [-1, 1]) for (const y of [0, 2]) line(s, 10 + d * 4, 19 + y, 10 + d * 9, 21 + y - f, '#d0a468'); mast(s, 10, 1, 17); front(s, 10, 3, 14, 11, K, 'stripes'); s(10, 16, WOOD[4]); s(10, 17, WOOD[4]); });
endOf('merchantman', 19, 29, 25, null, (s, K, f, b) => { stem(s, 9, 20, 5, 6, WOOD, { stern: b }); if (b) rect(s, 6, 16, 7, 4, (i, j) => (j === 0 ? css(K[4]) : '#cdb283')); mast(s, 9, 1, 19); front(s, 9, 3, 15, 12, K, 'mid'); });
endOf('cog', 21, 33, 29, null, (s, K, f, b) => { stem(s, 10, 22, 6, 8, WOOD, { stern: b }); rect(s, 5, 18, 11, 4, (i, j) => (j === 0 ? (i % 2 ? null : WOOD[4]) : j === 1 ? WOOD[4] : WOOD[i % 3 === 2 ? 1 : 3])); mast(s, 10, 1, 18); front(s, 10, 5, 17, 12, K, 'mid'); });
endOf('galleon', 25, 41, 37, null, (s, K, f, b) => { stem(s, 12, 29, 7, 9, WOOD, { stern: b }); if (b) rect(s, 6, 21, 13, 9, (i, j) => (j === 0 ? css(K[4]) : j === 1 ? css(K[2]) : (j === 3 || j === 6) && i % 3 === 1 ? '#ffcf5c' : j === 8 ? '#c9a24a' : WOOD[i < 6 ? 4 : 3])); mast(s, 12, 0, 28); front(s, 12, 2, 11, 7, K, 'none'); front(s, 12, 10, 19, 14 - (b ? 4 : 0), K, 'mid'); });
endOf('steamer', 25, 37, 32, [12, 3], (s, K, f, b) => { stem(s, 12, 26, 6, 8, IRON, { red: 2, stern: b }); rect(s, 7, 20, 11, 6, (i, j) => (j === 0 ? WHITE[4] : j === 2 && i % 2 ? GLASS : WHITE[3])); for (const x of [2, 19]) rect(s, x, 22, 4, 9, (i, j) => (j === 0 ? css(K[4]) : (j + f) % 2 ? '#a53c22' : '#c8502e')); funnel(s, 10, 6, 5, 14, K); });
endOf('freighter', 21, 34, 29, [10, 3], (s, K, f, b, n) => { stem(s, 10, 22, 7, 9, IRON, { red: 3, stern: b, p: 5 }); rect(s, 5, 12, 11, 10, (i, j) => (j === 0 ? WHITE[4] : (j === 2 || j === 6) && i % 2 ? GLASS : WHITE[3])); funnel(s, 8, 5, 5, 7, K); if (n && !b) rect(s, 5, 19, 11, 3, (i, j) => (j ? '#c8502e' : '#e0693f')); });
endOf('container', 23, 37, 32, [11, 3], (s, K, f, b, n) => { stem(s, 11, 24, 8, 10, K.map(css), { red: 3, stern: b, p: 6 }); if (b) { rect(s, 5, 7, 13, 17, (i, j) => (j === 0 ? WHITE[4] : j === 2 ? GLASS : j % 3 === 1 && i % 2 ? '#9fb6c0' : WHITE[3])); funnel(s, 9, 12, 5, 10, K); } else for (let r = 0; r < (n ? 4 : 2); r++) for (let c = 0; c < 4; c++) box(s, 3 + c * 4, 21 - r * 3, BOXES[(c * 2 + r * 3) % 6], 4, 3); });
endOf('canoe', 9, 12, 9, null, (s, K) => { stem(s, 4, 7, 2, 3, WOOD); man(s, 4, 3, css(K[3])); });
endOf('dinghy', 11, 18, 15, null, (s, K, f, b) => { stem(s, 5, 12, 3, 4, WOOD, { stern: b }); mast(s, 5, 1, 11); for (let j = 0; j < 8; j++) for (let i = -Math.round(j * 0.4); i <= Math.round(j * 0.4); i++) s(5 + i, 2 + j, i < 0 ? css(K[3]) : CLOTH[3]); });
endOf('trawler', 13, 21, 18, [6, 2], (s, K, f, b) => { stem(s, 6, 13, 4, 6, [css(K[1]), css(K[2]), css(K[3]), css(K[4]), WHITE[4]], { red: 1, stern: b }); rect(s, 3, 7, 7, 6, (i, j) => (j === 0 ? WHITE[4] : j === 2 && i % 2 ? GLASS : WHITE[3])); funnel(s, 5, 3, 3, 5, K); });

// ---------- on the roads: [width, height, drawing]; two frames of legs or wheels ----------
const legs = (set, x, y, f, n, c) => { for (let k = 0; k < n; k++) line(set, x + k * 3, y, x + k * 3 + ((k + f) % 2 ? 1 : -1), y + 2, c); };
const beast = (set, x, y, f, c, horn) => { rect(set, x, y, 8, 4, (i, j) => shade(c, j === 0 ? 1.2 : j === 3 ? 0.75 : 1)); rect(set, x + 7, y - 2, 3, 3, shade(c, 1.1)); set(x + 9, y - 1, '#1d130c'); if (horn) { set(x + 8, y - 3, '#efe5c6'); set(x + 10, y - 3, '#efe5c6'); } else { set(x + 7, y - 3, c); line(set, x + 6, y - 2, x + 5, y, shade(c, 0.5)); } legs(set, x + 1, y + 4, f, 3, shade(c, 0.6)); };
const wheel = (set, cx, cy, r, f) => { for (let a = 0; a < 12; a++) set(cx + Math.cos(a / 6 * Math.PI) * r, cy + Math.sin(a / 6 * Math.PI) * r, '#3a2213'); line(set, cx - (f ? r - 1 : 0), cy - (f ? 0 : r - 1), cx + (f ? r - 1 : 0), cy + (f ? 0 : r - 1), '#a1703f'); set(cx, cy, '#d8ae70'); };
const tyre = (set, cx, cy) => rect(set, cx - 1, cy - 1, 3, 3, (i, j) => (i === 1 && j === 1 ? '#aab0b6' : '#17191d'));
const ROAD = {
  porter: [12, 14, (set, K, f) => { rect(set, 2, 3, 4, 4, (i, j) => (j ? '#c4ae7c' : '#e2cf9f')); man(set, 6, 3, css(K[3])); set(6, 6, css(K[2])); line(set, 6, 7, 6 + (f ? 1 : -1), 10, '#5c381d'); line(set, 6, 7, 6 + (f ? -1 : 1), 10, '#5c381d'); line(set, 9, 3, 9, 11, '#8a6a40'); }],
  donkey: [20, 15, (set, K, f, full) => { beast(set, 2, 6, f, '#8b7a68'); if (full) { rect(set, 3, 3, 5, 5, (i, j) => (i === 2 ? css(K[3]) : j ? '#c4ae7c' : '#e2cf9f')); } else rect(set, 4, 5, 4, 2, css(K[3])); man(set, 15, 5, css(K[2])); line(set, 15, 8, 15 + f, 12, '#5c381d'); line(set, 14, 6, 11, 5, '#d8bd86'); }],
  oxcart: [30, 17, (set, K, f, full) => { beast(set, 18, 7, f, '#a8703c', true); rect(set, 2, 8, 14, 3, (i, j) => WOOD[j === 0 ? 4 : i % 4 === 3 ? 1 : 3]); line(set, 15, 10, 19, 10, WOOD[2]); wheel(set, 8, 12, 3, f); if (full) { rect(set, 3, 4, 5, 4, (i, j) => (j ? '#c4ae7c' : '#e2cf9f')); crates(set, 9, 5, 1); rect(set, 12, 5, 3, 3, css(K[3])); } man(set, 14, 4, css(K[2])); }],
  wagon: [36, 20, (set, K, f, full) => { beast(set, 24, 10, f, '#6b4426'); rect(set, 2, 11, 18, 3, (i, j) => WOOD[j === 0 ? 4 : i % 4 === 3 ? 1 : 3]); line(set, 19, 13, 25, 13, WOOD[2]); for (let i = 0; i < 16; i++) { const top = 3 + Math.round(Math.abs(i - 7.5) ** 2 * 0.035); for (let y = top; y < 11; y++) set(3 + i, y, i % 5 === 2 ? CLOTH[1] : y === top ? CLOTH[4] : i > 11 ? CLOTH[2] : CLOTH[3]); } rect(set, 3, 9, 16, 1, css(K[3])); wheel(set, 6, 15, 3, f); wheel(set, 16, 15, 3, 1 - f); man(set, 20, 7, css(K[2])); }],
  lorry: [30, 18, (set, K, f, full) => { rect(set, 1, 4, 17, 9, (i, j) => (j === 0 ? css(K[4]) : j === 8 ? IRON[1] : i % 4 === 3 ? css(K[2]) : css(K[3]))); rect(set, 19, 6, 8, 7, (i, j) => (j === 0 ? WHITE[4] : i > 3 && j > 0 && j < 4 ? GLASS : WHITE[i > 6 ? 2 : 3])); set(27, 11, '#ffcf5c'); rect(set, 1, 13, 26, 1, IRON[1]); for (const x of [5, 10, 23]) tyre(set, x, 14); }],
  semi: [44, 19, (set, K, f, full) => { rect(set, 1, 3, 29, 10, (i, j) => (j === 0 ? '#ffffff' : j === 9 ? '#8d969c' : j > 3 && j < 7 ? css(K[i % 5 === 4 ? 2 : 3]) : i % 5 === 4 ? '#cfd6d8' : '#eff1ee')); rect(set, 32, 5, 9, 8, (i, j) => (j === 0 ? css(K[4]) : i > 4 && j < 4 ? GLASS : css(K[i > 7 ? 2 : 3]))); set(41, 11, '#ffcf5c'); rect(set, 2, 13, 39, 1, IRON[1]); for (const x of [6, 10, 26, 34, 38]) tyre(set, x, 14); }],
};
export const artOf = (s) => (s.sea ? (s.trade ? kindOf(s).id : s.kind < 2 ? 'canoe' : s.kind < 6 ? 'dinghy' : 'trawler') : kindOf(s).id);
// One picture: id, colour, frame, loaded or not, seen from: 0 the side, 1 the bow, 2 the stern.
export function shipSprite(id, color, f = 0, full = true, view = 0, left = false) {
  const row = view ? ENDS[id] : SIDE[id] || ROAD[id], [W, H] = row, fn = row[row.length - 1], K = flagRamp(color);
  return art(`ship|${id}|${color}|${f}|${+full}|${view}|${+left}`, W, H, (set) => { const put = (x, y, c) => { if (c) set(left ? W - 1 - Math.round(x) : x, y, c); }; if (view) fn(put, K, f, view === 2, full); else fn(put, K, f, full); }, 'rgba(24,16,12,0.7)');
}
const seen = (v, x, y, m = 5) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m;
const colorOf = (v, s) => v.kcolor?.get(s.k) || '#b0a080';
// Where a ship is drawn this frame: between two ticks it glides, and at a pier it lies beside the others.
export function shipSpot(v, s) {
  if (s.state === 'port' || s.state === 'load' || s.state === 'deal') { const q = s.id % 4; return [s.x + [0, 1.6, -1.6, 0.6][q], s.y + [0, 0.7, 0.5, -0.8][q]]; }
  if (s.state !== 'out' && s.state !== 'back') return [s.x, s.y];
  const go = kindOf(s).speed * ((v.part || 0) - 1); return [s.x + Math.cos(s.a || 0) * go, s.y + Math.sin(s.a || 0) * go];
}
export function addShips(items, v) {
  v.kcolor = new Map((v.w.state.kingdoms || []).map((k) => [k.id, k.color]));
  for (const s of v.w.state.ships || []) {
    if (!seen(v, s.x, s.y)) continue;
    const [x, y] = shipSpot(v, s);
    if (v.scale < CONFIG.SHIP_DOT_SCALE) { if (s.trade && s.state !== 'port') items.push({ y, draw: () => { v.box(x * T - 4, y * T - 3, 8, 5, '#2a1a10'); v.box(x * T - 3, y * T - 8, 6, 6, colorOf(v, s)); } }); continue; }
    items.push({ y: y + 0.4, draw: () => drawShip(v, s, x, y) });
  }
}
function drawShip(v, s, x, y) {
  const { ctx, px } = v, id = artOf(s), move = s.state === 'out' || s.state === 'back', a = s.a || 0, steep = s.sea && move && Math.abs(Math.sin(a)) > 0.86, view = steep ? (Math.sin(a) > 0 ? 1 : 2) : 0, f = move ? Math.floor(v.now / (s.kind >= 6 && s.sea ? 90 : 260) + s.id) & 1 : 0;
  const full = Object.keys(s.cargo).length > 0 || !!s.catch, cv = shipSprite(id, colorOf(v, s), f, full, view, s.left && !view), row = view ? ENDS[id] : SIDE[id] || ROAD[id], [W, H] = row, X = x * T - W / 2;
  if (!s.sea) { if (s.state === 'sink') ctx.globalAlpha = Math.max(0, 1 - (v.tick - s.sunk) / CONFIG.SINK_TICKS); const Y = y * T - H + 4; v.box(X + 2, y * T + 1, W - 4, 2, 'rgba(20,14,10,0.22)'); v.blit(cv, X, Y, 0, 0, W, H); ctx.globalAlpha = 1; if (s.id === v.ship) frame(v, X, Y, W, H); return; }
  const sea = row[2], bob = Math.round(Math.sin(v.now / 620 + s.id * 1.7) * 0.8), Y = y * T - sea + 2 + bob, line = y * T + 2;
  if (s.state === 'sink') { // stern first, in a ring of foam
    const g = Math.min(1, (v.tick - s.sunk) / CONFIG.SINK_TICKS), down = Math.round(g * sea * 1.05), h = Math.max(0, sea - down);
    if (h > 0) { ctx.save(); const [cx, cy] = [x * T, line]; const [sx, sy] = v.at(cx / T, cy / T); ctx.translate(sx, sy); ctx.rotate((s.left ? 1 : -1) * g * 0.5); ctx.drawImage(cv, 0, 0, W, h, -W / 2 * px, -h * px, W * px, h * px); ctx.restore(); }
    for (let k = 0; k < 12; k++) { const q = k / 12 * 6.283 + g * 2, r = W * (0.35 + g * 0.35); v.box(x * T + Math.cos(q) * r - 1, line + Math.sin(q) * r * 0.35, 3, 1, `rgba(238,249,255,${0.85 * (1 - g)})`); } return;
  }
  if (move && !steep) { const d = s.left ? 1 : -1, t0 = Math.floor(v.now / 140); for (let k = 0; k < 6; k++) { const far = W * 0.42 + k * 4 + (t0 % 4); v.box(x * T + d * far - 1, line + ((k + t0) % 2), 4 - (k >> 1), 1, `rgba(238,249,255,${0.75 - k * 0.11})`); } } // the wake
  if (move && steep) for (let k = 0; k < 5; k++) for (const d of [-1, 1]) v.box(x * T + d * (2 + k) - 1, line - Math.sign(Math.sin(a)) * (4 + k * 3) , 2, 1, `rgba(238,249,255,${0.6 - k * 0.1})`);
  v.blit(cv, X, Y, 0, 0, W, sea + 1); // the hull above the water
  ctx.globalAlpha = 0.35; v.blit(cv, X, Y + sea + 1, 0, sea + 1, W, H - sea - 1); ctx.globalAlpha = 1; // and a little of it under
  for (let k = 0; k < W - 4; k += 3) if (hash01(k, s.id + Math.floor(v.now / 300), 8) < (move ? 0.7 : 0.35)) v.box(X + 2 + k, line + 1 + (k & 1), 2, 1, move ? 'rgba(238,249,255,0.8)' : 'rgba(220,240,250,0.45)');
  const smoke = row[3]; if (smoke && move) { const d = s.left ? 1 : -1, sx = view ? smoke[0] : s.left ? W - 1 - smoke[0] : smoke[0]; for (let k = 0; k < 7; k++) { const g = ((v.now / 900 + k / 7) % 1), r = 1.5 + g * 4; v.box(X + sx + (view ? Math.sin(k * 2.1) * g * 4 : d * g * 20) - r / 2, Y + smoke[1] - g * 11 - r / 2, r, r, s.kind >= 7 || !s.trade ? `rgba(196,200,204,${0.42 * (1 - g)})` : `rgba(74,70,68,${0.6 * (1 - g)})`); } }
  if (s.state === 'load' || s.state === 'deal') { const g = (v.now / 700 + s.id * 0.3) % 1; v.box(X + W * 0.45, Y + sea * 0.4 - Math.sin(g * Math.PI) * 5, 3, 3, '#a8763e'); } // a crate on its way over the side
  if (s.state === 'fish') { const g = Math.floor(v.now / 400) % 3; v.box(X + (s.left ? -3 : W), line + g, 2, 1, FOAM); v.box(X + (s.left ? -5 : W + 2), line + 1, 1, 1, FOAM); }
  if (s.id === v.ship) frame(v, X, Y, W, H);
}
const frame = (v, X, Y, W, H) => v.over.push(() => { const [ax, ay] = v.at((X - 2) / T, (Y - 2) / T), k = v.px; v.ctx.strokeStyle = '#ffff66'; v.ctx.lineWidth = 1; v.ctx.strokeRect(Math.floor(ax) + 0.5, Math.floor(ay) + 0.5, Math.ceil((W + 4) * k), Math.ceil((H + 4) * k)); });
// The ship or cart whose picture is under (x, y), the nearest to it; those in port last.
export function shipAt(w, x, y) {
  let best = null, bd = Infinity;
  for (const s of w.state.ships || []) {
    if (s.state === 'sink') continue; const [W, H, sea] = s.sea ? SIDE[artOf(s)] : ROAD[artOf(s)], [cx, cy] = shipSpot({}, s), low = cy + (s.sea ? (H - sea) / T : 0.3), dx = Math.abs(x - cx), d = Math.hypot(dx, y - low + H / T / 2) + (s.state === 'port' ? 1 : 0);
    if (dx < W / T / 2 + 0.2 && y < low + 0.2 && y > low - H / T * 0.9 && d < bd) { bd = d; best = s; }
  }
  return best;
}
// The view of the trade routes: the map dimmed, every way used of late in the colour of the country whose ships use it,
// broad where much is carried, with dots that run along it; by each town the gold in its treasury.
export function drawRoutes(v) {
  const { ctx, w } = v, s = w.size, [ax, ay] = v.at(0, 0), [bx, by] = v.at(s, s), colors = new Map((w.state.kingdoms || []).map((k) => [k.id, k.color])), k = Math.max(1, Math.min(2.2, v.scale / 6));
  ctx.save(); ctx.fillStyle = 'rgba(12,16,34,0.5)'; ctx.fillRect(ax, ay, bx - ax, by - ay); ctx.lineJoin = ctx.lineCap = 'round';
  for (const [key, l] of Object.entries(w.state.lanes || {})) {
    if (!l.way || !l.used || v.w.tick - l.used > CONFIG.ROUTE_SHOWS_DAYS * TICKS_PER_DAY) continue;
    const path = () => { ctx.beginPath(); l.way.forEach((i, n) => { const [x, y] = v.at(i % s + 0.5, ((i / s) | 0) + 0.5); if (n) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); }, wide = k * (1.4 + Math.min(4, (l.sum || 0) / 160));
    ctx.setLineDash([]); ctx.strokeStyle = 'rgba(10,8,14,0.65)'; ctx.lineWidth = wide + 2 * k; path(); ctx.strokeStyle = colors.get(l.k) || '#ffffff'; ctx.lineWidth = wide; path();
    ctx.setLineDash([0, 14 * k]); ctx.lineDashOffset = -v.now / 60 * k; ctx.strokeStyle = key[0] === 's' ? '#ffffff' : '#ffe9a8'; ctx.lineWidth = Math.max(2, wide * 0.7); path();
  }
  ctx.restore();
  v.over.push(() => { for (const b of w.state.bands) if (b.settled && goldOf(b) >= 1) { const [x, y] = v.at(b.campX + 0.5, b.campY + 1.6), text = Math.floor(goldOf(b)).toLocaleString(); ctx.font = '600 13px "Pixelify Sans", sans-serif'; const W = ctx.measureText(text).width + 24; ctx.fillStyle = 'rgba(24,18,14,0.82)'; ctx.fillRect(Math.round(x - W / 2), Math.round(y), W, 17); ctx.fillStyle = '#d99a1e'; ctx.beginPath(); ctx.arc(x - W / 2 + 10, y + 8.5, 5, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd25a'; ctx.beginPath(); ctx.arc(x - W / 2 + 9.5, y + 8, 3.6, 0, 7); ctx.fill(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffe9a8'; ctx.fillText(text, x - W / 2 + 18, y + 9); } });
}
