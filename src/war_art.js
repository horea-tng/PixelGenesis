// War on the map (section 21): trenches with sandbags and wire, sharpened stakes, baskets of earth and barricades;
// craters, the fallen, broken guns; stones, balls, shells and rockets on their way with a shadow under them, and what
// they do where they land; houses with holes in their roofs and the heaps left of them; muzzle flashes and powder
// smoke; the tents of armies and of people who fled; each army's standard and the plate over it with its strength, its
// courage and what it is about to do; and, seen from far above, the front itself as a line between two colours. All
// of it is read from what the simulation keeps (front.js, battle.js), nothing here changes anything.
import { CONFIG } from './config.js';
import { ENGINES, AIRCRAFT } from './data.js';
import { hash01, hash2 } from './rng.js';
import { noise2 } from './noise.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from './world.js';
import { townColor } from './town.js';
import { flagRamp } from './building_art.js';
import { baked } from './sprites_town.js';
import { drawThing } from './people_art.js';
import { fronts, men, inLine } from './front.js';
import { lineOf, tactics } from './line.js';
import { isAway } from './refuge.js';
import { addFlights, wreck } from './air_art.js';

const T = CONFIG.TILE_PX, HOUR = TICKS_PER_HOUR, css = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;
const seen = (v, x, y, m = 3) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m;
// A drawing on a grid of its own pixels, with a dark edge around what is set.
export function art(key, W, H, fn, edge = 'rgba(28,18,12,0.8)') {
  return baked(key, W, H, (R) => {
    const g = new Map(), rim = new Set();
    fn((x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) g.set(y * W + x, c); });
    if (edge) for (const k of g.keys()) for (const j of [k % W ? k - 1 : -1, k % W < W - 1 ? k + 1 : -1, k - W, k + W]) if (j >= 0 && j < W * H && !g.has(j)) rim.add(j);
    for (const j of rim) R(j % W, (j / W) | 0, 1, 1, edge);
    for (const [k, c] of g) R(k % W, (k / W) | 0, 1, 1, c);
  });
}
const line = (set, x0, y0, x1, y1, c) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let k = 0; k <= n; k++) set(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, typeof c === 'function' ? c(k / n) : c); };

// ---------- what soldiers dig and build where they stand ----------
const WAYS = 16, wayOf = (a) => ((Math.round(a / (Math.PI * 2) * WAYS) % WAYS) + WAYS) % WAYS, S = 28, M = S / 2 - 0.5; // sixteen directions, one drawing each
const facing = (k) => [Math.cos(k / WAYS * Math.PI * 2), Math.sin(k / WAYS * Math.PI * 2)];
// A stretch of trench from one man's place to the next, (dx, dy) tiles away; side: on which hand of it the enemy is.
// Drawn flat: the ditch with duckboards, dark under the wall in front, loose earth behind; then two rows of sandbags.
const PAD = 11, ditchBox = (dx, dy) => [Math.abs(dx) * T + PAD * 2, Math.abs(dy) * T + PAD * 2, dx < 0 ? -dx * T + PAD : PAD, dy < 0 ? -dy * T + PAD : PAD];
const along = (dx, dy, side, fn) => { // u along it, t towards the enemy, over: how far past one of its ends
  const [W, H, x0, y0] = ditchBox(dx, dy), l = Math.hypot(dx, dy) * T, ux = l ? dx * T / l : 1, uy = l ? dy * T / l : 0; // a hole for one man when it leads nowhere
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const px = x - x0, py = y - y0, u = px * ux + py * uy, over = Math.max(0, -u, u - l); fn(x, y, u, (px * -uy + py * ux) * side, over, l); }
};
const pit = (dx, dy, side, v) => { const [W, H] = ditchBox(dx, dy); return baked(`pit|${dx}|${dy}|${side}|${v}`, W, H, (R) => along(dx, dy, side, (x, y, u, t, over) => {
  const e = noise2(x / 4 + v * 9, y / 4, 7) * 1.2, n = hash01(x + v * 31, y, 51), d = over ? Math.hypot(over, t + 1.4) : Math.abs(t + 1.4); if (d > 5.4 + e) return;
  R(x, y, 1, 1, t < -5.2 + e ? (n < 0.45 ? '#9a774f' : '#7f5e3b') : t < -4.2 + e ? '#5b4029' : t > 2.2 ? '#1c120b' : t > -2.4 && t < 0.6 && (((Math.floor(u) % 5) + 5) % 5) < 3 ? (n < 0.3 ? '#6b4f33' : '#7d5f3e') : n < 0.25 ? '#3f2b1b' : '#2f1f16');
})); };
const bags = (dx, dy, side, v) => { const [W, H] = ditchBox(dx, dy); return art(`bags|${dx}|${dy}|${side}|${v}`, W, H, (set) => along(dx, dy, side, (x, y, u, t, over) => {
  if (over > 2 || t < 2.6) return;
  const k = Math.floor((u + 40 + v * 2) / 5), q = (((u + 40 + v * 2) % 5) + 5) % 5, n = hash01(k, dx * 7 + dy, 5), out = 5.4 + n * 1.5; if (t > out || (n < 0.12 && t > 4)) return; // each bag a little out of line, one missing here and there
  set(x, y, q < 1 ? '#6d5a3a' : t > out - 1.4 ? (n < 0.5 ? '#8d7750' : '#9a835a') : t < 3.6 ? (n < 0.5 ? '#e2cf9f' : '#d6c08c') : (n < 0.5 ? '#c4ae7c' : '#b8a272'));
})); };
// Which man's place each trench goes on to: the nearest one on his right hand that faces the same way.
const joined = new WeakMap();
function joints(w) {
  const works = w.state.works, dry = (q, dx, dy) => { const n = Math.max(Math.abs(dx), Math.abs(dy)) * 2; for (let k = 1; k <= n; k++) if (w.tiles.waterType[Math.round(q.y + dy * k / n) * w.size + Math.round(q.x + dx * k / n)]) return false; return true; }; // no trench runs through water
  const key = `${works.length}|${works[0]?.t}|${works[works.length - 1]?.t}`; let c = joined.get(works); if (c?.key === key) return c.to;
  const L = works.filter((q) => q.k === 'trench'), to = new Map();
  for (const q of L) {
    const fx = Math.cos(q.a), fy = Math.sin(q.a); let best = null, bv = 5;
    for (const o of L) { if (o === q || o.q !== q.q || Math.abs(o.x - q.x) > 4 || Math.abs(o.y - q.y) > 4) continue; const dx = o.x - q.x, dy = o.y - q.y, u = -dx * fy + dy * fx, deep = Math.abs(dx * fx + dy * fy), c = u + deep * 1.6; if (u > 0.5 && deep < 1.7 && c < bv && Math.cos(o.a - q.a) > 0.5 && dry(q, dx, dy)) { bv = c; best = o; } } // on along the same line, not back to the one behind it
    const end = [Math.round(-fy * 1.4), Math.round(fx * 1.4)]; to.set(q, best ? [best.x - q.x, best.y - q.y] : dry(q, ...end) ? end : [0, 0]);
  }
  joined.set(works, { key, to }); return to;
}
const wire = (k) => art(`wire|${k}`, S, S, (set) => { const [fx, fy] = facing(k); for (let u = -8; u <= 8; u++) { const z = (u & 3) - 1.5; set(M - fy * u + fx * z, M + fx * u + fy * z, u % 2 ? '#aab0b6' : '#7d848b'); if (((u % 6) + 6) % 6 === 2) { set(M - fy * u, M + fx * u - 2, '#4a3423'); set(M - fy * u - 1, M + fx * u - 1, '#4a3423'); set(M - fy * u + 1, M + fx * u - 1, '#4a3423'); set(M - fy * u, M + fx * u, '#5d4430'); set(M - fy * u - 1, M + fx * u + 1, '#4a3423'); set(M - fy * u + 1, M + fx * u + 1, '#4a3423'); } } }, null);
const stakes = (k, v) => art(`stakes|${k}|${v}`, S, S, (set) => { // sharpened stakes leaning at the enemy, bound to a log
  const [fx, fy] = facing(k), at = (u, t) => [M - fy * u + fx * t, M + fx * u + fy * t];
  line(set, ...at(-6, 5), ...at(6, 5), (f) => (f * 13 | 0) % 5 === 0 ? '#5c3a1e' : '#8a5f35'); line(set, ...at(-6, 6), ...at(6, 6), '#6b4526');
  for (const u of [-5, -1.5, 2, 5.5]) { const s = (hash01(u + 9, v, 3) - 0.5) * 2.4, [x0, y0] = at(u, 2.6), [x1, y1] = at(u + s, 9.5); line(set, x0, y0, x1, y1 - 4, (f) => (f > 0.8 ? '#f0ddb0' : f > 0.35 ? '#c79a5c' : '#9a6c3a')); }
});
const gabion = (k, v) => art(`gabion|${k}|${v}`, S, S, (set) => { // wicker baskets full of earth
  const [fx, fy] = facing(k); for (const u of [-5, 0, 5]) { const x = Math.round(M - fy * u + fx * 5), y = Math.round(M + fx * u + fy * 5); for (let b = 0; b < 7; b++) for (let a = -2; a <= 2; a++) set(x + a, y + b - 5, b < 2 ? (Math.abs(a) + b < 3 && hash01(a + x, b + v, 4) < 0.7 ? '#6d4c2d' : '#8a6a42') : (a + b) % 2 ? '#a57d48' : '#7b5a31'); }
});
// whatever the houses gave: a crate, a barrel, planks, sacks, a wheel, a table on its side
const JUNK = { w: '#7a5228', W: '#b98a50', l: '#d8ae70', k: '#4a2f18', i: '#8b959f', s: '#d3bf8f', S: '#9a8250' }, HEAPS = [
  ['......lWw.', '.....lWw..', '.lWWWWwWw.', '.WkwwkWWw.', '.WwkkwWww.', '.WwkkwWWw.', '.WkwwkWww.', '.wwwwwwww.'], ['..WWWW....', '.WlWWwk...', '.iiiiii...', '.WlWWwk...', '.WlWWwk.ss', '.iiiiiissS', '.WlWWwksSS', '..wwwk.SSS'],
  ['lW......lW', '.WW....Ww.', '..Ww..Ww..', '...WwWw...', '....Ww....', '...WwWw...', '..Ww..Ww..', '.Ww....Ww.', 'Ww......Ww'], ['...sssS...', '..ssSssS..', '.sssSsssS.', '.SSSSSSSS.', 'ssssSssssS', 'sssSSsssSS', 'SSSSSSSSSS'],
  ['...kwwk...', '..w.kk.w..', '.k..kw..k.', '.wkkWWkkw.', '.wkkWWkkw.', '.k..kk..k.', '..w.wk.w..', '...kwwk...'], ['lWWWWWWWWl', 'WwWWwWWwWW', 'WWwWWwWWwW', 'WwWWwWWwWW', 'kwwwwwwwwk', '.k......k.', '.k......k.'],
];
const barricade = (v) => art(`barricade|${v}`, 12, 12, (set) => HEAPS[v].forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') set(x + 1, y + 11 - HEAPS[v].length, JUNK[ch]); })));
const sandbags = (k, v) => art(`sandbag|${k}|${v}`, S, S, (set) => { // a low half circle of them before one man
  const [fx, fy] = facing(k); for (let n = -4; n <= 4; n++) { const a = n * 0.3, x = Math.round(M + (fx * Math.cos(a) - fy * Math.sin(a)) * 7), y = Math.round(M + (fy * Math.cos(a) + fx * Math.sin(a)) * 5.5); for (let j = 0; j < 3; j++) for (let i = -1; i <= 1; i++) set(x + i, y + j - 2, j === 0 ? (hash01(n, v, 5) < 0.5 ? '#e2cf9f' : '#d6c08c') : j === 1 ? (i === 1 ? '#9a835a' : '#c4ae7c') : '#7d6a45'); }
});
// A ladder from the foot of the wall to its walk.
function drawLadder(v, q) { const x1 = q.x * T + 4, y1 = q.y * T - 8, x0 = x1 - Math.cos(q.a) * 11, y0 = q.y * T + 6 - Math.sin(q.a) * 9, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)); for (let k = 0; k <= n; k++) { const f = k / n, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f; v.box(x - 3, y, 7, 1, k % 3 ? 'rgba(0,0,0,0)' : '#c08c54'); v.box(x - 3, y, 1, 1.4, '#7a5230'); v.box(x + 3, y, 1, 1.4, '#5a3a20'); } }
const WORK = { stakes, gabion, sandbag: sandbags };
function addWorks(items, v) {
  const w = v.w, s = w.size, t = w.tiles, next = w.state.works?.length && !v.far ? joints(w) : null;
  for (const q of w.state.works || []) {
    if (!seen(v, q.x, q.y)) continue;
    if (q.k === 'ladder') { if (!v.far) items.push({ y: q.y + (Math.sin(q.a) < -0.2 ? 1.02 : 0.98), draw: () => drawLadder(v, q) }); continue; }
    const i = q.y * s + q.x, k = wayOf(q.a), z = (q.x * 7 + q.y * 3) & 1, x = q.x * T + 4 - S / 2, y = q.y * T + 4 - S / 2, fy = Math.sin(q.a); if (t.building[i] > 0) continue;
    if (v.far) { v.box(q.x * T, q.y * T, T, T, q.k === 'trench' ? '#4a3323' : '#a98350'); continue; }
    if (q.k === 'barricade') { items.push({ y: q.y + (fy > 0.3 ? 0.95 : 0.1), draw: () => v.blit(barricade(hash2(q.x, q.y, 5) % 6), q.x * T - 2 + Math.round(Math.cos(q.a) * 6), q.y * T - 4 + Math.round(fy * 5), 0, 0, 12, 12) }); continue; }
    const front = q.y + (fy > 0.3 ? 0.96 : fy < -0.3 ? 0.02 : 0.5); // before the man or behind him, whichever way the enemy is
    if (q.k !== 'trench') { const wall = WORK[q.k] || stakes; items.push({ y: front, draw: () => v.blit(wall(k, z), x, y, 0, 0, S, S) }); continue; }
    const [dx, dy] = next.get(q), side = dx * fy - dy * Math.cos(q.a) > 0 ? 1 : -1, [W, H, x0, y0] = ditchBox(dx, dy), X = q.x * T + 4 - x0, Y = q.y * T + 4 - y0;
    items.push({ y: Math.min(q.y, q.y + dy) - 2.6, draw: () => v.blit(pit(dx, dy, side, z), X, Y, 0, 0, W, H) }, { y: front + (fy > 0.3 ? Math.max(0, dy) : Math.min(0, dy)), draw: () => v.blit(bags(dx, dy, side, z), X, Y, 0, 0, W, H) }); // the ditch lies under everyone's feet
    if ((q.x + q.y) % 2 === 0) { const a = Math.round(q.x + 0.5 + Math.cos(q.a) * 2.3), b = Math.round(q.y + 0.5 + fy * 2.3), j = b * s + a; if (t.building[j] === -1 && !t.road[j] && !t.waterType[j]) items.push({ y: b - 0.2, draw: () => v.blit(wire(k), a * T - S / 2, b * T - S / 2, 0, 0, S, S) }); }
  }
}

// ---------- what is left behind ----------
const hole = (r, v) => baked(`hole|${r}|${v}`, 34, 28, (R) => {
  const rx = 4.5 + r * 3.2, ry = rx * 0.68;
  for (let y = 0; y < 28; y++) for (let x = 0; x < 34; x++) {
    const a = (x - 16.5) / rx, b = (y - 13.5) / ry, d = Math.hypot(a, b) + noise2(x / 3 + v * 7, y / 3, 19) * 0.22, n = hash01(x + v * 40, y, 23);
    if (d < 0.62) R(x, y, 1, 1, b < -0.1 ? '#20150e' : n < 0.3 ? '#3b2a1b' : '#2e2015'); else if (d < 0.86) R(x, y, 1, 1, b > 0.2 ? '#7d5e3c' : '#4c3622'); else if (d < 1.02) R(x, y, 1, 1, n < 0.6 ? '#8e6d47' : '#6f5334'); else if (d < 1.7 && n < 0.34 * (1.7 - d)) R(x, y, 1, 1, n < 0.1 ? '#4c3622' : '#7a5b3a');
  }
});
const PILE = [['#8a6238', '#6b4824', '#b48c56'], ['#8a6238', '#6b4824', '#c9b48a'], ['#8f8a80', '#7a5230', '#b5b0a4'], ['#a5a197', '#77736b', '#d2cfc4'], ['#96938b', '#6e4a2c', '#cdb88f'], ['#a0573f', '#77402f', '#cdb88f'], ['#9a4a36', '#6d3325', '#b56a50'], ['#97999a', '#6c6f73', '#8f4a38'], ['#a9abab', '#74777b', '#7fb0c8']];
// What a building of w x h tiles comes down to: stumps of its walls, stones and beams, soot.
export const rubble = (w, h, era, v) => baked(`rubble|${w}|${h}|${era}|${v}`, w * T + 8, h * T + 14, (R) => {
  const W = w * T, H = h * T, [A, B, C] = PILE[era] || PILE[2], rnd = (a, b) => hash01(a + v * 77, b, 61);
  for (let y = 0; y < H + 6; y++) for (let x = 0; x < W + 6; x++) { const e = Math.min(x, W + 5 - x, y, H + 5 - y) + noise2(x / 4, y / 4, v) * 3; if (e > 1.2) R(x + 1, y + 7, 1, 1, rnd(x, y) < 0.3 ? 'rgba(30,24,20,0.85)' : 'rgba(48,38,31,0.8)'); }
  const wall = (x, y, n) => { for (let q = 0; q < n; q++) R(x, y - q, 1, 1, q === n - 1 ? C : (x + (q >> 1)) % 4 === 0 || q % 3 === 0 ? B : A); R(x, y + 1, 1, 1, 'rgba(20,14,10,0.7)'); };
  for (let x = 2; x < W + 4; x++) { const n = Math.round(3 + noise2(x / 5, 3, v + 11) * 7 + rnd(x, 1) * 2); if (n > 1) wall(x + 1, 12, n); }
  for (let y = 0; y < H - 6; y++) { const n = Math.round(1 + noise2(9, y / 5, v + 5) * 4); if (n > 0) { wall(3, 13 + y, n); } const m = Math.round(1 + noise2(29, y / 5, v + 8) * 5); if (m > 0) wall(W + 3, 13 + y, m); }
  for (let k = 0; k < w * h * 5; k++) { const y = 11 + Math.floor(Math.sqrt((k + 1) / (w * h * 5)) * (H - 6)), x = 4 + Math.floor(rnd(k, 7) * (W - 5)), a = 2 + Math.floor(rnd(k, 8) * 3), b = 1 + Math.floor(rnd(k, 9) * 2), c = rnd(k, 10); R(x, y, a, b + 1, 'rgba(22,15,11,0.8)'); R(x, y, a, b, c < 0.45 ? A : c < 0.75 ? B : C); R(x, y, a, 1, c < 0.6 ? C : A); }
  for (let k = 0; k < 2 + w; k++) { const x = 5 + rnd(k, 20) * (W - 14), y = 14 + rnd(k, 21) * (H - 10), n = 6 + rnd(k, 22) * 6, s = rnd(k, 23) - 0.5; for (let q = 0; q < n; q++) { R(Math.round(x + q), Math.round(y + q * s), 1, 2, era < 7 ? '#3a2415' : '#4b4e52'); R(Math.round(x + q), Math.round(y + q * s), 1, 1, era < 7 ? (q % 4 ? '#7d5530' : '#5a3a20') : '#7f858b'); } }
});
// An engine that was hit: black and still.
const scorched = (e, left) => baked(`scorched|${e}|${left}`, 48, 36, (R, g) => { drawThing(g, e, left, 24, 33, 1, -1); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(24,19,16,0.66)'; g.fillRect(0, 0, 48, 36); });
function addScars(items, v) {
  const w = v.w;
  for (const c of w.state.scars || []) {
    if (!seen(v, c.x, c.y, 8)) continue;
    const age = v.tick - c.t;
    if (c.k === 'hole') { const a = Math.min(1, 1.25 - age / (CONFIG.SCAR_DAYS * TICKS_PER_DAY)), r = Math.max(1, Math.min(3, Math.round(c.r * 1.2))); if (v.far) { v.box(c.x * T - 3, c.y * T - 3, 6, 6, `rgba(50,34,22,${a.toFixed(2)})`); continue; } items.push({ y: c.y - 2.2, draw: () => { v.ctx.globalAlpha = a; v.blit(hole(r, hash2(c.t, Math.round(c.x * 9)) & 3), Math.round(c.x * T) - 17, Math.round(c.y * T) - 14, 0, 0, 34, 28); v.ctx.globalAlpha = 1; } }); } else if (v.far) { if (c.k === 'heap') v.box(c.x * T, c.y * T, c.w * T, c.h * T, '#4d443c'); } else if (c.k === 'heap') {
      const cv = rubble(c.w, c.h, 2, c.id & 3); items.push({ y: c.y + c.h - 0.4, draw: () => { v.ctx.globalAlpha = Math.min(1, 1.3 - age / (CONFIG.SCAR_DAYS * TICKS_PER_DAY)); v.blit(cv, c.x * T - 4, c.y * T - 7, 0, 0, cv.width, cv.height); v.ctx.globalAlpha = 1; } });
    } else if (c.k === 'gun') items.push({ y: c.y - 0.1, draw: () => { if (AIRCRAFT[c.e]) { const cv = wreck(c.e); v.blit(cv, Math.round(c.x * T - cv.width / 2), Math.round(c.y * T - cv.height / 2), 0, 0, cv.width, cv.height); } else v.blit(scorched(c.e, c.d < 0), Math.round(c.x * T) - 24, Math.round(c.y * T) - 33, 0, 0, 48, 36); if (age < HOUR * 30) puffs(v, c.x * T, c.y * T - 5, c.x * 7, 4, 22, 0.55, 0.5 + 0.5 * Math.min(1, age / 100)); } }); else if (c.k === 'body') items.push({ y: c.y - 0.55, draw: () => fallen(v, c) });
  }
}
// One of the fallen: he lies in his colours, his weapon beside him.
function fallen(v, c) {
  const k = (v.w.state.kingdoms || []).find((o) => o.id === c.q), F = flagRamp(k?.color || '#9a8a70'), x = Math.round(c.x * T), y = Math.round(c.y * T), d = c.d < 0 ? -1 : 1, R = (a, b, w, h, col) => v.box(x + (d > 0 ? a : -a - w), y + b, w, h, col), skin = ['#e8c4a0', '#cda073', '#a07048', '#6e482d'][c.id & 3];
  R(-6, -4, 12, 5, 'rgba(24,16,12,0.6)'); R(-3, 0, 7, 1, 'rgba(110,24,18,0.55)');
  R(-5, -2, 1, 2, '#2c2119'); R(-4, -2, 3, 1, '#5b4a3a'); R(-4, -1, 3, 1, '#4a3a2c'); R(-1, -3, 4, 3, css(F[2])); R(-1, -3, 4, 1, css(F[3])); R(0, -1, 1, 1, skin); R(3, -3, 2, 2, skin); R(3, -4, 3, 1, '#8b959f'); R(5, -3, 1, 2, '#6a737c');
  R(-4, 1, 7, 1, (c.id & 1) ? '#7a4e2a' : '#5b646e'); R(3, 1, 2, 1, '#c4ccd4');
}

// ---------- smoke, fire, shells ----------
// Smoke that rises, spreads and thins out: n puffs up to h pixels high.
function puffs(v, x, y, seed, n, h, alpha, dark, lean = 9, fat = 1) { for (let k = 0; k < n; k++) { const f = (v.now / 2400 + seed * 0.37 + k / n) % 1, r = (2 + f * 5.5) * fat, g = Math.round(54 + (1 - dark) * 140 + f * 44); v.box(x + Math.sin(f * 5 + seed + k) * 2 + f * lean - r / 2, y - f * h - r, r, r, `rgba(${g},${g - 4},${g - 8},${(alpha * (1 - f) * Math.min(1, f * 6)).toFixed(2)})`); } }
const HOT = ['#fff3b0', '#ffd23f', '#ff9a24', '#ee5a1a', '#a8301a'];
// Holes in the roof, soot and cracks, more of them the more of the house is gone. sp: a sprite of building_art.js.
const broken = new WeakMap();
export function battered(sp, level) {
  let l = broken.get(sp); if (!l) broken.set(sp, (l = [])); if (l[level]) return l[level];
  const { width: W, height: H } = sp.cv, cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d'); g.drawImage(sp.cv, 0, 0);
  const img = g.getImageData(0, 0, W, H), D = img.data, salt = W * 3 + H, cut = [0, 0.34, 0.2, 0.06][level], tall = sp.dy;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, up = tall - y; if (D[k + 3] < 200 || up < 3) continue;
    const n = noise2(x / 4.5, y / 3.6, salt) + noise2(x / 2, y / 2, salt + 4) * 0.25, f = up / tall;
    if (level === 3 && up > tall * (0.6 + noise2(x / 5, 2, salt + 9) * 0.38)) { D[k + 3] = 0; continue; } // the ridge has fallen in
    if (n > cut + 0.12 && f > 0.16) { const beam = (x + y * 2) % 9 === 0 || (x - y + 60) % 11 === 0, c = beam ? [104, 70, 40] : up % 2 ? [30, 21, 17] : [40, 28, 21]; for (let q = 0; q < 3; q++) D[k + q] = c[q]; } else if (n > cut) for (let q = 0; q < 3; q++) D[k + q] *= 0.45; else { const soot = 1 - level * 0.09 - Math.max(0, noise2(x / 7, y / 9, salt + 2)) * 0.18 * level; for (let q = 0; q < 3; q++) D[k + q] = D[k + q] * soot + (1 - soot) * 34; }
  }
  g.putImageData(img, 0, 0); return (l[level] = { ...sp, cv });
}
// What a stone, a ball or a shell looks like on its way: f from 0 to 1.
function drawShell(v, sh) {
  const f = (v.tick - sh.t0) / (sh.t1 - sh.t0); if (f < 0 || f > 1) return;
  const E = ENGINES[sh.e] || AIRCRAFT[sh.e], dx = sh.x1 - sh.x0, dy = sh.y1 - sh.y0, d = Math.hypot(dx, dy), arc = E ? E.arc : 0.05, z0 = sh.z || (E ? 9 : 6), at = (g) => [(sh.x0 + dx * g) * T, (sh.y0 + dy * g) * T, Math.sin(Math.PI * g) * d * T * arc + z0 * (1 - g)], [x, y, z] = at(f);
  if (!seen(v, x / T, (y - z) / T, 2)) return;
  if (v.far) { v.box(x - 4, y - z - 4, 8, 8, sh.k === 'stone' ? '#4a4640' : '#ffcf4a'); return; }
  const big = sh.k === 'stone' ? 5 : sh.k === 'ball' || sh.k === 'shell' || sh.k === 'bomb' ? 4 : 3;
  if (arc > 0.1) v.box(x - big / 2, y - 1, big, 2, 'rgba(20,14,10,0.35)'); // its shadow runs along the ground
  if (sh.k === 'rocket' || sh.k === 'shell') for (let q = 1; q < 9; q++) { const g = f - q * 0.02 * (18 / Math.max(6, d)); if (g < 0) break; const [a, b, c] = at(g), r = sh.k === 'rocket' ? 1.5 + q * 0.4 : 1; v.box(a - r / 2, b - c - r / 2, r, r, sh.k === 'rocket' && q < 3 ? HOT[q] : `rgba(222,218,210,${(0.6 - q * 0.06).toFixed(2)})`); }
  if (sh.k === 'stone') { v.box(x - 3, y - z - 3, 6, 6, '#26221d'); v.box(x - 2, y - z - 2, 4, 4, '#8d8980'); v.box(x - 2, y - z - 2, 3, 2, '#bdb8ac'); } else if (sh.k === 'bomb') { v.box(x - 1.5, y - z - 3, 3, 5, '#1c1f16'); v.box(x - 0.5, y - z - 2, 1, 3, '#6d7650'); v.box(x - 2.5, y - z - 4, 5, 1, '#3a3f2c'); } else if (sh.k === 'ball' || sh.k === 'shell') { v.box(x - 2, y - z - 2, 4, 4, '#17130f'); v.box(x - 1, y - z - 1, 1, 1, '#8b8680'); } else {
    const [a, b, c] = at(Math.min(1, f + 0.02)), l = Math.hypot(a - x, b - c - y + z) || 1, ux = (a - x) / l, uy = (b - c - y + z) / l, n = sh.k === 'bolt' ? 9 : sh.k === 'arrow' ? 6 : sh.k === 'rocket' ? 5 : 7; // drawn along its flight
    for (let q = 0; q < n; q++) v.box(x - ux * q - 0.5, y - z - uy * q - 0.5, 1.4, 1.4, sh.k === 'bolt' || sh.k === 'arrow' ? (q === 0 ? '#e4e9ee' : q > n - 3 ? '#efe6d0' : '#7a5230') : sh.k === 'rocket' ? (q ? '#d8dade' : '#c23a2a') : q < 3 ? '#fff6d0' : '#ffb63a');
  }
}
// Where it comes down: a flash and a ball of fire, or dust and stones, then smoke.
function drawBlast(v, q) {
  const a = v.tick - q.t; if (a < 0 || a > 30 || !seen(v, q.x, q.y, 6)) return;
  const x = q.x * T, y = q.y * T, hot = q.k === 'shell' || q.k === 'rocket' || q.k === 'shot' || q.k === 'bomb', r = q.r * T, seed = hash2(q.t, Math.round(q.x * 16), 3);
  if (v.far) { if (a < 14) v.box(x - r, y - r, r * 2, r * 2, hot ? (a < 5 ? '#fff0a8' : '#ff7a24') : '#a08a68'); return; }
  const R = (k, s) => hash01(seed + k, s, 77);
  for (let k = 0; k < 9; k++) { const f = Math.min(1, a / 30 + k * 0.02), s = (3 + R(k, 1) * 4) * (0.6 + f * 1.3), g = hot ? 58 + f * 90 : 150 + f * 40; v.box(x + (R(k, 2) - 0.5) * r * 1.7 * (0.5 + f) - s / 2 + f * 5, y - 3 - R(k, 3) * r * 0.7 - f * 20 - s / 2, s, s, `rgba(${g | 0},${(g * (hot ? 0.96 : 0.88)) | 0},${(g * (hot ? 0.92 : 0.7)) | 0},${(0.75 * (1 - f)).toFixed(2)})`); }
  if (hot && a < 11) for (let k = 0; k < 15; k++) { const f = a / 11, l = Math.sqrt(R(k, 4)) * r * (0.35 + f * 0.75), t = R(k, 5) * 6.283, s = (4.5 - f * 2.4) * (0.6 + R(k, 6) * 0.7); v.box(x + Math.cos(t) * l - s / 2, y - 3 - Math.abs(Math.sin(t)) * l * 0.8 - f * 5 - s / 2, s, s, HOT[Math.min(4, Math.floor(f * 3.6 + R(k, 7) * 1.4))]); }
  if (hot && a < 3) { v.box(x - 5, y - 6, 10, 5, '#ffe89a'); v.box(x - 3, y - 8, 6, 9, '#ffe89a'); v.box(x - 4, y - 7, 8, 7, '#fff6cf'); }
  if (a < 18) for (let k = 0; k < 12; k++) { const f = a / 18, t = R(k, 8) * 6.283, l = (0.5 + R(k, 9)) * r * 1.6 * f, z = Math.sin(f * Math.PI) * (8 + R(k, 10) * 14); v.box(x + Math.cos(t) * l, y + Math.sin(t) * l * 0.6 - z, k % 3 ? 1 : 2, k % 3 ? 1 : 2, hot ? (k % 2 ? '#3a281a' : '#ffae3a') : k % 2 ? '#6e5436' : '#9b958a'); }
}
// The flash at a muzzle and the smoke after it: (x, y) the muzzle on the screen, a the ticks since the shot.
export function muzzle(v, x, y, left, a, kind) {
  const { ctx, px } = v, d = left ? -1 : 1, box = (bx, by, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x + (d > 0 ? bx : -bx - w) * px), Math.round(y + by * px), Math.ceil(w * px), Math.ceil(h * px)); }, gun = kind === 'gun';
  if (a < (gun ? 4 : 2.2)) { const s = gun ? 2 : 1; box(0, -1 * s, 2 * s, 2 * s, '#fffbe0'); box(2 * s, -0.5 * s, 2 * s, s, '#ffe27a'); box(s, -2 * s, s, s, '#ffb63a'); box(s, s, s, s, '#ffb63a'); if (gun) box(6, -1, 3, 2, '#ff9a24'); }
  const last = gun ? 34 : kind === 'powder' ? 26 : 7, n = gun ? 7 : kind === 'powder' ? 4 : 1;
  if (a < last) for (let k = 0; k < n; k++) { const f = a / last, s = (gun ? 2.4 : 1.4) + f * (gun ? 4 : 2.8), g = 236 - f * 36; box(2 + k * (gun ? 2.4 : 1.6) * (0.5 + f) + f * 4, -1 - f * (gun ? 9 : 6) + ((k * 5) % 3) - 1, s, s, `rgba(${g | 0},${(g - 4) | 0},${(g - 12) | 0},${(0.7 * (1 - f)).toFixed(2)})`); }
}

// ---------- tents ----------
const tent = (c, k) => art(`tent|${c}|${k}`, 16, 13, (set) => { const F = flagRamp(c); for (let y = 0; y < 10; y++) for (let x = 7 - Math.ceil(y * 0.72); x <= 7 + Math.ceil(y * 0.72); x++) set(x, y + 2, x > 6 && x < 9 && y > 4 ? '#2c2119' : x < 7 ? css(k ? F[4] : [226, 214, 188]) : css(k ? F[2] : [186, 170, 140])); set(7, 1, '#7a5230'); set(7, 0, css(F[3])); set(8, 0, css(F[3])); });
// A few tents and a fire on open ground around (x, y); the places are found once and kept while the camp stands.
const camps = new Map();
function addCamp(items, v, id, x, y, n, color, own) {
  const w = v.w, s = w.size, t = w.tiles, key = `${id}|${x | 0}|${y | 0}`; let c = camps.get(key);
  if (!c || c.w !== w || c.n < n) {
    const at = [], shut = (j) => t.building[j] !== -1 || t.road[j] || t.waterType[j] || t.height[j] < CONFIG.SEA_LEVEL || t.treeAge[j];
    for (let k = 1; at.length <= n && k < 90; k++) { // the first spot is the fire's
      const a = k * 2.4 + x, r = 1.2 + Math.sqrt(k) * 1.15, X = Math.round(x + Math.cos(a) * r), Y = Math.round(y + Math.sin(a) * r * 0.8), i = Y * s + X;
      if (X > 1 && Y > 1 && X < s - 2 && Y < s - 2 && ![i, i + 1, i - 1].some(shut) && !at.some(([p, q]) => Math.abs(p - X) < 2 && Math.abs(q - Y) < 2)) at.push([X, Y]);
    }
    camps.set(key, (c = { w, n, at })); if (camps.size > 60) camps.delete(camps.keys().next().value);
  }
  for (const [X, Y] of c.at.slice(1, n + 1)) if (seen(v, X, Y)) { if (v.far) v.box(X * T, Y * T, T, T, own ? color : '#e2d6bc'); else items.push({ y: Y + 0.8, draw: () => v.blit(tent(color, own ? 1 : 0), X * T - 4, Y * T - 6, 0, 0, 16, 13) }); }
  if (c.at.length && !v.far) items.push({ y: c.at[0][1] + 0.7, draw: () => { const X = c.at[0][0] * T + 3, Y = c.at[0][1] * T + 5, f = Math.floor(v.now / 130) % 3; v.box(X - 2, Y, 6, 2, '#5b3a20'); v.box(X - 1, Y - 3 - (f & 1), 4, 4 + (f & 1), HOT[2]); v.box(X, Y - 5 + (f === 2 ? 1 : 0), 2, 3, HOT[1]); puffs(v, X, Y - 4, x, 3, 18, 0.3, 0.4); } });
}

// ---------- into the scene ----------
// What the rest of the scene wants to know about the war: where trenches are and the fallen lie, who leads, which towns
// their people have left and how many guests the others have.
export function reckon(v) {
  const w = v.w, s = w.size, count = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  Object.assign(v, { trench: new Set(), ladders: new Set(), fallen: new Set(), leaders: new Set(), empty: new Set(), gone: new Map(), guests: new Map() });
  for (const q of w.state.works || []) if (q.k === 'trench') v.trench.add(q.y * s + q.x); else if (q.k === 'ladder') for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) v.ladders.add((q.y + b) * s + q.x + a);
  for (const c of w.state.scars || []) if (c.k === 'body') v.fallen.add((c.y | 0) * s + (c.x | 0));
  v.drill = new Map(); for (const f of w.state.fronts || []) if (f.state !== 'home') { v.leaders.add(f.ga); v.leaders.add(f.gd); v.drill.set(f.id, { a: tactics(w, f, 'a').drill, d: tactics(w, f, 'd').drill }); }
  for (const p of w.people || []) if (isAway(w, p)) { count(v.gone, p.bandId); if (p.host) count(v.guests, p.host); }
  for (const b of w.state.bands || []) if (b.refuge && (v.gone.get(b.id) || 0) > b.members.length * 0.4) v.empty.add(b.id);
}
export function addWar(items, v) {
  const w = v.w;
  addWorks(items, v); addScars(items, v);
  for (const f of w.state.fronts || []) { // the camp behind the attackers' line
    if (f.state === 'home' || f.state === 'march' || f.state === 'take' || !f.camp) continue;
    const k = (w.state.kingdoms || []).find((o) => o.id === f.a), [x, y] = f.camp; if (seen(v, x, y, 10)) addCamp(items, v, `f${f.id}`, x, y, Math.min(16, 2 + Math.floor(f.na / 7)), k?.color || '#c8a060', true);
  }
  for (const b of w.state.bands || []) { const n = v.guests.get(b.id) || 0; if (n < (b.fled ? 1 : 4)) continue; const a = hash01(b.id, 7, 3) * 6.283, r = b.fled ? 0 : (b.reach || 8) + 4, x = b.campX + Math.cos(a) * r, y = b.campY + Math.sin(a) * r; // beside the town that took them in, or round their own fire
    if (seen(v, x, y, 8)) addCamp(items, v, `b${b.id}`, x, y, Math.min(12, Math.ceil(n / 4)), townColor(b), false); } // those who fled here
  for (const sh of w.state.shells || []) v.over.push(() => drawShell(v, sh));
  for (const q of w.state.blasts || []) v.over.push(() => drawBlast(v, q));
  addFlights(v);
}
// The standard beside a general, waving in the colour of his country.
export function drawStandard(v, sx, sy, color, left) {
  const { ctx, px } = v, F = flagRamp(color), d = left ? 1 : -1, s = Math.floor(v.now / 170) % 4, R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(sx + (d > 0 ? x : -x - w) * px), Math.round(sy - y * px), Math.ceil(w * px), Math.ceil(h * px)); };
  R(3, 20, 3, 20, 'rgba(26,18,12,0.75)'); R(4, 20, 1, 20, '#9a6a3c'); R(3, 22, 3, 2, '#ffd25a');
  for (let i = 0; i < 9; i++) { const q = [0, 1, 1, 0][(i + s) % 4]; R(5 + i, 20 - q, 1, 8, 'rgba(26,18,12,0.75)'); R(5 + i, 19 - q, 1, 6, css(F[i < 2 ? 4 : i > 6 ? 2 : 3])); if (i > 2 && i < 6) R(5 + i, 17 - q, 1, 2, '#fdf3d0'); }
}

// ---------- over everything: the plates of the armies, and the front from far above ----------
const SIGN = { // what an army is about to do
  attack: ['x.....x', '.x...x.', '..x.x..', '...x...', '..x.x..', 'yx...xy', '.y...y.'], hold: ['xxxxxxx', 'x..y..x', 'x..y..x', 'x.yyy.x', '.x.y.x.', '..xyx..', '...x...'], march: ['..x....', '..xx...', 'yyyxx..', 'yyyxxx.', 'yyyxx..', '..xx...', '..x....'],
  fire: ['...x...', '.x.x.x.', '..yyy..', 'xxyyyxx', '..yyy..', '.x.x.x.', '...x...'], flee: ['yxxxxx.', 'yxxxxx.', 'yxxxxx.', 'yxxxx..', 'y......', 'y......', 'y......'], wait: ['xxxxxxx', '.x...x.', '..xxx..', '...x...', '..x.x..', '.xxxxx.', 'xxxxxxx'],
};
const doing = (f, side) => (f.state === 'muster' ? (side === 'a' ? 'wait' : 'hold') : f.state === 'march' ? (side === 'a' ? 'march' : 'hold') : f.state === 'barrage' ? 'fire' : f.state === 'charge' ? (side === 'a' ? 'attack' : 'hold') : f.state === 'counter' ? (side === 'd' ? 'attack' : 'hold') : f.state === 'take' ? (side === 'a' ? 'attack' : 'hold') : f.state === 'withdraw' ? (side === 'a' ? 'flee' : f.follow ? 'march' : 'hold') : f.state === 'regroup' ? 'wait' : f.state === 'home' ? 'flee' : 'hold');
// taken: where plates stand already, [x, y, width, height] each.
export function drawArmies(v, taken = []) {
  const w = v.w, ctx = v.ctx; if (!w.state.fronts?.length) return;
  const at = (x, y) => v.at(x, y);
  for (const f of fronts(w)) {
    const K = { a: (w.state.kingdoms || []).find((k) => k.id === f.a), d: (w.state.kingdoms || []).find((k) => k.id === f.d) };
    if (v.scale < CONFIG.FRONT_LINE_SCALE) drawFront(v, f, K);
    for (const side of ['a', 'd']) {
      const list = (w.people || []).filter((p) => p.soldier?.f === f.id && p.soldier.side === side && (!p.soldier.o || (f.state === 'home' && !f.won && side === 'a'))); if (!list.length || (f.state === 'home' && side === 'd')) continue;
      const mid = (l) => l.sort((a, b) => a - b)[l.length >> 1], cxt = mid(list.map((p) => p.x)), cyt = mid(list.map((p) => p.y)), core = list.filter((p) => Math.hypot(p.x - cxt, p.y - cyt) < 9), mx = core.reduce((s, p) => s + p.x, 0) / core.length, top = Math.min(...core.map((p) => p.y)); if (!seen(v, mx, top, 4)) continue; // not after the stragglers
      const F = flagRamp(K[side]?.color || '#c8a060'), [cx, cy] = at(mx, top - (v.far ? 1.5 : 1.9)), text = String(list.length), m = Math.max(0, Math.min(100, f[`m${side}`])) / 100;
      ctx.font = '600 17px "Pixelify Sans", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const W = Math.ceil(ctx.measureText(text).width) + 33, H = 26; let x = Math.round(cx - W / 2), y = Math.round(cy - H); for (const [a, b, c, d] of taken) if (x < a + c && x + W > a && y < b + d && y + H > b) y = b - H - 2;
      taken.push([x, y, W, H]);
      const R = (a, b, c, d, col) => { ctx.fillStyle = col; ctx.fillRect(x + a, y + b, c, d); };
      R(1, 0, W - 2, H, 'rgba(24,18,14,0.85)'); R(0, 1, W, H - 2, 'rgba(24,18,14,0.85)'); R(2, 2, 18, 18, css(F[2])); R(2, 2, 18, 2, css(F[4])); R(2, 4, 18, 13, css(F[3]));
      SIGN[doing(f, side)].forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') { R(5 + i * 2, 5 + j * 2, 2, 2, 'rgba(20,14,10,0.55)'); R(4 + i * 2, 4 + j * 2, 2, 2, ch === 'x' ? '#fff8e4' : '#ffd25a'); } }));
      ctx.fillStyle = '#fbf3dc'; ctx.fillText(text, x + 26, y + 11);
      R(2, 21, W - 4, 3, 'rgba(255,255,255,0.16)'); R(2, 21, Math.round((W - 4) * m), 3, m > 0.6 ? '#7be06a' : m > 0.38 ? '#ffc83a' : '#ff5a45'); // courage
    }
  }
  ctx.textBaseline = 'alphabetic';
}
// Two coloured lines with no man's land between them, and an arrow where an army is coming from.
function drawFront(v, f, K) {
  const { ctx, w } = v, s = w.size, stroke = (pts, color, lw) => { if (pts.length < 2) return; for (const [c, q] of [['rgba(20,14,10,0.85)', lw + 3], [color, lw]]) { ctx.strokeStyle = c; ctx.lineWidth = q; ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); } };
  const lw = Math.max(2, Math.min(5, v.scale * 0.5));
  if (f.state === 'march' || f.state === 'muster') {
    const from = Math.round(f.at), to = f.state === 'march' ? f.stop : Math.max(from, Math.round(f.k - f.gap / f.step)), pts = []; for (let k = from; k <= to; k += 2) pts.push(v.at(f.way[k] % s + 0.5, ((f.way[k] / s) | 0) + 0.5));
    if (pts.length > 2) { ctx.setLineDash([lw * 2.4, lw * 2]); ctx.lineDashOffset = -v.now / 60; stroke(pts, K.a?.color || '#fff', lw); ctx.setLineDash([]); const [x1, y1] = pts[pts.length - 1], [x0, y0] = pts[Math.max(0, pts.length - 4)], a = Math.atan2(y1 - y0, x1 - x0), r = lw * 3; ctx.fillStyle = K.a?.color || '#fff'; ctx.strokeStyle = 'rgba(20,14,10,0.85)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x1 + Math.cos(a) * r, y1 + Math.sin(a) * r); ctx.lineTo(x1 + Math.cos(a + 2.4) * r, y1 + Math.sin(a + 2.4) * r); ctx.lineTo(x1 + Math.cos(a - 2.4) * r, y1 + Math.sin(a - 2.4) * r); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  }
  for (const side of ['a', 'd']) {
    if (!inLine(f, side) || (side === 'a' && f.state === 'march')) continue;
    const row = men(w, f, side).filter((p) => p.soldier.x !== undefined && p.soldier.r === 0 && !p.soldier.gun && !p.soldier.m).sort((p, q) => p.soldier.j - q.soldier.j).map((p) => p.soldier), parts = [];
    row.forEach((s, k) => { if (!k || Math.hypot(s.x - row[k - 1].x, s.y - row[k - 1].y) > 7) parts.push([]); parts[parts.length - 1].push(v.at(s.x, s.y)); }); // broken where water or a hill lies between two men
    for (const pts of parts) stroke(pts, K[side]?.color || '#fff', lw);
    if (side === 'd') for (const pts of parts) for (let k = 1; k < pts.length; k += 2) { // teeth towards the enemy, as on a general's map
      const [x, y] = pts[k], [a, b] = pts[k - 1], l = Math.hypot(x - a, y - b) || 1, L = lineOf(w, f, 'd'), nx = -(y - b) / l, ny = (x - a) / l, q = Math.sign(nx * L.ux + ny * L.uy) || 1, r = lw * 1.7; ctx.fillStyle = K.d?.color || '#fff'; ctx.beginPath(); ctx.moveTo((x + a) / 2 + (x - a) / l * r * 0.7, (y + b) / 2 + (y - b) / l * r * 0.7); ctx.lineTo((x + a) / 2 + nx * q * r * 1.5, (y + b) / 2 + ny * q * r * 1.5); ctx.lineTo((x + a) / 2 - (x - a) / l * r * 0.7, (y + b) / 2 - (y - b) / l * r * 0.7); ctx.fill();
    }
  }
}
