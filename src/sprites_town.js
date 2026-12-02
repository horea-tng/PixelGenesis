// Pixel art for towns (section 21): buildings, streets, the plaza, walls, street life and nameplates.
// Every building is an original sprite in the WorldBox manner: outlined, seen from the front and a
// little above, shingled roofs and flags in the town's colour, walls of wood, stone, timber,
// plaster, brick, concrete or glass by the era it was built in, and a few variants of each.
// Sprites are drawn into a letter grid, baked once per type, era, variant and colour
// (sprite_art.js) and stand with the bottom of the footprint on the ground; tall ones rise above it.
// Towns are laid out on a street grid (town.js): streets go from dirt to cobbles to asphalt,
// medieval towns get walls with towers and gates, later ones street lamps, carts and cars.
import { CONFIG } from './config.js';
import { BUILDINGS, STAGES, ERAS, stageOf, eraOf, townColor, gridOrigin, blockOf } from './town.js';
import { bake, blit } from './sprite_art.js';
import { t } from './i18n.js';

// ---------- colours ----------
const hex = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
const shade = (c, f) => '#' + hex(c).map((v) => Math.max(0, Math.min(255, Math.round(v * f + (f > 1 ? 16 : 0)))).toString(16).padStart(2, '0')).join('');
const BASE = {
  T: '#8c5a30', t: '#5e3a1c', u: '#b8824c', // wood: plank, dark, light
  S: '#b6b3aa', s: '#7f7c75', z: '#d8d5cc', // stone
  w: '#c4b18a', // plaster shade (W comes from the variant)
  K: '#b9573a', k: '#7e3424', // brick
  C: '#d0cfc8', c: '#9c9b94', // concrete
  G: '#64b2dc', g: '#2f6e9e', h: '#bfeaf8', // glass
  Y: '#ffd66a', y: '#e29a2e', D: '#3a2616', X: '#262020', // lit window, its shade, door, dark
  M: '#8e959e', m: '#5c636c', F: '#ff7a1c', f: '#ffe066', A: '#3a8ade', a: '#9ad8f6',
  V: '#4caa3c', v: '#2c7a2c', l: '#8ad866', N: '#c8a060', n: '#8a6a3a', O: '#f0c840', P: '#f2f2ee', p: '#b4b4b0', E: '#d83a3a', e: '#8a1c1c',
};
const PLASTER = ['#ecdfc2', '#ead2ac', '#dfe4d2', '#ecccc2', '#d8dcea', '#f0e6a8'];
const palOf = (color, variant) => ({ ...BASE, R: color, r: shade(color, 0.66), q: shade(color, 1.2), B: color, W: PLASTER[variant % PLASTER.length] });
const DARKER = { T: 't', u: 'T', S: 's', z: 'S', W: 'w', K: 'k', C: 'c', G: 'g', h: 'G', P: 'p', R: 'r', q: 'R' };

// ---------- a letter grid to draw into ----------
class Grid {
  constructor(W, H) { this.W = W; this.H = H; this.a = Array.from({ length: H }, () => Array(W).fill('.')); }
  r(x, y, w, h, c) { for (let yy = Math.max(0, y); yy < Math.min(this.H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(this.W, x + w); xx++) this.a[yy][xx] = c; return this; }
  p(x, y, c) { return this.r(x, y, 1, 1, c); }
  get(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H ? this.a[y][x] : '.'; }
  darken(x, y, w, h) { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const c = this.get(xx, yy); if (DARKER[c]) this.p(xx, yy, DARKER[c]); } }
  rows() { return this.a.map((r) => r.join('')); }
}

// ---------- drawing helpers ----------
// A shingled roof seen from the front (ridge on top, eave at y+h-1); slope: how fast it widens.
function roof(g, x, y, w, h, slope = 0.4) {
  for (let k = 0; k < h; k++) {
    const inset = Math.max(0, Math.round((h - 1 - k) * slope)), x0 = x + inset, x1 = x + w - inset;
    for (let xx = x0; xx < x1; xx++) {
      let c = k % 3 === 2 ? 'r' : 'R';
      if (k % 3 === 0 && (xx + Math.floor(k / 3) * 2) % 4 === 0) c = 'r';
      if (k === 0) c = 'q';
      if (c === 'R' && xx - x0 < (x1 - x0) * 0.22) c = 'q'; // the sunlit end
      g.p(xx, y + k, c);
    }
    g.p(x0, y + k, 'q'); g.p(x1 - 1, y + k, 'r');
  }
  g.r(x - 1, y + h - 1, w + 2, 1, 'r');
}
// A pointed roof: a triangle over [x, x+w), bottom at y+h-1.
function peak(g, x, y, w, h) {
  for (let k = 0; k < h; k++) {
    const inset = Math.round((h - 1 - k) * (w / 2) / h), x0 = x + inset, x1 = x + w - inset, mid = (x0 + x1) >> 1;
    for (let xx = x0; xx < x1; xx++) g.p(xx, y + k, xx < mid ? (k % 3 === 2 ? 'R' : 'q') : (k % 3 === 2 ? 'r' : 'R'));
  }
  g.r(x - 1, y + h - 1, w + 2, 1, 'r');
}
// Walls of a material, shaded on the right.
function wall(g, x, y, w, h, mat) {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const rx = xx - x, ry = yy - y;
    let c;
    switch (mat) {
      case 'log': c = ry % 2 ? 'T' : 'u'; if (rx === 0 || rx === w - 1) c = 't'; break;
      case 'plank': c = rx % 3 === 2 ? 't' : 'T'; if (ry === 0) c = 'u'; break;
      case 'stone': c = ry % 3 === 2 || (rx + (Math.floor(ry / 3) % 2) * 2) % 5 === 0 ? 's' : (rx + ry) % 7 === 0 ? 'z' : 'S'; break;
      case 'timber': c = rx % 5 === 0 || ry === 0 || ry === h - 1 || (Math.floor(rx / 5) % 2 === 0 ? rx % 5 === ry % 5 : rx % 5 === 4 - (ry % 5)) ? 'T' : 'W'; break;
      case 'plaster': c = ry === h - 1 ? 'w' : 'W'; break;
      case 'brick': c = ry % 3 === 2 || (rx + (Math.floor(ry / 3) % 2) * 2) % 4 === 0 ? 'k' : 'K'; break;
      case 'concrete': c = ry % 5 === 4 || rx % 8 === 7 ? 'c' : 'C'; break;
      case 'glass': c = rx % 3 === 2 ? 'g' : (rx - ry) % 9 === 0 ? 'h' : 'G'; break;
      case 'white': c = ry % 6 === 5 ? 'p' : 'P'; break;
      default: c = mat;
    }
    g.p(xx, yy, c);
  }
  g.darken(x + w - 1, y, 1, h);
}
// A window: frame, glass (lit at home, sky blue for modern glass), a glint, a sill.
function win(g, x, y, w = 3, h = 3, kind = 'lit') {
  if (kind === 'glass') { g.r(x, y, w, h, 'G').p(x, y, 'h').r(x, y + h - 1, w, 1, 'g'); return; }
  if (kind === 'dark') { g.r(x, y, w, h, 'X'); return; }
  g.r(x - 1, y - 1, w + 2, h + 2, 't').r(x, y, w, h, 'Y').p(x, y, 'f').r(x, y + h - 1, w, 1, 'y');
  if (w >= 3) g.r(x + (w >> 1), y, 1, h, 't');
  g.r(x - 1, y + h + 1, w + 2, 1, 'u');
}
function door(g, x, y, w = 3, h = 5, kind = 'wood') {
  g.r(x - 1, y - 1, w + 2, h + 1, kind === 'glass' ? 'm' : 't').r(x, y, w, h, kind === 'glass' ? 'G' : 'D');
  if (kind !== 'glass') g.p(x + w - 1, y + (h >> 1), 'O');
}
function chimney(g, x, y, h = 6) { g.r(x, y, 3, h, 'S').r(x + 2, y, 1, h, 's').r(x - 1, y, 5, 1, 's'); }
function barrel(g, x, y) { g.r(x, y, 3, 4, 'T').r(x, y + 1, 3, 1, 't').r(x + 2, y, 1, 4, 't').p(x, y, 'u'); }
function crate(g, x, y) { g.r(x, y, 4, 4, 'u').r(x, y, 4, 1, 'T').r(x, y + 3, 4, 1, 'T').p(x + 1, y + 1, 't').p(x + 2, y + 2, 't'); }
function flowers(g, x, y, w) { g.r(x, y + 1, w, 1, 'T'); for (let k = 0; k < w; k++) g.p(x + k, y, k % 2 ? 'V' : ['E', 'O', 'P'][k % 3]); }
function flag(g, x, y, h = 6) { g.r(x, y, 1, h, 'X').r(x + 1, y, 4, 3, 'B').p(x + 1, y + 2, 'r'); }
function tree(g, x, y) { g.r(x + 1, y + 6, 2, 3, 't'); g.r(x, y + 1, 5, 5, 'v').r(x + 1, y, 3, 1, 'V').r(x + 1, y + 1, 2, 3, 'V').p(x + 1, y + 1, 'l'); }
const MAT = (era, home = true) => ['log', 'plank', 'plank', 'plaster', 'timber', 'plaster', 'brick', 'concrete', 'glass'][era] || 'plank';
const winKind = (era) => (era >= 7 ? 'glass' : 'lit');

// ---------- the buildings ----------
// Each draws into g (W x H sprite pixels, ground at the bottom row) for an era and a variant 0-3.
const ART = {
  hut(g, era, W, H, v) {
    wall(g, 2, H - 8, 12, 8, 'log'); door(g, 6, H - 6, 4, 6);
    peak(g, 0, H - 22, 16, 15); g.r(7, H - 22, 2, 2, 'X');
    if (v & 1) { g.r(13, H - 3, 3, 3, 'n'); g.p(14, H - 3, 'N'); }
  },
  house(g, era, W, H, v) {
    const m = era >= 3 ? 'plaster' : 'plank';
    if (v === 3) { // a narrow gabled cottage with a lean-to
      wall(g, 2, H - 3, 15, 3, 'stone'); wall(g, 2, H - 13, 15, 10, m); win(g, 4, H - 10, 3, 3); door(g, 11, H - 8, 3, 8);
      wall(g, 17, H - 9, 6, 9, 'plank'); g.r(16, H - 11, 8, 2, 'r'); g.r(17, H - 12, 7, 1, 'R'); barrel(g, 19, H - 4);
      peak(g, 1, H - 31, 17, 19); win(g, 8, H - 22, 3, 3); return;
    }
    wall(g, 1, H - 3, 22, 3, 'stone'); wall(g, 1, H - 12, 22, 9, m);
    if (era >= 3) for (const x of [1, 11, 22]) g.r(x, H - 12, 1, 9, 'T');
    win(g, 4, H - 10, 3, 3); win(g, 17, H - 10, 3, 3); door(g, 10, H - 8, 4, 8);
    if (v & 1) flowers(g, 3, H - 5, 5);
    if (v & 2) barrel(g, 20, H - 4);
    chimney(g, v & 1 ? 4 : 16, H - 30, 8);
    roof(g, 0, H - 26, 24, 15, 0.3);
  },
  stone_house(g, era, W, H, v) {
    if (v === 3) { // a tall gabled town house of stone and timber
      wall(g, 3, H - 10, 18, 10, 'stone'); wall(g, 3, H - 20, 18, 10, 'timber'); door(g, 10, H - 8, 4, 8); win(g, 5, H - 8, 3, 3); win(g, 16, H - 8, 3, 3);
      win(g, 5, H - 17, 3, 3); win(g, 16, H - 17, 3, 3); g.r(2, H - 21, 20, 1, 'T'); peak(g, 1, H - 39, 22, 19); win(g, 10, H - 30, 3, 4); return;
    }
    wall(g, 1, H - 10, 22, 10, 'stone'); wall(g, 1, H - 19, 22, 9, 'timber');
    win(g, 4, H - 8, 3, 3); win(g, 17, H - 8, 3, 3); door(g, 10, H - 8, 4, 8);
    win(g, 3, H - 16, 3, 3); win(g, 10, H - 16, 3, 3); win(g, 18, H - 16, 3, 3);
    g.r(0, H - 20, 24, 1, 'T');
    chimney(g, v & 1 ? 3 : 17, H - 35, 8);
    roof(g, 0, H - 32, 24, 13, 0.3);
    if (v & 2) { g.r(10, H - 30, 5, 5, 'W'); win(g, 11, H - 29, 3, 2); peak(g, 9, H - 34, 7, 5); } // dormer
  },
  townhouse(g, era, W, H, v) {
    wall(g, 1, H - 24, 22, 24, 'plaster'); wall(g, 1, H - 8, 22, 8, 'stone');
    door(g, 10, H - 7, 4, 7); g.r(2, H - 7, 6, 4, 'G').r(16, H - 7, 6, 4, 'G').p(2, H - 7, 'h').p(16, H - 7, 'h'); // shop windows
    for (let k = 0; k < 22; k += 2) g.r(1 + k, H - 10, 1, 2, 'B'), g.r(2 + k, H - 10, 1, 2, 'P'); g.r(0, H - 9, 24, 1, 'r'); // awning
    for (const y of [H - 21, H - 15]) for (const x of [3, 10, 17]) win(g, x, y, 3, 3);
    g.r(0, H - 25, 24, 1, 'z');
    roof(g, 1, H - 36, 22, 12, 0.5); g.r(6, H - 33, 3, 3, 'W').p(7, H - 32, 'Y'); g.r(15, H - 33, 3, 3, 'W').p(16, H - 32, 'Y');
    chimney(g, v & 1 ? 3 : 18, H - 39, 6);
  },
  tenement(g, era, W, H, v) {
    wall(g, 1, H - 38, 22, 38, 'brick');
    for (let f = 0; f < 5; f++) for (const x of [3, 10, 17]) { const y = H - 35 + f * 6; g.r(x, y, 3, 4, 'Y').p(x, y, 'f').r(x, y + 3, 3, 1, 'y').r(x - 1, y + 4, 5, 1, 'z'); }
    g.r(1, H - 6, 22, 6, 'S'); door(g, 10, H - 5, 4, 5); g.r(2, H - 5, 6, 3, 'G').r(16, H - 5, 6, 3, 'G');
    g.r(0, H - 39, 24, 2, 'z'); g.r(0, H - 40, 24, 1, 'R');
    if (v & 1) for (let y = H - 34; y < H - 8; y += 6) g.r(20, y, 3, 1, 'm').r(22, y, 1, 6, 'm'); // fire escape
    chimney(g, 3, H - 44, 5); chimney(g, 16, H - 44, 5);
  },
  apartment(g, era, W, H, v) { // concrete block: balconies, a coloured band, things on the roof
    const top = H - 8 - RISE_OF('apartment', v);
    wall(g, 1, top, 22, H - top, 'concrete');
    for (let y = top + 2, f = 0; y < H - 7; y += 5, f++) {
      for (const x of [3, 9, 15]) win(g, x, y, 4, 3, 'glass');
      g.r(2, y + 3, 20, 1, (f + v) % 2 ? 'R' : 'p');
    }
    g.r(8, H - 5, 8, 5, 'G').r(7, H - 6, 10, 1, 'R'); g.r(0, top - 1, 24, 2, v & 1 ? 'R' : 'c');
    g.r(3, top - 4, 5, 3, 'M').r(16, top - 4, 4, 3, 'M').p(4, top - 4, 'm');
  },
  tower(g, era, W, H, v) { // residential tower: glass or white, balconies in the town's colour, a roof garden
    const top = H - 8 - RISE_OF('tower', v), m = v & 1 ? 'glass' : 'white';
    wall(g, 1, top, 22, H - top, m);
    for (let y = top + 2; y < H - 6; y += 4) { if (m === 'white') g.r(3, y, 18, 2, 'G'); g.r(2, y, 20, 1, m === 'glass' ? 'h' : 'G'); g.r(v & 2 ? 2 : 13, y + 2, 9, 1, 'R'); }
    g.r(1, top, 2, H - top, m === 'glass' ? 'h' : 'P'); g.r(8, H - 6, 8, 6, 'X').r(7, H - 7, 10, 1, 'R');
    g.r(0, top - 2, 24, 2, 'z'); g.r(2, top - 4, 20, 2, 'V').r(4, top - 5, 4, 1, 'l').r(14, top - 5, 5, 1, 'l');
    g.r(17, top - 10, 1, 6, 'M').p(17, top - 11, 'E');
  },
  storage_pit(g, era, W, H, v) {
    g.r(2, H - 7, 12, 6, 'n').r(3, H - 6, 10, 4, 'X'); for (let x = 2; x < 14; x += 3) g.r(x, H - 8, 2, 2, 'T').p(x, H - 8, 'u');
    g.r(0, H - 4, 4, 4, 'N').p(1, H - 4, 'u'); g.r(12, H - 3, 4, 3, 'N');
  },
  granary(g, era, W, H, v) {
    for (const x of [2, 9, 15, 21]) g.r(x, H - 5, 2, 5, 't');
    wall(g, 1, H - 15, 22, 10, 'plank'); g.r(9, H - 13, 6, 8, 'D').r(9, H - 13, 6, 1, 'u');
    g.r(4, H - 5, 3, 1, 'u'); for (let y = H - 5; y < H; y += 2) g.r(4, y, 3, 1, 'u'); // ladder
    roof(g, 0, H - 30, 24, 16, 0.32); g.r(10, H - 25, 4, 3, 'D');
    g.r(17, H - 4, 4, 4, 'N');
  },
  warehouse(g, era, W, H, v) {
    wall(g, 1, H - 20, 30, 20, 'brick');
    for (const x of [4, 18]) { g.r(x, H - 12, 10, 12, 'M'); for (let k = 0; k < 10; k += 2) g.r(x + k, H - 12, 1, 12, 'm'); }
    for (let k = 0; k < 4; k++) { const x = k * 8; for (let r = 0; r < 7; r++) g.r(x + r, H - 27 + r, 8 - r, 1, r < 2 ? 'q' : r % 3 === 2 ? 'r' : 'R'); g.r(x, H - 27, 1, 7, 'G'); }
    g.r(0, H - 21, 32, 1, 'r'); crate(g, 0, H - 4); barrel(g, 28, H - 4);
  },
  well(g, era, W, H, v) {
    wall(g, 2, H - 7, 12, 7, 'stone'); g.r(4, H - 7, 8, 2, 'A').r(5, H - 7, 6, 1, 'a');
    g.r(2, H - 18, 2, 11, 'T').r(12, H - 18, 2, 11, 'T'); g.r(2, H - 15, 12, 1, 't'); g.r(7, H - 15, 1, 5, 'p').r(6, H - 10, 3, 2, 'T');
    peak(g, 0, H - 24, 16, 8);
  },
  windmill(g, era, W, H, v, frame) {
    for (let k = 0; k < 22; k++) { const inset = Math.round(k * 0.14); g.r(6 + inset, H - 1 - k, 12 - inset * 2, 1, k % 4 === 3 ? 's' : 'z'); g.p(17 - inset, H - 1 - k, 's'); }
    door(g, 10, H - 6, 4, 6); win(g, 11, H - 14, 2, 3);
    peak(g, 5, H - 31, 14, 9);
    const cx = 12, cy = H - 26, L = 11;
    const arms = frame ? [[1, 1], [-1, 1], [-1, -1], [1, -1]] : [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (const [dx, dy] of arms) for (let k = 1; k <= L; k++) {
      g.p(cx + dx * k, cy + dy * k, 't');
      if (k > 2) { const ox = dy && !dx ? 1 : dx && dy ? (dx === dy ? -1 : 1) : 0, oy = dx && !dy ? 1 : dx && dy ? (dx === dy ? 1 : 1) : 0; g.p(cx + dx * k + ox, cy + dy * k + oy, 'P'); g.p(cx + dx * k + ox * 2, cy + dy * k + oy * 2, k % 3 ? 'P' : 't'); }
    }
    g.r(cx - 1, cy - 1, 2, 2, 'X');
  },
  dock(g, era, W, H, v) {
    g.r(0, H - 12, 24, 7, 'u'); for (let x = 0; x < 24; x += 3) g.r(x, H - 12, 1, 7, 'T'); g.r(0, H - 6, 24, 1, 't');
    for (const x of [1, 11, 21]) g.r(x, H - 5, 2, 5, 't');
    g.r(4, H - 18, 14, 4, 'T').r(5, H - 19, 12, 1, 'u').r(4, H - 15, 14, 1, 't'); // the boat
    g.r(10, H - 28, 1, 10, 't'); g.r(11, H - 27, 6, 7, 'P').r(11, H - 21, 6, 1, 'p');
    crate(g, 18, H - 15); barrel(g, 1, H - 15);
  },
  mine(g, era, W, H, v) {
    for (let k = 0; k < 14; k++) { const inset = Math.round((13 - k) * 0.7); for (let x = inset; x < 24 - inset; x++) g.p(x, H - 14 + k, (x + k) % 6 === 0 ? 's' : k < 3 ? 'z' : 'S'); }
    g.r(7, H - 9, 9, 9, 'X'); g.r(6, H - 10, 11, 2, 'T'); g.r(6, H - 10, 2, 10, 'T'); g.r(15, H - 10, 2, 10, 'T'); g.p(11, H - 8, 'f');
    g.r(9, H - 1, 6, 1, 'm'); g.r(17, H - 6, 6, 4, 'm').r(17, H - 7, 6, 1, 'O').p(18, H - 8, 'O').p(21, H - 8, 'O'); g.p(18, H - 2, 'X').p(21, H - 2, 'X');
  },
  bonfire(g, era, W, H, v) {
    for (let a = 0; a < 12; a++) { const x = Math.round(8 + Math.cos(a / 12 * 6.283) * 6), y = Math.round(H - 4 + Math.sin(a / 12 * 6.283) * 3); g.r(x - 1, y - 1, 2, 2, a % 2 ? 's' : 'S'); }
    g.r(4, H - 5, 8, 2, 'T').r(5, H - 6, 6, 1, 'u').r(6, H - 4, 4, 1, 't');
  },
  fountain(g, era, W, H, v) {
    for (let k = 0; k < 9; k++) { const half = Math.round(Math.sqrt(1 - ((k - 4) / 4.5) ** 2) * 12); g.r(12 - half, H - 10 + k, half * 2, 1, k < 2 || k > 6 ? 'S' : 'A'); }
    g.r(3, H - 7, 18, 1, 'a'); g.r(0, H - 3, 24, 1, 's');
    g.r(9, H - 16, 6, 7, 'z').r(14, H - 16, 1, 7, 'S'); g.r(7, H - 17, 10, 2, 'S').r(8, H - 17, 8, 1, 'A');
    g.r(11, H - 22, 2, 5, 'a');
    if (era >= 5) g.r(10, H - 26, 4, 4, 'O').p(10, H - 26, 'f');
  },
  shrine(g, era, W, H, v) {
    wall(g, 1, H - 4, 14, 4, 'stone'); g.r(3, H - 14, 2, 10, 'T').r(11, H - 14, 2, 10, 'T');
    g.r(6, H - 11, 4, 7, 'z').r(7, H - 9, 2, 2, 'O'); g.p(4, H - 5, 'f').p(12, H - 5, 'f');
    peak(g, 0, H - 22, 16, 9);
  },
  temple(g, era, W, H, v) {
    g.r(0, H - 4, 32, 4, 'z').r(0, H - 2, 32, 1, 'S').r(0, H - 1, 32, 1, 's');
    wall(g, 3, H - 20, 26, 16, 'plaster'); door(g, 13, H - 12, 6, 8);
    for (let x = 3; x < 29; x += 5) { g.r(x, H - 20, 3, 16, 'z'); g.r(x + 2, H - 20, 1, 16, 'S'); g.r(x - 1, H - 21, 5, 1, 'S'); }
    g.r(1, H - 22, 30, 2, 'z'); peak(g, 1, H - 33, 30, 12); g.r(14, H - 29, 4, 3, 'O');
  },
  cathedral(g, era, W, H, v) {
    wall(g, 9, H - 32, 22, 32, 'stone'); door(g, 16, H - 13, 8, 13); g.r(17, H - 15, 6, 2, 'D');
    for (let k = 0; k < 7; k++) { const half = Math.round(Math.sqrt(1 - ((k - 3) / 3.5) ** 2) * 4); g.r(20 - half, H - 26 + k, half * 2, 1, (k + half) % 2 ? 'G' : 'E'); }
    peak(g, 9, H - 44, 22, 13); g.r(19, H - 50, 2, 7, 'O').r(17, H - 48, 6, 2, 'O');
    for (const x of [0, 31]) { wall(g, x, H - 44, 9, 44, 'stone'); for (let y = H - 40; y < H - 6; y += 8) win(g, x + 3, y, 3, 5, 'glass'); peak(g, x - 1, H - 66, 11, 23); g.r(x + 4, H - 69, 1, 4, 'O'); }
    for (const x of [8, 31]) g.r(x, H - 30, 1, 30, 's');
  },
  market(g, era, W, H, v) {
    const awn = ['B', 'E', 'O', 'A'];
    for (let k = 0; k < 4; k++) {
      const x = (k % 2) * 16 + 1, y = H - 30 + Math.floor(k / 2) * 15;
      g.r(x + 1, y + 6, 12, 7, 'u').r(x + 1, y + 12, 12, 1, 't'); g.r(x + 1, y + 6, 1, 7, 't').r(x + 12, y + 6, 1, 7, 't');
      for (let s = 0; s < 14; s += 2) g.r(x + s, y, 1, 5, awn[k]).r(x + s + 1, y, 1, 5, 'P');
      g.r(x - 1, y + 5, 16, 1, 'r');
      for (let s = 0; s < 4; s++) g.r(x + 2 + s * 3, y + 7, 2, 2, ['E', 'O', 'V', 'N'][(s + k) % 4]);
    }
    crate(g, 13, H - 16); barrel(g, 28, H - 4);
  },
  blacksmith(g, era, W, H, v) {
    wall(g, 1, H - 12, 22, 12, 'stone'); g.r(4, H - 9, 9, 9, 'X'); g.r(5, H - 5, 7, 4, 'F').r(7, H - 4, 3, 2, 'f');
    win(g, 17, H - 9, 3, 3); chimney(g, 16, H - 31, 10);
    roof(g, 0, H - 25, 24, 14, 0.3);
    g.r(14, H - 4, 6, 2, 'm').r(16, H - 2, 2, 2, 'm'); // anvil
    g.r(21, H - 9, 1, 9, 't').p(20, H - 9, 'M').p(22, H - 8, 'M');
  },
  watchtower(g, era, W, H, v) {
    for (const x of [2, 13]) g.r(x, H - 30, 2, 30, 'T');
    for (let y = H - 28; y < H; y += 6) { for (let k = 0; k < 10; k++) g.p(3 + k, y + Math.round(k * 0.5), 't'); }
    g.r(0, H - 34, 16, 5, 'u').r(0, H - 30, 16, 1, 't'); g.r(3, H - 33, 10, 2, 'X');
    peak(g, 0, H - 44, 16, 11); flag(g, 8, H - 50, 6);
  },
  barracks(g, era, W, H, v) {
    wall(g, 1, H - 10, 30, 10, 'stone'); wall(g, 1, H - 17, 30, 7, era >= 6 ? 'brick' : 'timber');
    for (const x of [4, 11, 20, 26]) win(g, x, H - 8, 3, 3); door(g, 15, H - 8, 4, 8);
    roof(g, 0, H - 30, 32, 14, 0.35); flag(g, 26, H - 38, 8);
    g.r(28, H - 6, 1, 6, 't').r(27, H - 9, 3, 4, 'N').p(28, H - 10, 'N');
  },
  castle(g, era, W, H, v) {
    // the keep behind
    wall(g, 16, H - 46, 24, 30, 'stone'); for (let x = 16; x < 40; x += 3) g.r(x, H - 48, 2, 2, 'S');
    for (const x of [20, 27, 34]) win(g, x, H - 40, 2, 4, 'dark');
    peak(g, 22, H - 60, 12, 14); flag(g, 28, H - 66, 6);
    // the curtain wall and gatehouse
    wall(g, 6, H - 22, 44, 22, 'stone'); for (let x = 6; x < 50; x += 3) g.r(x, H - 24, 2, 2, 'S');
    g.r(23, H - 14, 10, 14, 'X'); g.r(22, H - 15, 12, 1, 's'); for (let x = 24; x < 33; x += 2) g.r(x, H - 14, 1, 10, 'm');
    wall(g, 20, H - 28, 16, 6, 'stone'); for (let x = 20; x < 36; x += 3) g.r(x, H - 30, 2, 2, 'S'); flag(g, 21, H - 36, 6); flag(g, 33, H - 36, 6);
    // four towers with cones in the town's colour
    for (const x of [0, 46]) { wall(g, x, H - 34, 10, 34, 'stone'); win(g, x + 4, H - 26, 2, 4, 'dark'); win(g, x + 4, H - 14, 2, 4, 'dark'); peak(g, x - 1, H - 50, 12, 17); }
  },
  town_hall(g, era, W, H, v) {
    wall(g, 1, H - 22, 30, 22, era >= 6 ? 'brick' : 'plaster'); wall(g, 1, H - 4, 30, 4, 'stone');
    for (const x of [4, 9, 20, 25]) { win(g, x, H - 19, 3, 4); win(g, x, H - 11, 3, 4); }
    for (const x of [12, 18]) g.r(x, H - 16, 2, 12, 'z'); door(g, 14, H - 10, 4, 10); g.r(11, H - 17, 10, 1, 'z');
    roof(g, 0, H - 31, 32, 10, 0.5);
    wall(g, 12, H - 44, 8, 14, era >= 6 ? 'brick' : 'plaster'); g.r(13, H - 41, 6, 6, 'P').r(15, H - 39, 2, 1, 'X').r(16, H - 40, 1, 3, 'X');
    peak(g, 11, H - 52, 10, 9);
  },
  school(g, era, W, H, v) {
    wall(g, 1, H - 14, 22, 14, era >= 6 ? 'brick' : era >= 4 ? 'stone' : 'plaster');
    for (const x of [3, 8, 16]) win(g, x, H - 11, 3, 4, winKind(era)); door(g, 12, H - 7, 3, 7);
    roof(g, 0, H - 26, 24, 13, 0.35);
    wall(g, 9, H - 34, 6, 6, 'plaster'); g.r(11, H - 32, 2, 3, 'O'); peak(g, 8, H - 40, 8, 7);
  },
  library(g, era, W, H, v) {
    g.r(0, H - 3, 32, 3, 'z').r(0, H - 1, 32, 1, 's'); wall(g, 2, H - 18, 28, 15, 'plaster');
    for (let x = 3; x < 29; x += 5) { g.r(x, H - 18, 3, 15, 'z'); g.r(x + 2, H - 18, 1, 15, 'S'); }
    door(g, 14, H - 11, 4, 8); g.r(1, H - 20, 30, 2, 'z');
    for (let k = 0; k < 10; k++) { const half = Math.round(Math.sqrt(1 - ((9 - k) / 10) ** 2) * 9); g.r(16 - half, H - 30 + k, half * 2, 1, k < 3 ? 'q' : k % 3 === 2 ? 'r' : 'R'); }
    g.r(15, H - 33, 2, 3, 'O');
  },
  university(g, era, W, H, v) {
    const m = era >= 6 ? 'brick' : 'stone';
    wall(g, 1, H - 22, 46, 22, m);
    for (let x = 4; x < 46; x += 6) { win(g, x, H - 19, 3, 4, winKind(era)); win(g, x, H - 11, 3, 4, winKind(era)); }
    g.r(18, H - 24, 12, 24, 'z'); door(g, 22, H - 10, 4, 10); for (const x of [19, 27]) g.r(x, H - 22, 2, 12, 'S');
    roof(g, 0, H - 30, 48, 9, 0.6);
    for (let k = 0; k < 12; k++) { const half = Math.round(Math.sqrt(1 - ((11 - k) / 12) ** 2) * 9); g.r(24 - half, H - 42 + k, half * 2, 1, k < 3 ? 'q' : k % 3 === 2 ? 'r' : 'R'); }
    g.r(23, H - 47, 2, 5, 'O'); g.r(21, H - 35, 6, 3, 'P').p(24, H - 34, 'X');
  },
  hospital(g, era, W, H, v) {
    wall(g, 1, H - 30, 30, 30, 'white');
    for (let f = 0; f < 4; f++) for (const x of [4, 10, 19, 25]) win(g, x, H - 27 + f * 6, 3, 3, 'glass');
    g.r(12, H - 8, 8, 8, 'G').r(11, H - 9, 10, 1, 'E');
    g.r(13, H - 38, 6, 10, 'P').r(10, H - 35, 12, 4, 'P').r(15, H - 37, 2, 8, 'E').r(11, H - 34, 10, 2, 'E');
    g.r(0, H - 31, 32, 1, 'R');
    g.r(22, H - 5, 9, 4, 'P').r(22, H - 5, 9, 1, 'E').p(23, H - 1, 'X').p(29, H - 1, 'X').r(28, H - 4, 2, 2, 'G'); // ambulance
  },
  factory(g, era, W, H, v) {
    wall(g, 1, H - 18, 38, 18, 'brick'); for (const x of [4, 12, 20, 28]) win(g, x, H - 15, 4, 5); g.r(32, H - 10, 6, 10, 'M');
    for (let k = 0; k < 4; k++) { const x = 1 + k * 9; for (let r = 0; r < 7; r++) g.r(x + r, H - 25 + r, 9 - r, 1, r % 3 === 2 ? 'm' : 'M'); g.r(x, H - 25, 1, 7, 'G'); }
    for (const x of [6, 30]) { wall(g, x, H - 52, 5, 34, 'brick'); g.r(x - 1, H - 53, 7, 2, 'k'); g.r(x, H - 46, 5, 2, 'R'); }
    crate(g, 18, H - 4);
  },
  power_plant(g, era, W, H, v) {
    for (const cx of [9, 22]) for (let k = 0; k < 34; k++) { const half = Math.round(8 - Math.sin((k / 33) * Math.PI) * 3); g.r(cx - half, H - 36 + k, half * 2, 1, k % 7 === 0 ? 'c' : 'C'); g.p(cx + half - 1, H - 36 + k, 'c'); g.p(cx - half, H - 36 + k, 'P'); }
    wall(g, 26, H - 16, 14, 16, 'concrete'); for (const x of [28, 33]) win(g, x, H - 12, 3, 4, 'glass'); g.r(26, H - 17, 14, 1, 'R');
    for (const x of [31, 35, 39]) g.r(x, H - 26, 1, 10, 'M'); g.r(30, H - 25, 10, 1, 'm');
  },
  office(g, era, W, H, v) {
    wall(g, 1, H - 54, 22, 54, era >= 8 ? 'glass' : 'concrete');
    for (let y = H - 52; y < H - 6; y += 4) g.r(3, y, 18, 2, 'G').r(3, y, 1, 2, 'h');
    door(g, 9, H - 5, 6, 5, 'glass'); g.r(0, H - 56, 24, 2, 'R'); g.r(4, H - 59, 6, 3, 'M');
    if (v & 1) g.r(6, H - 62, 12, 3, 'B').r(7, H - 61, 10, 1, 'P');
  },
  skyscraper(g, era, W, H, v) {
    wall(g, 1, H - 56, 30, 56, 'glass'); wall(g, 5, H - 80, 22, 24, 'glass'); wall(g, 9, H - 94, 14, 14, 'glass');
    g.r(1, H - 57, 30, 1, 'R'); g.r(5, H - 81, 22, 1, 'R'); g.r(9, H - 95, 14, 1, 'R');
    g.r(1, H - 56, 2, 56, 'h'); g.r(5, H - 80, 2, 24, 'h'); g.r(9, H - 94, 2, 14, 'h');
    g.r(15, H - 104, 2, 9, 'M').p(15, H - 105, 'E'); g.r(11, H - 7, 10, 7, 'X').r(10, H - 8, 12, 1, 'R');
  },
  stadium(g, era, W, H, v) {
    const cx = 28, cy = H - 22;
    for (let y = -20; y <= 20; y++) for (let x = -28; x <= 28; x++) {
      const d = (x / 28) ** 2 + (y / 20) ** 2, i = (x / 19) ** 2 + (y / 12) ** 2;
      if (d > 1) continue;
      g.p(cx + x, cy + y, i <= 1 ? ((x + 40) % 8 < 4 ? 'V' : 'l') : d > 0.9 ? 'c' : (y + x) % 3 === 0 ? 'B' : (y % 2 ? 'C' : 'p'));
    }
    g.r(cx, cy - 11, 1, 23, 'P'); for (let a = 0; a < 16; a++) g.p(Math.round(cx + Math.cos(a / 16 * 6.283) * 4), Math.round(cy + Math.sin(a / 16 * 6.283) * 3), 'P');
    for (const x of [2, 53]) { g.r(x, H - 46, 1, 12, 'm'); g.r(x - 1, H - 47, 3, 2, 'f'); }
  },
  park(g, era, W, H, v) {
    for (let y = H - 32; y < H; y++) for (let x = 0; x < 32; x++) g.p(x, y, (x * 7 + y * 3) % 11 === 0 ? 'l' : 'V');
    g.r(0, H - 17, 32, 3, 'N'); g.r(14, H - 32, 3, 32, 'N');
    for (let k = 0; k < 6; k++) { const half = Math.round(Math.sqrt(1 - ((k - 2.5) / 3) ** 2) * 6); g.r(25 - half, H - 10 + k, half * 2, 1, k < 2 ? 'a' : 'A'); }
    tree(g, 3, H - 31); tree(g, 22, H - 31); tree(g, 4, H - 12); tree(g, 9, H - 26);
    g.r(18, H - 19, 5, 1, 'T').r(18, H - 18, 1, 1, 't').r(22, H - 18, 1, 1, 't'); // bench
  },
};
// extra sprite pixels above the footprint
const RISE = { hut: 8, house: 10, stone_house: 14, townhouse: 18, tenement: 12, apartment: [30, 38, 34, 42], tower: [56, 70, 62, 80], storage_pit: 0, granary: 8, warehouse: 4, well: 10, windmill: 22, dock: 6, mine: 2, bonfire: 0, fountain: 4, shrine: 8, temple: 4, cathedral: 22, market: 0, blacksmith: 10, watchtower: 36, barracks: 14, castle: 22, town_hall: 22, school: 18, library: 12, university: 18, hospital: 8, factory: 22, power_plant: 0, office: 38, skyscraper: 74, stadium: 0, park: 0 };

const RISE_OF = (type, v) => { const r = RISE[type] || 0; return Array.isArray(r) ? r[v % r.length] : r; };
const variantOf = (b) => ((b.id || 0) * 2654435761 >>> 0) % 4;
export const buildingSprite = (type, era, color, frame = 0, variant = 0) => spriteOf({ type, era, id: variant }, color, frame, variant);
function spriteOf(b, color, frame, variant = variantOf(b)) {
  const d = BUILDINGS[b.type], era = b.era || 0, key = `bld|${b.type}|${era}|${variant}|${color}|${frame}`;
  const W = d.w * 8, H = d.h * 8 + RISE_OF(b.type, variant);
  const g = new Grid(W, H);
  ART[b.type](g, era, W, H, variant, frame);
  return bake(key, g.rows(), palOf(color, variant + (b.id || 0)), 'qzWChP');
}

// ---------- the street grid ----------
const P = () => CONFIG.TOWN_BLOCK;
const TOWNS = new Map(); // band id -> layout cache
// Blocks with buildings, the streets around them (paved by era), farm tracks around field blocks,
// and the town walls of medieval and renaissance towns.
function layout(w, band) {
  if (CONFIG.TOWN_LAYOUT !== 'grid') return organicLayout(w, band);
  const list = w.state.buildings.filter((b) => b.band === band.id && b.built), era = eraOf(band), stage = band.stage || 0;
  const key = `${list.length}|${era}|${stage}`, c = TOWNS.get(band.id);
  if (c && c.key === key) return c;
  const s = w.size, p = P(), [ox, oy] = gridOrigin(band), blocks = new Map();
  for (const b of list) {
    const d = BUILDINGS[b.type];
    for (const [x, y] of [[b.x, b.y], [b.x + d.w - 1, b.y + d.h - 1]]) {
      const [bi, bj] = blockOf(band, x, y), k = `${bi},${bj}`;
      blocks.set(k, blocks.get(k) === 'town' || b.type !== 'field' ? 'town' : 'farm');
    }
  }
  blocks.set('0,0', 'town');
  const streets = new Map(); // tile -> 'town' | 'farm'
  let minI = 0, maxI = 0, minJ = 0, maxJ = 0;
  for (const [k, kind] of blocks) {
    const [bi, bj] = k.split(',').map(Number);
    if (kind === 'town') { minI = Math.min(minI, bi); maxI = Math.max(maxI, bi); minJ = Math.min(minJ, bj); maxJ = Math.max(maxJ, bj); }
    const x0 = ox + bi * p, y0 = oy + bj * p;
    for (let k2 = 0; k2 <= p; k2++) for (const [x, y] of [[x0 + k2, y0], [x0 + k2, y0 + p], [x0, y0 + k2], [x0 + p, y0 + k2]]) {
      if (x < 0 || y < 0 || x >= s || y >= s) continue;
      const i = y * s + x;
      if (kind === 'town' || !streets.has(i)) streets.set(i, kind);
    }
  }
  const walls = era >= 4 && era <= 5 && stage >= 3 ? { x0: ox + minI * p, y0: oy + minJ * p, x1: ox + (maxI + 1) * p, y1: oy + (maxJ + 1) * p } : null;
  const out = { key, streets, walls, box: [ox + minI * p, oy + minJ * p, ox + (maxI + 1) * p, oy + (maxJ + 1) * p], ox, oy };
  TOWNS.set(band.id, out);
  return out;
}
// WorldBox-like towns: a dirt road from every door to the plaza or the nearest road (found by a
// search around the buildings), the town's land tinted in its colour with a border line, and in
// medieval times a wall along that border with towers and gates where the roads leave town.
function organicLayout(w, band) {
  const list = w.state.buildings.filter((b) => b.band === band.id && b.built), era = eraOf(band), stage = band.stage || 0;
  const key = `o|${list.length}|${era}|${stage}`, c = TOWNS.get(band.id);
  if (c && c.key === key) return c;
  const s = w.size, t = w.tiles, occ = new Uint8Array(s * s), cx = band.campX, cy = band.campY;
  for (const b of w.state.buildings) { const d = BUILDINGS[b.type]; if (d) for (let yy = b.y; yy < b.y + d.h; yy++) for (let xx = b.x; xx < b.x + d.w; xx++) if (xx >= 0 && yy >= 0 && xx < s && yy < s) occ[yy * s + xx] = b.type === 'field' ? 2 : 1; }
  const plaza = new Set(), roads = new Set(), paths = [];
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) if (x >= 0 && y >= 0 && x < s && y < s && Math.hypot(x - cx, y - cy) <= 2.9 && !t.waterType[y * s + x] && occ[y * s + x] !== 1) plaza.add(y * s + x);
  const open = (i) => !occ[i] && !t.waterType[i];
  const town = list.filter((b) => b.type !== 'field' && !BUILDINGS[b.type].plaza).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const prev = new Int32Array(s * s), seen = new Uint32Array(s * s);
  let stamp = 0;
  for (const b of town) {
    const d = BUILDINGS[b.type];
    const doors = [[b.x + (d.w >> 1), b.y + d.h], [b.x - 1, b.y + d.h - 1], [b.x + d.w, b.y + d.h - 1], [b.x + (d.w >> 1), b.y - 1]];
    const start = doors.map(([x, y]) => y * s + x).find((i) => i >= 0 && i < s * s && open(i));
    if (start === undefined) continue;
    // breadth-first search to the plaza or a road already laid
    stamp++;
    const q = [start]; seen[start] = stamp; prev[start] = -1;
    let hit = -1;
    for (let k = 0; k < q.length && k < 5000; k++) {
      const i = q[k];
      if (roads.has(i) || plaza.has(i)) { hit = i; break; }
      const x = i % s, y = (i / s) | 0;
      for (const j of [i + 1, i - 1, i + s, i - s]) {
        const xx = j % s, yy = (j / s) | 0;
        if (j < 0 || j >= s * s || Math.abs(xx - x) > 1 || seen[j] === stamp || !(open(j) || plaza.has(j))) continue;
        seen[j] = stamp; prev[j] = i; q.push(j);
      }
    }
    if (hit < 0) continue;
    const path = [];
    for (let i = hit; i !== -1; i = prev[i]) { if (!plaza.has(i)) { roads.add(i); path.push(i); } }
    if (path.length > 4) paths.push(path);
  }
  // the town's land: a few tiles around its buildings and roads, and its fields
  const zone = new Set(), grow = (x, y, r) => { for (let yy = y - r; yy <= y + r; yy++) for (let xx = x - r; xx <= x + r; xx++) if (xx >= 0 && yy >= 0 && xx < s && yy < s && !t.waterType[yy * s + xx]) zone.add(yy * s + xx); };
  for (const b of list) { const d = BUILDINGS[b.type], r = b.type === 'field' ? 1 : 2; for (let yy = b.y; yy < b.y + d.h; yy++) for (let xx = b.x; xx < b.x + d.w; xx++) if (yy === b.y || xx === b.x || yy === b.y + d.h - 1 || xx === b.x + d.w - 1) grow(xx, yy, r); }
  for (const i of roads) grow(i % s, (i / s) | 0, 1);
  for (const i of plaza) grow(i % s, (i / s) | 0, 2);
  const border = [];
  for (const i of zone) { const out = [!zone.has(i - s), !zone.has(i + 1), !zone.has(i + s), !zone.has(i - 1)]; if (out.some(Boolean)) border.push([i, out]); }
  // medieval and renaissance walls: a ring just outside the houses, towers around it, gates on the roads
  let walls = null;
  if (era >= 4 && era <= 5 && stage >= 3) {
    walls = [];
    let Rw = 4;
    for (const b of town) { const d = BUILDINGS[b.type]; Rw = Math.max(Rw, Math.hypot(b.x + d.w / 2 - cx, b.y + d.h / 2 - cy) + Math.max(d.w, d.h) / 2 + 1.5); }
    Rw = Math.round(Rw);
    for (let y = cy - Rw - 1; y <= cy + Rw + 1; y++) for (let x = cx - Rw - 1; x <= cx + Rw + 1; x++) {
      if (x < 0 || y < 0 || x >= s || y >= s) continue;
      const dx = x - cx, dy = y - cy, dd = Math.hypot(dx, dy);
      if (Math.abs(dd - Rw) >= 0.55 || t.waterType[y * s + x] || occ[y * s + x] === 1) continue;
      const ang = Math.atan2(dy, dx), tower = Math.abs(((ang / (Math.PI / 6)) % 1 + 1) % 1 - 0.5) > 0.44;
      walls.push({ x, y, kind: roads.has(y * s + x) ? 'gate' : tower ? 'tower' : Math.abs(dy) > Math.abs(dx) ? 'wallH' : 'wallV' });
    }
  }
  let x0 = cx, y0 = cy, x1 = cx, y1 = cy;
  for (const i of zone) { const x = i % s, y = (i / s) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const streets = new Map([...roads].map((i) => [i, 'town']));
  const out = { key, organic: true, streets, plaza, zone, border, walls, paths, box: [x0, y0, x1, y1], ox: 0, oy: 0 };
  TOWNS.set(band.id, out);
  return out;
}
const STREET = ['#b89a64', '#b89a64', '#b89a64', '#bfae88', '#a9a59b', '#a9a59b', '#8f8b84', '#55565c', '#4e4f55'];
const tileHash = (i) => ((i * 2654435761) >>> 0) % 97;
// One street tile in sprite pixels (8 x 8): dirt with ruts, cobbles, flagstones or asphalt with
// kerbs and lane marks; over water a wooden or concrete bridge.
function drawStreetTile(R, w, band, era, i, kind, s, horiz) {
  const wet = w.tiles.waterType[i];
  if (wet) { // bridge, only over a river or a narrow strait
    const dx = horiz ? 1 : 0, dy = horiz ? 0 : 1, x = i % s, y = (i / s) | 0, land = (sg) => { for (let k = 1; k <= 4; k++) { const xx = x + dx * k * sg, yy = y + dy * k * sg; if (xx < 0 || yy < 0 || xx >= s || yy >= s) return false; if (!w.tiles.waterType[yy * s + xx]) return true; } return false; };
    if (!land(1) || !land(-1)) return;
    R(0, 0, 8, 8, era >= 6 ? '#a4a29c' : '#9a6a3a');
    if (era < 6) for (let k = 1; k < 8; k += 2) R(horiz ? k : 0, horiz ? 0 : k, horiz ? 1 : 8, horiz ? 8 : 1, '#6e4626');
    R(0, 0, horiz ? 8 : 1, horiz ? 1 : 8, '#5a3a20'); R(horiz ? 0 : 7, horiz ? 7 : 0, horiz ? 8 : 1, horiz ? 1 : 8, '#5a3a20');
    return;
  }
  if (kind === 'farm') { R(1, 1, 6, 6, '#b49a6a'); if (tileHash(i) % 3 === 0) R(3, 3, 1, 1, '#9a7e50'); return; }
  const base = STREET[era], hsh = tileHash(i);
  R(0, 0, 8, 8, base);
  if (era <= 2) { R(hsh % 6 + 1, (hsh >> 2) % 6 + 1, 1, 1, '#9a7c4c'); R((hsh >> 3) % 7, (hsh >> 1) % 7, 1, 1, '#cbb07a'); return; }
  if (era <= 5) { // cobbles
    for (let y = 0; y < 8; y += 2) for (let x = (y / 2) % 2; x < 8; x += 2) R(x, y, 1, 1, era === 3 ? '#a8977a' : '#8e8a80');
    return;
  }
  if (era === 6) { R(0, 3, 8, 1, '#7c7872'); R(horiz ? (hsh % 2) * 4 : 3, horiz ? 0 : 0, 1, horiz ? 3 : 8, '#7c7872'); return; }
  // asphalt with a dashed centre line; kerbs at the block edges
  if (horiz) R(1 + (hsh % 2) * 3, 3, 2, 1, '#e8d06a'); else R(3, 1 + (hsh % 2) * 3, 1, 2, '#e8d06a');
}
function drawStreets(ctx, w, camera, band, L, tx0, ty0, tx1, ty1, far) {
  if (L.organic) return drawOrganic(ctx, w, camera, band, L, tx0, ty0, tx1, ty1, far);
  const s = w.size, scale = camera.scale(), px = scale / CONFIG.TILE_PX, era = eraOf(band), p = P();
  for (const [i, kind] of L.streets) {
    const x = i % s, y = (i / s) | 0;
    if (x < tx0 - 1 || x > tx1 + 1 || y < ty0 - 1 || y > ty1 + 1) continue;
    const [sx, sy] = camera.tileToScreen(x, y);
    if (far) { if (w.tiles.waterType[i]) continue; ctx.fillStyle = kind === 'farm' ? '#b49a6a' : STREET[era]; ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.ceil(scale), Math.ceil(scale)); continue; }
    const R = (rx, ry, rw, rh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + rx * px), Math.floor(sy + ry * px), Math.ceil(rw * px), Math.ceil(rh * px)); };
    drawStreetTile(R, w, band, era, i, kind, s, ((y - L.oy) % p + p) % p === 0 && ((x - L.ox) % p + p) % p !== 0);
  }
  // the plaza: packed earth, then cobbles in a ring, then flagstones
  const [px0, py0] = [L.ox + 1, L.oy + 1];
  for (let y = py0; y < py0 + p - 1; y++) for (let x = px0; x < px0 + p - 1; x++) {
    if (x < tx0 - 1 || x > tx1 + 1 || y < ty0 - 1 || y > ty1 + 1 || w.tiles.waterType[y * s + x]) continue;
    const [sx, sy] = camera.tileToScreen(x, y);
    const d = Math.hypot(x + 0.5 - band.campX - 0.5, y + 0.5 - band.campY - 0.5);
    ctx.fillStyle = era <= 2 ? (d < 3.2 ? '#c4a676' : '#b89a64') : era <= 5 ? (Math.round(d) % 2 ? '#c8c0b0' : '#b2aa9a') : (x + y) % 2 ? '#d6d2ca' : '#c2beb6';
    ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.ceil(scale), Math.ceil(scale));
  }
}

const rgba = (c, a) => `rgba(${hex(c).join(',')},${a})`;
function drawOrganic(ctx, w, camera, band, L, tx0, ty0, tx1, ty1, far) {
  const s = w.size, scale = camera.scale(), px = scale / CONFIG.TILE_PX, era = eraOf(band), color = townColor(band);
  const inView = (i) => { const x = i % s, y = (i / s) | 0; return x >= tx0 - 1 && x <= tx1 + 1 && y >= ty0 - 1 && y <= ty1 + 1; };
  // the town's land, tinted, with a border line in its colour (WorldBox kingdoms)
  ctx.fillStyle = rgba(color, 0.16);
  for (const i of L.zone) if (inView(i)) { const [sx, sy] = camera.tileToScreen(i % s, (i / s) | 0); ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.ceil(scale), Math.ceil(scale)); }
  ctx.fillStyle = rgba(color, 0.85);
  const lw = Math.max(1, Math.round(px * 1.5));
  for (const [i, out] of L.border) {
    if (!inView(i)) continue;
    const [sx, sy] = camera.tileToScreen(i % s, (i / s) | 0), X = Math.floor(sx), Y = Math.floor(sy), Z = Math.ceil(scale);
    if (out[0]) ctx.fillRect(X, Y, Z, lw); if (out[2]) ctx.fillRect(X, Y + Z - lw, Z, lw);
    if (out[3]) ctx.fillRect(X, Y, lw, Z); if (out[1]) ctx.fillRect(X + Z - lw, Y, lw, Z);
  }
  // roads
  for (const i of L.streets.keys()) {
    if (!inView(i)) continue;
    const [sx, sy] = camera.tileToScreen(i % s, (i / s) | 0);
    if (far) { ctx.fillStyle = STREET[era]; ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.ceil(scale), Math.ceil(scale)); continue; }
    const R = (rx, ry, rw, rh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + rx * px), Math.floor(sy + ry * px), Math.ceil(rw * px), Math.ceil(rh * px)); };
    const horiz = L.streets.has(i - 1) || L.streets.has(i + 1);
    drawStreetTile(R, w, band, era, i, 'town', s, horiz && !(L.streets.has(i - s) || L.streets.has(i + s)));
  }
  // the plaza: packed earth, then cobbles, then flagstones
  for (const i of L.plaza) {
    if (!inView(i)) continue;
    const x = i % s, y = (i / s) | 0, [sx, sy] = camera.tileToScreen(x, y), d = Math.hypot(x - band.campX, y - band.campY);
    ctx.fillStyle = era <= 2 ? (d < 1.6 ? '#c4a676' : '#b89a64') : era <= 5 ? (Math.round(d) % 2 ? '#c8c0b0' : '#b2aa9a') : (x + y) % 2 ? '#d6d2ca' : '#c2beb6';
    ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.ceil(scale), Math.ceil(scale));
  }
}

// Tall things on the streets, sorted with the buildings: wall towers and gates, street lamps,
// trees in planters, carts and cars.
function streetThings(w, band, L, now, tx0, ty0, tx1, ty1) {
  const out = [], s = w.size, p = P(), era = eraOf(band), [bx0, by0, bx1, by1] = L.box;
  const vis = (x, y) => x >= tx0 - 2 && x <= tx1 + 2 && y >= ty0 - 2 && y <= ty1 + 6;
  if (L.organic) {
    if (L.walls) for (const o of L.walls) if (vis(o.x, o.y)) out.push({ y: o.y + 1, kind: o.kind, x: o.x, ty: o.y });
    if (era >= 5) for (const i of L.streets.keys()) { const x = i % s, y = (i / s) | 0; if (tileHash(i) % 9 === 0 && vis(x, y)) out.push({ y: y + 1, kind: 'lamp', x, ty: y }); }
    if (era >= 2) L.paths.slice(0, 16).forEach((path, k) => {
      const speed = era >= 7 ? 1.5 : 0.4, n = path.length, f = ((now / 1000) * speed + k * 7.3) % (n * 2), pos = f < n ? f : n * 2 - f, a = Math.min(n - 1, Math.floor(pos));
      const i = path[a], x = i % s, y = (i / s) | 0;
      if (!vis(x, y)) return;
      const j = path[Math.min(n - 1, a + 1)], dir = (j % s) >= x ? (f < n ? 1 : -1) : (f < n ? -1 : 1);
      out.push({ y: y + 0.9, kind: era >= 7 ? 'car' : 'cart', fx: x, ty: y, dir, c: k % 6 });
    });
    return out;
  }
  if (L.walls) {
    const { x0, y0, x1, y1 } = L.walls;
    const seg = (x, y, horiz) => { if (!vis(x, y) || w.tiles.waterType[y * s + x]) return; const cross = horiz ? ((x - L.ox) % p + p) % p === 0 : ((y - L.oy) % p + p) % p === 0; const corner = (x === x0 || x === x1) && (y === y0 || y === y1); out.push({ y: y + 1, kind: corner ? 'tower' : cross ? 'gate' : horiz ? 'wallH' : 'wallV', x, ty: y }); };
    for (let x = x0; x <= x1; x++) { seg(x, y0, true); seg(x, y1, true); }
    for (let y = y0 + 1; y < y1; y++) { seg(x0, y, false); seg(x1, y, false); }
  }
  if (era >= 5) for (let y = by0; y <= by1; y += p) for (let x = bx0; x <= bx1; x += p) if (vis(x, y) && L.streets.get(y * s + x) === 'town' && !w.tiles.waterType[y * s + x]) out.push({ y: y + 1, kind: 'lamp', x, ty: y });
  if (era >= 7) for (let y = by0 + p; y < by1; y += p) for (let x = bx0 + 3; x < bx1; x += 4) if (vis(x, y) && L.streets.get(y * s + x) === 'town' && x % p !== L.ox % p) out.push({ y: y + 0.6, kind: 'avtree', x, ty: y });
  // traffic: carts from the iron age, cars from the modern age, one or two on each street
  if (era >= 2) {
    for (let y = by0; y <= by1; y += p) {
      const len = bx1 - bx0; if (len <= 0) continue;
      for (let k = 0; k < (era >= 7 ? 2 : 1); k++) {
        const speed = era >= 7 ? 1.6 : 0.35, dir = (y / p + k) % 2 ? 1 : -1, ph = ((now / 1000) * speed + (y * 13 + k * 31) % len) % len;
        const fx = dir > 0 ? bx0 + ph : bx1 - ph, tx = Math.floor(fx);
        if (!vis(tx, y) || L.streets.get(y * s + tx) !== 'town' || w.tiles.waterType[y * s + tx]) continue;
        out.push({ y: y + 0.9, kind: era >= 7 ? 'car' : 'cart', fx, ty: y, dir, c: (y * 7 + k * 3) % 6 });
      }
    }
  }
  return out;
}
const CARS = ['#d83a3a', '#3a7ad8', '#f0f0ee', '#2a2a2a', '#e0b030', '#4aa83a'];
function drawThing(ctx, camera, px, o, color) {
  const [sx, sy] = camera.tileToScreen(o.fx ?? o.x, o.ty);
  const R = (x, y, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + x * px), Math.floor(sy + y * px), Math.ceil(ww * px), Math.ceil(hh * px)); };
  switch (o.kind) {
    case 'wallH': R(0, -4, 8, 12, '#9a978f'); R(0, -4, 8, 1, '#c8c5bd'); for (let x = 0; x < 8; x += 3) R(x, -6, 2, 2, '#b6b3aa'); R(0, 7, 8, 1, '#6e6b64'); break;
    case 'wallV': R(1, 0, 6, 8, '#9a978f'); R(1, 0, 1, 8, '#c8c5bd'); R(6, 0, 1, 8, '#6e6b64'); for (let y = 0; y < 8; y += 3) R(0, y, 2, 2, '#b6b3aa'); break;
    case 'gate': R(-2, -10, 12, 18, '#9a978f'); R(1, -2, 6, 10, '#262020'); R(-2, -10, 12, 1, '#c8c5bd'); for (let x = -2; x < 10; x += 3) R(x, -12, 2, 2, '#b6b3aa'); R(-2, -12, 1, 6, '#262020'); R(-1, -12, 3, 2, color); break;
    case 'tower': R(-3, -14, 14, 22, '#a9a69e'); R(-3, -14, 14, 1, '#d0cdc5'); R(8, -14, 3, 22, '#7f7c75'); R(2, -6, 3, 4, '#262020');
      for (let k = 0; k < 9; k++) { const h = Math.round((8 - k) * 0.85); R(-4 + h, -23 + k, 16 - h * 2, 1, k % 3 === 2 ? shade(color, 0.66) : color); } break;
    case 'lamp': R(1, -12, 1, 13, '#3a3a3a'); R(0, -14, 3, 2, '#3a3a3a'); R(0, -13, 3, 1, '#ffe066'); R(0, 0, 3, 1, '#3a3a3a'); break;
    case 'avtree': R(3, -2, 2, 4, '#5e3a1c'); R(0, -9, 8, 7, '#2c7a2c'); R(1, -10, 5, 2, '#4caa3c'); R(1, -8, 3, 3, '#4caa3c'); R(1, 2, 6, 1, '#7f7c75'); break;
    case 'cart': R(1, 1, 5, 3, '#8c5a30'); R(1, 0, 5, 1, '#b8824c'); R(2, 4, 1, 1, '#262020'); R(5, 4, 1, 1, '#262020'); R(o.dir > 0 ? 6 : -2, 1, 3, 3, '#a68452'); break;
    case 'car': { const c = CARS[o.c]; R(0, 2, 8, 3, c); R(2, 0, 4, 2, c); R(o.dir > 0 ? 4 : 2, 0, 2, 2, '#9ad8f6'); R(1, 5, 2, 1, '#202020'); R(5, 5, 2, 1, '#202020'); R(o.dir > 0 ? 7 : 0, 3, 1, 1, '#ffe066'); break; }
  }
}

// ---------- drawing ----------
const RUIN = '#8a8478';
export function drawBuildings(ctx, w, camera, tx0, ty0, tx1, ty1, now = 0) {
  const list = w.state.buildings;
  if (!list || !list.length) return;
  const scale = camera.scale(), px = scale / CONFIG.TILE_PX, far = scale < CONFIG.PERSON_DOT_SCALE;
  const items = [];
  for (const band of w.state.bands) {
    if (!band.settled) continue;
    const L = layout(w, band), [bx0, by0, bx1, by1] = L.box;
    if (bx1 < tx0 - 2 || bx0 > tx1 + 2 || by1 < ty0 - 2 || by0 > ty1 + 12) continue;
    drawStreets(ctx, w, camera, band, L, tx0, ty0, tx1, ty1, far);
    if (!far) for (const o of streetThings(w, band, L, now, tx0, ty0, tx1, ty1)) items.push({ y: o.y, thing: o, color: townColor(band) });
  }
  for (const b of list) {
    const d = BUILDINGS[b.type];
    if (!d || b.x + d.w < tx0 - 2 || b.x > tx1 + 2 || b.y + d.h < ty0 - 2 || b.y > ty1 + 14) continue;
    items.push({ y: b.y + d.h, b });
  }
  items.sort((a, b) => a.y - b.y); // nearer things cover the ones behind
  for (const it of items) {
    if (it.thing) { drawThing(ctx, camera, px, it.thing, it.color); continue; }
    const b = it.b, d = BUILDINGS[b.type], color = b.ruin ? RUIN : b.color || '#c8a060';
    const [sx, sy] = camera.tileToScreen(b.x, b.y);
    if (far) { // far away: one flat colour per building, the roof colour (WorldBox)
      ctx.fillStyle = b.type === 'field' ? (b.sown ? '#8aa040' : '#8a6a40') : b.built ? color : '#6a5a48';
      ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.max(1, Math.ceil(d.w * scale)), Math.max(1, Math.ceil(d.h * scale)));
      continue;
    }
    const R = (x, y, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + x * px), Math.floor(sy + y * px), Math.ceil(ww * px), Math.ceil(hh * px)); };
    const W = d.w * 8, H = d.h * 8;
    if (b.type === 'field') { drawField(R, b, W, H); continue; }
    if (!b.built) { drawSite(R, b, d, W, H); continue; }
    const frame = b.type === 'windmill' && !b.ruin ? Math.floor(now / 350) & 1 : 0;
    if (b.ruin) ctx.globalAlpha = 0.6;
    blit(ctx, spriteOf(b, color, frame), sx + d.w * scale / 2, sy + d.h * scale + px, px);
    ctx.globalAlpha = 1;
    if (!b.ruin) effects(R, b, d, W, H, now);
  }
}

// flames, chimney smoke, water spray
const SMOKE = { house: [[5, -30], [17, -30]], stone_house: [[4, -35], [18, -35]], townhouse: [[4, -39], [19, -39]], blacksmith: [[17, -31]], tenement: [[4, -44], [17, -44]], factory: [[8, -53], [32, -53]] };
function effects(R, b, d, W, H, now) {
  const f = Math.floor(now / 140 + b.id) % 3;
  if (b.type === 'bonfire') { R(5, H - 9 - (f & 1), 6, 4 + (f & 1), '#ff7a1c'); R(6, H - 11 + (f === 2 ? 1 : 0), 4, 3, '#ffb03a'); R(7, H - 12, 2, 2, '#ffe066'); return; }
  const list = SMOKE[b.type];
  if (list) {
    const v = ((b.id || 0) * 2654435761 >>> 0) % 4, [sx, sy] = list.length > 1 ? list[(b.type === 'tenement' || b.type === 'factory') ? 0 : v & 1 ? 0 : 1] : list[0];
    const pts = b.type === 'tenement' || b.type === 'factory' ? list : [[sx, sy]];
    for (const [x0, y0] of pts) {
      const k = (now / 700 + b.id * 0.37 + x0 * 0.1) % 1;
      for (let s = 0; s < 3; s++) { const kk = (k + s / 3) % 1; R(x0 + Math.round(kk * 4), H + y0 - Math.round(kk * 10), 2 + Math.round(kk * 3), 2 + Math.round(kk * 2), `rgba(225,225,225,${(0.75 * (1 - kk)).toFixed(2)})`); }
    }
  }
  if (b.type === 'fountain') { R(11 + f - 1, H - 24 - (f & 1), 1, 2, '#d4f2ff'); R(9 - f, H - 19, 1, 1, '#d4f2ff'); R(14 + f, H - 19, 1, 1, '#d4f2ff'); }
}

function drawField(R, b, W, H) {
  const ripe = b.grow / CONFIG.CROP_GROW_DAYS;
  R(0, 0, W, H, b.built ? '#6e5032' : '#7d6a50');
  if (!b.built) { for (let y = 2; y < H; y += 6) R(1, y, Math.round((W - 2) * b.work / BUILDINGS.field.work), 1, '#5a4028'); return; }
  const row = !b.sown ? '#5a3e24' : ripe < 0.3 ? '#6f8a3a' : ripe < 0.75 ? '#4f9a36' : '#d8b44a';
  for (let y = 1; y < H; y += 3) R(1, y, W - 2, 2, row);
  if (b.sown && ripe >= 0.3) for (let y = 1; y < H; y += 3) for (let x = 2 + (y % 2); x < W - 1; x += 3) R(x, y - 1, 1, 1, ripe >= 0.75 ? '#f0d060' : '#6fb848');
  R(0, 0, W, 1, '#8a6a40'); R(0, H - 1, W, 1, '#8a6a40'); R(0, 0, 1, H, '#8a6a40'); R(W - 1, 0, 1, H, '#8a6a40'); // low fence
}

// Scaffolding poles and planks, the walls rising with the work done.
function drawSite(R, b, d, W, H) {
  const k = Math.min(1, b.work / d.work), tall = H + RISE_OF(b.type, 0) * k, wall = Math.max(1, Math.round((tall - 2) * k));
  R(1, H - 1 - wall, W - 2, wall, (b.era || 0) >= 6 ? '#a8a49c' : '#9c7a52');
  R(0, H - tall, 1, tall, '#c8a878'); R(W - 1, H - tall, 1, tall, '#c8a878'); R(W >> 1, H - tall, 1, tall, '#c8a878');
  for (let y = H - tall + 2; y < H; y += 4) R(0, y, W, 1, '#b89868');
  R(2, H - 3, 4, 2, '#d8c8a0'); R(W - 6, H - 2, 3, 2, '#9a978f'); // planks and stones
}

// Town nameplates: a banner in the town's colour with name, population, stage and era.
export function drawNameplates(ctx, w, camera) {
  const scale = camera.scale();
  ctx.font = `bold ${scale < CONFIG.PERSON_DOT_SCALE ? 10 : 12}px sans-serif`; ctx.textAlign = 'center';
  for (const b of w.state.bands) {
    if (!b.settled) continue;
    const [sx, sy] = camera.tileToScreen(b.campX + 0.5, b.campY - 4.5);
    const label = `${b.name} · ${b.members.length} · ${t(`stage.${STAGES[stageOf(w, b)]}`)}`;
    const sub = t('town.era', { era: t(`era.${ERAS[eraOf(b)]}`) }) + ' · ' + t('town.stock', { wood: Math.floor(b.wood || 0), stone: Math.floor(b.stone || 0) });
    const tw = Math.max(ctx.measureText(label).width, ctx.measureText(sub).width * 0.85);
    ctx.fillStyle = 'rgba(20,16,12,0.72)'; ctx.fillRect(Math.floor(sx - tw / 2 - 6), Math.floor(sy - 13), Math.ceil(tw + 12), 28);
    ctx.fillStyle = townColor(b); ctx.fillRect(Math.floor(sx - tw / 2 - 6), Math.floor(sy - 13), 4, 28);
    ctx.fillStyle = '#f4e8c8'; ctx.fillText(label, sx, sy);
    ctx.font = `${scale < CONFIG.PERSON_DOT_SCALE ? 9 : 10}px sans-serif`; ctx.fillStyle = '#e0c890'; ctx.fillText(sub, sx, sy + 12);
    ctx.font = `bold ${scale < CONFIG.PERSON_DOT_SCALE ? 10 : 12}px sans-serif`;
  }
}
