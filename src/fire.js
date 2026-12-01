// Fire and lava (section 2). Fire spreads by flammability, dryness and wind, burns trees to ash
// (ash makes the soil fertile), and rain or water puts it out; lightning starts wildfires.
// Lava flows downhill, sets fire to what it touches, meets water as steam and new stone, and cools
// into volcanic rock with some obsidian. Both run only on their active tiles.
import { CONFIG } from './config.js';
import { BIOMES, MINERAL } from './data.js';
import { WATER, SPECIAL, DIRS, deriveTile, touch, markChunk } from './world.js';
import { ageOf } from './climate.js';

const SEA = CONFIG.SEA_LEVEL;
const DECAL_ASH = 2;
const idx = (x, y, size) => (x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x);

// Can tile i burn right now?
export function canBurn(w, i) {
  const t = w.tiles;
  return t.height[i] >= SEA && t.waterType[i] === WATER.NONE && t.vegDensity[i] > CONFIG.FIRE_MIN_FUEL
    && t.snow[i] === 0 && t.flood[i] === 0 && BIOMES[t.biome[i]].flammability > 0;
}

export function ignite(w, i) {
  const t = w.tiles;
  if (t.fire[i] || !canBurn(w, i) || w.state.fires.length >= CONFIG.FIRE_MAX) return false;
  t.fire[i] = CONFIG.FIRE_START;
  w.state.fires.push(i);
  touch(w, i);
  return true;
}

export function fireSystem() {
  return {
    name: 'fire',
    every: CONFIG.FIRE_EVERY_TICKS,
    init(w) { w.state.fires ||= []; },
    tick(w) {
      const t = w.tiles, size = w.size, c = w.state.climate, age = ageOf(w), r = w.rng;
      const wx = Math.cos(c.windDir), wy = Math.sin(c.windDir);
      const list = w.state.fires;
      w.state.fires = [];
      for (const i of list) {
        if (!t.fire[i]) continue; // put out by rain or water
        // burn: fuel goes, trees go, ash stays
        t.vegDensity[i] = Math.max(0, t.vegDensity[i] - CONFIG.FIRE_BURN);
        if (t.vegDensity[i] < CONFIG.FIRE_TREE_LOSS_VEG) t.treeAge[i] = 0;
        if (t.vegDensity[i] <= CONFIG.FIRE_MIN_FUEL) {
          t.fire[i] = 0;
          t.vegDensity[i] = 0;
          t.treeAge[i] = 0;
          t.decals[i] |= DECAL_ASH;
          t.fertility[i] = Math.min(100, t.fertility[i] + CONFIG.ASH_FERTILITY);
          touch(w, i);
          continue;
        }
        // spread to neighbours, faster downwind and in dry, dense vegetation
        const x = i % size, y = (i / size) | 0;
        for (let d = 1; d <= 8; d++) {
          const j = idx(x + DIRS[d][0], y + DIRS[d][1], size);
          if (j < 0 || t.fire[j] || !canBurn(w, j)) continue;
          const len = d % 2 ? 1 : Math.SQRT2;
          const downwind = (DIRS[d][0] * wx + DIRS[d][1] * wy) / len;
          const wind = Math.max(0.1, 1 + CONFIG.FIRE_WIND * c.windSpeed * downwind);
          const dry = (1 - t.soilWater[j] / 100) ** 1.5;
          const p = CONFIG.FIRE_SPREAD * (BIOMES[t.biome[j]].flammability / 3) * (t.vegDensity[j] / 100) * dry * wind * age.fire;
          if (r.float() < p) ignite(w, j);
        }
        w.state.fires.push(i);
      }
    },
    serialize() { return null; },
    deserialize() {},
  };
}

// Start an eruption at a volcano: lava pours from the crater for `days` game days.
export function startLava(w, i, days) {
  w.state.lavaSources.push({ i, ticks: Math.round(days * CONFIG.TICKS_PER_SECOND * CONFIG.SECONDS_PER_DAY) });
}

function addLava(w, i, amount) {
  const t = w.tiles;
  if (t.lava[i] === 0) {
    if (w.state.lava.length >= CONFIG.LAVA_MAX) return;
    w.state.lava.push(i);
  }
  t.lava[i] = Math.min(255, t.lava[i] + amount);
  t.fire[i] = 0;
  t.vegDensity[i] = 0;
  t.treeAge[i] = 0;
  touch(w, i);
}

export function lavaSystem() {
  return {
    name: 'lava',
    every: CONFIG.LAVA_EVERY_TICKS,
    init(w) { w.state.lava ||= []; w.state.lavaSources ||= []; },
    tick(w, dt) {
      const t = w.tiles, size = w.size, K = CONFIG.LAVA_UNITS_PER_HEIGHT;
      for (const s of w.state.lavaSources) { addLava(w, s.i, CONFIG.LAVA_SOURCE_RATE); s.ticks -= dt * CONFIG.TICKS_PER_SECOND; }
      w.state.lavaSources = w.state.lavaSources.filter((s) => s.ticks > 0);
      const list = w.state.lava;
      w.state.lava = [];
      const next = w.state.lava;
      for (const i of list) {
        let a = t.lava[i];
        if (!a) continue;
        const x = i % size, y = (i / size) | 0;
        // flow to the lowest neighbouring surface
        if (a > CONFIG.LAVA_MIN_FLOW) {
          let best = -1, bestLevel = t.height[i] * K + a;
          for (let d = 1; d <= 8; d++) {
            const j = idx(x + DIRS[d][0], y + DIRS[d][1], size);
            if (j < 0) continue;
            const level = t.height[j] * K + t.lava[j];
            if (level < bestLevel) { bestLevel = level; best = j; }
          }
          if (best >= 0) {
            const move = Math.min(a - CONFIG.LAVA_MIN_FLOW, Math.floor((t.height[i] * K + a - bestLevel) / 3));
            if (move > 0) {
              a -= move;
              if (t.height[best] < SEA || t.waterType[best] === WATER.FRESH) {
                // lava meets water: steam, and the lava turns to stone that builds new land
                if (move >= CONFIG.LAVA_STONE_AMOUNT) {
                  t.height[best] = Math.min(255, t.height[best] + 1);
                  if (t.height[best] >= SEA && t.waterType[best] === WATER.SALT) deriveTile(w, best);
                  markChunk(w, best);
                }
                w.state.steam = (w.state.steam || 0) + 1;
              } else addLava(w, best, move);
            }
          }
        }
        // set neighbouring vegetation on fire
        for (let d = 1; d <= 8; d += 2) {
          const j = idx(x + DIRS[d][0], y + DIRS[d][1], size);
          if (j >= 0 && !t.lava[j]) ignite(w, j);
        }
        // cool; solid lava is volcanic rock, sometimes obsidian
        a -= CONFIG.LAVA_COOL;
        if (a <= 0) {
          t.lava[i] = 0;
          t.height[i] = Math.min(255, t.height[i] + 1);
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
