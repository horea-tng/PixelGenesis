// Towns on the map (section 21). The ground they stand on is painted into the map's chunks, under the
// trees: winding roads from every door, wider where more people pass, dirt that becomes cobbles, setts
// and asphalt with the eras, bridges, the plaza, worn earth round the houses. Everything that stands
// up goes into the scene's sorted list: fields, building sites, buildings (building_art.js) with smoke
// and moving parts, town walls, lamps, carts and cars. Zoomed far out a building is a block of roof colour.
import { CONFIG } from './config.js';
import { hash2, hash01 } from './rng.js';
import { noise2 } from './noise.js';
import { BUILDINGS, STAGES, ERAS, stageOf, eraOf, townColor, buildingsOf, workOf, outdated } from './town.js';
import { buildingSprite, framesOf, variantOf, roofRamp, flagRamp } from './building_art.js';
import { drawThing } from './people_art.js';
import { battered } from './war_art.js';
import { t } from './i18n.js';

const T = CONFIG.TILE_PX, rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const tones = (...c) => c.map(rgb), css = (c, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`, mix = (a, b, f) => a.map((v, k) => v + (b[k] - v) * f);

// ---------- the ground ----------
// each paving: rim, shade, base, light
const DIRT = tones('#7d6039', '#a3834f', '#b8965e', '#c9ab75'), GRAVEL = tones('#85735a', '#a3937a', '#b8a98d', '#cdc0a6'), COBBLE = tones('#5f5d5c', '#807e7a', '#9c9a94', '#b7b5ad');
const SETT = tones('#5a5350', '#786f69', '#8d857d', '#a29a91'), ASPHALT = tones('#a9a8a2', '#4b4d53', '#565860', '#63656d'), FLAGS = tones('#7f7a70', '#aaa498', '#c4beb0', '#d9d4c6');
const DECK = tones('#4c3019', '#7a5230', '#9a6e42', '#b98a57'), SPAN = tones('#5c5f63', '#83868a', '#a3a6a8', '#bfc1c1');
const STREET = [DIRT, DIRT, DIRT, GRAVEL, COBBLE, COBBLE, SETT, ASPHALT, ASPHALT], SQUARE = [DIRT, DIRT, GRAVEL, COBBLE, COBBLE, FLAGS, FLAGS, FLAGS, FLAGS];

// The town's roads as strokes from tile to tile with their width, and the ways carts take from the
// outlying doors to the plaza. Worked out again when a road or a building is added.
const ways = new WeakMap();
function waysOf(w, band) {
  const list = buildingsOf(w, band), key = `${band.roadsV}|${list.length}`;
  let c = ways.get(band);
  if (c && c.key === key) return c;
  const { i: at, n: to } = band.roads, next = new Map(at.map((i, k) => [i, to[k]])), use = new Map(), routes = [];
  const walk = (i, load) => { const way = []; for (let k = 0; i !== undefined && k < 400; k++, i = next.get(i)) { way.push(i); use.set(i, (use.get(i) || 0) + load); } return way; };
  for (const b of list) if (b.door !== undefined && b.type !== 'field') routes.push(walk(b.door, 1));
  for (const i of band.outs || []) routes.push(walk(i, 5));
  const half = (i) => 1.7 + Math.min(1.5, Math.log2(1 + (use.get(i) || 0)) * 0.5);
  c = { key, strokes: at.map((i, k) => [i, to[k], half(i)]), routes: routes.filter((r) => r.length > 5).sort((a, b) => b.length - a.length).slice(0, 14) };
  ways.set(band, c);
  return c;
}
// a road does not run through the middle of every tile: each has its own spot
const spot = (i, s) => [(i % s) * T + 4 + (hash01(i, 3, 41) - 0.5) * 3, ((i / s) | 0) * T + 4 + (hash01(i, 7, 41) - 0.5) * 3];

// Paint the towns into the RGBA buffer d (S x S pixels) of the chunk whose first tile is (x0, y0).
export function paintGround(d, S, w, x0, y0, far) {
  const s = w.size, tl = w.tiles, n = S / T, X0 = x0 * T, Y0 = y0 * T;
  const inBox = (x, y, m) => x >= x0 - m && y >= y0 - m && x < x0 + n + m && y < y0 + n + m;
  const put = (px, py, c, a = 1) => { const k = (py * S + px) * 4; if (a === 1) { d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; } else { d[k] += (c[0] - d[k]) * a; d[k + 1] += (c[1] - d[k + 1]) * a; d[k + 2] += (c[2] - d[k + 2]) * a; } };
  const tileAt = (px, py) => ((Y0 + py) >> 3) * s + ((X0 + px) >> 3);
  const area = (ax, ay, bx, by, fn) => { for (let py = Math.max(0, Math.floor(ay - Y0)); py <= Math.min(S - 1, Math.ceil(by - Y0)); py++) for (let px = Math.max(0, Math.floor(ax - X0)); px <= Math.min(S - 1, Math.ceil(bx - X0)); px++) fn(px, py, X0 + px, Y0 + py); };
  if (far) { // one flat tile per road tile
    for (const band of w.state.bands || []) { if (!band.roads) continue; const c = STREET[eraOf(band)][2]; for (const i of band.roads.i) { const x = i % s, y = (i / s) | 0; if (tl.road[i] && inBox(x, y, 0)) area(x * T, y * T, x * T + T - 1, y * T + T - 1, (px, py) => put(px, py, c)); } }
    return;
  }
  for (const b of w.state.buildings || []) { // worn earth round the houses, paving in the later ages
    const f = BUILDINGS[b.up || b.type]; if (!f || b.type === 'field' || b.type === 'park' || f.near === 'shore' || !inBox(b.x, b.y, 9)) continue;
    const P = (b.era || 0) >= 6 && b.built ? SETT : DIRT, ax = b.x * T - 2, bx = (b.x + f.w) * T + 1, by = (b.y + f.h) * T + 3, ay = b.built ? by - 9 : b.y * T;
    area(ax, ay, bx, by, (px, py, wx, wy) => {
      const e = Math.min(wx - ax, bx - wx, (by - wy) * 1.3, wy - ay + 2), i = tileAt(px, py);
      if (tl.waterType[i] || hash01(wx >> 1, wy >> 1, 83) * 4 > e + 0.8) return;
      put(px, py, P[hash01(wx, wy, 5) < 0.14 ? 3 : hash01(wx, wy, 6) < 0.1 ? 1 : 2], b.built ? 0.62 : 1);
    });
  }
  // a stroke of road: first every rim, then every surface, so crossings stay open; the plaza lies over their ends
  const stroke = (ax, ay, bx, by, r, P, rim, ux, uy) => {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, m = r + 2;
    area(Math.min(ax, bx) - m, Math.min(ay, by) - m, Math.max(ax, bx) + m, Math.max(ay, by) + m, (px, py, wx, wy) => {
      const u = Math.max(0, Math.min(1, ((wx - ax) * dx + (wy - ay) * dy) / L)), off = Math.hypot(wx - ax - u * dx, wy - ay - u * dy), h = hash2(wx, wy, 611), i = tileAt(px, py);
      if (tl.lava[i]) return;
      if (tl.waterType[i]) { // a bridge: planks across, rails along
        const B = P === ASPHALT || P === SETT ? SPAN : DECK, along = Math.floor(wx * ux + wy * uy);
        if (rim) { if (off <= 4.6) put(px, py, off > 3.6 ? B[0] : B[1]); } else if (off <= 3.6) put(px, py, off > 2.9 ? B[3] : B[((along % 3) + 3) % 3 === 0 ? 1 : 2]);
        return;
      }
      const ragged = P === ASPHALT ? 0 : ((h & 7) - 3) * 0.16;
      if (rim) { if (off + ragged <= r + 0.9) put(px, py, P[0], P === ASPHALT ? 1 : 0.7); return; }
      if (off + ragged > r) return;
      let k = 2;
      if (P === COBBLE || P === SETT) k = wy % 2 === 0 && (wx + (wy >> 1) % 2 * 2) % 3 === 0 ? 1 : (h & 15) < 3 ? 3 : 2;
      else if (P === ASPHALT) k = (h & 15) < 2 ? 1 : 2; else k = (h & 15) < 2 ? 1 : (h & 15) < 5 ? 3 : off > r - 0.8 ? 1 : 2;
      put(px, py, tl.snow[i] >= 60 ? mix(P[k], [236, 242, 246], 0.45) : P[k]);
    });
  };
  for (const band of w.state.bands || []) {
    if (!band.roads) continue;
    const era = eraOf(band), done = band.paved ?? 1, paved = (i) => done >= 1 || Math.hypot(i % s - band.campX, ((i / s) | 0) - band.campY) <= (band.reach || 8) * done * 1.1, was = STREET[Math.max(0, era - 1)], P = STREET[era], R = CONFIG.PLAZA_RADIUS * T + 5, cx = band.campX * T + 4, cy = band.campY * T + 4, list = waysOf(w, band).strokes.filter(([i]) => tl.road[i] && inBox(i % s, (i / s) | 0, 2)); // what a blast has torn up is not drawn
    const Q = SQUARE[era], plaza = inBox(band.campX, band.campY, 5), rad = (wx, wy) => Math.hypot(wx - cx, (wy - cy) * 1.08) + (era < 7 ? noise2(wx / 7, wy / 7, band.id) * 2.6 : 0);
    for (const rim of [true, false]) {
      for (const [i, j, half] of list) {
        const [ax, ay] = spot(i, s), [bx, by] = onSquare(band, j, s) ? [ax + (cx - ax) * 0.35, ay + (cy - ay) * 0.35] : spot(j, s), l = Math.hypot(bx - ax, by - ay) || 1;
        const L = paved(i) ? P : was; stroke(ax, ay, bx, by, L === ASPHALT ? half + 0.6 : half, L, rim, (bx - ax) / l, (by - ay) / l); // a new age repaves the streets from the plaza outward
      }
      if (plaza) area(cx - R - 3, cy - R - 3, cx + R + 3, cy + R + 3, (px, py, wx, wy) => {
        const r = rad(wx, wy), i = tileAt(px, py), h = hash2(wx, wy, 613) & 15;
        if (r > R - (rim ? 0 : 1) || tl.waterType[i] || tl.lava[i] || (!tl.road[i] && tl.decals[i])) return;
        if (rim) { put(px, py, Q[0], 0.8); return; }
        let k = 2;
        if (Q === COBBLE) k = Math.floor(r) % 4 === 0 || Math.floor(Math.atan2(wy - cy, wx - cx) * (3 + r / 3)) % 3 === 0 && h < 9 ? 1 : h < 3 ? 3 : 2; // rings of stones
        else if (Q === FLAGS) k = (wx - cx + 400) % 6 < 1 || (wy - cy + 400) % 5 < 1 ? 1 : (((wx - cx + 400) / 6 | 0) + ((wy - cy + 400) / 5 | 0)) % 2 ? 2 : 3;
        else k = h < 2 ? 1 : h < 5 ? 3 : r < R * 0.55 ? 3 : 2;
        put(px, py, tl.snow[i] >= 60 ? mix(Q[k], [236, 242, 246], 0.45) : Q[k]);
      });
    }
    if (P === ASPHALT) for (const [i, j, half] of list) if (half > 2.6 && (was === ASPHALT || paved(i))) { const [ax, ay] = spot(i, s), [bx, by] = spot(j, s); for (const u of [0.1, 0.25]) { const px = Math.round(ax + (bx - ax) * u) - X0, py = Math.round(ay + (by - ay) * u) - Y0; if (px >= 0 && py >= 0 && px < S && py < S) put(px, py, [236, 214, 120]); } } // lane marks
    for (const b of buildingsOf(w, band)) if (b.door !== undefined && b.type !== 'field' && inBox(b.x, b.y, 9)) { // the doorstep
      const f = BUILDINGS[b.up || b.type], [ax, ay] = spot(b.door, s), y = (b.y + f.h) * T; if (ay > y) stroke(ax, ay, ax, y, 1.6, P, false, 0, 1);
    }
  }
}
const onSquare = (band, i, s) => Math.hypot(i % s - band.campX, ((i / s) | 0) - band.campY) <= CONFIG.PLAZA_RADIUS;

// ---------- fields ----------
const CROPS = { // ripe: shade, base, light; how it grows
  wheat: { ripe: ['#b5852c', '#dcb045', '#f3d374'], row: 1 }, corn: { ripe: ['#3f7a2c', '#5b9c3a', '#f0cf4a'], row: 1 }, cabbage: { ripe: ['#3d7a34', '#72b64c', '#b4e07e'], head: 1 },
  pumpkin: { ripe: ['#3f7a2c', '#e07f28', '#f6a94a'], head: 1 }, flax: { ripe: ['#4f8a3c', '#74a84a', '#8f9cf2'], row: 1 },
};
const KINDS = ['wheat', 'wheat', 'corn', 'cabbage', 'pumpkin', 'flax'], cache = new Map();
export function baked(key, W, H, draw) {
  let cv = cache.get(key);
  if (!cv) { cv = Object.assign(document.createElement('canvas'), { width: W, height: H }); const g = cv.getContext('2d'); draw((x, y, ww, hh, c) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); }, g); cache.set(key, cv); }
  return cv;
}
// Three tiles of ploughed land with crops in rows; stage 0 bare, 1 sprouts, 2 and 3 green, 4 ripe.
const fieldSprite = (kind, stage, v) => baked(`f|${kind}|${stage}|${v}`, 24, 24, (R, g) => {
  const c = CROPS[kind], rnd = (x, y) => hash01(x + v * 40, y, 97);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) R(x, y, 1, 1, y % 4 === 3 ? '#5e4027' : rnd(x, y) < 0.12 ? '#8f6a44' : '#7a5534');
  for (let y = 0; y < 24; y += 4) for (let x = 1; x < 23; x++) {
    if (!stage) continue;
    if (stage === 1) { if (x % 3 === (y >> 2) % 2) R(x, y + 1, 1, 1, '#6faa3c'); continue; }
    if (c.head) { if (x % 5 === 1 + ((y >> 2) % 2) * 2) { const w = stage > 2 ? 3 : 2; R(x, y + 1, w, 2, stage === 4 ? c.ripe[1] : '#5c9a38'); R(x, y + (stage > 2 ? 0 : 1), w, 1, stage === 4 ? c.ripe[2] : '#86c052'); } else if (rnd(x, y) < 0.3) R(x, y + 2, 1, 1, c.ripe[0]); continue; }
    const top = rnd(x, y + 1) < 0.5 ? 0 : 1, G = stage === 4 ? c.ripe : ['#3f7d2e', '#5c9f3a', '#83bf50'];
    if (stage === 2) { R(x, y + 1, 1, 2, x % 2 ? G[1] : G[0]); if (x % 3 === 0) R(x, y + 1, 1, 1, G[2]); } else { R(x, y + top, 1, 3 - top, x % 3 === 2 ? G[0] : G[1]); if (x % 2 === 0) R(x, y + top, 1, 1, G[2]); }
  }
  for (const [x, y] of [[0, 0], [23, 0], [0, 23], [23, 23]]) g.clearRect(x, y, 1, 1);
});

// ---------- buildings ----------
const smoky = { blacksmith: 1, factory: 2, power_plant: 1, tenement: 0, hut: 0, house: 0, stone_house: 0, townhouse: 0 };
function smoke(v, x, y, id, dark) { // puffs that rise, widen and thin out
  const c = dark ? '96,92,92' : '238,236,230';
  for (let k = 0; k < 4; k++) { const f = (v.now / 2600 + id * 0.37 + k / 4) % 1, r = 1.4 + f * 3.4; v.box(x + Math.sin(f * 4 + id) * 1.5 + f * 4 - r / 2, y - f * 15 - r, r, r, `rgba(${c},${(0.62 * (1 - f)).toFixed(2)})`); }
}
// What is left of a house when its town is gone: broken walls, no roof, moss.
const ruined = new Map();
function ruinSprite(sp) {
  let r = ruined.get(sp);
  if (r) return r;
  const { width: W, height: H } = sp.cv, cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d');
  g.drawImage(sp.cv, 0, 0);
  const img = g.getImageData(0, 0, W, H), D = img.data, keep = Math.min(13, sp.dy * 0.5);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, up = sp.dy - y, wall = keep * (0.45 + 0.55 * Math.abs(noise2(x / 4, 1, W))) + ((x * 7) % 3);
    if (up > wall) { D[k + 3] = 0; continue; }
    const m = (D[k] + D[k + 1] + D[k + 2]) / 3, moss = hash01(x >> 1, y >> 1, 9) < 0.22; for (let q = 0; q < 3; q++) D[k + q] = (D[k + q] * 0.35 + m * 0.65) * (moss ? [0.7, 1, 0.5][q] : 0.92);
  }
  g.putImageData(img, 0, 0);
  ruined.set(sp, (r = { ...sp, cv }));
  return r;
}
// What a disaster leaves of a house for a few days: scorched ground, broken walls, fallen beams, heaps of rubble.
const BURNT = ['#16110f', '#271e1a', '#43352d', '#6a574b'], BROKEN = ['#5a4d43', '#7b6d61', '#a39687', '#d2c7b8'];
const wreckSprite = (tw, th, burnt, seed) => baked(`x|${tw}|${th}|${+burnt}|${seed}`, tw * T + 6, th * T + 12, (R) => {
  const W = tw * T, H = th * T, C = burnt ? BURNT : BROKEN, X = 3, Y = 11, rnd = (a, b) => hash01(a + seed * 31, b, 57), face = burnt ? C[2] : '#b7a48c', dark = burnt ? C[1] : '#6b5443';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const e = Math.min(x, W - 1 - x, y, H - 1 - y), n = noise2((x + seed * 40) / 3.6, y / 3.6, 91); if (e + n * 4 + 1.2 > 0.6) R(x + X, y + Y, 1, 1, n > 0.1 ? C[1] : C[0]); }
  const post = (x, y, h, w = 1) => { if (h < 1) return; R(x + X, y + Y - h + 1, w, h, face); R(x + X, y + Y - h + 1, w, 1, C[3]); R(x + X, y + Y, w, 1, dark); if (h > 4 && (x + seed) % 3 === 0) R(x + X, y + Y - 2, w, 1, dark); };
  const jag = (u, k, top) => { const n = noise2(u / 3.4 + seed * 7, k, 92); return n < -0.12 ? 0 : Math.round(2 + (n + 0.12) * top); }; // a wall with a torn edge, and gaps
  for (let x = 1; x < W - 1; x++) post(x, 2, jag(x, 1, 12));
  for (let y = 3; y < H - 2; y++) { post(1, y, Math.min(5, jag(y, 2, 9)), 2); post(W - 3, y, Math.min(5, jag(y, 3, 9)), 2); }
  for (let k = 0; k < tw; k++) { const x0 = 3 + rnd(k, 3) * (W - 13), y0 = 5 + rnd(k, 4) * (H - 11), up = rnd(k, 5) < 0.5 ? 0.5 : -0.5; for (let q = 0; q < 10; q++) { const by = Math.round(y0 + (up < 0 ? 5 : 0) + q * up); R(x0 + q + X, by + Y, 1, 2, burnt ? '#0b0807' : '#6b4a2c'); R(x0 + q + X, by + Y - 1, 1, 1, burnt ? '#57443a' : '#b08048'); } } // beams
  for (let k = 0; k < tw * th; k++) { const x = 3 + rnd(k, 8) * (W - 9), y = 4 + rnd(k, 9) * (H - 7), w = 2 + (rnd(k, 10) * 2.4 | 0); R(x + X, y + Y, w, 2, face); R(x + X, y + Y, w - 1, 1, C[3]); R(x + X, y + Y + 2, w, 1, C[0]); } // rubble
  for (let x = 1; x < W - 1; x++) if (Math.abs(x - W / 2) > 3) post(x, H - 2, Math.min(4, jag(x, 4, 7)));
});
function drawWreck(v, o) {
  const f = BUILDINGS[o.type], age = (v.w.tick - o.tick) / 600, wx = o.x * T, wy = o.y * T;
  v.ctx.globalAlpha = Math.max(0, Math.min(1, (CONFIG.WRECK_DAYS - age) * 1.5));
  if (v.far) { v.box(wx, wy, f.w * T, f.h * T, o.burnt ? BURNT[1] : BROKEN[1]); v.ctx.globalAlpha = 1; return; }
  const cv = wreckSprite(f.w, f.h, o.burnt, o.id & 3); v.blit(cv, wx - 3, wy - 11, 0, 0, cv.width, cv.height); v.ctx.globalAlpha = 1;
  if (o.burnt && age < 1.2) { for (let k = 0; k < f.w * f.h; k++) if (noise2(k * 3.1, v.now / 700, o.id) > 0.05) v.box(wx + 2 + hash01(k, o.id, 3) * (f.w * T - 5), wy + 2 + hash01(k, o.id, 4) * (f.h * T - 4), 1.5, 1.5, k % 3 ? '#e8501a' : '#ffb52e'); smoke(v, wx + f.w * 4, wy + f.h * 4, o.id, true); }
}
const POLE = '#c9a468', POLE2 = '#8a6436';
function drawBuilding(v, b) {
  const d = BUILDINGS[b.up || b.type], color = b.color || '#c8a060', vr = variantOf(b), salt = b.id || 0, frames = framesOf(b.type);
  const wx = b.x * T, wy = (b.y + d.h) * T, sprite = (type, era, frame = 0) => buildingSprite(type, era, color, vr, frame, salt);
  const draw = (sp, ox = 0, rows = sp.cv.height) => v.blit(sp.cv, wx + ox - sp.dx, wy - sp.dy + sp.cv.height - rows, 0, sp.cv.height - rows, sp.cv.width, rows);
  if (b.ruin) { v.ctx.globalAlpha = Math.max(0.25, 1 - b.ruin / CONFIG.RUIN_DAYS); draw(ruinSprite(sprite(b.type, b.era || 0))); v.ctx.globalAlpha = 1; return; }
  const gone = 1 - (b.hp ?? 1), whole = (sp) => (gone > 0.1 ? battered(sp, gone < 0.34 ? 1 : gone < 0.67 ? 2 : 3) : sp); // holes in its roof
  if (b.built && !b.up) {
    const sp = sprite(b.type, b.era || 0, frames > 1 ? Math.floor(v.now / (b.type === 'windmill' ? 260 : 170) + salt) % frames : 0);
    draw(whole(sp));
    if (b.fire) { smoke(v, wx + d.w * 3, wy - sp.dy * 0.6, salt, true); smoke(v, wx + d.w * 6, wy - sp.dy * 0.8, salt + 5, true); return; }
    if (sp.vent && !v.empty.has(b.band) && b.type in smoky && (smoky[b.type] || hash01(salt, Math.floor(v.now / 21000 + salt * 0.3), 7) < 0.45)) smoke(v, wx + sp.vent[0], wy - sp.vent[1], salt, smoky[b.type] > 1);
    return;
  }
  // a building site: the walls rise behind scaffolding; a home being rebuilt stays until the new one covers it
  if (b.up && b.built) { draw(whole(sprite(b.type, b.era || 0)), (d.w - BUILDINGS[b.type].w) * 4); }
  const sp = sprite(b.up || b.type, b.up ? v.eras.get(b.band) || 0 : b.era || 0), k = Math.min(1, b.work / workOf(b)), W = d.w * T, up = Math.max(3, Math.round(sp.dy * k));
  if (d.plaza || d.near === 'shore') { if (k > 0) draw(sp, 0, Math.min(sp.cv.height, sp.cv.height - sp.dy + up)); return; }
  draw(sp, 0, Math.min(sp.cv.height, sp.cv.height - sp.dy + up - 2));
  const h = Math.min(sp.dy, up + 4);
  for (let x = 0; x <= W; x += Math.max(6, Math.round(W / Math.max(2, Math.round(W / 9))))) { v.box(wx + Math.min(x, W - 1), wy - h, 1, h, x ? POLE2 : POLE); }
  for (let y = 5; y < h; y += 6) { v.box(wx - 1, wy - y, W + 2, 1, POLE); v.box(wx - 1, wy - y + 1, W + 2, 1, 'rgba(40,24,12,0.35)'); }
  const rest = 1 - k, plank = 2 + Math.round(rest * 6), stone = 1 + Math.round(rest * 4); // planks and stones lie ready, fewer and fewer of them
  v.box(wx + 1, wy - 1, plank, 2, POLE); v.box(wx + 1, wy, plank, 1, POLE2); if (rest > 0.5) v.box(wx + 2, wy - 2, plank - 2, 1, POLE);
  v.box(wx + W - 6, wy + 1 - stone, 4, stone, '#9a9a96'); v.box(wx + W - 6, wy + 1 - stone, 4, 1, '#c4c4bc'); if (rest > 0.6) { v.box(wx + W - 9, wy - 1, 3, 2, '#8b8b88'); v.box(wx + W - 9, wy - 1, 3, 1, '#b4b4ac'); }
}

// ---------- walls, lamps, traffic ----------
// One tile of town wall seen from the front and above: the walk along the top, joined to the walls
// beside it, battlements on its open edges and, where nothing stands before it, the stone face.
// near: bits for a wall to the north 1, east 2, south 4, west 8.
const wallSprite = (near, v) => baked(`w|${near}|${v}`, 8, 18, (R) => {
  const N = near & 1, E = near & 2, S = near & 4, W = near & 8, x0 = W ? 0 : 1, x1 = E ? 8 : 7, y0 = N ? 1 : 2;
  if (!S) for (let y = 9; y < 18; y++) for (let x = x0; x < x1; x++) R(x, y, 1, 1, y === 17 ? '#45484e' : y === 9 ? '#55585f' : (x + ((y >> 1) & 1) * 2) % 4 === 3 || y % 2 ? '#7b7e82' : hash01((x + ((y >> 1) & 1) * 2) >> 2, y >> 1, 12 + v) < 0.35 ? '#868a8d' : '#9b9ea0');
  R(x0, y0, x1 - x0, 9 - y0, '#a9a99f'); if (v) R(3, 5, 2, 1, '#9b9b92');
  const merlon = (x, y, w, h) => { R(x, y, w, h, '#d2d1c6'); R(x, y + h - 1, w, 1, '#8f908c'); };
  if (!N) for (let x = x0; x < x1 - 1; x += 3) merlon(x, 1, 2, 2);
  if (!S) for (let x = x0; x < x1 - 1; x += 3) merlon(x, 7, 2, 3);
  if (!W) { R(1, y0, 1, 9 - y0, '#d2d1c6'); R(1, 4, 1, 1, '#8f908c'); R(1, 7, 1, 1, '#8f908c'); }
  if (!E) { R(6, y0, 1, 9 - y0, '#8b8c88'); R(6, 4, 1, 1, '#6d6f70'); R(6, 7, 1, 1, '#6d6f70'); }
});
// What lies ready beside the town's store: logs, blocks of stone, bars of metal; the more there is, the higher the heap.
const HEAP = { wood: ['#5a3a20', '#8a5e34', '#d8b47a'], stone: ['#5f6063', '#96968f', '#c6c6bc'], metal: ['#4c545e', '#8a96a2', '#d6e0e8'] };
const heapSprite = (kind, n) => baked(`h|${kind}|${n}`, 13, 11, (R) => {
  const [dark, base, light] = HEAP[kind], wide = kind === 'wood' ? 3 : 4, rows = Math.min(3, 1 + (n >> 1)), first = Math.min(kind === 'wood' ? 4 : 3, 1 + n);
  for (let r = 0; r < rows; r++) for (let i = 0; i < first - r; i++) {
    const x = Math.floor((13 - (first - r) * wide) / 2) + i * wide, y = 10 - (r + 1) * 3;
    R(x, y, wide, 3, dark);
    if (kind === 'wood') { R(x, y, 2, 2, base); R(x, y, 1, 1, light); } else { R(x, y, wide - 1, 2, base); R(x, y, wide - 1, 1, light); }
  }
  R(1, 10, 11, 1, 'rgba(20,16,10,0.3)');
});
function addStock(items, v, w, band) {
  const b = buildingsOf(w, band).filter((q) => q.built && !q.ruin && /^(warehouse|granary|storage_pit)$/.test(q.type)).sort((p, q) => BUILDINGS[q.type].work - BUILDINGS[p.type].work)[0], s = w.size;
  if (!b) return;
  const d = BUILDINGS[b.type], free = (x, y) => { const i = y * s + x; return x > 0 && y > 0 && x < s && y < s && w.tiles.building[i] === -1 && !w.tiles.road[i] && !w.tiles.waterType[i] && !w.tiles.resource[i]; };
  const spots = [[b.x - 2, b.y + d.h - 1], [b.x + d.w, b.y + d.h - 1], [b.x + d.w, b.y + d.h - 3], [b.x - 2, b.y + d.h - 3], [b.x - 2, b.y + d.h], [b.x + d.w, b.y + d.h]].filter(([x, y]) => free(x, y) && free(x + 1, y));
  for (const kind of ['wood', 'stone', 'metal']) {
    const n = Math.min(5, Math.floor(Math.sqrt((band[kind] || 0) / 10))); if (!n) continue;
    const at = spots.shift(); if (!at) return;
    const [x, y] = at; items.push({ y: y + 0.95, draw: () => v.blit(heapSprite(kind, n), x * T + 1, (y + 1) * T - 11, 0, 0, 13, 11), x0: x, y0: y - 0.6, x1: x + 1.8, y1: y + 1 });
  }
}
function addStreet(items, v, w, band) {
  addStock(items, v, w, band);
  const s = w.size, era = eraOf(band), color = townColor(band), W = waysOf(w, band), seen = (x, y) => x >= v.x0 - 3 && x <= v.x1 + 3 && y >= v.y0 - 3 && y <= v.y1 + 6;
  if (band.wall?.length || band.wallOld?.length) {
    const on = (i) => w.tiles.road[i] === 3;
    for (const i of [...(band.wall || []), ...(band.wallOld || [])]) {
      if (!on(i)) continue;
      const x = i % s, y = (i / s) | 0; if (!seen(x, y)) continue;
      const near = (on(i - s) ? 1 : 0) | (on(i + 1) ? 2 : 0) | (on(i + s) ? 4 : 0) | (on(i - 1) ? 8 : 0);
      items.push({ y: y + 1, draw: () => v.blit(wallSprite(near, (x + y) & 1), x * T, y * T - 10, 0, 0, 8, 18), x0: x, y0: y - 1.2, x1: x + 1, y1: y + 1 });
    }
    for (const i of band.gates || []) { // a tower on each side of a gate
      const x = i % s, y = (i / s) | 0; if (!on(i) || !seen(x, y)) continue;
      const sp = buildingSprite('watchtower', 4, color, 0); items.push({ y: y + 1.01, draw: () => v.blit(sp.cv, x * T - 4 - sp.dx, (y + 1) * T - sp.dy + 1, 0, 0, sp.cv.width, sp.cv.height), x0: x - 0.6, y0: y - 5, x1: x + 1.6, y1: y + 1 });
    }
  }
  const homes = buildingsOf(w, band).filter((b) => b.built && BUILDINGS[b.type].home), fresh = homes.length ? homes.filter((b) => !outdated(b, era)).length / homes.length : 1; // how far the town has taken up its age
  if (era >= 5 && (band.paved ?? 1) >= 0.5) for (const [i, , half] of W.strokes) {
    const x = i % s, y = (i / s) | 0; if (half < 2.2 || hash2(x, y, 57) % 9 || !seen(x, y) || w.tiles.waterType[i]) continue;
    const wx = x * T + 8, wy = y * T + 3, light = era >= 7 ? '#fff6d8' : '#ffd05a';
    items.push({ y: y + 0.4, draw: () => { v.box(wx, wy - 11, 1, 11, '#2e3238'); if (era >= 7) { v.box(wx - 3, wy - 12, 4, 1, '#2e3238'); v.box(wx - 3, wy - 11, 2, 1, light); } else { v.box(wx - 1, wy - 14, 3, 4, '#2e3238'); v.box(wx, wy - 13, 1, 2, light); v.box(wx, wy - 15, 1, 1, '#2e3238'); } v.box(wx - 1, wy - 1, 3, 1, '#23262b'); } });
  }
  if (era >= 2 && !v.empty.has(band.id)) W.routes.slice(0, Math.ceil(band.members.length / 9)).forEach((way, k, all) => { // carts go to the plaza and back; in the modern age cars take their place one by one, as the houses change
    const car = era > 7 || (era === 7 && fresh > 0.5 && (k + 1) / all.length <= fresh), n = way.length - 1, f = (v.now / 1000 * (car ? 3.4 : 1.1) + k * 13.7) % (n * 2 + 6), pos = Math.min(n - 0.001, f < n ? f : Math.max(0, n * 2 - f)), a = Math.floor(pos), u = pos - a;
    const [ax, ay] = spot(way[a], s), [bx, by] = spot(way[a + 1], s), x = (ax + (bx - ax) * u) / T, y = (ay + (by - ay) * u) / T; if (!seen(x, y)) return;
    const right = (bx >= ax) === f < n, name = car ? `car${(band.id + k) % 6}` : k % 3 ? 'cart' : 'handcart';
    items.push({ y: y + 0.15, draw: () => { const [sx, sy] = v.at(x, y); drawThing(v.ctx, name, !right, sx, sy, v.px, -1); }, x0: x - 0.9, y0: y - 1, x1: x + 0.9, y1: y + 0.2 });
  });
}

// ---------- into the scene ----------
// v: the view (render.js): blit and box draw in world pixels, on the same grid as the map.
export function addTowns(items, v) {
  const w = v.w, list = w.state.buildings;
  for (const o of w.state.wrecks || []) { const f = BUILDINGS[o.type]; if (o.x + f.w > v.x0 - 1 && o.x < v.x1 + 1 && o.y + f.h > v.y0 - 1 && o.y < v.y1 + 2) items.push({ y: o.y + 0.4, draw: () => drawWreck(v, o) }); }
  if (!list || !list.length) return;
  for (const b of list) {
    const d = BUILDINGS[b.up || b.type];
    if (!d || b.x + d.w < v.x0 - 2 || b.x > v.x1 + 2 || b.y + d.h < v.y0 - 1 || b.y > v.y1 + 14) continue;
    const field = b.type === 'field', y1 = b.y + d.h;
    if (v.far) { // a block in the colour of the roof, darker below
      const R = field ? null : roofRamp(b.color || '#c8a060'), c = field ? (b.sown ? (b.grow >= CONFIG.CROP_GROW_DAYS * 0.8 ? [214, 176, 74] : [98, 150, 60]) : [122, 86, 54]) : b.ruin ? [120, 118, 110] : b.fire ? [236, 104 + (Math.floor(v.now / 160 + b.id) % 3) * 34, 34] : b.built ? (b.hp < 0.7 ? mix(R[3], [60, 50, 44], 0.55) : R[3]) : [176, 144, 96];
      v.box(b.x * T, b.y * T, d.w * T, d.h * T, css(c)); if (!field) { v.box(b.x * T, (b.y + d.h) * T - 7, d.w * T, 7, css(b.built && !b.ruin && !b.fire ? R[1] : c.map((x) => x * 0.7))); v.box(b.x * T, b.y * T, d.w * T, 3, css(b.built && !b.ruin && !b.fire && !(b.hp < 0.7) ? R[4] : c)); }
      continue;
    }
    if (field) {
      const g = b.grow / CONFIG.CROP_GROW_DAYS, stage = !b.sown ? 0 : g < 0.2 ? 1 : g < 0.5 ? 2 : g < 0.85 ? 3 : 4, kind = KINDS[hash2((b.x / 5) | 0, (b.y / 5) | 0, 23) % KINDS.length], cv = fieldSprite(kind, stage, b.id & 3), rows = b.built ? 24 : 4 + 4 * Math.floor(5 * Math.min(1, b.work / d.work)); // ploughed row by row
      items.push({ y: b.y, draw: () => v.blit(cv, b.x * T, b.y * T, 0, 0, 24, rows), x0: b.x, y0: b.y, x1: b.x + 3, y1 });
      continue;
    }
    const flat = d.plaza && b.type === 'bonfire', tall = b.built || b.up ? buildingSprite(b.up || b.type, b.era || 0, b.color || '#c8a060', variantOf(b), 0, b.id || 0).dy / T : d.h;
    if (b.built && v.tick - (b.hit ?? -1e9) < CONFIG.HIT_BAR_TICKS && v.scale >= CONFIG.GRAVE_MIN_SCALE) v.over.push(() => { // just hit: how much of it still stands
      const n = Math.min(18, d.w * T - 2), x = b.x * T + (d.w * T - n) / 2, y = y1 * T - tall * T - 5, left = Math.max(0, b.hp ?? 1); v.box(x - 1, y - 1, n + 2, 4, 'rgba(24,16,12,0.85)'); v.box(x, y, n, 2, '#5a2a22'); v.box(x, y, Math.max(1, Math.round(n * left)), 2, left > 0.6 ? '#7be06a' : left > 0.3 ? '#ffc83a' : '#ff5a45');
    });
    items.push({ y: flat ? y1 - 0.6 : b.type === 'park' ? b.y : y1, draw: () => drawBuilding(v, b), x0: b.x - 0.4, y0: y1 - tall, x1: b.x + d.w + 0.9, y1 });
  }
  if (!v.far) for (const band of w.state.bands) if (band.roads && Math.abs(band.campX - (v.x0 + v.x1) / 2) < (v.x1 - v.x0) / 2 + 90 && Math.abs(band.campY - (v.y0 + v.y1) / 2) < (v.y1 - v.y0) / 2 + 90) addStreet(items, v, w, band);
}

// ---------- nameplates ----------
// WorldBox manner: a small plate over the plaza with the kingdom's banner, the town's name and its people;
// closer up also its size and age. Big towns first; plates that would cover one another are left out. A town whose
// people have fled shows how many are left of how many; one that has taken others in, how many guests it has.
const AWAY = ['....xx....', '....xx....', '..zz......', '.zzzxxx...', '.zzzxx.x..', '..zzxx....', '...x..x...', '..x....x..']; // walking off with a sack
const loose = (s) => s.replace(/f(?=[fijlt])/g, 'f\u200c'); // the plate's font joins f and i into something that reads as an A
export function drawNameplates(v) {
  const ctx = v.ctx, w = v.w, near = v.scale >= 22, taken = [], font = (n) => `600 ${n}px "Pixelify Sans", sans-serif`;
  const towns = w.state.bands.filter((b) => (b.settled || b.fled) && b.campX > v.x0 - 8 && b.campX < v.x1 + 8 && b.campY > v.y0 - 4 && b.campY < v.y1 + 9).sort((a, b) => b.members.length - a.members.length);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (const b of towns) {
    const k = b.kingdom, war = (w.state.wars || []).some((x) => !x.end && (x.a === k || x.b === k)), pact = (w.state.alliances || []).some((l) => l.members.includes(k)), gone = v.gone.get(b.id) || 0, guests = v.guests.get(b.id) || 0, mark = (war ? 15 : 0) + (pact ? 15 : 0) + (gone ? 13 : 0); // crossed swords at war, a blue ring in an alliance, someone with a sack where they flee
    const [cx, cy] = v.at(b.campX + 0.5, b.campY + (v.far ? -2.5 : -4.6)), sub = near && !b.fled ? loose(`${t(`stage.${STAGES[stageOf(w, b)]}`)} · ${t(`era.${ERAS[eraOf(b)]}`)}`) : '', out = b.fled && w.state.bands.find((o) => o.id === b.fled), F = flagRamp(townColor(b));
    ctx.font = font(16); const name = loose(out ? t('place.campOf', { town: out.name }) : b.name), pop = out ? String(guests) : gone ? `${b.members.length - gone}/${b.members.length}` : String(b.members.length), more = guests && !out ? ` +${guests}` : '', nw = ctx.measureText(name).width, qw = ctx.measureText(pop).width, pw = qw + (more ? ctx.measureText(more).width : 0);
    ctx.font = font(12); const W = Math.ceil(Math.max(nw + pw + 20 + mark, sub ? ctx.measureText(sub).width : 0)) + 29, H = sub ? 35 : 21, x = Math.round(cx - W / 2), y = Math.round(cy - H);
    if (taken.some(([a, c, d, e]) => x < a + d && x + W > a && y < c + e && y + H > c)) continue;
    taken.push([x, y, W, H]);
    const R = (rx, ry, rw, rh, c) => { ctx.fillStyle = c; ctx.fillRect(x + rx, y + ry, rw, rh); };
    R(1, 0, W - 2, H, 'rgba(24,18,14,0.78)'); R(0, 1, W, H - 2, 'rgba(24,18,14,0.78)'); R(2, H - 2, W - 4, 2, css(F[3]));
    R(5, 3, 12, 10, css(F[3])); R(5, 3, 12, 2, css(F[4])); R(5, 13, 3, 3, css(F[2])); R(14, 13, 3, 3, css(F[2])); R(8, 13, 6, 1, css(F[2])); R(9, 6, 4, 4, '#fdf3d0'); R(10, 5, 2, 6, '#fdf3d0'); // banner
    ctx.font = font(16); ctx.fillStyle = '#fbf3dc'; ctx.fillText(name, x + 22, y + 10);
    const px = x + 22 + nw + 7; ctx.fillStyle = '#e8c89a'; ctx.fillRect(px + 1, y + 5, 4, 4); ctx.fillStyle = css(F[4]); ctx.fillRect(px, y + 10, 6, 5); ctx.fillStyle = gone > b.members.length * 0.5 ? '#ff9f80' : '#ffe28a'; ctx.fillText(pop, px + 10, y + 10); if (more) { ctx.fillStyle = '#9fdcff'; ctx.fillText(more, px + 10 + qw, y + 10); }
    let mx = px + 14 + pw - x; if (war) { for (let i = 0; i < 9; i++) { R(mx + i, 6 + i, 2, 1, '#ffb3a6'); R(mx + 9 - i, 6 + i, 2, 1, '#ff5a45'); } R(mx, 13, 3, 1, '#ffd25a'); R(mx + 8, 13, 3, 1, '#ffd25a'); mx += 15; }
    if (pact) for (const [a, c, d, e] of [[2, 5, 6, 2], [2, 13, 6, 2], [0, 7, 2, 6], [8, 7, 2, 6]]) R(mx + a, c, d, e, '#5ac8ff');
    if (gone) { const gx = mx + (pact ? 13 : 0); AWAY.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') R(gx + i, 6 + j, 1, 1, ch === 'x' ? '#fbf3dc' : '#d9a45c'); })); }
    if (sub) { ctx.font = font(12); ctx.fillStyle = '#d8cba8'; ctx.fillText(sub, x + 22, y + 25); }
  }
  ctx.textBaseline = 'alphabetic';
  return taken;
}
