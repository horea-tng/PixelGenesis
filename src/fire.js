// Fire and lava (section 2). Fire spreads by flammability, dryness and wind, burns trees to ash
// (ash makes the soil fertile) and jumps to the houses beside it (town.js burns them down); rain or
// water puts it out. Napalm, embers and lava bombs carry fuel of their own and burn on bare ground too.
// Lava flows downhill in one or two streams, sets fire to what it touches, buries houses, meets water as
// steam and new stone, and cools into volcanic rock with some obsidian. Both run only on their active tiles.
import { CONFIG } from './config.js';
import { BIOMES, MINERAL } from './data.js';
import { WATER, SPECIAL, DECAL, DIRS, deriveTile, touch, markChunk } from './world.js';
import { ageOf } from './climate.js';
import { building, setAlight, burnTowns, damage } from './town.js';

const SEA = CONFIG.SEA_LEVEL;
const idx = (x, y, size) => (x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x);

// Can tile i burn right now?
export function canBurn(w, i) {
  const t = w.tiles;
  return t.height[i] >= SEA && t.waterType[i] === WATER.NONE && t.vegDensity[i] > CONFIG.FIRE_MIN_FUEL
    && t.snow[i] === 0 && t.flood[i] === 0 && BIOMES[t.biome[i]].flammability > 0;
}

// Set tile i on fire. fuel: burning stuff that brings its own (up to 155): it burns on any dry ground, melts
// the snow and goes on for fuel / FIRE_FUEL_BURN steps whatever grows there. A house on the tile catches fire.
export function ignite(w, i, fuel = 0) {
  const t = w.tiles, v = t.building[i];
  if (v !== -1) return caught(w, v);
  if (fuel && t.height[i] >= SEA && t.waterType[i] === WATER.NONE && !t.lava[i]) t.snow[i] = t.flood[i] = 0;
  else if (fuel || !canBurn(w, i)) return false;
  if (t.fire[i]) { t.fire[i] = Math.max(t.fire[i], CONFIG.FIRE_START + fuel); return false; }
  if (w.state.fires.length >= CONFIG.FIRE_MAX) return false;
  t.fire[i] = CONFIG.FIRE_START + fuel;
  w.state.fires.push(i);
  touch(w, i);
  return true;
}
// Fire reaches what stands on a tile (v: tiles.building): a house burns, a crop is lost.
function caught(w, v) {
  const b = building(w, v > 0 ? v : -1 - v);
  if (!b) return false;
  if (b.type === 'field') { b.sown = false; b.grow = 0; return false; }
  return setAlight(w, b);
}

export function fireSystem() {
  let bus = null;
  return {
    name: 'fire',
    every: CONFIG.FIRE_EVERY_TICKS,
    init(w, b) { bus = b; w.state.fires ||= []; },
    tick(w) {
      const t = w.tiles, size = w.size, c = w.state.climate, age = ageOf(w), r = w.rng;
      const wx = Math.cos(c.windDir), wy = Math.sin(c.windDir);
      const list = w.state.fires;
      w.state.fires = [];
      for (const i of list) {
        if (!t.fire[i]) continue; // put out by rain or water
        // burn: fuel goes, trees go, ash stays
        const own = t.fire[i] > CONFIG.FIRE_START; // napalm and embers burn their own fuel first
        if (own) t.fire[i] = Math.max(CONFIG.FIRE_START, t.fire[i] - CONFIG.FIRE_FUEL_BURN);
        t.vegDensity[i] = Math.max(0, t.vegDensity[i] - CONFIG.FIRE_BURN);
        if (t.vegDensity[i] < CONFIG.FIRE_TREE_LOSS_VEG && t.treeAge[i]) { if (t.treeAge[i] > 2) t.decals[i] |= DECAL.STUMP; t.treeAge[i] = 0; } // its black trunk stands a while
        if (!own && t.vegDensity[i] <= CONFIG.FIRE_MIN_FUEL) {
          t.fire[i] = 0;
          t.vegDensity[i] = 0;
          t.treeAge[i] = 0;
          t.decals[i] |= DECAL.ASH;
          t.fertility[i] = Math.min(100, t.fertility[i] + CONFIG.ASH_FERTILITY);
          touch(w, i);
          continue;
        }
        // spread to neighbours, faster downwind and in dry, dense vegetation
        const x = i % size, y = (i / size) | 0;
        for (let d = 1; d <= 8; d++) {
          const j = idx(x + DIRS[d][0], y + DIRS[d][1], size);
          if (j < 0 || t.fire[j]) continue;
          if (t.building[j] !== -1) { if (r.float() < CONFIG.FIRE_HOUSE) caught(w, t.building[j]); continue; }
          if (!canBurn(w, j)) continue;
          const len = d % 2 ? 1 : Math.SQRT2;
          const downwind = (DIRS[d][0] * wx + DIRS[d][1] * wy) / len;
          const wind = Math.max(0.1, 1 + CONFIG.FIRE_WIND * c.windSpeed * downwind);
          const dry = (1 - t.soilWater[j] / 100) ** 1.5;
          const p = CONFIG.FIRE_SPREAD * (BIOMES[t.biome[j]].flammability / 3) * Math.min(1, t.vegDensity[j] / CONFIG.FIRE_FULL_VEG) * dry * wind * age.fire;
          if (r.float() < p) ignite(w, j);
        }
        w.state.fires.push(i);
      }
      burnTowns(w, age.fire, bus);
    },
    serialize() { return null; },
    deserialize() {},
  };
}

// Pour lava on tile i: from a volcano, a cloud or the player's hand.
export function addLava(w, i, amount) {
  const t = w.tiles;
  if (t.height[i] < SEA || t.waterType[i] === WATER.FRESH) return quench(w, i, amount);
  if (t.lava[i] === 0) {
    if (w.state.lava.length >= CONFIG.LAVA_MAX) return;
    w.state.lava.push(i);
  }
  t.lava[i] = Math.min(255, t.lava[i] + amount);
  if (t.building[i] === -1) t.fire[i] = 0;
  t.snow[i] = t.flood[i] = 0;
  t.vegDensity[i] = 0;
  t.treeAge[i] = 0;
  touch(w, i);
}
// Lava meets water: steam, and the lava turns to stone that builds new land.
function quench(w, i, amount) {
  const t = w.tiles;
  if (amount < CONFIG.LAVA_STONE_AMOUNT) return;
  t.height[i] = Math.min(255, t.height[i] + 1);
  if (t.waterType[i] === WATER.FRESH) { t.waterDepth[i] = Math.max(0, t.waterDepth[i] - 1); if (!t.waterDepth[i]) { t.waterType[i] = WATER.NONE; t.waterFlow[i] = 0; } }
  if (t.height[i] >= SEA && t.waterType[i] !== WATER.FRESH) { t.special[i] = SPECIAL.VOLCANIC; deriveTile(w, i); }
  markChunk(w, i);
}

export function lavaSystem() {
  let bus = null;
  return {
    name: 'lava',
    every: CONFIG.LAVA_EVERY_TICKS,
    init(w, b) { bus = b; w.state.lava ||= []; delete w.state.lavaSources; }, // a save from before volcanoes had a life of their own
    tick(w) {
      const t = w.tiles, size = w.size, K = CONFIG.LAVA_UNITS_PER_HEIGHT, r = w.rng;
      const list = w.state.lava;
      w.state.lava = [];
      const next = w.state.lava;
      for (const i of list) {
        let a = t.lava[i];
        if (!a) continue;
        const x = i % size, y = (i / size) | 0;
        // flow to the lowest neighbouring surface, and a smaller stream to the next lowest
        for (let part = 0, taken = -1; part < 2 && a > CONFIG.LAVA_MIN_FLOW; part++) {
          let best = -1, bestLevel = t.height[i] * K + a;
          for (let d = 1; d <= 8; d++) {
            const j = idx(x + DIRS[d][0], y + DIRS[d][1], size);
            if (j < 0 || j === taken) continue;
            const level = t.height[j] * K + t.lava[j];
            if (level < bestLevel) { bestLevel = level; best = j; }
          }
          const move = best < 0 ? 0 : Math.min(a - CONFIG.LAVA_MIN_FLOW, Math.floor((t.height[i] * K + a - bestLevel) / (part ? 6 : 3)));
          if (move <= 0) break;
          a -= move; taken = best;
          addLava(w, best, move);
        }
        // what stands in it burns and sinks; the heat dries the ground around and sets it on fire
        if (t.building[i] !== -1) { const b = building(w, t.building[i] > 0 ? t.building[i] : -1 - t.building[i]); if (b) { setAlight(w, b); damage(w, b, CONFIG.LAVA_HOUSE, 'lava', bus); } }
        for (let d = 1; d <= 8; d += 2) {
          const j = idx(x + DIRS[d][0], y + DIRS[d][1], size);
          if (j < 0 || t.lava[j]) continue;
          if (t.height[j] >= SEA) t.soilWater[j] = Math.max(0, t.soilWater[j] - CONFIG.LAVA_DRIES);
          ignite(w, j, r.float() < CONFIG.LAVA_SPARKS ? CONFIG.LAVA_SPARK_FUEL : 0);
        }
        // cool; solid lava is volcanic rock, sometimes obsidian
        a -= CONFIG.LAVA_COOL;
        if (a <= 0) {
          t.lava[i] = 0;
          t.height[i] = Math.min(255, t.height[i] + 1);
          if (t.special[i] !== SPECIAL.VOLCANIC) t.paint[i] = 0; // rock lies over whatever was painted there
          t.special[i] = SPECIAL.VOLCANIC;
          if (!t.resource[i] && ((i * 2654435761) >>> 0) % 100 < CONFIG.OBSIDIAN_CHANCE) { t.resource[i] = MINERAL.obsidian; t.resourceAmount[i] = CONFIG.ORE_AMOUNT_MIN; }
          deriveTile(w, i);
          touch(w, i);
          markChunk(w, i);
          continue;
        }
        t.lava[i] = a;
        next.push(i);
      }
      const seen = new Set();
      w.state.lava = next.filter((i) => t.lava[i] > 0 && !seen.has(i) && seen.add(i));
    },
    serialize() { return null; },
    deserialize() {},
  };
}
