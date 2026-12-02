// Bands and camps (section 9, the Stone-era part of section 12): a band shares a camp with a fire,
// a food store and a chief. Camps sit by fresh water where foraging is good; when the land around
// is eaten out the band moves on. Big bands split, strangers sometimes join, the dead get graves.
// Settlements with buildings replace camps in phase 6.
import { CONFIG } from './config.js';
import { FORAGE, PLANTS } from './data.js';
import { WATER, dateOf, TICKS_PER_DAY } from './world.js';
import { placeName, cultureOf } from './culture.js';
import { alive, ageOf, addLog } from './entities.js';
import { addMoodlet } from './mind.js';
import { skill } from './skills.js';
import { townDay, hasGranary, townSplitSize } from './town.js';
import { nightTemp } from './climate.js';

const FORAGE_BY_PLANT = PLANTS.map((p) => FORAGE[p.id] || [0, 0, 0, 0]);

export function createBand(w, rng, culture, x, y) {
  const camp = chooseCamp(w, x, y, CONFIG.CAMP_SEARCH_RADIUS, rng) || [x, y];
  const band = {
    id: w.state.nextBandId++, cultureId: culture.id, name: placeName(culture, rng), members: [],
    campX: camp[0], campY: camp[1], chiefId: null, store: CONFIG.BAND_START_STORE, fuel: CONFIG.FIRE_FUEL_START, fire: true,
    shelter: 0, shelterWork: 0, art: 0, tools: 0, founded: w.tick, lastMove: w.tick, poorDays: 0, water: null,
  };
  band.water = findWaterNear(w, band.campX, band.campY, CONFIG.WATER_SEARCH_RADIUS);
  w.state.bands.push(band);
  return band;
}
export const bandOf = (w, p) => (p && p.bandId ? w.state.bands.find((b) => b.id === p.bandId) : null);

export function joinBand(w, p, band, homeId = null) {
  if (p.bandId === band.id) return;
  leaveBand(w, p);
  p.bandId = band.id;
  p.homeId = homeId;
  band.members.push(p.id);
}
export function leaveBand(w, p) {
  const band = bandOf(w, p);
  if (!band) return;
  band.members.splice(band.members.indexOf(p.id), 1);
  if (band.chiefId === p.id) band.chiefId = null;
  p.bandId = null;
}

export function addGrave(w, p) {
  w.state.graves.push({ x: Math.round(p.x), y: Math.round(p.y), id: p.id, tick: w.tick });
  if (w.state.graves.length > CONFIG.MAX_GRAVES) w.state.graves.shift();
}

// Ceremonies (section 10): everyone of the band at camp shares the moment.
export function ceremony(w, band, type, subject) {
  if (!band) return;
  const moodlet = { name_giving: 'name_giving', coming_of_age: 'wedding_guest', wedding: 'wedding_guest', funeral: 'funeral' }[type];
  for (const id of band.members) {
    const p = alive(w, id);
    if (!p || p === subject || Math.hypot(p.x - band.campX, p.y - band.campY) > CONFIG.CAMP_RADIUS * 2) continue;
    addMoodlet(w, p, moodlet);
  }
  if (subject?.alive && type === 'coming_of_age') addMoodlet(w, subject, 'coming_of_age');
  if (subject) addLog(w, subject, `ceremony_${type}`, {});
}

// ---------- places ----------
// Food per hour a forager would get on the best tiles around (x, y) this season.
export function foodAround(w, x, y, r, season) {
  const t = w.tiles, s = w.size;
  let sum = 0;
  for (let dy = -r; dy <= r; dy += 3) for (let dx = -r; dx <= r; dx += 3) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= s || yy >= s) continue;
    const i = yy * s + xx;
    sum += tileFood(w, i, season);
    if (t.waterType[i] !== WATER.NONE && t.height[i] >= CONFIG.SEA_LEVEL - 6) sum += CONFIG.FISH_KCAL_PER_HOUR * 0.3;
  }
  return sum;
}
export function tileFood(w, i, season) {
  const t = w.tiles, sp = t.vegSpecies[i];
  if (t.waterType[i] !== WATER.NONE || t.snow[i] > 60) return 0;
  // plants by season, plus small game, eggs and grubs wherever there is cover (Decision 010)
  return ((sp === 255 ? 0 : FORAGE_BY_PLANT[sp][season]) + CONFIG.SMALL_GAME_KCAL_PER_HOUR) * t.vegDensity[i] / 100;
}
export function walkable(w, i) {
  const t = w.tiles;
  if (t.lava[i] || t.height[i] < CONFIG.SEA_LEVEL - 3) return false;
  if (t.waterType[i] === WATER.NONE) return t.height[i] >= CONFIG.SEA_LEVEL;
  return t.ice[i] > 20 || (t.waterType[i] === WATER.FRESH && t.waterDepth[i] <= CONFIG.WADE_DEPTH);
}
export function drinkable(w, i) {
  const t = w.tiles;
  return (t.waterType[i] === WATER.FRESH) || t.snow[i] > 20;
}
// Nearest drinkable tile and a walkable tile next to it (ring search).
export function findWaterNear(w, x, y, maxR) {
  const s = w.size;
  x = Math.round(x); y = Math.round(y);
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 1 || yy < 1 || xx >= s - 1 || yy >= s - 1) continue;
      const i = yy * s + xx;
      if (!drinkable(w, i)) continue;
      if (walkable(w, i)) return [xx, yy];
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (walkable(w, (yy + ay) * s + xx + ax)) return [xx + ax, yy + ay];
    }
  }
  return null;
}

// A camp spot: walkable land near fresh water with the most food around (section 12: settlements
// start by water). Samples candidates in a radius.
export function chooseCamp(w, x, y, radius, rng, self = null) {
  const s = w.size, season = dateOf(w.tick).season;
  let best = null, bestScore = -1;
  for (let k = 0; k < CONFIG.CAMP_CANDIDATES; k++) {
    const cx = Math.round(x + rng.range(-radius, radius)), cy = Math.round(y + rng.range(-radius, radius));
    if (cx < 2 || cy < 2 || cx >= s - 2 || cy >= s - 2) continue;
    const i = cy * s + cx;
    if (!walkable(w, i) || w.tiles.waterType[i] !== WATER.NONE) continue;
    // a new camp has no shelters yet: skip places where tonight is colder than the fire alone can hold back
    if (nightTemp(w, i, w.tick) < CONFIG.COMFORT_LOW_C - CONFIG.CLOTHES_C - CONFIG.FIRE_WARMTH) continue;
    const water = findWaterNear(w, cx, cy, CONFIG.CAMP_WATER_MAX);
    if (!water) continue;
    const food = foodAround(w, cx, cy, CONFIG.FORAGE_RADIUS, season) + foodAround(w, cx, cy, CONFIG.FORAGE_RADIUS, (season + 1) % 4) * 0.5;
    // land another band already forages feeds fewer: camps spread out instead of crowding the best spot
    let crowd = 0;
    for (const b of w.state.bands || []) { if (b === self) continue; const d = Math.hypot(b.campX - cx, b.campY - cy); if (d < CONFIG.FORAGE_RADIUS * 2) crowd += 1 - d / (CONFIG.FORAGE_RADIUS * 2); }
    const score = food / (1 + crowd) - Math.hypot(cx - x, cy - y) * 2 - Math.max(0, -w.tiles.temperature[i]) * 20;
    if (score > bestScore) { bestScore = score; best = [cx, cy]; }
  }
  return best;
}

// ---------- the daily band step ----------
export function bandDay(w, band, rng, bus) {
  if (!band.members.length) { w.state.bands.splice(w.state.bands.indexOf(band), 1); return; }
  const members = band.members.map((id) => alive(w, id)).filter(Boolean);
  band.store = Math.max(0, band.store * (1 - CONFIG.STORE_SPOIL_PER_DAY * (dateOf(w.tick).season === 0 ? CONFIG.WINTER_SPOIL_MUL : 1) * (hasGranary(w, band) ? CONFIG.GRANARY_SPOIL_MUL : 1)));
  // the fire burns a load of firewood a day
  band.fuel = Math.max(0, band.fuel - 1);
  band.fire = band.fuel > 0;
  // chief: the most respected adult (section 9)
  const chief = band.chiefId && alive(w, band.chiefId);
  if (!chief || ageOf(w, chief) >= 75) {
    const adults = members.filter((p) => ageOf(w, p) >= 20);
    if (adults.length) {
      const score = (p) => p.renown + skill(p, 'leadership') * 4 + Math.min(40, ageOf(w, p)) * 0.5 + (p.traits.includes('born_leader') ? 20 : 0) + (p.traits.includes('charismatic') ? 10 : 0) + rng.range(0, 5);
      const next = adults.reduce((a, b) => (score(b) > score(a) ? b : a));
      if (next.id !== band.chiefId) {
        band.chiefId = next.id;
        addMoodlet(w, next, 'became_chief');
        addLog(w, next, 'became_chief', { band: band.name });
        next.renown += 10;
        if (bus) bus.emit('newChief', { id: next.id, band: band.id });
      }
    }
  }
  // move camp when the land around is eaten out or frozen (section 12)
  const season = dateOf(w.tick).season;
  const food = foodAround(w, band.campX, band.campY, CONFIG.FORAGE_RADIUS, season);
  band.food = food;
  const perHead = food / Math.max(1, members.length);
  const hungry = band.store < members.length * CONFIG.MIGRATE_STORE_KCAL; // the store is nearly empty: the land is not feeding them
  if (perHead < CONFIG.MIGRATE_FOOD_PER_PERSON || hungry) band.poorDays++; else band.poorDays = Math.max(0, band.poorDays - 1);
  const noWater = !band.water || !drinkable(w, band.water[1] * w.size + band.water[0]) && !findWaterNear(w, band.campX, band.campY, CONFIG.WATER_SEARCH_RADIUS);
  if (!band.settled && (band.poorDays >= CONFIG.MIGRATE_POOR_DAYS || noWater) && w.tick - band.lastMove > CONFIG.MIGRATE_MIN_DAYS * TICKS_PER_DAY) {
    const spot = chooseCamp(w, band.campX, band.campY, CONFIG.MIGRATE_RADIUS, rng, band);
    if (spot && foodAround(w, spot[0], spot[1], CONFIG.FORAGE_RADIUS, season) > food * (hungry ? 1.05 : 1.2)) moveCamp(w, band, spot, bus);
  }
  if (members.length > (band.settled ? townSplitSize(band) : CONFIG.BAND_SPLIT_SIZE)) splitBand(w, band, members, rng, bus);
  band.wantsStranger = rng.chance(CONFIG.STRANGER_CHANCE) && members.length < CONFIG.BAND_SPLIT_SIZE;
  townDay(w, band, members, rng, bus);
}

export function moveCamp(w, band, spot, bus) {
  band.campX = spot[0]; band.campY = spot[1];
  band.water = findWaterNear(w, spot[0], spot[1], CONFIG.WATER_SEARCH_RADIUS);
  band.lastMove = w.tick; band.poorDays = 0; band.shelter = 0; band.shelterWork = 0; band.stayDays = 0;
  band.fuel = Math.max(band.fuel, 1);
  for (const id of band.members) { const p = alive(w, id); if (p) { p.ai.task = null; p.ai.path = null; } }
  if (bus) bus.emit('bandMoved', { band: band.id, x: spot[0], y: spot[1] });
}

// A band over the split size buds off: a younger leader takes their family and friends (section 12).
function splitBand(w, band, members, rng, bus) {
  const adults = members.filter((p) => ageOf(w, p) >= 20 && p.id !== band.chiefId);
  if (!adults.length) return;
  const leader = adults.reduce((a, b) => (b.renown + skill(b, 'leadership') * 3 + rng.range(0, 10) > a.renown + skill(a, 'leadership') * 3 ? b : a));
  const group = new Set([leader.id]);
  const addFamily = (p) => { if (p.spouseId) group.add(p.spouseId); for (const c of p.children) { const k = alive(w, c); if (k && k.bandId === band.id && (ageOf(w, k) < 18 || !k.spouseId)) group.add(c); } };
  addFamily(leader);
  const friends = members.filter((p) => !group.has(p.id) && (leader.rel.get(p.id)?.deeds ?? 0) + (leader.rel.get(p.id)?.talk ?? 0) > 20);
  for (const f of friends) { if (group.size >= members.length / 2) break; group.add(f.id); addFamily(f); }
  if (group.size < CONFIG.BAND_MIN_SPLIT) return;
  const culture = cultureOf(w, band.cultureId);
  const nb = createBand(w, rng, culture, band.campX + rng.range(-40, 40), band.campY + rng.range(-40, 40));
  nb.store = band.store * group.size / members.length; band.store -= nb.store;
  for (const id of group) { const p = alive(w, id); if (p && p.bandId === band.id) { joinBand(w, p, nb); p.ai.task = null; } }
  nb.chiefId = leader.id;
  addLog(w, leader, 'founded_band', { band: nb.name });
  if (bus) bus.emit('bandSplit', { from: band.id, to: nb.id, x: nb.campX, y: nb.campY });
}

export function bandName(w, id) { return w.state.bands.find((b) => b.id === id)?.name || ''; }
