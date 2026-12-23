// World generation pipeline (section 2): landmass, plate mountains and volcanoes, temperature,
// moisture with rain shadow, rivers and lakes by priority flood, groundwater, biomes, vegetation
// and mineral deposits. Pure function of (seed, size, settings): no DOM, runs headless too.
import { CONFIG } from './config.js';
import { MAP_TYPES, BIOME, MINERAL } from './data.js';
import { Rng, hash01 } from './rng.js';
import { fbm, ridged, noise2 } from './noise.js';
import { createWorld, deriveTile, computeGroundwater, elevKm, WATER, SPECIAL, DIRS } from './world.js';

const SEA = CONFIG.SEA_LEVEL;
const LAND_UNITS = 255 - SEA;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0, e1, v) => { const t = clamp01((v - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

// Latitude in degrees of row y: positive in the north (top of the map), negative in the south.
export const latitude = (y, size) => (1 - ((y + 0.5) / size) * 2) * CONFIG.MAP_LAT_MAX;

export function generateWorld(opts) {
  const w = createWorld(opts);
  const rng = new Rng(`${w.seed}:gen`);
  const salt = () => rng.u32() & 0x7fffffff;
  const H = landmass(w, rng, salt); // float heights 0-255 after sea-level remap
  const seam = plateMountains(w, rng, salt, H);
  remapHeights(w, H);
  placeVolcanoes(w, rng, H, seam);
  temperature(w, salt, H);
  moisture(w, salt, H);
  rareBiomeSeeds(w, salt);
  riversAndLakes(w, H, salt);
  for (let i = 0; i < w.n; i++) w.tiles.height[i] = Math.max(0, Math.min(255, Math.round(H[i])));
  computeGroundwater(w);
  for (let i = 0; i < w.n; i++) deriveTile(w, i, true);
  minerals(w, salt, seam);
  return w;
}

// Step 1: fBm with domain warping, shaped by the map-type mask, ocean forced at the borders.
function landmass(w, rng, salt) {
  const { size, n } = w;
  const mt = MAP_TYPES.find((m) => m.id === w.settings.mapType) || MAP_TYPES[1];
  const blobs = [];
  for (let b = 0, tries = 0; b < mt.blobs; tries++) {
    const blob = mt.blobs === 1
      ? { x: 0.5 + rng.range(-0.05, 0.05), y: 0.5 + rng.range(-0.05, 0.05), r: mt.blobRadius }
      : { x: rng.range(0.15, 0.85), y: rng.range(0.15, 0.85), r: mt.blobRadius * rng.range(0.7, 1.3) };
    // keep continents apart so they read as separate landmasses (give up spacing after many tries)
    if (tries < 200 && blobs.some((o) => Math.hypot(o.x - blob.x, o.y - blob.y) < (o.r + blob.r) * mt.spacing)) continue;
    blobs.push(blob);
    b++;
  }
  const sWarpX = salt(), sWarpY = salt(), sLand = salt();
  const F = CONFIG.LAND_FREQUENCY * mt.frequency, warp = CONFIG.WARP_STRENGTH * 0.25;
  const H = new Float32Array(n);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const nu = u + warp * fbm(u * 2, v * 2, sWarpX, 4, 2, 0.5);
      const nv = v + warp * fbm(u * 2, v * 2, sWarpY, 4, 2, 0.5);
      const noise = fbm(nu * F, nv * F, sLand, CONFIG.NOISE_OCTAVES, CONFIG.NOISE_LACUNARITY, CONFIG.NOISE_GAIN) * CONFIG.NOISE_CONTRAST;
      let mask = 0.5;
      if (blobs.length) {
        mask = 0;
        for (const b of blobs) {
          const dx = nu - b.x, dy = nv - b.y;
          mask = Math.max(mask, Math.exp(-(dx * dx + dy * dy) / (b.r * b.r)));
        }
      }
      // warped coordinates make the border falloff wavy instead of a straight frame
      const edge = smooth(0, CONFIG.EDGE_FALLOFF, Math.min(nu, nv, 1 - nu, 1 - nv));
      H[y * size + x] = mt.noise * noise + (1 - mt.noise) * (mask - 0.5) * 2 - (1 - edge) * CONFIG.EDGE_PENALTY;
    }
  }
  return H;
}

// Step 2: Voronoi plates; ridged noise rises along their seams (also the future earthquake lines).
function plateMountains(w, rng, salt, H) {
  const { size, n } = w;
  w.plates = [];
  for (let p = 0; p < CONFIG.PLATE_COUNT; p++) w.plates.push({ x: rng.range(0, 1), y: rng.range(0, 1) });
  const sRidge = salt();
  const seam = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (H[i] < lo) lo = H[i]; if (H[i] > hi) hi = H[i]; }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let d1 = Infinity, d2 = Infinity;
      for (const p of w.plates) {
        const d = Math.hypot(u - p.x, v - p.y);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      const s = Math.max(0, 1 - (d2 - d1) / (CONFIG.SEAM_WIDTH * 2));
      const i = y * size + x;
      seam[i] = s;
      const landness = clamp01((H[i] - lo) / (hi - lo) * 1.6 - 0.3);
      H[i] += CONFIG.RIDGE_STRENGTH * s * ridged(u * CONFIG.RIDGE_FREQUENCY, v * CONFIG.RIDGE_FREQUENCY, sRidge, 4, 2, 0.5) * (0.25 + 0.75 * landness) * (hi - lo);
    }
  }
  return seam;
}

// Plate seam closeness 0..1 at a tile (1 on the seam), from the saved plate centers: where
// mountains rose and where earthquakes happen.
export function seamStrength(w, x, y) {
  const u = x / w.size, v = y / w.size;
  let d1 = Infinity, d2 = Infinity;
  for (const p of w.plates || []) {
    const d = Math.hypot(u - p.x, v - p.y);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return Math.max(0, 1 - (d2 - d1) / (CONFIG.SEAM_WIDTH * 2));
}

// Sea level slider: the share of sea is chosen, then heights are remapped so the sea surface is
// at SEA_LEVEL and land rises along a power curve (most land low, few peaks).
function remapHeights(w, H) {
  const share = CONFIG.OCEAN_SHARE_MIN + (CONFIG.OCEAN_SHARE_MAX - CONFIG.OCEAN_SHARE_MIN) * (w.settings.sea / 100);
  const sorted = Float32Array.from(H).sort();
  const min = sorted[0], max = sorted[sorted.length - 1];
  const seaVal = sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  for (let i = 0; i < H.length; i++) {
    const v = H[i];
    H[i] = v < seaVal
      ? (SEA - 0.5) * (v - min) / (seaVal - min || 1)
      : SEA + LAND_UNITS * Math.pow((v - seaVal) / (max - seaVal || 1), CONFIG.LAND_HEIGHT_CURVE);
  }
}

// Volcanoes on some seam peaks (section 2, step 2).
function placeVolcanoes(w, rng, H, seam) {
  const { size } = w, R = 2;
  const cands = [];
  for (let y = R; y < size - R; y++) {
    for (let x = R; x < size - R; x++) {
      const i = y * size + x;
      if (seam[i] < 0.5 || elevKm(H[i]) < CONFIG.MOUNTAIN_KM) continue;
      let peak = true;
      for (let dy = -R; dy <= R && peak; dy++) for (let dx = -R; dx <= R; dx++) if (H[i + dy * size + dx] > H[i]) { peak = false; break; }
      if (peak) cands.push(i);
    }
  }
  cands.sort((a, b) => H[b] - H[a] || a - b);
  for (const i of cands) {
    const x = i % size, y = (i / size) | 0;
    if (!rng.chance(CONFIG.VOLCANO_CHANCE)) continue;
    if (w.volcanoes.some((v) => Math.hypot(v.x - x, v.y - y) < CONFIG.VOLCANO_MIN_SPACING)) continue;
    addVolcano(w, x, y, H);
  }
}

// Shared with the volcano tool: crater dip at the summit, volcanic biome seed around it. live: the player's, which
// erupts as soon as it stands and again every so often (disasters.js).
export function addVolcano(w, x, y, H = null, live = false) {
  const { size } = w, t = w.tiles, R = CONFIG.VOLCANIC_RADIUS;
  w.volcanoes.push(live ? { x, y, live } : { x, y });
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= size || yy >= size || dx * dx + dy * dy > R * R) continue;
      const i = yy * size + xx;
      t.special[i] = SPECIAL.VOLCANIC;
      if (!H) t.paint[i] = 0; // rock lies over whatever was painted there
      if (dx * dx + dy * dy <= 1) {
        if (H) H[i] -= 6; else t.height[i] = Math.max(SEA, t.height[i] - 6);
      }
    }
  }
}

// Step 3: latitude gradient (north pole at the top) + elevation lapse rate + noise.
function temperature(w, salt, H) {
  const { size, tiles: t } = w, s = salt();
  const shift = (w.settings.temperature / 100) * CONFIG.TEMP_SLIDER_C;
  for (let y = 0; y < size; y++) {
    const lat = latitude(y, size) * Math.PI / 180;
    const base = CONFIG.POLE_TEMP_C + (CONFIG.EQUATOR_TEMP_C - CONFIG.POLE_TEMP_C) * Math.cos(lat);
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const v = base + shift + CONFIG.TEMP_NOISE_C * fbm(x / size * 4, y / size * 4, s, 3, 2, 0.5);
      t.tempBase[i] = Math.max(-60, Math.min(60, Math.round(v)));
      t.height[i] = Math.max(0, Math.min(255, Math.round(H[i]))); // needed by deriveTile later
    }
  }
}

// Step 4: noise + distance to ocean + rain shadow behind mountains along the prevailing wind,
// plus the dry subtropical belt and the wet equator.
function moisture(w, salt, H) {
  const { size, n, tiles: t } = w, s = salt();
  const precip = new Float32Array(n);
  for (let y = 0; y < size; y++) {
    const lat = Math.abs(latitude(y, size));
    const westerly = lat >= CONFIG.TRADE_WIND_LAT && lat < CONFIG.POLAR_WIND_LAT; // blows toward +x
    let air = 1, prev = SEA;
    for (let k = 0; k < size * 2; k++) { // two passes so air that left the map edge wraps once
      const x = westerly ? k % size : size - 1 - (k % size);
      const i = y * size + x;
      const h = H[i];
      if (h < SEA) {
        air = Math.min(1, air + 0.08);
        if (k >= size) precip[i] = air;
      } else {
        const rise = Math.max(0, h - prev) / LAND_UNITS;
        const rain = air * (CONFIG.AIR_MOISTURE_DECAY + CONFIG.RAIN_SHADOW * rise);
        if (k >= size) precip[i] = Math.min(1, air * 0.75 + rain * 8);
        air = Math.max(0, air - rain);
      }
      prev = Math.max(h, SEA);
    }
  }
  boxBlur(precip, size, CONFIG.PRECIP_BLUR_TILES); // rows are swept independently; blur hides the seams
  const dist = distanceFrom(w, (i) => H[i] < SEA);
  const range = CONFIG.MOISTURE_OCEAN_RANGE * size;
  const shift = (w.settings.moisture / 100) * CONFIG.MOISTURE_SLIDER;
  for (let y = 0; y < size; y++) {
    const lat = Math.abs(latitude(y, size));
    const belt = -0.3 * Math.exp(-(((lat - 27) / 9) ** 2)) + 0.18 * Math.exp(-((lat / 11) ** 2));
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const coast = Math.exp(-dist[i] / range);
      const nz = fbm(x / size * 5, y / size * 5, s, 4, 2, 0.5) * 0.5 + 0.5;
      const m = 0.45 * precip[i] + 0.3 * coast + 0.25 * nz + belt;
      t.moisture[i] = Math.round(Math.max(0, Math.min(100, m * 100 + shift)));
    }
  }
}

// Separable box blur in place (radius r tiles), used on precipitation.
function boxBlur(a, size, r) {
  const tmp = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? tmp : a, dst = pass ? a : tmp;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0, cnt = 0;
        for (let k = -r; k <= r; k++) {
          const xx = pass ? x : x + k, yy = pass ? y + k : y;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          sum += src[yy * size + xx]; cnt++;
        }
        dst[y * size + x] = sum / cnt;
      }
    }
  }
}

// Breadth-first distance (in tiles, 4-neighbour) from every tile where pred(i) is true.
function distanceFrom(w, pred) {
  const { size, n } = w;
  const dist = new Float32Array(n).fill(Infinity);
  const q = new Int32Array(n);
  let head = 0, tail = 0;
  for (let i = 0; i < n; i++) if (pred(i)) { dist[i] = 0; q[tail++] = i; }
  while (head < tail) {
    const i = q[head++], x = i % size, y = (i / size) | 0, d = dist[i] + 1;
    if (x > 0 && d < dist[i - 1]) { dist[i - 1] = d; q[tail++] = i - 1; }
    if (x < size - 1 && d < dist[i + 1]) { dist[i + 1] = d; q[tail++] = i + 1; }
    if (y > 0 && d < dist[i - size]) { dist[i - size] = d; q[tail++] = i - size; }
    if (y < size - 1 && d < dist[i + size]) { dist[i + size] = d; q[tail++] = i + size; }
  }
  return dist;
}

// Rare biome seeds (mushroom forest, crystal fields, enchanted forest): the top share of a noise
// field on land. The biome rule only uses them where the climate fits (world.js biomeFor).
function rareBiomeSeeds(w, salt) {
  const { size, n, tiles: t } = w;
  for (const kind of [SPECIAL.MUSHROOM, SPECIAL.CRYSTAL, SPECIAL.ENCHANTED]) {
    const s = salt(), vals = new Float32Array(n);
    let land = 0;
    for (let i = 0; i < n; i++) {
      if (t.height[i] < SEA || t.special[i]) { vals[i] = -2; continue; }
      vals[i] = noise2((i % size) / 18, ((i / size) | 0) / 18, s);
      land++;
    }
    const cut = Float32Array.from(vals).sort()[n - Math.max(1, Math.floor(land * CONFIG.RARE_BIOME_SHARE * 4))];
    for (let i = 0; i < n; i++) if (vals[i] >= cut && vals[i] > -2) t.special[i] = kind;
  }
}

// Step 6: priority flood from the sea gives every land tile a downhill receiver, fills
// depressions (deep ones become lakes) and orders tiles for flow accumulation.
function riversAndLakes(w, H, salt) {
  const { size, n, tiles: t } = w;
  // routing surface: real height plus a little noise, so water meanders across flat plains
  // instead of running in straight diagonals (the stored heights are not changed by this)
  const s = salt(), R = new Float32Array(n);
  for (let i = 0; i < n; i++) R[i] = H[i] + CONFIG.RIVER_MEANDER * noise2((i % size) / 9, ((i / size) | 0) / 9, s);
  const filled = new Float32Array(n), receiver = new Int32Array(n).fill(-1);
  const order = new Int32Array(n), seen = new Uint8Array(n);
  const heap = new MinHeap(n, filled);
  for (let i = 0; i < n; i++) {
    const x = i % size, y = (i / size) | 0;
    if (H[i] < SEA || x === 0 || y === 0 || x === size - 1 || y === size - 1) {
      filled[i] = R[i]; seen[i] = 1; heap.push(i);
    }
  }
  let count = 0;
  while (heap.size) {
    const c = heap.pop();
    order[count++] = c;
    const cx = c % size, cy = (c / size) | 0;
    for (let d = 1; d <= 8; d++) {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const nb = ny * size + nx;
      if (seen[nb]) continue;
      seen[nb] = 1;
      filled[nb] = Math.max(R[nb], filled[c] + 1e-3);
      receiver[nb] = c;
      heap.push(nb);
    }
  }
  // flow accumulation: rain falls on land in proportion to moisture and runs to the receiver
  const acc = new Float32Array(n);
  for (let i = 0; i < n; i++) if (H[i] >= SEA) acc[i] = (t.moisture[i] / 100) ** 1.5;
  for (let k = count - 1; k >= 0; k--) {
    const c = order[k], r = receiver[c];
    if (r >= 0) acc[r] += acc[c];
  }
  const isLake = (i) => H[i] >= SEA && filled[i] - R[i] >= CONFIG.LAKE_MIN_DEPTH;
  const landAcc = [];
  for (let i = 0; i < n; i++) if (H[i] >= SEA && !isLake(i)) landAcc.push(acc[i]);
  landAcc.sort((a, b) => a - b);
  const threshold = landAcc[Math.floor(landAcc.length * (1 - CONFIG.RIVER_LAND_SHARE))] || Infinity;
  for (let i = 0; i < n; i++) {
    if (H[i] < SEA) continue;
    if (isLake(i)) {
      t.waterType[i] = WATER.FRESH;
      t.waterDepth[i] = Math.min(30, Math.max(1, Math.round(filled[i] - R[i])));
      t.waterFlow[i] = 0;
    } else if (acc[i] >= threshold) {
      const r = receiver[i];
      t.waterType[i] = WATER.FRESH;
      t.waterDepth[i] = 1 + Math.min(3, Math.floor(Math.log2(acc[i] / threshold)));
      t.waterFlow[i] = r >= 0 ? dirTo(i, r, size) : 0;
      H[i] = Math.max(SEA, H[i] - CONFIG.RIVER_CARVE);
    }
  }
}

export function dirTo(from, to, size) {
  const dx = (to % size) - (from % size), dy = ((to / size) | 0) - ((from / size) | 0);
  for (let d = 1; d <= 8; d++) if (DIRS[d][0] === dx && DIRS[d][1] === dy) return d;
  return 0;
}

// Step 8: ores by height, mountain type and biome; clay by fresh water; salt on dry coasts and flats; loose
// boulders everywhere and patches of common ore in the lowlands, so no town is without something to mine.
// turn: another roll of the dice for the same tile (veins that come to light later, mining.js).
export function depositAt(w, x, y, s, seam = 0, turn = 0) {
  const { size, tiles: t } = w, i = y * size + x, h = t.height[i], b = t.biome[i];
  if (h < SEA || t.waterType[i]) return 0;
  const r = hash01(x, y, s + 1 + turn * 13), km = elevKm(h), patch = noise2(x / size * CONFIG.ORE_FREQUENCY, y / size * CONFIG.ORE_FREQUENCY, s);
  if (b === BIOME.salt_flats || (b === BIOME.beach && t.temperature[i] >= 20 && t.moisture[i] < 35 && r < 0.3)) return MINERAL.salt;
  if (b === BIOME.volcanic) return r < 0.4 ? MINERAL.obsidian : 0;
  if (b === BIOME.crystal_fields) return r < 0.5 ? MINERAL.gems : 0;
  if (nearFresh(w, x, y) && km < 0.8) return r < 0.12 ? MINERAL.clay : 0;
  const q = hash01(x, y, s + 2 + turn * 13);
  if (patch > 0.45 && hash01(x, y, s + 5 + turn * 13) < CONFIG.ORE_DENSITY) {
    if (km >= CONFIG.MOUNTAIN_KM * 1.6) {
      const nearVolcano = w.volcanoes.some((v) => Math.hypot(v.x - x, v.y - y) < 12);
      return q < 0.015 && nearVolcano ? MINERAL.adamantine : q < 0.05 ? MINERAL.mythril : q < 0.2 ? MINERAL.gems
        : q < 0.45 ? MINERAL.silver : q < 0.7 ? MINERAL.gold : MINERAL.iron;
    }
    if (km >= CONFIG.MOUNTAIN_KM) {
      return seam > 0.3 && q < 0.45 ? (q < 0.15 ? MINERAL.tin : MINERAL.copper)
        : q < 0.6 ? MINERAL.silver : q < 0.72 ? MINERAL.gold : q < 0.8 ? MINERAL.gems : MINERAL.iron;
    }
    if (b === BIOME.badlands) return q < 0.35 ? MINERAL.gold : MINERAL.iron;
    if (km >= 0.8) return q < 0.4 ? MINERAL.iron : q < 0.75 ? MINERAL.coal : MINERAL.copper;
  }
  if (b === BIOME.beach) return 0;
  const e = hash01(x, y, s + 4 + turn * 13);
  if (e < CONFIG.ROCK_SHARE * (km >= CONFIG.MOUNTAIN_KM ? CONFIG.ROCK_HILL_MUL * 2 : km >= 0.8 ? CONFIG.ROCK_HILL_MUL : 1)) return MINERAL.stone;
  if (e > 1 - CONFIG.OUTCROP_SHARE && noise2(x / size * CONFIG.ORE_FREQUENCY, y / size * CONFIG.ORE_FREQUENCY, s + 17) > CONFIG.OUTCROP_NOISE) return q < 0.4 ? MINERAL.iron : q < 0.7 ? MINERAL.copper : q < 0.92 ? MINERAL.coal : MINERAL.tin;
  return 0;
}
function minerals(w, salt, seam) {
  const { size, n, tiles: t } = w, s = salt();
  for (let i = 0; i < n; i++) {
    const x = i % size, y = (i / size) | 0, m = depositAt(w, x, y, s, seam[i]);
    if (!m) continue;
    t.resource[i] = m; t.resourceAmount[i] = Math.round(CONFIG.ORE_AMOUNT_MIN + hash01(x, y, s + 3) * (CONFIG.ORE_AMOUNT_MAX - CONFIG.ORE_AMOUNT_MIN));
    t.treeAge[i] = 0; // no tree on bare rock
  }
}

function nearFresh(w, x, y) {
  const { size, tiles: t } = w;
  for (let d = 1; d <= 8; d++) {
    const xx = x + DIRS[d][0], yy = y + DIRS[d][1];
    if (xx >= 0 && yy >= 0 && xx < size && yy < size && t.waterType[yy * size + xx] === WATER.FRESH) return true;
  }
  return false;
}

// Binary min-heap of tile indices keyed by an external Float32Array; ties broken by index so the
// pop order (and therefore every river) is deterministic.
class MinHeap {
  constructor(capacity, keys) { this.a = new Int32Array(capacity); this.size = 0; this.k = keys; }
  less(i, j) { const a = this.a, k = this.k; return k[a[i]] < k[a[j]] || (k[a[i]] === k[a[j]] && a[i] < a[j]); }
  swap(i, j) { const a = this.a, t = a[i]; a[i] = a[j]; a[j] = t; }
  push(v) {
    let i = this.size++;
    this.a[i] = v;
    while (i > 0) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; this.swap(i, p); i = p; }
  }
  pop() {
    const top = this.a[0];
    this.a[0] = this.a[--this.size];
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < this.size && this.less(l, m)) m = l;
      if (r < this.size && this.less(r, m)) m = r;
      if (m === i) break;
      this.swap(i, m);
      i = m;
    }
    return top;
  }
}

