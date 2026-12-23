// World state: the tile grid (section 2), the calendar (section 3) and the rules that derive a
// tile's temperature, sea water, biome, vegetation and fertility from its height and climate.
// World generation (worldgen.js) and the terrain tools (powers.js) both use these rules, so a
// painted mountain gets snow and a lowered coast becomes sea by the same logic as a generated one.
import { CONFIG } from './config.js';
import { BIOMES, BIOME, PLANT } from './data.js';
import { Rng, hash01, fnv1a, seedToInts } from './rng.js';
import { noise2 } from './noise.js';

// Tile data (section 2), one typed array per field. Order is the save format order: append only.
export const TILE_FIELDS = [
  ['height', Uint8Array], // 0-255, sea surface at CONFIG.SEA_LEVEL
  ['biome', Uint8Array], // index into BIOMES
  ['temperature', Int8Array], // annual mean air temperature, C
  ['tempBase', Int8Array], // sea-level annual mean (latitude + regional noise + world slider), C
  ['moisture', Uint8Array], // 0-100
  ['fertility', Uint8Array], // 0-100
  ['groundwater', Uint8Array], // 0-100, decides where wells work
  ['waterDepth', Uint8Array], // height units of water above the ground (sea, lake or river)
  ['waterType', Uint8Array], // 0 none, 1 fresh, 2 salt
  ['waterFlow', Uint8Array], // 0 still, 1-8 direction the water flows (see DIRS)
  ['vegDensity', Uint8Array], // 0-100
  ['vegSpecies', Uint8Array], // index into PLANTS, 255 none
  ['resource', Uint8Array], // mineral id (MINERALS index + 1), 0 none
  ['resourceAmount', Uint16Array], // units left in the deposit
  ['building', Int32Array], // building id, -1 none (phase 6)
  ['road', Uint8Array], // road level (phase 6)
  ['owner', Int16Array], // owning city id, -1 none (phase 6)
  ['fire', Uint8Array], // fire state (phase 2)
  ['snow', Uint8Array], // snow depth (phase 2)
  ['ice', Uint8Array], // ice thickness (phase 2)
  ['corruption', Uint8Array], // 0-255 (phase 2)
  ['radiation', Uint8Array], // 0-255, what an atomic bomb leaves behind; fades by the day
  ['waste', Uint8Array], // 0-255 (phase 6)
  ['decals', Uint8Array], // bit flags, see DECAL: 1 blood, 2 ash, 4 footprints, 8 acid, 16 a crack in the ground, 32 a burnt trunk, 64 a street was torn up here (not drawn: nobody builds on it until it is mended)
  ['paint', Uint8Array], // surface painted by a tool: 0 none, 1 dirt, 2 sand, 3 a crater, 10 and up a biome
  ['special', Uint8Array], // generated rare-biome seed: 0 none, 1 mushroom, 2 crystal, 3 enchanted, 4 volcanic, 5 ash
  // ---- added in save format 2 (phase 2) ----
  ['soilWater', Uint8Array], // 0-100, water in the soil now (rain, melt, drought); moisture is the long-term climate
  ['treeAge', Uint8Array], // age in years of the oldest trees on the tile, 0 = no trees
  ['flood', Uint8Array], // standing flood water on top of the ground, height units x 10
  ['lava', Uint8Array], // molten lava amount (also its heat): flows, ignites, cools into rock
  ['dryDays', Uint8Array], // consecutive very dry days on bare ground (desertification counter)
];
export const WATER = { NONE: 0, FRESH: 1, SALT: 2 };
export const DECAL = { BLOOD: 1, ASH: 2, FOOTPRINTS: 4, ACID: 8, CRACK: 16, STUMP: 32, TORN: 64 };
export const PAINT = { NONE: 0, DIRT: 1, SAND: 2, CRATER: 3, BIOME: 10 }; // CRATER: blown bare, grows over by itself; BIOME + biome index = painted biome
export const SPECIAL = { NONE: 0, MUSHROOM: 1, CRYSTAL: 2, ENCHANTED: 3, VOLCANIC: 4, ASH: 5 };
// Flow directions 1-8 (0 = still): E, SE, S, SW, W, NW, N, NE.
export const DIRS = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export function createWorld({ size = CONFIG.DEFAULT_MAP_SIZE, seed = '1', name = 'New world', settings = {} } = {}) {
  const n = size * size;
  const tiles = {};
  for (const [field, Type] of TILE_FIELDS) tiles[field] = new Type(n);
  tiles.building.fill(-1);
  tiles.owner.fill(-1);
  tiles.vegSpecies.fill(255);
  return {
    name, seed: String(seed), size, n, tiles,
    settings: { mapType: 'continents', sea: CONFIG.SEA_SLIDER_DEFAULT, temperature: 0, moisture: 0, ...settings },
    tick: CONFIG.WORLD_START_HOUR * TICKS_PER_HOUR, // a morning, so the first people placed are up and about
    rng: new Rng(`${seed}:sim`), // simulation randomness; world generation uses its own streams
    volcanoes: [], // [{x, y}]
    // JSON state shared by systems and saved whole: climate, world age, clouds, laws, timers
    state: {
      climate: { tempShift: 0, moistShift: 0, anomalyT: 0, anomalyM: 0, eventT: 0, eventM: 0, windDir: 0, windSpeed: 1 },
      age: null, ageHistory: [], clouds: [], nextCloudId: 1,
      fires: [], floods: [], lava: [], steam: 0, // active tiles of fire, floods and lava
      hazards: [], // disasters under way: quakes, waves, tornadoes, falling rocks (disasters.js)
      laws: { naturalDisasters: settings.naturalDisasters !== false },
      timers: {}, // effect name -> tick it ends (bountiful year, eclipse, comet, drought...)
      // people (phases 4 and 5): living people sit in world.people (runtime arrays saved by the people system)
      cultures: [], nextCultureId: 1, bands: [], nextBandId: 1, nextPersonId: 1, graves: [], secrets: [], nextSecretId: 1,
    },
    vis: new Uint32Array(n), // last baked visual key per tile (runtime only, see touch)
    dirtyChunks: new Uint8Array((size / CONFIG.CHUNK_TILES) ** 2), // chunks the renderer must redraw
    noiseSalt: seedToInts(`${seed}:tiles`)[0] & 0x7fffffff, // salt for tile-level noise in biome rules
  };
}

// ---------- calendar (section 3) ----------
export const TICKS_PER_DAY = CONFIG.TICKS_PER_SECOND * CONFIG.SECONDS_PER_DAY;
export const TICKS_PER_HOUR = TICKS_PER_DAY / CONFIG.HOURS_PER_DAY;

export function dateOf(tick) {
  const totalDays = Math.floor(tick / TICKS_PER_DAY);
  const monthIndex = Math.floor(totalDays / CONFIG.DAYS_PER_MONTH);
  const month = monthIndex % CONFIG.MONTHS_PER_YEAR; // 0 = first month of the year (midwinter)
  return {
    totalDays,
    hour: Math.floor((tick % TICKS_PER_DAY) / TICKS_PER_HOUR),
    day: (totalDays % CONFIG.DAYS_PER_MONTH) + 1,
    month,
    year: Math.floor(monthIndex / CONFIG.MONTHS_PER_YEAR) + 1,
    // seasons of 3 months, the year starting in winter: 0 winter, 1 spring, 2 summer, 3 autumn
    season: Math.floor(((month + 1) % CONFIG.MONTHS_PER_YEAR) / CONFIG.MONTHS_PER_SEASON),
  };
}

// Calendar system: runs every tick and announces hour, day, month, season and year changes.
export function calendarSystem() {
  let bus = null;
  return {
    name: 'calendar',
    every: 1,
    init(world, b) { bus = b; },
    tick(world) {
      const t = world.tick;
      if (t % TICKS_PER_HOUR !== 0) return;
      const d = dateOf(t);
      bus.emit('newHour', d);
      if (t % TICKS_PER_DAY !== 0) return;
      bus.emit('newDay', d);
      if (d.day !== 1) return;
      bus.emit('newMonth', d);
      if (d.month % CONFIG.MONTHS_PER_SEASON === CONFIG.MONTHS_PER_SEASON - 1) bus.emit('newSeason', d); // seasons start in months 3, 6, 9, 12
      if (d.month === 0) bus.emit('newYear', d);
    },
    serialize() { return null; }, // the date is derived from world.tick, which the save keeps
    deserialize() {},
  };
}

// ---------- derived tile rules ----------
const LAND_UNITS = 255 - CONFIG.SEA_LEVEL;
export const elevKm = (h) => ((h - CONFIG.SEA_LEVEL) / LAND_UNITS) * CONFIG.MAX_ELEVATION_KM;
export const depthKm = (h) => ((CONFIG.SEA_LEVEL - h) / CONFIG.SEA_LEVEL) * CONFIG.MAX_DEPTH_KM;

function isCoast(w, x, y) {
  const { size } = w, h = w.tiles.height, sea = CONFIG.SEA_LEVEL;
  return (x > 0 && h[y * size + x - 1] < sea) || (x < size - 1 && h[y * size + x + 1] < sea)
    || (y > 0 && h[(y - 1) * size + x] < sea) || (y < size - 1 && h[(y + 1) * size + x] < sea);
}

// Whittaker-style lookup from temperature x moisture x elevation (section 2, step 5).
export function biomeFor(w, i) {
  const t = w.tiles, size = w.size, x = i % size, y = (i / size) | 0;
  const h = t.height[i], temp = t.temperature[i];
  const m = Math.max(0, Math.min(100, t.moisture[i] + w.state.climate.moistShift)); // long-term climate drift
  const patch = patchAt(w, i, x, y); // regional variety, -1..1
  if (h < CONFIG.SEA_LEVEL) {
    const depth = CONFIG.SEA_LEVEL - h;
    if (t.paint[i] >= PAINT.BIOME && BIOMES[t.paint[i] - PAINT.BIOME]?.water) return t.paint[i] - PAINT.BIOME; // painted sea biome
    if (temp <= -9) return BIOME.pack_ice; // sea ice holds all year where the annual mean is this cold
    if (depth <= 4 && temp >= 22 && patch > -0.1) return BIOME.coral_reef;
    if (depth <= 4 && temp >= 2 && temp < 14 && patch > 0.1) return BIOME.kelp_forest;
    return depth > 40 ? BIOME.deep_ocean : BIOME.ocean;
  }
  if (t.paint[i] >= PAINT.BIOME) {
    const pb = t.paint[i] - PAINT.BIOME;
    if (pb < BIOMES.length && !BIOMES[pb].water) return pb;
  }
  if (t.corruption[i] >= 128) return BIOME.corrupted;
  if (t.paint[i] === PAINT.DIRT || t.paint[i] === PAINT.CRATER) return BIOME.bare_dirt;
  const coast = isCoast(w, x, y);
  if (t.paint[i] === PAINT.SAND) return coast ? BIOME.beach : BIOME.desert;
  const sp = t.special[i];
  if (sp === SPECIAL.VOLCANIC) return BIOME.volcanic;
  if (sp === SPECIAL.ASH) return BIOME.ash_wasteland;
  const km = elevKm(h);
  if (km >= CONFIG.MOUNTAIN_KM) {
    if (temp < -8) return BIOME.glacier;
    return sp === SPECIAL.CRYSTAL ? BIOME.crystal_fields : BIOME.mountain;
  }
  if (temp < -12) return BIOME.glacier;
  if (coast && h - CONFIG.SEA_LEVEL <= CONFIG.COAST_BEACH_MAX_ELEV && temp >= 0) {
    return temp >= 22 && m >= 55 ? BIOME.mangrove : BIOME.beach;
  }
  if (temp < -4) return BIOME.tundra;
  if (temp < 3) return m >= 30 ? BIOME.taiga : BIOME.tundra;
  if (temp < 11) {
    if (m < 30) return BIOME.steppe;
    if (km > 0.8 && m >= 55) return BIOME.heath;
    if (m < 45) return BIOME.grassland;
    if (sp === SPECIAL.ENCHANTED) return BIOME.enchanted_forest;
    return temp < 6 ? BIOME.taiga : BIOME.birch_forest;
  }
  if (temp < 20) {
    if (m < 22) return BIOME.steppe;
    if (m < 40) return BIOME.grassland;
    if (m < 50) return patch > 0.15 ? BIOME.flower_meadow : BIOME.grassland;
    if (m >= 82 && km < 0.15) return BIOME.swamp;
    if (sp === SPECIAL.MUSHROOM) return BIOME.mushroom_forest;
    if (sp === SPECIAL.ENCHANTED) return BIOME.enchanted_forest;
    if (temp >= 16 && patch > 0.45) return BIOME.blossom_grove;
    return patch < -0.25 ? BIOME.maple_forest : BIOME.temperate_forest;
  }
  if (m < 12) {
    if (km > 1) return BIOME.badlands;
    return km < 0.12 && m < 7 ? BIOME.salt_flats : BIOME.desert;
  }
  if (m < 35) return km > 1.2 ? BIOME.badlands : BIOME.savanna;
  if (m < 58) return m >= 48 && patch > 0.2 ? BIOME.bamboo_forest : BIOME.savanna;
  if (m >= 85 && km < 0.15) return BIOME.swamp;
  return BIOME.jungle;
}

// Static regional variety noise used by the biome rule, computed once per world (runtime cache).
function patchAt(w, i, x, y) {
  if (!w._patch) {
    w._patch = new Float32Array(w.n);
    for (let k = 0; k < w.n; k++) w._patch[k] = noise2((k % w.size) / 24, ((k / w.size) | 0) / 24, w.noiseSalt);
  }
  return w._patch[i];
}

// Recompute what follows from height and climate for tile i (not fresh water, groundwater or
// minerals, which have their own passes). Vegetation, fertility, soil water and tree age are living
// state from phase 2 on: init (world generation, or land newly raised from the sea) sets them;
// otherwise a biome change keeps them, clamped to what the new biome can carry.
export function deriveTile(w, i, init = false) {
  const t = w.tiles, h = t.height[i], land = h >= CONFIG.SEA_LEVEL;
  const before = t.biome[i];
  t.temperature[i] = Math.max(-60, Math.min(60, Math.round(t.tempBase[i] + w.state.climate.tempShift
    - (land ? elevKm(h) * CONFIG.LAPSE_RATE_C_PER_KM : 0))));
  if (!land) {
    t.waterType[i] = WATER.SALT;
    t.waterDepth[i] = CONFIG.SEA_LEVEL - h;
    t.waterFlow[i] = 0;
  } else if (t.waterType[i] === WATER.SALT) {
    t.waterType[i] = WATER.NONE;
    t.waterDepth[i] = 0;
  }
  const b = biomeFor(w, i);
  t.biome[i] = b;
  if (b !== before) markChunk(w, i);
  const bio = BIOMES[b], x = i % w.size, y = (i / w.size) | 0;
  const fresh = init || (BIOMES[before].water && !bio.water);
  if (!fresh && b === before) return;
  // species: the first plant of the biome is the most common (weights 1, 1/2, 1/3...)
  if (bio.flora.length) {
    let total = 0;
    for (let k = 0; k < bio.flora.length; k++) total += 1 / (k + 1);
    let pick = hash01(x, y, w.noiseSalt + 13) * total, k = 0;
    while (k < bio.flora.length - 1 && (pick -= 1 / (k + 1)) > 0) k++;
    t.vegSpecies[i] = PLANT[bio.flora[k]];
  } else t.vegSpecies[i] = 255;
  if (fresh) {
    const r = hash01(x, y, w.noiseSalt + 11);
    const wetness = land ? 0.6 + 0.4 * (t.moisture[i] / 100) : 1;
    t.vegDensity[i] = bio.flora.length ? Math.round(bio.veg * wetness * (0.7 + 0.3 * r)) : 0;
    t.fertility[i] = land ? Math.min(100, Math.round(bio.fertility * 0.6 + t.moisture[i] * 0.25 + t.groundwater[i] * 0.15)) : 0;
    t.soilWater[i] = land ? t.moisture[i] : 100;
    t.treeAge[i] = bio.trees > 0 ? Math.round(CONFIG.TREE_MATURE_YEARS + hash01(x, y, w.noiseSalt + 17) * 90) : 0;
  } else {
    t.vegDensity[i] = bio.flora.length ? Math.min(t.vegDensity[i], bio.veg) : 0;
    if (!bio.trees) t.treeAge[i] = 0;
  }
}

// ---------- redraw bookkeeping ----------
// Systems change tiles every tick; the renderer only redraws chunks whose baked look changed.
export function markChunk(w, i) {
  const C = CONFIG.CHUNK_TILES, per = w.size / C;
  w.dirtyChunks[((((i / w.size) | 0) / C) | 0) * per + (((i % w.size) / C) | 0)] = 1;
}

// Bucketed visual key of the living state; touch(i) marks the chunk only when the bucket changes.
export function visualKey(w, i) {
  const t = w.tiles;
  const snow = t.snow[i] === 0 ? 0 : t.snow[i] < 20 ? 1 : t.snow[i] < 60 ? 2 : 3;
  const dry = t.soilWater[i] < 18 ? 2 : t.soilWater[i] < 32 ? 1 : 0;
  const veg = t.vegDensity[i] >> 5; // 0-3
  const age = t.treeAge[i] === 0 ? 0 : t.treeAge[i] < 3 ? 1 : t.treeAge[i] < CONFIG.TREE_MATURE_YEARS ? 2 : 3;
  const flood = t.flood[i] === 0 ? 0 : t.flood[i] < 20 ? 1 : 2;
  return snow | (dry << 2) | (veg << 4) | (age << 6) | (flood << 8) | ((t.fire[i] ? 1 : 0) << 10)
    | ((t.lava[i] ? 1 : 0) << 11) | ((t.ice[i] > 40 ? 1 : 0) << 12) | ((t.radiation[i] > CONFIG.RADIATION_SHOWS ? 1 : 0) << 15)
    | ((t.decals[i] & (DECAL.BLOOD | DECAL.ASH | DECAL.ACID | DECAL.CRACK | DECAL.STUMP)) << 13); // bit 15 of it, the footprints, is not drawn: the radiation sits there
}
export function touch(w, i) {
  const k = visualKey(w, i);
  if (k !== w.vis[i]) { w.vis[i] = k; markChunk(w, i); }
}

// Every tile within r of (x, y), whole tiles: fn(index, distance, x, y). Used by disasters and powers.
export function around(w, x, y, r, fn) {
  const s = w.size, R = Math.ceil(r);
  for (let yy = Math.max(0, y - R); yy <= Math.min(s - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(s - 1, x + R); xx++) {
    const d = Math.hypot(xx - x, yy - y);
    if (d <= r) fn(yy * s + xx, d, xx, yy);
  }
}
// The land in a box was moved: its water, groundwater and biomes follow, and the map redraws it.
export function reshaped(w, x0, y0, x1, y1) {
  const s = w.size;
  computeGroundwater(w, x0, y0, x1, y1);
  for (let y = Math.max(0, y0); y <= Math.min(s - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(s - 1, x1); x++) {
    const i = y * s + x;
    deriveTile(w, i);
    touch(w, i); markChunk(w, i);
  }
}

// Groundwater (section 2, step 7) for the box x0..x1, y0..y1: high near fresh water, higher in wet land.
export function computeGroundwater(w, x0 = 0, y0 = 0, x1 = w.size - 1, y1 = w.size - 1) {
  const { size, tiles: t } = w, R = CONFIG.GROUNDWATER_RANGE_TILES;
  for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(size - 1, x1); x++) {
      const i = y * size + x;
      if (t.height[i] < CONFIG.SEA_LEVEL) { t.groundwater[i] = 0; continue; }
      let best = R + 1;
      for (let dy = -R; dy <= R && best > 0; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= size) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= size || t.waterType[yy * size + xx] !== WATER.FRESH) continue;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < best) best = d;
        }
      }
      const near = best > R ? 0 : 1 - best / (R + 1);
      t.groundwater[i] = Math.round(Math.min(100, near * 70 + t.moisture[i] * 0.4));
    }
  }
}

// World hash for the determinism and save checks (section 26): every tile array plus the state.
export function worldHash(w) {
  const arrays = TILE_FIELDS.map(([f]) => new Uint8Array(w.tiles[f].buffer));
  const state = JSON.stringify({ tick: w.tick, rng: w.rng.getState(), volcanoes: w.volcanoes, state: w.state });
  return fnv1a([...arrays, new TextEncoder().encode(state)]);
}
