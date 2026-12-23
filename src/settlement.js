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
import { GOODS, gain } from './materials.js';
import { rich } from './trade.js';
import { townDay, hasGranary, dropRoads, buildingsOf, poorSoil, townById } from './town.js';
import { nightTemp } from './climate.js';
import { walkable, findPath } from './path.js';
export { walkable };

const FORAGE_BY_PLANT = PLANTS.map((p) => FORAGE[p.id] || [0, 0, 0, 0]);

export function createBand(w, rng, culture, x, y, exact = false) {
  const camp = (!exact && chooseCamp(w, x, y, CONFIG.CAMP_SEARCH_RADIUS, rng)) || [x, y].map((v) => Math.max(2, Math.min(w.size - 3, Math.round(v)))); // whole tiles inside the map, always
  const band = {
    id: w.state.nextBandId++, cultureId: culture.id, name: placeName(culture, rng), members: [],
    campX: camp[0], campY: camp[1], chiefId: null, store: CONFIG.BAND_START_STORE, fuel: CONFIG.FIRE_FUEL_START, fire: true,
    shelter: 0, shelterWork: 0, art: 0, founded: w.tick, lastMove: w.tick, poorDays: 0, water: null,
  };
  band.water = findWaterNear(w, band.campX, band.campY, CONFIG.WATER_SEARCH_RADIUS);
  w.state.bands.push(band);
  return band;
}
export const bandOf = (w, p) => (p && p.bandId ? w.state.bands.find((b) => b.id === p.bandId) : null);

// Where someone lives for now: a refugee with the town that took them in (refuge.js), everyone else at home.
export const placeOf = (w, p) => (p.host && w.state.bands.find((b) => b.id === p.host)) || bandOf(w, p);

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

// A town buries its dead in the churchyard, around the temple or shrine (else round the edge of the
// plaza); others lie where they fell.
export function addGrave(w, p) {
  const band = bandOf(w, p), s = w.size, t = w.tiles;
  let x = Math.round(p.x), y = Math.round(p.y);
  if (band?.settled && Math.hypot(p.x - band.campX, p.y - band.campY) < CONFIG.FORAGE_RADIUS) {
    const holy = buildingsOf(w, band).find((b) => b.built && (b.type === 'shrine' || b.type === 'temple' || b.type === 'cathedral')), cx = holy ? holy.x + 1 : band.campX, cy = holy ? holy.y + 1 : band.campY, used = new Set(w.state.graves.map((g) => g.y * s + g.x));
    const open = (i) => t.building[i] === -1 && !t.road[i] && t.waterType[i] === WATER.NONE && t.height[i] >= CONFIG.SEA_LEVEL;
    search: for (let r = 2; r < 14; r++) for (let yy = cy - r; yy <= cy + r; yy++) for (let xx = cx - r; xx <= cx + r; xx++) {
      const i = yy * s + xx;
      if (Math.max(Math.abs(xx - cx), Math.abs(yy - cy)) !== r || (xx + yy) % 2 || xx < 1 || yy < 1 || xx > s - 2 || yy > s - 2 || used.has(i) || !open(i) || !open(i + s)) continue;
      x = xx; y = yy; break search;
    }
  }
  w.state.graves.push({ x, y, id: p.id, tick: w.tick, band: p.bandId });
  const own = w.state.graves.filter((g) => g.band === p.bandId);
  if (own.length > CONFIG.GRAVES_PER_TOWN) w.state.graves.splice(w.state.graves.indexOf(own[0]), 1); // the oldest is overgrown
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

// Is the sea a short way off? Whoever settles for good likes a harbour (trade.js).
function nearSea(w, x, y) {
  for (let q = 0; q < 24; q++) { const a = (q % 12) * 0.5236, r = q < 12 ? 7 : 13, xx = Math.round(x + Math.cos(a) * r), yy = Math.round(y + Math.sin(a) * r); if (xx >= 0 && yy >= 0 && xx < w.size && yy < w.size && w.tiles.waterType[yy * w.size + xx] === WATER.SALT) return true; }
  return false;
}

// A camp spot: walkable land near fresh water with the most food around (section 12: settlements
// start by water). Samples candidates in a radius.
export function chooseCamp(w, x, y, radius, rng, self = null, gap = 0) {
  const s = w.size, season = dateOf(w.tick).season;
  let best = null, bestScore = -1;
  for (let k = 0; k < CONFIG.CAMP_CANDIDATES; k++) {
    const cx = Math.round(x + rng.range(-radius, radius)), cy = Math.round(y + rng.range(-radius, radius));
    if (cx < 2 || cy < 2 || cx >= s - 2 || cy >= s - 2) continue;
    const i = cy * s + cx;
    if (!walkable(w, i) || w.tiles.waterType[i] !== WATER.NONE) continue;
    if (gap && w.state.bands.some((b) => Math.hypot(b.campX - cx, b.campY - cy) < gap)) continue; // colonists look for open country
    // a new camp has no shelters yet: skip places where tonight is colder than the fire alone can hold back
    const coldest = CONFIG.COMFORT_LOW_C - CONFIG.CLOTHES_C - CONFIG.FIRE_WARMTH;
    if (nightTemp(w, i, w.tick) < coldest) continue;
    const frost = gap ? Math.max(0, coldest - Math.min(...[6, 12, 18].map((d) => nightTemp(w, i, w.tick + d * TICKS_PER_DAY)))) : 0; // settlers stay for good: how much too cold the winter nights are
    if (frost > CONFIG.COLONY_FROST_MAX) continue;
    const water = findWaterNear(w, cx, cy, CONFIG.CAMP_WATER_MAX);
    if (!water) continue;
    const food = foodAround(w, cx, cy, CONFIG.FORAGE_RADIUS, season) + foodAround(w, cx, cy, CONFIG.FORAGE_RADIUS, (season + 1) % 4) * 0.5;
    // land another band already forages feeds fewer: camps spread out instead of crowding the best spot
    let crowd = 0;
    for (const b of w.state.bands || []) { if (b === self) continue; const d = Math.hypot(b.campX - cx, b.campY - cy); if (d < CONFIG.FORAGE_RADIUS * 2) crowd += 1 - d / (CONFIG.FORAGE_RADIUS * 2); }
    const score = food * (gap && nearSea(w, cx, cy) ? CONFIG.COAST_PULL : 1) / (1 + crowd) / (1 + frost * CONFIG.COLONY_FROST) - Math.hypot(cx - x, cy - y) * 2 - Math.max(0, -w.tiles.temperature[i]) * 20;
    if (score > bestScore) { bestScore = score; best = [cx, cy]; }
  }
  return best;
}

// ---------- the daily band step ----------
export function bandDay(w, band, rng, bus) {
  if (!band.members.length) {
    if (band.fled && townById(w, band.fled)?.refuge?.to === band.id) { band.fuel = Math.max(0, band.fuel - 1); band.fire = band.fuel > 0; return; } // the camp of a town that fled (refuge.js)
    dropRoads(w, band); w.state.bands.splice(w.state.bands.indexOf(band), 1); return;
  }
  const members = band.members.map((id) => alive(w, id)).filter(Boolean);
  band.store = Math.max(0, band.store * (1 - CONFIG.STORE_SPOIL_PER_DAY * (dateOf(w.tick).season === 0 ? CONFIG.WINTER_SPOIL_MUL : 1) * (hasGranary(w, band) ? CONFIG.GRANARY_SPOIL_MUL : 1)));
  // the fire burns a load of firewood a day
  band.fuel = Math.max(0, band.fuel - 1);
  if (band.settled && (band.era || 0) >= 3) { band.fuel = Math.max(band.fuel, CONFIG.FIRE_FUEL_TARGET); band.wood = Math.max(0, (band.wood || 0) - 1); } // a town burns timber from its store, nobody goes out for sticks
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
  if (band.settled) { if (!band.alarm && !band.refuge) colony(w, band, members, rng, bus); }
  else if (members.length > CONFIG.BAND_SPLIT_SIZE && !band.sentBy) splitBand(w, band, members, Math.floor(members.length / 2), rng, bus);
  // word of a young town spreads: wanderers come to live there, as long as it can feed them and has room for them in its age: a rich one up to half more than the others
  const gold = band.settled ? rich(band) : 0; // gold draws people from everywhere
  band.wantsStranger = !band.alarm && !band.refuge && rng.chance((band.settled ? CONFIG.NEWCOMER_CHANCE * (1 + gold) : CONFIG.STRANGER_CHANCE) * Math.max(0, 1 - w.people.length / CONFIG.PEOPLE_SOFT_CAP)) && members.length < Math.min(CONFIG.NEWCOMERS_UNTIL * (1 + CONFIG.RICH_GROWS * gold), (band.holds ?? Infinity) * CONFIG.COLONY_FROM * (1 + gold)) && (!band.settled || band.store > members.length * CONFIG.BAND_KCAL_PER_HEAD_DAY * CONFIG.NEWCOMER_FOOD_DAYS * poorSoil(band) * (season === 3 || season === 0 ? 2 : 1)) ? 1 + Math.round(gold) : 0; // before the winter, and on poor soil, the store must hold more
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

// A town that has filled up sends a few families to found a new one on open land of their own; the
// mother town keeps growing.
function colony(w, band, members, rng, bus) {
  const out = w.state.kingdoms?.find((k) => k.id === band.kingdom)?.policy === 'expand' ? 0.6 : 1;
  if (w.state.bands.length >= CONFIG.TOWNS_MAX && w.state.bands.filter((b) => b.kingdom === band.kingdom).length > 1) return;
  if (members.length < Math.max(CONFIG.COLONY_PEOPLE * 2, CONFIG.COLONY_FROM * (band.holds ?? Infinity) * out) || w.tick - (band.lastColony ?? band.settled) < CONFIG.COLONY_DAYS * TICKS_PER_DAY * out * Math.min(1, band.holds / members.length)) return; // sooner from a town with more people than it has room for
  if (dateOf(w.tick).season % 3 === 0) return; // they set out in spring or summer, in time for a harvest of their own before winter
  band.lastColony = w.tick;
  // rather where an explorer of theirs has planted a flag: they know the place
  const far = (f) => Math.min(...w.state.bands.map((b) => Math.hypot(b.campX - f.x, b.campY - f.y))), flag = (w.state.flags || []).filter((f) => f.k === band.kingdom && far(f) >= CONFIG.COLONY_GAP * 0.85 && Math.hypot(f.x - band.campX, f.y - band.campY) < CONFIG.COLONY_RADIUS).sort((a, b) => far(b) - far(a))[0];
  const spot = (flag && chooseCamp(w, flag.x, flag.y, CONFIG.COLONY_FLAG_RADIUS, rng, null, CONFIG.COLONY_GAP * 0.85)) || chooseCamp(w, band.campX, band.campY, CONFIG.COLONY_RADIUS, rng, null, CONFIG.COLONY_GAP);
  if (spot && findPath(w, band.campX, band.campY, spot[0], spot[1], CONFIG.PATH_NODE_CAP * 2)) splitBand(w, band, members, CONFIG.COLONY_PEOPLE, rng, bus, spot); // only land they can walk to
}

// A band buds off: a younger leader takes their family and friends, at most `size` people (section 12).
function splitBand(w, band, members, size, rng, bus, spot = null) {
  const adults = members.filter((p) => ageOf(w, p) >= 20 && ageOf(w, p) < 45 && p.id !== band.chiefId);
  if (!adults.length) return;
  const leader = adults.reduce((a, b) => (b.renown + skill(b, 'leadership') * 3 + rng.range(0, 10) > a.renown + skill(a, 'leadership') * 3 ? b : a));
  const group = new Set([leader.id]);
  const addFamily = (p) => { if (p.spouseId) group.add(p.spouseId); for (const c of p.children) { const k = alive(w, c); if (k && k.bandId === band.id && (ageOf(w, k) < 18 || !k.spouseId)) group.add(c); } };
  addFamily(leader);
  const close = (p) => (leader.rel.get(p.id)?.deeds ?? 0) + (leader.rel.get(p.id)?.talk ?? 0);
  const friends = members.filter((p) => !group.has(p.id) && p.id !== band.chiefId && ageOf(w, p) >= 16 && ageOf(w, p) < 45).sort((a, b) => close(b) - close(a) || a.id - b.id);
  for (const f of friends) { if (group.size >= size) break; group.add(f.id); addFamily(f); }
  if (group.size < CONFIG.BAND_MIN_SPLIT) return;
  const culture = cultureOf(w, band.cultureId);
  const nb = spot ? createBand(w, rng, culture, spot[0], spot[1], true) : createBand(w, rng, culture, band.campX + rng.range(-40, 40), band.campY + rng.range(-40, 40));
  nb.store = band.store * group.size / members.length; band.store -= nb.store;
  if (spot) { // provisions, and what they need for the first houses out of the store of the mother town
    nb.store = Math.max(nb.store, group.size * CONFIG.SETTLER_KCAL * (dateOf(w.tick).season % 3 ? 1 : 1.6)); // in autumn and winter enough to last until spring
    CONFIG.SETTLER_GOODS.forEach((v, k) => { const g = GOODS[k], n = Math.min((band[g] || 0) / 2, v * group.size); gain(band, k, -n); gain(nb, k, n); });
  }
  for (const id of group) { const p = alive(w, id); if (p && p.bandId === band.id) { joinBand(w, p, nb); p.ai.task = null; if (spot) p.inventory.food = Math.max(p.inventory.food, CONFIG.TRAVEL_KCAL); } }
  nb.chiefId = leader.id;
  if (band.era) { nb.era = band.era; nb.eraTick = band.eraTick; } // they take what they know along
  addLog(w, leader, 'founded_band', { band: nb.name });
  if (bus) bus.emit('bandSplit', { from: band.id, to: nb.id, x: nb.campX, y: nb.campY });
  return nb;
}
// The player points at a place: the nearest town that can spare them sends settlers there. Returns the town, or null.
export function sendSettlers(w, x, y, bus) {
  const spot = chooseCamp(w, x, y, 6, w.rng, null, 10), far = (b) => Math.hypot(b.campX - x, b.campY - y);
  if (!spot) return null;
  for (const b of w.state.bands.filter((o) => o.settled && o.kingdom && o.members.length >= CONFIG.SETTLERS_FROM && far(o) < CONFIG.SETTLERS_RANGE).sort((p, q) => far(p) - far(q)).slice(0, 3)) {
    const members = b.members.map((id) => alive(w, id)).filter(Boolean);
    if (!findPath(w, b.campX, b.campY, spot[0], spot[1], CONFIG.PATH_NODE_CAP * 3)) continue;
    const nb = splitBand(w, b, members, Math.min(CONFIG.COLONY_PEOPLE, Math.floor(members.length / 2)), w.rng, bus, spot);
    if (nb) { nb.sentBy = b.kingdom; return b; }
  }
  return null;
}

export function bandName(w, id) { return w.state.bands.find((b) => b.id === id)?.name || ''; }
