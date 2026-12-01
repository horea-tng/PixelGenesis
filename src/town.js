// Settlements and buildings (section 12) and the first economy (section 13): a band that has stayed
// in one good place for a year settles. Its camp fire becomes the plaza; a simple planner places
// blueprints (homes around the plaza, a storage pit, fields outside, a well, a granary, a shrine,
// a market) and the people build them hour by hour. Fields are sown in spring, grow with warmth and
// soil water and are harvested in autumn into the store. The growth stage (camp, hamlet, village,
// town, city, great city) comes from homes, people and storage.
import { CONFIG } from './config.js';
import { WATER, dateOf } from './world.js';
import { alive, ageOf, addLog } from './entities.js';
import { dayTemp } from './climate.js';
import { findPath } from './ai.js';

// size in tiles, work hours to build, warmth inside (homes), stage needed, wooden (can burn)
export const BUILDINGS = {
  hut: { w: 1, h: 1, work: 24, warmth: 8, stage: 0, home: true, wood: true },
  house: { w: 2, h: 2, work: 70, warmth: 13, stage: 2, home: true, wood: true },
  storage_pit: { w: 1, h: 1, work: 12, stage: 0 },
  field: { w: 3, h: 3, work: 16, stage: 1 },
  well: { w: 1, h: 1, work: 30, stage: 1 },
  granary: { w: 3, h: 3, work: 110, stage: 2, wood: true },
  shrine: { w: 2, h: 2, work: 60, stage: 2 },
  market: { w: 3, h: 3, work: 140, stage: 3, wood: true },
};
export const STAGES = ['camp', 'hamlet', 'village', 'town', 'city', 'great_city'];

const B = (w) => (w.state.buildings ||= []);
export const buildingsOf = (w, band) => B(w).filter((b) => b.band === band.id);
export const building = (w, id) => B(w).find((b) => b.id === id);
const center = (b) => [b.x + BUILDINGS[b.type].w / 2, b.y + BUILDINGS[b.type].h / 2];

export function stageOf(w, band) {
  const all = buildingsOf(w, band).filter((b) => b.built), n = band.members.length;
  const homes = all.filter((b) => BUILDINGS[b.type].home).length;
  const storage = all.some((b) => b.type === 'storage_pit' || b.type === 'granary');
  // each stage needs the one before it
  if (homes < 5) return 0;
  if (n < 15 || !storage) return 1;
  return n >= 400 ? 5 : n >= 150 ? 4 : n >= 50 ? 3 : 2;
}

// ---------- households: a couple and their unmarried children share a home ----------
function headOf(w, p) {
  if (p.spouseId) { const s = alive(w, p.spouseId); if (s && s.bandId === p.bandId) return Math.min(p.id, s.id); }
  for (const pid of [p.motherId, p.fatherId]) {
    const par = alive(w, pid);
    if (par && par.bandId === p.bandId && !p.spouseId) return headOf(w, par);
  }
  return ageOf(w, p) >= 18 ? p.id : null; // an orphan child sleeps by the fire
}

function assignHomes(w, band, members) {
  const homes = new Map(buildingsOf(w, band).filter((b) => BUILDINGS[b.type].home).map((b) => [b.owner, b]));
  const need = new Set();
  for (const p of members) {
    const head = headOf(w, p), home = head !== null ? homes.get(head) : null;
    p.homeId = home && home.built ? home.id : null;
    if (head !== null && !home) need.add(head);
  }
  // homes of households that died out or left go to whoever needs one
  for (const [owner, home] of homes) {
    if (members.some((p) => headOf(w, p) === owner) || !need.size) continue;
    const next = need.values().next().value;
    need.delete(next); homes.delete(owner); home.owner = next; homes.set(next, home);
  }
  return need;
}

// ---------- the planner ----------
function free(w, x, y, bw, bh, margin) {
  const s = w.size, t = w.tiles;
  if (x < 2 || y < 2 || x + bw >= s - 2 || y + bh >= s - 2) return false;
  for (let yy = y; yy < y + bh; yy++) for (let xx = x; xx < x + bw; xx++) {
    const i = yy * s + xx;
    if (t.waterType[i] !== WATER.NONE || t.height[i] < CONFIG.SEA_LEVEL || t.lava[i]) return false;
  }
  for (const b of B(w)) {
    const d = BUILDINGS[b.type];
    if (x < b.x + d.w + margin && b.x < x + bw + margin && y < b.y + d.h + margin && b.y < y + bh + margin) return false;
  }
  return true;
}
const dryPath = (w, x0, y0, x1, y1) => { const path = findPath(w, x0, y0, x1, y1, CONFIG.TOWN_PATH_CAP); return !!path && path.every((i) => w.tiles.waterType[i] === WATER.NONE); };
// The best free spot in a ring around the plaza (fields want fertile soil, the rest want to be close).
function place(w, band, type, rng, r0, r1) {
  const d = BUILDINGS[type], s = w.size;
  const spots = [];
  for (let k = 0; k < CONFIG.TOWN_PLACE_TRIES; k++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(r0, r1);
    const x = Math.round(band.campX + Math.cos(a) * r - d.w / 2), y = Math.round(band.campY + Math.sin(a) * r - d.h / 2);
    if (!free(w, x, y, d.w, d.h, type === 'field' ? 0 : 1)) continue;
    const i = (y + 1) * s + x + 1;
    spots.push([(type === 'field' ? w.tiles.fertility[i] + w.tiles.moisture[i] * 0.5 : 0) - r * 2, x, y]);
  }
  spots.sort((p, q) => q[0] - p[0]);
  // only where the plaza reaches on dry land: a site across a river is reached over winter ice and
  // strands its builders when the ice melts
  const best = spots.slice(0, 4).map(([, x, y]) => [x, y]).find(([x, y]) => dryPath(w, band.campX, band.campY, x, y));
  if (!best) return null;
  const b = { id: w.state.nextBuildingId++, type, x: best[0], y: best[1], band: band.id, built: false, work: 0, owner: null, sown: false, grow: 0 };
  B(w).push(b);
  // building clears the ground: no trees on a building, fields keep only their crop
  for (let yy = b.y; yy < b.y + d.h; yy++) for (let xx = b.x; xx < b.x + d.w; xx++) { const i = yy * s + xx; w.tiles.treeAge[i] = 0; w.tiles.vegDensity[i] = Math.min(w.tiles.vegDensity[i], 15); }
  return b;
}

function plan(w, band, members, rng, need) {
  const all = buildingsOf(w, band), stage = stageOf(w, band);
  const open = all.filter((b) => !b.built).length;
  if (open >= 1 + Math.floor(members.length / CONFIG.TOWN_BUILDERS_PER_SITE)) return;
  const count = (t) => all.filter((b) => b.type === t).length;
  const R = 2 + Math.sqrt(all.length) * 1.6 + (band.spread || 0); // the town spreads as it grows, and further when it is full
  const add = (type, r0, r1) => { const b = place(w, band, type, rng, r0, r1); if (!b) band.spread = Math.min(CONFIG.TOWN_MAX_SPREAD, (band.spread || 0) + 1); return b; };
  const fields = count('field'), wantFields = Math.ceil(members.length / CONFIG.TOWN_PEOPLE_PER_FIELD);
  if (!count('storage_pit') && !count('granary')) return add('storage_pit', 1, 3);
  // food before comfort: the first fields come before more homes once the hamlet stands
  if (stage >= 1 && fields < wantFields / 2) return add('field', R + 2, R + 9);
  if (need.size) {
    const owner = need.values().next().value;
    const b = add(stage >= 2 ? 'house' : 'hut', 2, R + 3);
    if (b) b.owner = owner;
    return;
  }
  if (stage >= 1 && fields < wantFields) return add('field', R + 2, R + 9);
  if (stage >= 1 && !count('well')) return add('well', 1, 4);
  if (stage >= 2 && !count('granary')) return add('granary', 3, R + 3);
  if (stage >= 2) { // a hut becomes a house: build the house, the hut is pulled down when it is done
    const hut = all.find((b) => b.type === 'hut' && b.built && !all.some((o) => o.replaces === b.id));
    if (hut) { const h = add('house', 2, R + 3); if (h) { h.owner = hut.owner; h.replaces = hut.id; } return; }
  }
  if (stage >= 2 && !count('shrine')) return add('shrine', 2, 5);
  if (stage >= 3 && !count('market')) return add('market', 2, R + 2);
}

// ---------- the daily town step (called from bandDay) ----------
export function townDay(w, band, members, rng, bus) {
  w.state.nextBuildingId ||= 1;
  if (!band.settled) {
    band.stayDays = (band.stayDays || 0) + 1;
    if (band.stayDays >= CONFIG.SETTLE_DAYS && members.length >= CONFIG.SETTLE_MIN_PEOPLE && band.poorDays < 2) {
      band.settled = w.tick;
      for (const p of members) addLog(w, p, 'settled', { band: band.name });
      if (bus) bus.emit('settled', { band: band.id, x: band.campX, y: band.campY });
    } else return;
  }
  const need = assignHomes(w, band, members);
  plan(w, band, members, rng, need);
  // a well is the town's water; a granary keeps the store
  const well = buildingsOf(w, band).find((b) => b.type === 'well' && b.built);
  if (well) band.water = [well.x, well.y];
  fieldsDay(w, band);
  const stage = stageOf(w, band);
  if (stage !== (band.stage || 0)) {
    if (stage > (band.stage || 0) && bus) bus.emit('townGrew', { band: band.id, stage: STAGES[stage], x: band.campX, y: band.campY });
    band.stage = stage;
  }
}
export const hasGranary = (w, band) => band.settled && buildingsOf(w, band).some((b) => b.type === 'granary' && b.built);

// Crops grow in spring and summer with warmth and soil water; drought, frost, floods and poor years
// show in the harvest. An unharvested field is lost in winter.
function fieldsDay(w, band) {
  const season = dateOf(w.tick).season, s = w.size, t = w.tiles;
  for (const f of buildingsOf(w, band)) {
    if (f.type !== 'field' || !f.built) continue;
    if (season === 0) { f.sown = false; f.grow = 0; f.harvested = false; continue; }
    if (!f.sown || season === 3) continue;
    const i = (f.y + 1) * s + f.x + 1, temp = dayTemp(w, i, w.tick);
    let g = temp < CONFIG.CROP_MIN_C ? 0 : Math.min(1, (temp - CONFIG.CROP_MIN_C) / 10);
    g *= Math.max(0, Math.min(1, t.soilWater[i] / CONFIG.CROP_SOIL_WATER));
    g *= 0.5 + t.fertility[i] / 200;
    if (t.flood[i] > 40 || t.fire[i]) g = 0;
    if (w.state.timers.poor_harvest > w.tick) g *= 0.6;
    if (w.state.timers.bountiful_year > w.tick) g *= 1.3;
    f.grow += g;
  }
}
// What a field still needs: sowing in spring, harvest in autumn.
export const fieldWork = (w, f) => {
  const season = dateOf(w.tick).season;
  if (!f.sown) return season === 1 && !f.harvested ? 'sow' : null;
  return season === 3 || f.grow >= CONFIG.CROP_GROW_DAYS ? 'harvest' : null; // ripe crops are cut at once
};

// ---------- jobs for the AI ----------
// The nearest unfinished building or field that needs work; null when there is none.
export function siteFor(w, band, p) {
  if (!band || !band.settled) return null;
  let best = null, bestD = Infinity;
  for (const b of buildingsOf(w, band)) {
    if (b.built && !(b.type === 'field' && fieldWork(w, b))) continue;
    const [cx, cy] = center(b), d = Math.hypot(cx - p.x, cy - p.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}
export function workSite(w, band, site, p, hours, skillLevel) {
  if (!site.built) {
    site.work += hours * (1 + skillLevel / 10);
    if (site.work >= BUILDINGS[site.type].work) {
      site.built = true;
      if (site.replaces) { const old = building(w, site.replaces); if (old) B(w).splice(B(w).indexOf(old), 1); site.replaces = null; }
      addLog(w, p, 'built', { what: site.type });
      return 'built';
    }
    return 'construction';
  }
  const job = fieldWork(w, site);
  if (job === 'sow') { site.sown = true; return 'farming'; }
  if (job === 'harvest') {
    const yieldK = Math.min(site.grow, CONFIG.CROP_GROW_DAYS) / CONFIG.CROP_GROW_DAYS * CONFIG.FIELD_KCAL * (0.7 + skillLevel / 20);
    band.store += yieldK; band.harvest = (band.harvest || 0) + yieldK;
    site.grow = 0; site.sown = false; site.harvested = true;
    return 'farming';
  }
  return null;
}
// The home a person sleeps in and the warmth it gives (hearth inside).
export function homeOf(w, p) {
  const h = p.homeId && building(w, p.homeId);
  return h && h.built ? h : null;
}
export function homeWarmth(w, p) {
  const h = homeOf(w, p);
  if (!h) return null;
  const [cx, cy] = center(h);
  return Math.hypot(p.x - cx, p.y - cy) <= 1.6 ? CONFIG.FIRE_WARMTH + BUILDINGS[h.type].warmth : null;
}
export const homeSpot = (h) => [h.x + (BUILDINGS[h.type].w >> 1), h.y + (BUILDINGS[h.type].h >> 1)];

// Lava destroys buildings; fire burns wooden ones down to the ground.
export function hazardsDay(w) {
  const s = w.size, t = w.tiles, list = B(w);
  for (let k = list.length - 1; k >= 0; k--) {
    const b = list[k], d = BUILDINGS[b.type], i = (b.y + (d.h >> 1)) * s + b.x + (d.w >> 1);
    if (t.lava[i] || (d.wood && t.fire[i])) {
      if (b.type === 'field') { b.grow = 0; b.sown = false; if (!t.lava[i]) continue; }
      list.splice(k, 1);
    }
  }
  for (const b of list) if (!w.state.bands.some((x) => x.id === b.band)) b.ruin = (b.ruin || 0) + 1;
  for (let k = list.length - 1; k >= 0; k--) if (list[k].ruin > CONFIG.RUIN_DAYS) list.splice(k, 1);
}
