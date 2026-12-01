// Floods (section 2): a cheap cellular water simulation that runs only where there is standing
// water. Heavy rain on saturated or bare ground, spring melt and tsunamis add flood water; it runs
// downhill, rivers carry it downstream and spill over their banks when it exceeds their capacity,
// the sea and lakes take it in, the soil soaks it up, it evaporates, and it leaves fertile silt.
// Flood amounts are tenths of a height unit (CONFIG.FLOOD_UNITS_PER_HEIGHT).
import { CONFIG } from './config.js';
import { WATER, DIRS, touch } from './world.js';

const SEA = CONFIG.SEA_LEVEL, K = CONFIG.FLOOD_UNITS_PER_HEIGHT;

// Add flood water to tile i and make it active. Used by rain, melt, disasters and powers.
export function addFlood(w, i, amount) {
  const t = w.tiles;
  if (amount <= 0 || t.height[i] < SEA) return;
  if (t.flood[i] === 0) {
    if (w.state.floods.length >= CONFIG.FLOOD_MAX) return;
    w.state.floods.push(i);
  }
  t.flood[i] = Math.min(255, t.flood[i] + Math.round(amount));
  t.fire[i] = 0; // water puts fire out
  touch(w, i);
}

export function floodSystem() {
  return {
    name: 'floods',
    every: CONFIG.FLOOD_EVERY_TICKS,
    init(w) { w.state.floods ||= []; },
    tick(w) {
      const t = w.tiles, size = w.size, list = w.state.floods;
      w.state.floods = [];
      const keep = w.state.floods;
      const activate = (j) => { if (t.flood[j] === 0 && keep.length < CONFIG.FLOOD_MAX) keep.push(j); };
      for (const i of list) {
        let f = t.flood[i];
        if (f === 0) continue;
        const before = f;
        // the soil soaks it up, the sun takes some
        const soak = Math.min(f, 100 - t.soilWater[i], CONFIG.FLOOD_SOAK);
        t.soilWater[i] += soak; f -= soak;
        f -= Math.min(f, t.temperature[i] > 20 ? CONFIG.FLOOD_EVAPORATION * 2 : CONFIG.FLOOD_EVAPORATION);
        const x = i % size, y = (i / size) | 0;
        if (t.waterType[i] === WATER.FRESH && t.waterFlow[i]) {
          // river: carry most of it downstream, spill what is over capacity onto the banks
          const d = t.waterFlow[i], rx = x + DIRS[d][0], ry = y + DIRS[d][1];
          const cap = t.waterDepth[i] * CONFIG.RIVER_CAPACITY;
          if (f > cap) {
            const spill = f - cap;
            let banks = 0;
            for (let k = 1; k <= 8; k += 2) { const j = idx(x + DIRS[k][0], y + DIRS[k][1], size); if (j >= 0 && t.height[j] >= SEA && t.waterType[j] === WATER.NONE) banks++; }
            if (banks) for (let k = 1; k <= 8; k += 2) {
              const j = idx(x + DIRS[k][0], y + DIRS[k][1], size);
              if (j >= 0 && t.height[j] >= SEA && t.waterType[j] === WATER.NONE) { activate(j); t.flood[j] = Math.min(255, t.flood[j] + Math.floor(spill / banks)); touch(w, j); }
            }
            f = cap;
          }
          const j = idx(rx, ry, size);
          const move = Math.floor(f * CONFIG.RIVER_CARRY);
          if (j >= 0) {
            if (t.height[j] >= SEA && !(t.waterType[j] === WATER.FRESH && !t.waterFlow[j])) { activate(j); t.flood[j] = Math.min(255, t.flood[j] + move); touch(w, j); }
            f -= move; // into the sea or a lake: gone
          }
        } else if (t.waterType[i] === WATER.FRESH) {
          f -= Math.min(f, CONFIG.LAKE_ABSORB); // lakes take flood water in
        } else {
          // land: flow toward the lowest neighbouring water surface
          let best = -1, bestLevel = t.height[i] * K + f;
          for (let d = 1; d <= 8; d++) {
            const j = idx(x + DIRS[d][0], y + DIRS[d][1], size);
            if (j < 0) continue;
            const level = t.height[j] < SEA ? -1 : t.height[j] * K + t.flood[j];
            if (level < bestLevel) { bestLevel = level; best = j; }
          }
          if (best >= 0) {
            const move = Math.min(f, Math.ceil((t.height[i] * K + f - bestLevel) / 2));
            f -= move;
            if (t.height[best] >= SEA) { activate(best); t.flood[best] = Math.min(255, t.flood[best] + move); touch(w, best); }
          }
        }
        f = Math.max(0, f);
        t.flood[i] = f;
        if (f === 0 && before > CONFIG.SILT_MIN_FLOOD && t.waterType[i] === WATER.NONE) t.fertility[i] = Math.min(100, t.fertility[i] + CONFIG.FLOOD_SILT);
        if (f > 0 && keep.length < CONFIG.FLOOD_MAX && keep[keep.length - 1] !== i) keep.push(i);
        touch(w, i);
      }
      // a tile can be queued twice (flowed into, then itself); keep the first of each
      const seen = new Set();
      w.state.floods = keep.filter((i) => t.flood[i] > 0 && !seen.has(i) && seen.add(i));
    },
    serialize() { return null; }, // the active list lives in world.state.floods
    deserialize() {},
  };
}

const idx = (x, y, size) => (x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x);
