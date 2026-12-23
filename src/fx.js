// What a disaster looks like while it happens (section 21): falling bombs, explosions, shock rings, mushroom
// clouds, flying debris, the ray from the sky, dust of falling houses, the shaking ground. Purely visual and in
// real time, so a bomb falls just as well while the game stands still; what it does to the world is in
// disasters.js. Original pixel art, worked out once per size from noise and heat, then only copied.
import { hash01 } from './rng.js';
import { noise2 } from './noise.js';
import { iconImg } from './icons.js';

const TAU = Math.PI * 2, FIRE = ['#fffbe6', '#ffeaa0', '#ffc53a', '#ff8d1f', '#dc4a1a', '#7a3226'], SMOKE = ['#5d5552', '#7b726e', '#9a918c'];
const NUKE = new Set(['atomic_bomb', 'hydrogen_bomb']);
let live = [], drops = [], beam = null, quakes = [];
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export function clearFx() { live = []; drops = []; beam = null; quakes = []; }

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const paint = (w, h, color) => { const cv = canvas(w, h), g = cv.getContext('2d'); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = color(x, y); if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); } } return cv; };
const heat = (h) => (h > 0.74 ? FIRE[0] : h > 0.54 ? FIRE[1] : h > 0.34 ? FIRE[2] : h > 0.15 ? FIRE[3] : h > -0.03 ? FIRE[4] : h > -0.18 ? FIRE[5] : null);

// ---------- explosions ----------
// A ball of fire that swells, burns out from its middle and drifts off as smoke. r: radius in art pixels.
const FRAMES = 15, balls = new Map();
function ball(r, f) {
  const key = `${r}|${f}`; let cv = balls.get(key);
  if (cv) return cv;
  const u = f / (FRAMES - 1), S = Math.ceil(r * 2.7), c = S / 2, R = r * (0.4 + 0.6 * Math.min(1, u * 3.4)), lift = u * u * r * 0.55;
  balls.set(key, (cv = paint(S, S, (x, y) => {
    const n = noise2((x * 0.8 + y * 0.6) / 4.9 + r, (y * 0.8 - x * 0.6 + f * 1.4) / 4.9, 7) + noise2((x * 0.6 - y * 0.8) / 2.3, (x * 0.8 + y * 0.6 + f) / 2.3, 8) * 0.35, d = Math.hypot(x + 0.5 - c, y + 0.5 - c + lift) / R; // turned, so the grid of the noise does not show
    if (d + n * 0.45 > 1 || noise2(x / 2.6, y / 2.6, 9) + 0.5 < (u - 0.5) * 1.9) return null; // it frays and thins out in patches
    return heat(1.25 - d * 0.95 + n * 0.6 - u * 1.75) || SMOKE[n > 0.14 ? 2 : n > -0.12 ? 1 : 0];
  })));
  return cv;
}
// The mushroom of an atomic bomb: the ball rises on its stem, its cap rolls outward, glows from inside and greys.
const MF = 30, MW = 96, MH = 112, shroom = [];
function mushroom(f) {
  if (shroom[f]) return shroom[f];
  const u = f / (MF - 1), rise = 1 - (1 - Math.min(1, u * 1.5)) ** 2.2, cx = MW / 2, foot = MH - 6, top = foot - 12 - rise * 56, cr = 9 + rise * 25, ch = cr * 0.62, blobs = [];
  for (let k = 0; k < 13; k++) { const a = k / 13 * TAU + u * 1.6, l = 0.62 + 0.2 * Math.sin(k * 2.3); blobs.push([cx + Math.cos(a) * cr * l, top + Math.sin(a) * ch * 0.55 + Math.sin(u * 9 + k) * 1.2, cr * (0.42 + 0.1 * Math.sin(k * 5.1))]); }
  blobs.push([cx, top - ch * 0.35, cr * 0.72]);
  return (shroom[f] = paint(MW, MH, (x, y) => {
    let d = 9, lit = 0; const n = noise2(x / 4.2, (y - f * 1.2) / 4.2, 21) * 0.5;
    for (const [bx, by, br] of blobs) { const q = Math.hypot(x + 0.5 - bx, (y + 0.5 - by) * 1.15) / br; if (q < d) { d = q; lit = ((by - y) + (bx - x) * 0.6) / br; } }
    const w = 4.5 + rise * 3 + ((foot - y) / MH) ** 2 * 5 + Math.max(0, (y - foot + 12) / 12) ** 2 * 16, stem = y > top && y < foot + 4 ? Math.abs(x + 0.5 - cx + n * 3) / w : 9;
    const skirt = Math.hypot((x + 0.5 - cx) / (12 + rise * 30), (y + 0.5 - foot) / 5) + n * 0.6, cap = d + n * 0.5 < 1;
    if (!cap && stem > 1 && skirt > 1) return null;
    if (noise2(x / 3, y / 3, 22) + 0.5 < (u - 0.62) * 2.4) return null;
    const core = cap ? 1.35 - Math.hypot((x - cx) / cr, (y - top - ch * 0.35) / ch) * 0.9 : stem < 1 ? 1.05 - stem * 0.5 : 0.55 - skirt * 0.3, h = core + n * 0.6 - u * 2;
    return heat(h) || SMOKE[Math.max(0, Math.min(2, Math.round(1 + lit * 0.9 + n * 2 - (cap ? 0 : 0.5))))];
  }));
}
const PLACE = (camera, x, y) => camera.tileToScreen(x + 0.5, y + 0.5);
const bits = (n, r, cols) => Array.from({ length: n }, () => { const a = Math.random() * TAU, s = (0.35 + Math.random() * 0.9) * r; return { dx: Math.cos(a) * s, dy: Math.sin(a) * s * 0.7, up: (0.6 + Math.random()) * r * 0.9, ms: 420 + Math.random() * 620, c: cols[(Math.random() * cols.length) | 0], s: Math.random() < 0.3 ? 3 : 2 }; });

// Something went off (the 'blast' event of the simulation).
export function burst({ x, y, r, kind }) {
  const now = performance.now(), nuke = NUKE.has(kind), R = kind === 'collapse' ? r * 0.7 : nuke ? r * 0.62 : r * 1.12;
  const k = R > 9 ? 3 : R > 3.4 ? 2 : 1, art = Math.max(5, Math.round(R * 8 / k)), ms = nuke ? 900 : 330 + Math.min(420, R * 70);
  if (live.length < 220) live.push({ t0: now, ms, x, y, draw(ctx, cam, f, px) { const cv = ball(art, Math.min(FRAMES - 1, (f * FRAMES) | 0)), [sx, sy] = PLACE(cam, x, y), s = cv.width * k * px; ctx.drawImage(cv, sx - s / 2, sy - s / 2, s, s); } });
  if (nuke) live.push({ t0: now + 120, ms: 4600, x, y, front: 1, draw(ctx, cam, f, px) { const cv = mushroom(Math.min(MF - 1, (f * MF) | 0)), [sx, sy] = PLACE(cam, x, y), w = r * 2.5 * 8 * px, h = w * MH / MW; ctx.drawImage(cv, sx - w / 2, sy - h + 6 / MH * h, w, h); } });
  if (R >= 3) live.push({ t0: now, ms: nuke ? 900 : 380, x, y, draw(ctx, cam, f, px) { const [sx, sy] = PLACE(cam, x, y), q = r * (nuke ? 2.1 : 1.7) * 8 * px * (1 - (1 - f) ** 2); ctx.lineWidth = Math.max(1, (1 - f) * (nuke ? 14 : 6) * px); ctx.strokeStyle = `rgba(255,244,214,${0.75 * (1 - f)})`; ctx.beginPath(); ctx.ellipse(sx, sy, q, q * 0.86, 0, 0, TAU); ctx.stroke(); } });
  const n = Math.min(60, Math.round(5 + r * 4)), parts = bits(n, Math.min(14, r * 1.7), kind === 'napalm' || kind === 'lava_bomb' ? ['#ffcf4a', '#ff8d1f', '#dc4a1a'] : ['#ffcf4a', '#ff8d1f', '#4a3a30', '#2a211c', '#7a6654']);
  live.push({ t0: now, ms: 1050, x, y, draw(ctx, cam, f, px) { const [sx, sy] = PLACE(cam, x, y), t = f * 1050; for (const b of parts) { const u = t / b.ms; if (u > 1) continue; ctx.fillStyle = b.c; const s = b.s * px; ctx.fillRect(sx + b.dx * u * 8 * px, sy + (b.dy * u - b.up * 4 * u * (1 - u)) * 8 * px, s, s); } } });
  if (kind !== 'lava_bomb') shake({ ms: nuke ? 1700 : 240 + r * 50, px: nuke ? 9 : Math.min(5, 0.6 + r * 0.6), x, y });
}
// Dust where a house came down.
export function dust({ x, y, cause }) {
  if (live.length > 200) return;
  const parts = bits(9, 2.2, cause === 'fire' || cause === 'lava' ? ['#4a4442', '#2e2826', '#ff8d1f'] : ['#d8ccb4', '#b8a88c', '#94866e']);
  live.push({ t0: performance.now(), ms: 900, x: x + 1, y: y + 1, draw(ctx, cam, f, px) { const [sx, sy] = PLACE(cam, x + 1, y + 1); ctx.globalAlpha = 1 - f; for (const b of parts) { const s = (b.s + 3 * f) * px * 1.4; ctx.fillStyle = b.c; ctx.fillRect(sx + b.dx * f * 8 * px, sy + (b.dy * f * 0.5 - f * 1.2) * 8 * px, s, s); } ctx.globalAlpha = 1; } });
}

// ---------- what falls out of the sky ----------
// art: the button whose picture falls; ms: how long; from: tiles it comes from (a bomb drops from right above, a
// meteor slants in); land: called when it is there.
export function drop({ art, x, y, ms, high = 16, slant = 0, land }) { drops.push({ t0: performance.now(), art, x, y, ms, high, slant, land }); if (NUKE.has(art)) warm = 0; }
let warm = MF; // the frames of the mushroom are drawn ahead, a few at a time, while the bomb is still falling
const pics = new Map(), pic = (id) => { if (!pics.has(id)) pics.set(id, iconImg(id, 1)); return pics.get(id); };
export const rock = (ctx, sx, sy, px, slant, seed, now, big = 1) => { // a burning rock and its tail; slant: how it leans
  for (let k = 9; k >= 0; k--) { const f = k / 9, w = (6 - f * 4.6) * big * px, j = (hash01(k, (now / 40) | 0, seed) - 0.5) * 3 * px; ctx.fillStyle = k ? FIRE[Math.min(4, 1 + ((f * 4.4) | 0))] : '#5a3a2e'; ctx.fillRect(sx + slant * f * 26 * px * big + j * f - w / 2, sy - f * 26 * px * big - w / 2, w, w); }
  ctx.fillStyle = '#33221e'; ctx.fillRect(sx - 1.6 * big * px, sy - 1.6 * big * px, 3.2 * big * px, 3.2 * big * px);
};
export function setBeam(at) { beam = at ? { ...at, t0: beam ? beam.t0 : performance.now() } : null; }

// ---------- the shaking ground ----------
export function shake({ ms, px, x, y }) { if (!calm) quakes.push({ t0: performance.now(), ms, px, x, y }); }
export function shaken(camera, now) {
  quakes = quakes.filter((q) => now - q.t0 < q.ms);
  let k = 0;
  for (const q of quakes) { const [sx, sy] = camera.tileToScreen(q.x, q.y), off = Math.max(0, -sx, sx - camera.viewW, -sy, sy - camera.viewH) / Math.max(camera.viewW, camera.viewH); k = Math.max(k, q.px * (1 - (now - q.t0) / q.ms) ** 0.6 * Math.max(0, 1 - off * 1.4)); } // far off the screen it is hardly felt
  return k > 0.2 ? [Math.sin(now * 0.09) * k, Math.cos(now * 0.13) * k] : null;
}

// ---------- every frame ----------
export function drawFx(ctx, camera, now) {
  if (warm < MF) { mushroom(warm++); if (warm < MF) mushroom(warm++); }
  const px = Math.max(0.35, camera.scale() / 8), seen = (e, m) => { const [sx, sy] = camera.tileToScreen(e.x, e.y); return sx > -m && sy > -m && sx < camera.viewW + m && sy < camera.viewH + m; };
  for (const d of drops.slice()) {
    const f = (now - d.t0) / d.ms;
    if (f >= 1) { drops.splice(drops.indexOf(d), 1); d.land(); continue; }
    if (!seen(d, 900)) continue;
    const [sx, sy] = PLACE(camera, d.x, d.y), up = (1 - f * f) * d.high * 8 * px, w = (3 + 5 * f) * px;
    ctx.fillStyle = `rgba(0,0,0,${0.15 + 0.3 * f})`; ctx.fillRect(sx - w, sy - px, w * 2, 2 * px); // its shadow gathers under it
    if (d.slant) rock(ctx, sx + d.slant * up, sy - up, px, d.slant, 5, now, 1.5);
    else { const nuke = NUKE.has(d.art), im = pic(nuke ? 'bomb' : d.art), s = (nuke ? 24 : 14) * px; if (im?.complete) ctx.drawImage(im, sx - s / 2, sy - up - s * 0.85, s, s); }
  }
  live = live.filter((e) => now - e.t0 < e.ms);
  for (const pass of [0, 1]) for (const e of live) if (!!e.front === !!pass && now >= e.t0 && seen(e, 1400 * px)) e.draw(ctx, camera, (now - e.t0) / e.ms, px);
  if (beam) { // the ray: white in the middle, gold and red at the edges, never quite still
    const [sx, sy] = PLACE(camera, beam.x, beam.y), wob = 1 + 0.18 * Math.sin(now / 37);
    for (const [w, c] of [[15, 'rgba(255,90,40,0.28)'], [10, 'rgba(255,170,60,0.55)'], [6, '#ffe08a'], [3, '#ffffff']]) { const q = w * wob * px; ctx.fillStyle = c; ctx.fillRect(sx - q / 2, -4, q, sy + 4); ctx.beginPath(); ctx.ellipse(sx, sy, q * 1.25, q * 0.6, 0, 0, TAU); ctx.fill(); }
    for (let k = 0; k < 10; k++) { const u = (now / 420 + k * 0.37) % 1, a = k * 2.4; ctx.fillStyle = FIRE[1 + (k % 4)]; ctx.fillRect(sx + Math.cos(a) * u * 22 * px, sy - Math.sin(u * Math.PI) * 14 * px + Math.sin(a) * u * 8 * px, 2 * px, 2 * px); }
  }
}
