// What stands on the map while a disaster goes on (section 21), sorted into the scene with the houses and trees:
// volcanoes (every one is a mountain with a crater; an erupting one throws up lava, streams run down its side and
// a dark plume leans with the wind), tornadoes, the front of a tsunami, black holes, burning rocks in the air.
// And the flames, for fires on the ground, in houses and in the open. Original pixel art, made from noise.
import { CONFIG } from './config.js';
import { hash01, hash2 } from './rng.js';
import { noise2 } from './noise.js';
import { waveSpot } from './disasters.js';
import { rock } from './fx.js';

const T = CONFIG.TILE_PX, TAU = Math.PI * 2;
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const paint = (w, h, color) => { const cv = canvas(w, h), g = cv.getContext('2d'); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = color(x, y); if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } } return cv; };
const LAVA = ['#ffe58a', '#ffb52e', '#ff7a1a', '#d8431a', '#8e2414'];

// ---------- flames ----------
// Tongues of fire, 10x15 pixels, eight frames in three shapes.
const FW = 10, FH = 15, FN = 8, flames = [];
function flame(v, f) {
  return (flames[v * FN + f] ||= paint(FW, FH, (x, y) => {
    const u = (y + 1) / FH, a = f / FN * TAU, n = noise2(x / 2.3 + v * 9, y / 3.2 + Math.sin(a) * 1.1 + v, 5) + noise2(x / 1.6 + 30 + v * 5, y / 2 + Math.cos(a) * 1.3, 6) * 0.5;
    const w = 0.5 + 4.1 * u ** 0.75 * (1 - Math.max(0, u - 0.8) * 1.6), d = Math.abs(x + 0.5 - FW / 2 + n * (1 - u) * 3.4) / w;
    if (d > 1 || u < 0.16 + n * 0.5 + d * 0.28) return null;
    const h = (1 - d) * 0.75 + u * 0.5 + n * 0.25;
    return h > 1.02 ? '#fff3c4' : h > 0.8 ? '#ffd23f' : h > 0.52 ? '#ff9420' : h > 0.28 ? '#f05a1c' : '#b8321a';
  }));
}
// A fire on tile i, whose corner is at (sx, sy) on the screen.
export function drawFlame(ctx, i, sx, sy, scale, now, own) {
  const px = scale / T, h = hash2(i, 5, 71);
  if (scale < 4) { ctx.fillStyle = (h + ((now / 130) | 0)) & 1 ? '#ffb52e' : '#f0641c'; ctx.fillRect(sx, sy, Math.max(1, scale * 0.9), Math.max(1, scale * 0.9)); return; } // far out a flickering dot
  const f = (((now / 85) | 0) + (h >>> 3)) % FN, k = own ? 1.15 : 0.85 + ((h >>> 9) % 5) * 0.08;
  ctx.drawImage(flame(h % 3, f), sx + ((h >>> 12) % 4 - 2) * px, sy + (8 - FH * k) * px, FW * k * px, FH * k * px);
}

// ---------- smoke ----------
const PUFFS = [['#3a3432', '#4c4542', '#645c58'], ['#75706c', '#8f8984', '#aaa49e']].map((P) => [5, 8, 11].map((r) => paint(r * 2 + 1, r * 2 + 1, (x, y) => { const d = Math.hypot(x - r, y - r) / r + noise2(x / 2.5, y / 2.5, r) * 0.3; return d > 1 ? null : P[y - r + (x - r) * 0.5 < -r * 0.35 ? 2 : y > r * 1.25 ? 0 : 1]; })));
// A plume of n puffs from (wx, wy), rising h pixels in ms and leaning with the wind.
function plume(v, wx, wy, n, h, ms, dark, lean, id, big) {
  for (let k = 0; k < n; k++) {
    const u = (v.now / ms + k / n + id * 0.13) % 1, cv = PUFFS[dark ? 0 : 1][Math.min(2, (u * 3) | 0)], s = cv.width * (0.7 + u * 0.8) * big;
    v.ctx.globalAlpha = Math.min(1, u * 6) * (1 - u) ** 0.8 * (dark ? 0.92 : 0.6);
    const [x, y] = v.at((wx + lean * u * h * 0.55 + Math.sin(u * 7 + k) * 3) / T, (wy - u * h) / T), q = s * v.px; v.ctx.drawImage(cv, x - q / 2, y - q / 2, q, q);
  }
  v.ctx.globalAlpha = 1;
}

// ---------- the volcano ----------
const VW = 90, VH = 62, VX = 45, FOOT = 58, HIGH = 47, RIM = 10; // sprite size, middle, foot line, height, half width of the crater
const halfAt = (h) => RIM + 31 * (1 - h / HIGH) ** 1.55; // half the width of the cone h pixels above its foot
const ROCK = ['#241b1e', '#372a2d', '#4d3c3d', '#665150', '#826a64', '#9e8478'];
const cones = new Map();
function cone(hot, seed) {
  const key = `${hot}|${seed}`; let cv = cones.get(key);
  if (cv) return cv;
  cones.set(key, (cv = paint(VW, VH, (x, y) => {
    const h = FOOT - y, dx = x + 0.5 - VX;
    const inC = (dx / (RIM - 1.5)) ** 2 + ((h - HIGH + 1.5) / 3.2) ** 2; // the mouth, seen from the front and above
    if (inC < 1) return hot ? LAVA[inC < 0.3 ? 0 : inC < 0.62 ? 1 : 2] : inC < 0.3 ? '#c8461c' : inC < 0.6 ? '#7c2a1a' : '#2a1614';
    if (h > HIGH + 2 - Math.abs(dx) * 0.06 - (noise2(x / 3, seed * 5, 3) > 0.12 ? 1 : 0) || h < -3) return null;
    const w = halfAt(Math.max(0, Math.min(HIGH, h))) + noise2(y / 3, seed * 7 + (dx > 0 ? 9 : 0), 8) * 3 + (h < 3 ? (3 - h) * 1.2 : 0), a = dx / w;
    if (Math.abs(a) > 1 || (h < 1 && hash01(x, y, 4) < 0.35 - h * 0.12)) return null;
    const ridge = noise2(a * 5.5 + seed, h / 26, 11) * 1.5 + noise2(x / 3.4, y / 4.6, 12) * 0.9, lip = h > HIGH - 3 ? 0.9 : 0; // gullies run down from the lip
    if (Math.abs(a) > 0.95) return ROCK[0];
    return ROCK[Math.max(0, Math.min(5, Math.round(2.35 - a * 1.7 + ridge + lip - (h < 5 ? 0.7 : 0))))];
  })));
  return cv;
}
// a: where across the front a stream runs, -1 to 1; how far it wanders at height h
const streamAt = (a, h, k) => a * (0.55 + 0.45 * (1 - h / HIGH)) + noise2(h / 9, k * 4.7, 31) * 0.24;
function drawVolcano(v, vol, k) {
  const w = v.w, on = vol.until > w.tick, warm = vol.vents && !on, bx = vol.x * T + 4 - VX, by = vol.y * T + 22 - FOOT, lean = Math.cos(w.state.climate.windDir), cy = by + FOOT - HIGH + 1, cx = bx + VX;
  v.blit(cone(on, k % 4), bx, by, 0, 0, VW, VH);
  if (vol.vents) vol.vents.forEach(([fx, fy], s) => { // the streams, glowing while it erupts, crust with a few embers after
    const a = Math.max(-0.9, Math.min(0.9, (fx - vol.x) / 3.6));
    for (let h = HIGH - 3; h > -2; h -= 2) {
      const q = halfAt(Math.max(0, h)), x = cx + streamAt(a, h, s + k) * q, wide = 2.4 + (1 - h / HIGH) * 3, flow = noise2(h / 5 + v.now / 420, s * 3, 41);
      if (on) { v.box(x - wide / 2 - 1, by + FOOT - h, wide + 2, 2.4, '#8e2414'); v.box(x - wide / 2, by + FOOT - h, wide, 2.4, LAVA[flow > 0.16 ? 0 : flow > -0.06 ? 1 : 2]); } else { v.box(x - wide / 2, by + FOOT - h, wide, 2.4, '#1c1213'); if (warm && hash01(h, s, 17) < 0.3) v.box(x - 0.5, by + FOOT - h, 1.5, 1.5, noise2(h, v.now / 900, 3) > 0 ? '#d8431a' : '#6e2216'); }
    }
  });
  if (v.far) { if (on) for (let i = 0; i < 6; i++) v.box(cx - 8 + hash01(i, (v.now / 120) | 0, 3) * 16, cy - 4 - hash01(i, (v.now / 120) | 0, 9) * 26, 5, 5, LAVA[i % 4]); return; }
  plume(v, cx, cy - 2, on ? 13 : 4, on ? 118 : 40, on ? 3600 : 5200, on, lean, k, on ? 1.35 : 0.6);
  if (!on) return;
  for (let i = 0; i < 40; i++) { // the fountain
    const u = (v.now / 950 + hash01(i, 1, 5)) % 1, vx = (hash01(i, 2, 5) - 0.5) * 46, up = 34 + hash01(i, 3, 5) * 44, x = cx + vx * u, y = cy - up * 4 * u * (1 - u) * 0.72 + u * u * 16, s = 1.6 + hash01(i, 4, 5) * 2;
    v.box(x - s / 2, y - s / 2, s, s, LAVA[Math.min(4, (u * 3.6 + hash01(i, 6, 5)) | 0)]);
  }
  v.box(cx - 4, cy - 9 - (noise2(v.now / 90, 1, 2) + 0.5) * 6, 8, 11, LAVA[1]); v.box(cx - 2, cy - 12 - (noise2(v.now / 90, 5, 2) + 0.5) * 8, 4, 13, LAVA[0]);
}

// ---------- the tornado ----------
const WIND = ['#eceff0', '#c9ced2', '#a2a9af', '#7d858c'], WHIRL = ['#fff0b0', '#ffc13f', '#f57a22', '#b8421c'], EARTH = ['#7a5a3a', '#5a4028', '#9a7a52', '#4c7a34'];
function drawTornado(v, h) {
  const C = h.hot > 0 ? WHIRL : WIND, x = h.x * T, y = h.y * T, age = Math.min(1, h.t / 40, (h.dur - h.t) / 50), t = v.now;
  for (let k = 0; k < 9; k++) { const a = t / 190 + k * 0.7, r = 9 + (k % 3) * 5; v.box(x + Math.cos(a) * r - 2, y + Math.sin(a) * r * 0.42 - 2, 4, 3, k % 2 ? 'rgba(206,190,158,0.75)' : 'rgba(150,132,104,0.75)'); }
  const n = Math.round(23 * age);
  for (let k = 0; k < n; k++) { // rings from the ground up, each wider, the light running round them
    const u = k / 23, r = 2.5 + 21 * u ** 1.35, cx = x + Math.sin(t / 330 + u * 4.2) * u * 9 + Math.sin(t / 130 + k) * 0.8, yy = y - k * 2.7, spin = Math.sin(t / 58 - k * 0.55);
    v.box(cx - r, yy - 3, r * 2, 3.4, C[2 + (k & 1)]); v.box(cx + spin * r * 0.45 - r * 0.5, yy - 3, r, 3.4, C[1]); v.box(cx + spin * r * 0.7 - r * 0.18, yy - 3, r * 0.36, 2, C[0]);
  }
  for (let k = 0; k < 10; k++) { const a = -t / 150 - k * 1.9, u = hash01(k, 3, 9), r = 8 + 21 * u; v.box(x + Math.cos(a) * r + Math.sin(t / 330 + u * 4) * u * 9, y - u * 58 + Math.sin(a) * 4, 2 + (k % 2), 2 + (k % 2), EARTH[k % 4]); }
}

// ---------- the wave ----------
function addWave(items, v, h) {
  for (let c = 0; c < h.e.length; c++) {
    if (h.e[c] <= 0) continue;
    const [px, py] = waveSpot(h, c, h.at); if (px < v.x0 - 3 || px > v.x1 + 3 || py < v.y0 - 2 || py > v.y1 + 4) continue;
    const grow = Math.min(1, h.at / 7), tall = (5 + h.e[c] * 0.15) * grow + noise2(c * 0.5, v.now / 260, 3) * 2.4, X = (px + 0.5) * T, Y = (py + 0.5) * T;
    items.push({ y: py + 0.55, draw() {
      for (let k = 6; k > 0; k--) { const [bx, by] = waveSpot(h, c, h.at - k * 0.75); v.box((bx + 0.5) * T - 4, (by + 0.5) * T - 4, 8, 8, `rgba(47,124,214,${0.8 - k * 0.12})`); if ((c * 7 + k * 5 + ((v.now / 300) | 0)) % 6 === 0) v.box((bx + 0.5) * T - 2, (by + 0.5) * T - 1, 4, 1.6, 'rgba(240,250,255,0.85)'); } // the water behind it
      v.box(X - 4, Y - tall, 8, tall + 4, '#1d57b0'); v.box(X - 4, Y - tall, 8, tall * 0.62, '#2f7cd6'); v.box(X - 4, Y - tall, 8, tall * 0.32, '#62abf0');
      v.box(X - 4, Y - tall - 1.5, 8, 2.6, '#f2faff'); v.box(X - 4 + hash01(c, (v.now / 110) | 0, 5) * 5, Y - tall - 3.4, 3, 2.4, '#ffffff'); if (h.land) v.box(X - 3 + hash01(c, (v.now / 90) | 0, 8) * 4, Y + 2, 3, 2, '#e4f2ff');
    } });
  }
}

// ---------- the black hole ----------
const HN = 8, HS = 72, holes = [];
const hole = (f) => (holes[f] ||= paint(HS, HS, (x, y) => {
  const dx = (x + 0.5) / HS * 2 - 1, dy = ((y + 0.5) / HS * 2 - 1) * 1.18, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), n = noise2(x / 5, y / 5, 13) * 0.25;
  if (d < 0.36) return '#050209'; if (d < 0.41) return '#ffe9c4'; if (d < 0.46) return '#ffb45a';
  const arm = Math.sin(a * 3 + d * 11 - f / HN * TAU) + n;
  if (d > 0.98 - n || (d > 0.6 && hash01(x, y, f) < (d - 0.6) * 2)) return null;
  return arm > 0.45 ? (d < 0.62 ? '#ffd0e8' : '#c48af2') : arm > 0 ? '#7c46c8' : arm > -0.5 ? '#3c2270' : '#170c30';
}));
function drawHole(v, h) {
  const grow = Math.min(1, h.t / 40) * (h.dur - h.t < 14 ? (h.dur - h.t) / 14 : 1), R = (2.2 + h.r * 0.62 * Math.min(1, h.t / h.dur + 0.25)) * grow, [sx, sy] = v.at(h.x + 0.5, h.y + 0.5), s = R * 2 * v.scale;
  v.ctx.drawImage(hole(((v.now / 70) | 0) % HN), sx - s / 2, sy - s / 2, s, s);
  for (let k = 0; k < 26; k++) { const u = 1 - (v.now / 800 + hash01(k, 1, 3)) % 1, a = hash01(k, 2, 3) * TAU + (1 - u) * 3, r = R * T * (0.4 + u * 1.2); v.box((h.x + 0.5) * T + Math.cos(a) * r, (h.y + 0.5) * T + Math.sin(a) * r * 0.85, 2, 2, EARTH[k % 4]); } // what it tears off
}

// ---------- into the scene ----------
export function addDisasters(items, v) {
  const w = v.w, near = (x, y, m) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m + 6;
  w.volcanoes.forEach((o, k) => { if (near(o.x, o.y, 8) && w.tiles.height[o.y * w.size + o.x] >= CONFIG.SEA_LEVEL) items.push({ y: o.y + 2.2, draw: () => drawVolcano(v, o, k), x0: o.x - 4.6, y0: o.y - 4.4, x1: o.x + 5.6, y1: o.y + 2.7 }); });
  for (const h of w.state.hazards || []) {
    if (h.type === 'tornado' && near(h.x, h.y, 6)) items.push({ y: h.y + 0.6, draw: () => drawTornado(v, h) });
    else if (h.type === 'hole' && near(h.x, h.y, 14)) v.over.push(() => drawHole(v, h));
    else if (h.type === 'tsunami') addWave(items, v, h);
    else if (h.type === 'falling' && near(h.x, h.y, 30)) v.over.push(() => {
      const f = Math.min(1, (h.t + v.part) / h.dur), [ex, ey] = v.at(h.x + 0.5, h.y + 0.5);
      if (!h.from) { const up = (1 - f) * 26 * v.scale; rock(v.ctx, ex + up * 0.6, ey - up, v.px, 0.6, h.id, v.now, h.kind === 'meteor' ? 1.6 : 1); return; } // a meteor slants in
      const [ax, ay] = v.at(h.from[0] + 0.5, h.from[1] - 3), x = ax + (ex - ax) * f, y = ay + (ey - ay) * f - Math.sin(f * Math.PI) * 5.5 * v.scale, s = 3.4 * v.px;
      for (let k = 1; k < 5; k++) { const g = Math.max(0, f - k * 0.05), q = s * (1 - k * 0.17); v.ctx.fillStyle = LAVA[k]; v.ctx.fillRect(ax + (ex - ax) * g - q / 2, ay + (ey - ay) * g - Math.sin(g * Math.PI) * 5.5 * v.scale - q / 2, q, q); }
      v.ctx.fillStyle = LAVA[0]; v.ctx.fillRect(x - s / 2, y - s / 2, s, s);
    });
  }
}
