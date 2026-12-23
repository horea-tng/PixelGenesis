// World ages, natural disasters and world events (sections 2 and 3). Rolled once a game month:
// ages rotate on their own (weighted) or the player forces one; disasters strike at the rate of the
// DISASTERS table, scaled by the map and the age, only with the natural disasters law on, often near a
// town; world events are small random seeds that the other systems react to. Nothing is scripted beyond
// the seed: a flood is storms over a river, a wildfire is lightning on dry land. What each disaster does
// is in disasters.js, shared with the player's Nature and Destruction tabs.
import { CONFIG } from './config.js';
import { AGES, DISASTERS, WORLD_EVENTS, BIOME, MINERAL } from './data.js';
import { TICKS_PER_DAY, WATER, around, dateOf, markChunk } from './world.js';
import { seamStrength } from './worldgen.js';
import { addFlood } from './water.js';
import { spawnCloud } from './weather.js';
import { erupt, meteorShower, plague, quake, strikeWorld, tornado, tsunami, wildfire } from './disasters.js';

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
      if (year - age.start >= age.years && !w.state.ageLocked) startAge(w, pickNextAge(w), bus); // the player can hold an age (Ages tab)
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

// Which disasters strike this month: each has perCentury / 1200 chance, scaled by the width of the map (a big
// world has more of them, but not so many that the news is nothing else) and the age, if the world has what it
// needs and the natural disasters law is on.
export function rollDisasters(w, rng, has) {
  if (!w.state.laws.naturalDisasters) return [];
  const area = w.size / 512, mult = AGES.find((a) => a.id === w.state.age.id).disasters, out = [];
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
    towns: w.state.bands.some((b) => b.settled && b.members.length >= CONFIG.PLAGUE_TOWN),
    animals: false, people: false, ruins: false }; // later phases answer these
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
// Where one strikes: now and then close to a town, so there is somebody to see it, else anywhere.
function place(w, tries, score) {
  const towns = w.state.bands.filter((b) => b.settled && b.members.length), near = towns.length && w.rng.chance(CONFIG.DISASTER_NEAR_TOWN) ? w.rng.pick(towns) : null, R = CONFIG.DISASTER_TOWN_REACH;
  if (near) for (let k = 0; k < 40; k++) { // the first good spot around it will do
    const x = near.campX + w.rng.int(-R, R), y = near.campY + w.rng.int(-R, R);
    if (x >= 0 && y >= 0 && x < w.size && y < w.size && score(y * w.size + x) > 0) return y * w.size + x;
  }
  return findTile(w, tries, score);
}
export function disaster(w, id, bus, has = survey(w)) {
  const t = w.tiles, r = w.rng, land = (j) => (t.height[j] >= SEA && !t.waterType[j] ? 1 : -Infinity);
  let where = null;
  switch (id) {
    case 'wildfire': { // lightning on the driest vegetation
      const i = place(w, 300, (j) => (DRY.has(t.biome[j]) && t.vegDensity[j] > 25 && !t.snow[j] ? 100 - t.soilWater[j] : -Infinity));
      if (i >= 0) where = wildfire(w, bus, xy(w, i));
      break;
    }
    case 'flood': { // days of storms over a big river, which overflows
      const i = findTile(w, 400, (j) => (t.waterType[j] === WATER.FRESH && t.waterFlow[j] ? t.waterDepth[j] : -Infinity));
      if (i < 0) return;
      where = xy(w, i);
      for (let k = 0; k < CONFIG.FLOOD_STORMS; k++) spawnCloud(w, 'storm', where[0] + r.range(-15, 15), where[1] + r.range(-15, 15), bus);
      around(w, where[0], where[1], CONFIG.FLOOD_DISASTER_RADIUS, (j) => { if (t.waterType[j] === WATER.FRESH && t.waterFlow[j]) addFlood(w, j, CONFIG.FLOOD_DISASTER_WATER); });
      break;
    }
    case 'drought': case 'harsh_winter': case 'heat_wave': strikeWorld(w, id, bus); if (bus) bus.emit('disaster', { id, at: null }); return;
    case 'earthquake': {
      const i = place(w, 400, (j) => seamStrength(w, ...xy(w, j)));
      if (i < 0) return;
      where = xy(w, i);
      quake(w, where[0], where[1], r.int(...CONFIG.QUAKE_RADIUS), bus);
      if (t.height[i] < SEA && tsunami(w, where[0], where[1], bus) && bus) bus.emit('disaster', { id: 'tsunami', at: where });
      break;
    }
    case 'eruption': {
      if (!w.volcanoes.length) return;
      const v = r.pick(w.volcanoes);
      where = [v.x, v.y];
      erupt(w, v, bus);
      break;
    }
    case 'tsunami': { // from a stretch of open sea near a low coast
      const i = place(w, 300, (j) => (t.height[j] < SEA - 3 && t.height[j] > SEA - 22 ? 1 : -Infinity)), h = i < 0 ? null : tsunami(w, ...xy(w, i), bus);
      if (h) where = h.goal;
      break;
    }
    case 'tornado': { const i = place(w, 60, land); if (i >= 0) { where = xy(w, i); tornado(w, ...where); } break; }
    case 'locusts': {
      const i = findTile(w, 300, (j) => (HOT_DRY.has(t.biome[j]) && t.temperature[j] > 18 ? t.vegDensity[j] : -Infinity));
      if (i < 0) return;
      where = xy(w, i);
      for (let k = 0; k < 3; k++) spawnCloud(w, 'locusts', where[0] + r.range(-6, 6), where[1] + r.range(-6, 6), bus);
      break;
    }
    case 'plague': where = plague(w); break;
    case 'meteor_shower': { const i = place(w, 60, land); if (i >= 0) { where = xy(w, i); meteorShower(w, ...where, 14, r.int(5, 10)); } break; }
    default: return;
  }
  if (where && bus) bus.emit('disaster', { id, at: where });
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

