// Living land (section 2): plants grow with water, warmth, fertility and season; trees age, seed
// nearby tiles, die and fall; burned land regrows; soil fertility recovers slowly; long drought on
// bare ground turns it to dirt and then desert; corruption spreads and enchanted forest pushes it
// back; the long-term climate drift (world ages) slowly moves biome borders.
// One pass visits every tile once per game day, a slice per tick so the cost is even.
import { CONFIG } from './config.js';
import { BIOMES, BIOME } from './data.js';
import { hash01 } from './rng.js';
import { TICKS_PER_DAY, WATER, PAINT, SPECIAL, DECAL, DIRS, deriveTile, touch, markChunk } from './world.js';
import { updateTileClimate, ageOf } from './climate.js';

const DAYS_PER_YEAR = CONFIG.DAYS_PER_MONTH * CONFIG.MONTHS_PER_YEAR;
const GRASSY = new Set(['grassland', 'flower_meadow', 'steppe', 'savanna', 'heath'].map((id) => BIOME[id]));

// Hooks for later systems: functions (world, i) -> growth multiplier. Phase 3 adds pollinators
// (bees and birds raise yields), phase 6 crops and farming.
export const growthModifiers = [];

export function dailyTileSystem() {
  return {
    name: 'nature',
    every: 1,
    init() {},
    tick(w) {
      const per = Math.ceil(w.n / TICKS_PER_DAY), slot = w.tick % TICKS_PER_DAY;
      const end = Math.min(w.n, (slot + 1) * per);
      for (let i = slot * per; i < end; i++) {
        const temp = updateTileClimate(w, i, w.tick);
        if (w.tiles.height[i] >= CONFIG.SEA_LEVEL) updateTilePlants(w, i, temp);
        touch(w, i);
      }
    },
    serialize() { return null; },
    deserialize() {},
  };
}

function updateTilePlants(w, i, temp) {
  const t = w.tiles, age = ageOf(w);
  const day = Math.floor(w.tick / TICKS_PER_DAY);
  const rnd = (salt) => hash01(i, day, salt); // per tile per day randomness, independent of order
  const biomeBefore = t.biome[i];
  // climate drift (world ages move temperature and biome borders) is slow: re-derive each tile
  // a few times a year, spread over the days
  if ((day + i) % CONFIG.CLIMATE_DRIFT_DAYS === 0) deriveTile(w, i);
  const bio = BIOMES[t.biome[i]];
  // ---- vegetation ----
  const growing = temp > CONFIG.GROW_MIN_C && t.snow[i] === 0;
  const water = Math.max(0.15, Math.min(1, t.soilWater[i] / Math.max(25, t.moisture[i])));
  let target = bio.veg * water * (0.5 + 0.5 * t.fertility[i] / 100);
  if (t.flood[i] > 40) target *= 0.3; // drowned
  if (t.corruption[i] > 128) target *= 0.2;
  if (t.radiation[i]) { target *= 1 - t.radiation[i] / 400; t.radiation[i] = Math.max(0, t.radiation[i] - CONFIG.RADIATION_FADES); }
  let rate = CONFIG.GROWTH_RATE * age.growth;
  if (w.state.timers.bountiful_year > w.tick) rate *= 1.25;
  if (w.state.timers.poor_harvest > w.tick) rate *= 0.8;
  for (const f of growthModifiers) rate *= f(w, i);
  let v = t.vegDensity[i];
  if (growing && v < target) v += (target - v) * rate;
  else if (v > target) v -= (v - target) * CONFIG.DIEBACK_RATE;
  if (t.soilWater[i] < CONFIG.DROUGHT_SOIL) v -= CONFIG.DROUGHT_DIEOFF;
  t.vegDensity[i] = Math.max(0, Math.min(100, Math.round(v + (rnd(1) - 0.5)))); // rounding noise keeps slow growth moving
  // ---- trees: sprout from nearby seed trees, age once a year, fall when old ----
  const look = (a) => (!a ? 0 : a < 3 ? 1 : a < CONFIG.TREE_MATURE_YEARS ? 2 : 3), was = look(t.treeAge[i]); // the drawn stage (render.js floraAt)
  if (bio.trees > 0) {
    if (t.treeAge[i] === 0) {
      // burned ground keeps a seed bank and live roots, so a burned forest resprouts everywhere
      const bank = t.decals[i] & DECAL.ASH ? CONFIG.FIRE_SEED_BANK : 0;
      if (growing && !t.resource[i] && t.vegDensity[i] > 20 && rnd(2) < CONFIG.TREE_SEED_CHANCE * (seedTrees(w, i, day) + bank)) t.treeAge[i] = 1;
    } else if (day % DAYS_PER_YEAR === 0) {
      if (t.treeAge[i] < 255) t.treeAge[i]++;
      if (t.treeAge[i] > CONFIG.TREE_LIFESPAN_YEARS && rnd(3) < 0.1) t.treeAge[i] = 1; // the old trees fall, saplings follow
    }
  } else t.treeAge[i] = 0;
  if (look(t.treeAge[i]) !== was) touch(w, i); // redraw the map when a tree sprouts, grows a stage or falls (else the tree drawn over passers-by would not match it)
  // new growth hides the ash; in forests the ash (and its seed bank) stays until saplings take root
  if (t.decals[i] & DECAL.ASH && t.vegDensity[i] > CONFIG.ASH_COVERED_VEG && (!bio.trees || t.treeAge[i] > 0)) t.decals[i] &= ~DECAL.ASH;
  // acid washes out as something grows again, and cracks in the ground fall in
  if (t.decals[i] & DECAL.ACID && t.vegDensity[i] > CONFIG.ACID_COVERED_VEG) t.decals[i] &= ~DECAL.ACID;
  if (t.decals[i] & DECAL.STUMP && (t.treeAge[i] > 1 || rnd(15) < CONFIG.STUMP_FALLS)) t.decals[i] &= ~DECAL.STUMP;
  if (t.decals[i] & (DECAL.CRACK | DECAL.TORN) && rnd(13) < CONFIG.CRACK_CLOSES) t.decals[i] &= ~(DECAL.CRACK | DECAL.TORN);
  if (t.decals[i] & DECAL.BLOOD && rnd(14) < CONFIG.BLOOD_WASHES) t.decals[i] &= ~DECAL.BLOOD;
  // ---- soil: fertility returns slowly toward what the biome and water give ----
  const fTarget = bio.fertility * 0.6 + t.moisture[i] * 0.25 + t.groundwater[i] * 0.15;
  t.fertility[i] = Math.max(0, Math.min(100, Math.round(t.fertility[i] + (fTarget - t.fertility[i]) * CONFIG.FERTILITY_RECOVERY + (rnd(4) - 0.5))));
  // ---- desertification (overgrazing in phase 3 lowers vegetation and feeds this) ----
  const bare = t.vegDensity[i] < 5 && t.soilWater[i] < CONFIG.DESERT_SOIL && t.waterType[i] === WATER.NONE;
  t.dryDays[i] = bare ? Math.min(255, t.dryDays[i] + 1) : Math.max(0, t.dryDays[i] - 2);
  if (t.paint[i] === PAINT.NONE && GRASSY.has(t.biome[i]) && t.dryDays[i] > CONFIG.DESERT_DIRT_DAYS) setPaint(w, i, PAINT.DIRT);
  else if (t.paint[i] === PAINT.DIRT && t.dryDays[i] > CONFIG.DESERT_SAND_DAYS) setPaint(w, i, PAINT.SAND);
  else if (t.paint[i] === PAINT.CRATER) { if (t.radiation[i] <= CONFIG.RADIATION_SHOWS && rnd(5) < CONFIG.CRATER_HEALS) setPaint(w, i, PAINT.NONE); }
  else if ((t.paint[i] === PAINT.DIRT || t.paint[i] === PAINT.SAND) && t.soilWater[i] > CONFIG.RECOVER_SOIL && rnd(5) < CONFIG.LAND_RECOVERY_CHANCE) setPaint(w, i, PAINT.NONE);
  // ---- ash wasteland heals into very fertile land ----
  if (t.special[i] === SPECIAL.ASH && rnd(6) < 1 / (CONFIG.ASH_YEARS * DAYS_PER_YEAR)) {
    t.special[i] = SPECIAL.NONE;
    t.fertility[i] = Math.min(100, t.fertility[i] + CONFIG.ASH_FERTILITY_BONUS);
    deriveTile(w, i);
  }
  // ---- corruption spreads; enchanted forest pushes it back ----
  if (t.corruption[i] > 0) {
    t.corruption[i] = Math.min(255, t.corruption[i] + CONFIG.CORRUPTION_GROWTH);
    if (rnd(7) < CONFIG.CORRUPTION_SPREAD) {
      const j = neighbor(w, i, Math.floor(rnd(8) * 8) + 1);
      if (j >= 0 && t.height[j] >= CONFIG.SEA_LEVEL && t.biome[j] !== BIOME.enchanted_forest) t.corruption[j] = Math.min(255, t.corruption[j] + 20);
    }
  }
  if (t.biome[i] === BIOME.enchanted_forest) {
    t.corruption[i] = 0;
    const j = neighbor(w, i, Math.floor(rnd(9) * 8) + 1);
    if (j >= 0 && t.corruption[j]) { t.corruption[j] = Math.max(0, t.corruption[j] - CONFIG.ENCHANT_CLEANSE); deriveTile(w, j); touch(w, j); }
  }
  // ---- Age of Wonder: rare biomes creep outward ----
  if (age.magic > 1 && t.special[i] >= SPECIAL.MUSHROOM && t.special[i] <= SPECIAL.ENCHANTED && rnd(10) < CONFIG.RARE_BIOME_CREEP * (age.magic - 1)) {
    const j = neighbor(w, i, Math.floor(rnd(11) * 8) + 1);
    if (j >= 0 && t.height[j] >= CONFIG.SEA_LEVEL && !t.special[j]) { t.special[j] = t.special[i]; deriveTile(w, j); touch(w, j); }
  }
  if (t.biome[i] !== biomeBefore) markChunk(w, i);
}

function setPaint(w, i, value) {
  w.tiles.paint[i] = value;
  deriveTile(w, i);
  markChunk(w, i);
}

function neighbor(w, i, d) {
  const x = i % w.size + DIRS[d][0], y = ((i / w.size) | 0) + DIRS[d][1];
  return x < 0 || y < 0 || x >= w.size || y >= w.size ? -1 : y * w.size + x;
}

// Share of the 8 neighbours (plus a little wind-blown chance) that carry seed-bearing trees.
function seedTrees(w, i, day) {
  const t = w.tiles;
  let n = 0;
  for (let d = 1; d <= 8; d++) { const j = neighbor(w, i, d); if (j >= 0 && t.treeAge[j] >= CONFIG.TREE_SEED_AGE) n++; }
  return n / 8 + CONFIG.TREE_WIND_SEED * (hash01(i, day, 12) < 0.5 ? 1 : 0);
}
