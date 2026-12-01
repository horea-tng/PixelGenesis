// World ages, natural disasters and world events (sections 2 and 3). Rolled once a game month:
// ages rotate on their own (weighted) or the player forces one; disasters happen at their rough
// frequency per century, scaled by map area and the age, only with the natural disasters law on;
// world events are small random seeds that the other systems react to. Nothing is scripted
// beyond the seed: a flood is storms over a river, a wildfire is lightning on dry land.
import { CONFIG } from './config.js';
import { AGES, DISASTERS, WORLD_EVENTS, BIOME, MINERAL } from './data.js';
import { TICKS_PER_DAY, WATER, SPECIAL, DIRS, dateOf, deriveTile, computeGroundwater, touch, markChunk } from './world.js';
import { seamStrength } from './worldgen.js';
import { ignite, startLava } from './fire.js';
import { addFlood } from './water.js';
import { spawnCloud } from './weather.js';

const SEA = CONFIG.SEA_LEVEL;
const TICKS_PER_MONTH = TICKS_PER_DAY * CONFIG.DAYS_PER_MONTH;
const TICKS_PER_YEAR = TICKS_PER_MONTH * CONFIG.MONTHS_PER_YEAR;
const DRY = new Set(['savanna', 'steppe', 'grassland', 'desert', 'badlands', 'heath'].map((id) => BIOME[id]));
const HOT_DRY = new Set(['savanna', 'desert', 'steppe'].map((id) => BIOME[id]));

export function eventsSystem() {
  let bus = null;
  return {
    name: 'events',
    every: TICKS_PER_MONTH,
    init(w, b) { bus = b; if (!w.state.age) startAge(w, 'hope', null); },
    tick(w) {
      const age = w.state.age, year = dateOf(w.tick).year;
      if (year - age.start >= age.years) startAge(w, pickNextAge(w), bus);
      const has = survey(w);
      for (const id of rollDisasters(w, w.rng, has)) disaster(w, id, bus, has);
      for (const e of WORLD_EVENTS) {
        if (e.needs && !has[e.needs]) continue;
        if (w.rng.chance(e.monthly)) worldEvent(w, e.id, bus);
      }
    },
    serialize() { return null; }, // age, history and timers live in world.state
    deserialize() {},
  };
}

// Which disasters strike this month: each has perCentury / 1200 chance, scaled by map area and
// the age, if the world has what it needs and the natural disasters law is on.
export function rollDisasters(w, rng, has) {
  if (!w.state.laws.naturalDisasters) return [];
  const area = (w.size / 512) ** 2, mult = AGES.find((a) => a.id === w.state.age.id).disasters, out = [];
  for (const d of DISASTERS) {
    if (!has[d.needs]) continue;
    if (rng.chance((d.perCentury / (100 * CONFIG.MONTHS_PER_YEAR)) * area * (mult[d.id] ?? 1))) out.push(d.id);
  }
  return out;
}

// ---------- world ages ----------
function pickNextAge(w) {
  const options = AGES.filter((a) => a.id !== w.state.age.id);
  let roll = w.rng.float() * options.reduce((s, a) => s + a.weight, 0);
  for (const a of options) if ((roll -= a.weight) < 0) return a.id;
  return options[0].id;
}

// Start an age now (also the "force age" power). The ending age gets its chronicle name.
export function startAge(w, id, bus) {
  const year = dateOf(w.tick).year, st = w.state;
  if (st.age) {
    st.ageHistory.push({ id: st.age.id, name: st.age.name, start: st.age.start, end: year });
    if (bus) bus.emit('ageEnded', { ...st.age, end: year });
  }
  st.age = { id, start: year, years: w.rng.int(CONFIG.AGE_MIN_YEARS, CONFIG.AGE_MAX_YEARS), name: w.rng.int(0, CONFIG.AGE_NAME_VARIANTS - 1) };
  if (bus) bus.emit('ageStarted', st.age);
}

// ---------- what the world has (decides which disasters and events can happen) ----------
function survey(w) {
  const t = w.tiles;
  const has = { land: false, dryLand: false, hotDryLand: false, rivers: false, coast: false, volcano: w.volcanoes.length > 0,
    // later phases answer these: animals (3), people (4), towns and ruins (6)
    animals: false, people: false, towns: false, ruins: false };
  for (let i = 0; i < w.n; i += 7) { // a sample is enough
    if (t.height[i] < SEA) { has.coast = true; continue; }
    has.land = true;
    if (DRY.has(t.biome[i])) has.dryLand = true;
    if (HOT_DRY.has(t.biome[i]) && t.temperature[i] > 18) has.hotDryLand = true;
    if (t.waterType[i] === WATER.FRESH && t.waterFlow[i]) has.rivers = true;
  }
  return has;
}

// Sample random tiles and return the best by score (or -1). Deterministic through world.rng.
function findTile(w, tries, score) {
  let best = -1, bestScore = -Infinity;
  for (let k = 0; k < tries; k++) {
    const i = w.rng.int(0, w.n - 1), s = score(i);
    if (s > bestScore) { bestScore = s; best = i; }
  }
  return bestScore > -Infinity ? best : -1;
}

const xy = (w, i) => [i % w.size, (i / w.size) | 0];
const timer = (w, name, ticks) => { w.state.timers[name] = w.tick + Math.round(ticks); };

// ---------- disasters ----------
export function disaster(w, id, bus, has = survey(w)) {
  const t = w.tiles, r = w.rng;
  let at = null;
  switch (id) {
    case 'wildfire': { // lightning on the driest vegetation in a dry biome
      const i = findTile(w, 300, (j) => (DRY.has(t.biome[j]) && t.vegDensity[j] > 25 && !t.snow[j] ? 100 - t.soilWater[j] : -Infinity));
      if (i < 0) return;
      t.soilWater[i] = Math.min(t.soilWater[i], 10);
      ignite(w, i);
      at = xy(w, i);
      if (bus) bus.emit('lightning', { x: at[0], y: at[1], fire: true });
      break;
    }
    case 'flood': { // days of storms over a big river, which overflows
      const i = findTile(w, 400, (j) => (t.waterType[j] === WATER.FRESH && t.waterFlow[j] ? t.waterDepth[j] : -Infinity));
      if (i < 0) return;
      at = xy(w, i);
      for (let k = 0; k < CONFIG.FLOOD_STORMS; k++) spawnCloud(w, 'storm', at[0] + r.range(-15, 15), at[1] + r.range(-15, 15), bus);
      floodAround(w, i, CONFIG.FLOOD_DISASTER_RADIUS, CONFIG.FLOOD_DISASTER_WATER);
      break;
    }
    case 'drought': timer(w, 'drought', r.range(1, 3) * TICKS_PER_YEAR); break;
    case 'harsh_winter': timer(w, 'harsh_winter', 4 * TICKS_PER_MONTH); break;
    case 'heat_wave': timer(w, 'heat_wave', 2 * TICKS_PER_MONTH); break;
    case 'earthquake': {
      const i = findTile(w, 400, (j) => seamStrength(w, ...xy(w, j)));
      if (i < 0) return;
      at = xy(w, i);
      earthquake(w, at[0], at[1]);
      if (t.height[i] < SEA && r.chance(CONFIG.QUAKE_TSUNAMI_CHANCE)) {
        const hit = tsunami(w, i);
        if (hit && bus) bus.emit('disaster', { id: 'tsunami', at: hit });
      }
      break;
    }
    case 'eruption': {
      if (!w.volcanoes.length) return;
      const v = w.volcanoes[r.int(0, w.volcanoes.length - 1)];
      at = [v.x, v.y];
      eruption(w, v.x, v.y);
      break;
    }
    case 'tsunami': {
      const i = findTile(w, 300, (j) => (t.height[j] < SEA && t.height[j] > SEA - 20 ? 1 : -Infinity));
      if (i < 0) return;
      at = tsunami(w, i);
      if (!at) return;
      break;
    }
    case 'locusts': {
      const i = findTile(w, 300, (j) => (HOT_DRY.has(t.biome[j]) && t.temperature[j] > 18 ? t.vegDensity[j] : -Infinity));
      if (i < 0) return;
      at = xy(w, i);
      spawnCloud(w, 'locusts', at[0], at[1], bus);
      break;
    }
    case 'plague': return; // needs towns (phase 6); survey() never reports towns yet
    case 'meteor_shower': {
      const n = r.int(3, 6);
      for (let k = 0; k < n; k++) {
        const i = findTile(w, 20, (j) => (t.height[j] >= SEA ? 1 : -Infinity));
        if (i < 0) continue;
        at = xy(w, i);
        impact(w, at[0], at[1], r.int(2, 4));
      }
      break;
    }
    default: return;
  }
  if (bus) bus.emit('disaster', { id, at });
}

function floodAround(w, i, R, amount) {
  const [x, y] = xy(w, i), t = w.tiles;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= w.size || yy >= w.size || dx * dx + dy * dy > R * R) continue;
    const j = yy * w.size + xx;
    if (t.waterType[j] === WATER.FRESH && t.waterFlow[j]) addFlood(w, j, amount);
  }
}

// Landslides along the seam: steep tiles slump toward their lowest neighbour.
function earthquake(w, x, y) {
  const t = w.tiles, size = w.size, R = CONFIG.QUAKE_RADIUS;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 1 || yy < 1 || xx >= size - 1 || yy >= size - 1 || dx * dx + dy * dy > R * R) continue;
    const i = yy * size + xx;
    let low = i;
    for (let d = 1; d <= 8; d++) { const j = (yy + DIRS[d][1]) * size + xx + DIRS[d][0]; if (t.height[j] < t.height[low]) low = j; }
    const drop = t.height[i] - t.height[low];
    if (drop > CONFIG.QUAKE_SLIDE_DROP && w.rng.chance(0.5)) {
      const move = Math.min(3, drop >> 2);
      t.height[i] -= move; t.height[low] += move;
      t.vegDensity[i] = Math.max(0, t.vegDensity[i] - 30); t.treeAge[i] = 0;
    }
  }
  rederiveBox(w, x - R - 1, y - R - 1, x + R + 1, y + R + 1);
}

// The sea rises onto the nearest coast: flood water on coastal land, less inland.
function tsunami(w, seaTile) {
  const t = w.tiles, size = w.size, [x, y] = xy(w, seaTile), R = CONFIG.TSUNAMI_RADIUS;
  let hit = null;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= size || yy >= size || dx * dx + dy * dy > R * R) continue;
    const i = yy * size + xx;
    if (t.height[i] < SEA || t.height[i] > SEA + CONFIG.TSUNAMI_MAX_RISE) continue;
    const reach = CONFIG.TSUNAMI_MAX_RISE - (t.height[i] - SEA);
    addFlood(w, i, reach * CONFIG.TSUNAMI_WATER);
    hit ||= [xx, yy];
  }
  return hit;
}

// Lava pours from the crater for days; ash falls around (ash wasteland, fertile in time).
export function eruption(w, x, y) {
  const t = w.tiles, size = w.size, R = CONFIG.ASH_RADIUS;
  startLava(w, y * size + x, w.rng.range(1, 3));
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= size || yy >= size || dx * dx + dy * dy > R * R) continue;
    const i = yy * size + xx;
    if (t.height[i] < SEA) continue;
    t.decals[i] |= 2;
    t.vegDensity[i] = Math.round(t.vegDensity[i] * 0.3);
    t.treeAge[i] = 0;
    if (t.special[i] === SPECIAL.NONE && dx * dx + dy * dy < (R * R) / 2) t.special[i] = SPECIAL.ASH;
    deriveTile(w, i);
    touch(w, i); markChunk(w, i);
  }
}

// A meteor: a crater, fire around it, sometimes metal in the middle.
export function impact(w, x, y, R) {
  const t = w.tiles, size = w.size;
  for (let dy = -R - 1; dy <= R + 1; dy++) for (let dx = -R - 1; dx <= R + 1; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
    const i = yy * size + xx, d = Math.hypot(dx, dy);
    if (d <= R) { t.height[i] = Math.max(0, t.height[i] - Math.round((1 - d / (R + 1)) * CONFIG.CRATER_DEPTH)); t.vegDensity[i] = 0; t.treeAge[i] = 0; t.decals[i] |= 2; }
    else if (d <= R + 1) { t.height[i] = Math.min(255, t.height[i] + 2); ignite(w, i); }
  }
  const c = y * size + x;
  if (w.rng.chance(CONFIG.METEOR_METAL_CHANCE) && t.height[c] >= SEA) { t.resource[c] = w.rng.chance(0.2) ? MINERAL.mythril : MINERAL.iron; t.resourceAmount[c] = CONFIG.ORE_AMOUNT_MAX; }
  rederiveBox(w, x - R - 2, y - R - 2, x + R + 2, y + R + 2);
  w.state.timers.meteor = w.tick + CONFIG.TICKS_PER_SECOND; // renderer draws the streak
  w.state.lastMeteor = [x, y];
}

function rederiveBox(w, x0, y0, x1, y1) {
  const s = w.size;
  computeGroundwater(w, x0, y0, x1, y1);
  for (let y = Math.max(0, y0); y <= Math.min(s - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(s - 1, x1); x++) {
    const i = y * s + x;
    deriveTile(w, i);
    touch(w, i); markChunk(w, i);
  }
}

// ---------- world events ----------
export function worldEvent(w, id, bus) {
  const t = w.tiles;
  let at = null;
  switch (id) {
    case 'comet': timer(w, 'comet', 2 * TICKS_PER_DAY); break;
    case 'bountiful_year': delete w.state.timers.poor_harvest; timer(w, 'bountiful_year', TICKS_PER_YEAR); break;
    case 'poor_harvest': delete w.state.timers.bountiful_year; timer(w, 'poor_harvest', TICKS_PER_YEAR); break;
    case 'solar_eclipse': timer(w, 'solar_eclipse', 2 * TICKS_PER_DAY / CONFIG.HOURS_PER_DAY); break;
    case 'rich_ore_vein': {
      const i = findTile(w, 300, (j) => (t.height[j] > SEA + 40 && !t.waterType[j] ? t.height[j] : -Infinity));
      if (i < 0) return;
      at = xy(w, i);
      const metal = w.rng.pick([MINERAL.gold, MINERAL.silver, MINERAL.iron, MINERAL.copper, MINERAL.gems]);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = at[0] + dx, yy = at[1] + dy;
        if (xx < 0 || yy < 0 || xx >= w.size || yy >= w.size || dx * dx + dy * dy > 5) continue;
        const j = yy * w.size + xx;
        if (t.height[j] < SEA) continue;
        t.resource[j] = metal; t.resourceAmount[j] = Math.min(65535, CONFIG.ORE_AMOUNT_MAX * 2);
        markChunk(w, j);
      }
      break;
    }
    default: return; // events that need people, towns, ruins or animals arrive with those phases
  }
  if (bus) bus.emit('worldEvent', { id, at });
}

