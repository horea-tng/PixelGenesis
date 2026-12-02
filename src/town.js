// Settlements and buildings (section 12) and the first economy (section 13): a band that has stayed
// in one good place for a year settles. Its camp fire becomes the plaza; a simple planner places
// blueprints (homes around the plaza, storage, fields outside, then the buildings its stage and era
// allow) and the people build them hour by hour. Fields are sown in spring, grow with warmth and
// soil water and are harvested in autumn into the store.
// Towns also gather knowledge and move through nine eras, from stone huts to glass towers
// (Decision 2026-12-01 Eras up to contemporary). Each era unlocks buildings, and older ones are
// rebuilt in the new style one at a time. The stage (camp ... metropolis) comes from homes, people,
// storage and era.
import { CONFIG } from './config.js';
import { BIOME } from './data.js';
import { WATER, dateOf, TICKS_PER_DAY, touch } from './world.js';
import { alive, ageOf, addLog } from './entities.js';
import { dayTemp } from './climate.js';
import { findPath } from './ai.js';

export const ERAS = ['stone', 'bronze', 'iron', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'contemporary'];
export const STAGES = ['camp', 'hamlet', 'village', 'town', 'city', 'great_city', 'metropolis'];
const E = Object.fromEntries(ERAS.map((e, i) => [e, i]));
const S = Object.fromEntries(STAGES.map((e, i) => [e, i]));
// the least stage a town must have reached to enter each era
const ERA_STAGE = [0, S.village, S.village, S.town, S.town, S.city, S.city, S.great_city, S.great_city];

// w, h: footprint in tiles. work: builder hours. stage, era: needed. home: households it holds.
// up: the building it replaces when the town can afford better. know: research bonus.
// wood: can burn. plaza: stands on the camp fire. near: placing rule ('ring', 'edge', 'rock', 'shore').
export const BUILDINGS = {
  // homes, from the first hut to glass towers
  hut: { w: 2, h: 2, work: 24, warmth: 8, stage: 0, era: 0, home: 1, wood: true },
  house: { w: 3, h: 3, work: 70, warmth: 13, stage: S.village, era: 0, home: 1, wood: true, up: 'hut' },
  stone_house: { w: 3, h: 3, work: 110, warmth: 15, stage: S.town, era: E.medieval, home: 2, up: 'house' },
  townhouse: { w: 3, h: 3, work: 140, warmth: 16, stage: S.city, era: E.renaissance, home: 3, up: 'stone_house' },
  tenement: { w: 3, h: 4, work: 220, warmth: 17, stage: S.city, era: E.industrial, home: 6, up: 'townhouse' },
  apartment: { w: 3, h: 3, work: 340, warmth: 18, stage: S.great_city, era: E.modern, home: 12, up: 'tenement' },
  tower: { w: 3, h: 3, work: 560, warmth: 18, stage: S.metropolis, era: E.contemporary, home: 24, up: 'apartment' },
  // food, water and storage
  storage_pit: { w: 2, h: 2, work: 12, stage: 0, era: 0 },
  granary: { w: 3, h: 3, work: 110, stage: S.village, era: 0, wood: true, up: 'storage_pit' },
  warehouse: { w: 4, h: 4, work: 240, stage: S.city, era: E.industrial, up: 'granary' },
  field: { w: 3, h: 3, work: 16, stage: S.hamlet, era: 0 },
  well: { w: 2, h: 2, work: 30, stage: S.hamlet, era: 0, until: E.industrial },
  windmill: { w: 3, h: 3, work: 120, stage: S.village, era: E.medieval, until: E.modern, wood: true, near: 'edge' },
  dock: { w: 3, h: 3, work: 90, stage: S.village, era: E.bronze, wood: true, near: 'shore' },
  mine: { w: 3, h: 3, work: 100, stage: S.village, era: E.bronze, near: 'rock', know: 0.1 },
  // the plaza
  bonfire: { w: 2, h: 2, work: 6, stage: 0, era: 0, plaza: true },
  fountain: { w: 3, h: 3, work: 90, stage: S.town, era: E.classical, plaza: true, up: 'bonfire' },
  // faith
  shrine: { w: 2, h: 2, work: 60, stage: S.village, era: 0 },
  temple: { w: 4, h: 4, work: 200, stage: S.town, era: E.classical, up: 'shrine' },
  cathedral: { w: 5, h: 6, work: 480, stage: S.great_city, era: E.medieval, up: 'temple' },
  // trade, crafts, order
  market: { w: 4, h: 4, work: 140, stage: S.town, era: 0, wood: true },
  blacksmith: { w: 3, h: 3, work: 90, stage: S.village, era: E.iron, until: E.modern, know: 0.05 },
  watchtower: { w: 2, h: 2, work: 70, stage: S.village, era: E.iron, until: E.industrial, wood: true, near: 'edge' },
  barracks: { w: 4, h: 3, work: 160, stage: S.town, era: E.medieval },
  castle: { w: 7, h: 6, work: 600, stage: S.city, era: E.medieval },
  town_hall: { w: 4, h: 4, work: 260, stage: S.city, era: E.renaissance },
  // knowledge and health
  school: { w: 3, h: 3, work: 120, stage: S.town, era: E.classical, know: 0.3 },
  library: { w: 4, h: 3, work: 200, stage: S.city, era: E.classical, know: 0.5 },
  university: { w: 6, h: 4, work: 420, stage: S.great_city, era: E.renaissance, know: 1 },
  hospital: { w: 4, h: 4, work: 300, stage: S.city, era: E.industrial },
  // industry and the modern city
  factory: { w: 5, h: 4, work: 280, stage: S.city, era: E.industrial, near: 'edge', know: 0.1 },
  power_plant: { w: 5, h: 5, work: 360, stage: S.great_city, era: E.modern, near: 'edge' },
  office: { w: 3, h: 3, work: 300, stage: S.great_city, era: E.modern, know: 0.15 },
  skyscraper: { w: 4, h: 4, work: 700, stage: S.metropolis, era: E.contemporary, know: 0.2 },
  stadium: { w: 7, h: 6, work: 600, stage: S.metropolis, era: E.modern, near: 'edge' },
  park: { w: 4, h: 4, work: 60, stage: S.city, era: E.contemporary },
};
for (const [id, d] of Object.entries(BUILDINGS)) d.id = id;
export const HOME_TYPES = Object.keys(BUILDINGS).filter((k) => BUILDINGS[k].home);
const NEXT = {}; // type -> the types that replace it
for (const [id, d] of Object.entries(BUILDINGS)) if (d.up) (NEXT[d.up] ||= []).push(id);

// How many of each building a town wants (n people, fields, stage). Order is priority.
const CIVIC = [
  ['well', (n) => Math.min(3, 1 + Math.floor(n / 90))],
  ['shrine', () => 1],
  ['market', (n) => 1 + Math.floor(n / 300)],
  ['dock', (n) => 1 + Math.floor(n / 220)],
  ['mine', (n) => 1 + Math.floor(n / 300)],
  ['blacksmith', () => 1],
  ['windmill', (n, f) => Math.floor(f / 6)],
  ['watchtower', (n) => Math.min(4, 1 + Math.floor(n / 120))],
  ['school', (n) => 1 + Math.floor(n / 250)],
  ['barracks', () => 1],
  ['library', () => 1],
  ['castle', () => 1],
  ['town_hall', () => 1],
  ['university', () => 1],
  ['hospital', (n) => 1 + Math.floor(n / 400)],
  ['factory', (n) => Math.max(1, Math.floor(n / 160))],
  ['office', (n) => Math.floor(n / 70)],
  ['power_plant', () => 1],
  ['park', (n) => 1 + Math.floor(n / 300)],
  ['skyscraper', (n) => Math.floor(n / 120)],
  ['stadium', () => 1],
];

// Kingdom colours for roofs and flags (WorldBox shows each town in its kingdom's colour).
const COLORS = ['#d33ad6', '#d8443a', '#3a7ad8', '#e0b030', '#2aa6a0', '#e07a2a', '#8a4ad8', '#4aa83a', '#d85a8a', '#5a5ad0'];
export const townColor = (band) => band.color || COLORS[(band.id * 7) % COLORS.length];

const B = (w) => (w.state.buildings ||= []);
export const buildingsOf = (w, band) => B(w).filter((b) => b.band === band.id);
export const building = (w, id) => B(w).find((b) => b.id === id);
const center = (b) => [b.x + BUILDINGS[b.type].w / 2, b.y + BUILDINGS[b.type].h / 2];
const can = (type, stage, era) => BUILDINGS[type].stage <= stage && BUILDINGS[type].era <= era && !(BUILDINGS[type].until <= era);
export const eraOf = (band) => band.era || 0;

export function stageOf(w, band) {
  const all = buildingsOf(w, band).filter((b) => b.built), n = band.members.length;
  const homes = all.filter((b) => BUILDINGS[b.type].home).length;
  const storage = all.some((b) => b.type === 'storage_pit' || b.type === 'granary' || b.type === 'warehouse');
  // each stage needs the one before it
  if (homes < 5) return 0;
  if (n < 15 || !storage) return 1;
  if (n >= CONFIG.METROPOLIS_PEOPLE && eraOf(band) >= E.industrial) return 6;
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

// Each home holds BUILDINGS[type].home households (owners: their heads). Households without a home
// move into a free place in a built one; the rest are returned so the planner builds for them.
function assignHomes(w, band, members) {
  const homes = buildingsOf(w, band).filter((b) => BUILDINGS[b.type].home);
  const heads = new Map();
  for (const p of members) { const h = headOf(w, p); p.homeId = null; if (h !== null) { let l = heads.get(h); if (!l) heads.set(h, (l = [])); l.push(p); } }
  for (const h of homes) { h.owners ||= h.owner != null ? [h.owner] : []; delete h.owner; h.owners = h.owners.filter((o) => heads.has(o)); }
  const need = [];
  for (const head of heads.keys()) {
    const mine = homes.filter((h) => h.owners.includes(head));
    const home = mine.find((h) => h.built && !h.ruin);
    if (home) { for (const p of heads.get(head)) p.homeId = home.id; continue; }
    if (!mine.length) need.push(head); // otherwise their home is being built
  }
  for (let k = need.length - 1; k >= 0; k--) { // free places in built homes
    const home = homes.find((h) => h.built && !h.ruin && h.owners.length < BUILDINGS[h.type].home && !homes.some((o) => o.replaces === h.id));
    if (!home) continue;
    home.owners.push(need[k]);
    for (const p of heads.get(need[k])) p.homeId = home.id;
    need.splice(k, 1);
  }
  return need;
}

// ---------- the town grid ----------
// Streets run every TOWN_BLOCK tiles, with the plaza in the middle block; buildings stand in the
// blocks between the streets and front onto them, farmland fills blocks outside the town.
const P = () => CONFIG.TOWN_BLOCK;
const mod = (a, m) => ((a % m) + m) % m;
export const gridOrigin = (band) => [band.campX - (P() >> 1), band.campY - (P() >> 1)];
export const isStreet = (band, x, y) => { const [ox, oy] = gridOrigin(band); return mod(x - ox, P()) === 0 || mod(y - oy, P()) === 0; };
export const blockOf = (band, x, y) => { const [ox, oy] = gridOrigin(band); return [Math.floor((x - ox) / P()), Math.floor((y - oy) / P())]; };
const ringOf = (band, b) => { const [bx, by] = blockOf(band, b.x, b.y); return Math.max(Math.abs(bx), Math.abs(by)); };
// how many blocks out the town's buildings (not its fields) reach
export function townRadius(w, band) {
  let r = 0;
  for (const b of buildingsOf(w, band)) if (b.type !== 'field') r = Math.max(r, ringOf(band, b));
  return r;
}
// tiles taken by any building (2: a plaza building, which the next plaza building may replace)
function occupancy(w) {
  const s = w.size, o = new Uint8Array(s * s);
  for (const b of B(w)) {
    const d = BUILDINGS[b.type];
    if (d) for (let yy = b.y; yy < b.y + d.h; yy++) for (let xx = b.x; xx < b.x + d.w; xx++) if (xx >= 0 && yy >= 0 && xx < s && yy < s) o[yy * s + xx] = d.plaza ? 2 : b.type === 'field' ? 3 : 1;
  }
  return o;
}
function fits(w, band, occ, x, y, bw, bh, plaza, overFields = false) {
  const s = w.size, t = w.tiles;
  if (x < 2 || y < 2 || x + bw >= s - 2 || y + bh >= s - 2) return false;
  for (let yy = y; yy < y + bh; yy++) for (let xx = x; xx < x + bw; xx++) {
    const i = yy * s + xx;
    if (t.waterType[i] !== WATER.NONE || t.height[i] < CONFIG.SEA_LEVEL || t.lava[i]) return false;
    if (occ[i] && !(plaza && occ[i] === 2) && !(overFields && occ[i] === 3)) return false;
    if (!plaza && CONFIG.TOWN_LAYOUT === 'grid' && isStreet(band, xx, yy)) return false;
  }
  return true;
}
// tiles of a kind within r of the footprint (rock for mines, water for docks)
function around(w, x, y, bw, bh, r, test) {
  const s = w.size;
  let n = 0;
  for (let yy = y - r; yy < y + bh + r; yy++) for (let xx = x - r; xx < x + bw + r; xx++) if (xx >= 0 && yy >= 0 && xx < s && yy < s && test(yy * s + xx)) n++;
  return n;
}
const ROCK = (w) => (i) => w.tiles.biome[i] === BIOME.mountain;
const WET = (w) => (i) => w.tiles.waterType[i] !== WATER.NONE;
const dryPath = (w, x0, y0, x1, y1) => { const path = findPath(w, x0, y0, x1, y1, CONFIG.TOWN_PATH_CAP); return !!path && path.every((i) => w.tiles.waterType[i] === WATER.NONE); };
function clearAround(w, b, d, m, clear) { for (let yy = b.y - m; yy < b.y + d.h + m; yy++) for (let xx = b.x - m; xx < b.x + d.w + m; xx++) clear(xx, yy); }
// WorldBox-like layout: buildings cluster loosely around the plaza with a tile of ground between
// them (where the roads run), fields spread outside, workshops at the edge.
const roomy = (w, occ, x, y, bw, bh, gap, overFields = false) => {
  const s = w.size;
  for (let yy = y - gap; yy < y + bh + gap; yy++) for (let xx = x - gap; xx < x + bw + gap; xx++) if (xx >= 0 && yy >= 0 && xx < s && yy < s && occ[yy * s + xx] && !(overFields && occ[yy * s + xx] === 3)) return false;
  return true;
};
function townReach(w, band) { // how far from the plaza the town's buildings (not fields) reach, in tiles
  let r = 3;
  for (const b of buildingsOf(w, band)) if (b.type !== 'field') r = Math.max(r, Math.hypot(b.x + BUILDINGS[b.type].w / 2 - band.campX, b.y + BUILDINGS[b.type].h / 2 - band.campY));
  return r;
}
function organicSpots(w, band, type, rng, occ, spots) {
  const d = BUILDINGS[type], s = w.size, R = townReach(w, band), far = type === 'field' || d.near ? 14 : 6;
  const cx = band.campX, cy = band.campY, lim = Math.ceil(R + far);
  for (let y = cy - lim; y <= cy + lim; y++) for (let x = cx - lim; x <= cx + lim; x++) {
    const dist = Math.hypot(x + d.w / 2 - cx - 0.5, y + d.h / 2 - cy - 0.5);
    if (dist > R + far || dist < 3 + d.w / 2) continue; // the plaza stays open
    const over = type !== 'field'; // the town may grow over its own fields; they move further out
    if (!fits(w, band, occ, x, y, d.w, d.h, false, over) || !roomy(w, occ, x, y, d.w, d.h, type === 'field' ? 0 : 1, over)) continue;
    let v = -dist + rng.range(0, 2.5) - (over && !roomy(w, occ, x, y, d.w, d.h, 0) ? 9 : 0); // farmland only when there is no free ground
    if (type === 'field') { if (dist < R + 3) continue; v = -Math.abs(dist - R - 6) * 0.6 + w.tiles.fertility[(y + 1) * s + x + 1] * 0.03 + rng.range(0, 1); }
    else if (d.near === 'edge') v = -Math.abs(dist - R) * 1.5 + rng.range(0, 2);
    // a lot next to other houses (a tile away) is better: towns grow as a cluster
    if (type !== 'field' && !roomy(w, occ, x, y, d.w, d.h, 2)) v += 3;
    if (d.near === 'rock') { const n = around(w, x, y, d.w, d.h, 2, ROCK(w)); if (!n) continue; v += n * 0.5; }
    if (d.near === 'shore') { const n = around(w, x, y, d.w, d.h, 1, WET(w)); if (!n) continue; v += n; }
    spots.push([v, x, y]);
  }
}

// The best free lot: homes and public buildings close to the plaza and facing a street, workshops
// at the edge of town, farms outside it, mines by rock and docks on a shore.
function place(w, band, type, rng, occ) {
  const d = BUILDINGS[type], s = w.size, p = P(), [ox, oy] = gridOrigin(band);
  const spots = [];
  if (d.plaza) {
    const x = band.campX - ((d.w - 1) >> 1), y = band.campY - ((d.h - 1) >> 1);
    if (fits(w, band, occ, x, y, d.w, d.h, true)) spots.push([0, x, y]);
  } else if (CONFIG.TOWN_LAYOUT !== 'grid') organicSpots(w, band, type, rng, occ, spots);
  else {
    const tr = townRadius(w, band), K = Math.min(CONFIG.TOWN_BLOCKS_MAX, tr + 2 + (type === 'field' ? 2 : 0) + (d.near === 'rock' || d.near === 'shore' ? 3 : 0));
    for (let bj = -K; bj <= K; bj++) for (let bi = -K; bi <= K; bi++) {
      const ring = Math.max(Math.abs(bi), Math.abs(bj));
      if (ring === 0 && type !== 'well') continue; // the plaza block stays open
      let bv;
      if (type === 'field') { if (ring <= tr) continue; bv = -ring * 6; }
      else if (d.near === 'edge') bv = -Math.abs(ring - Math.max(2, tr)) * 8;
      else if (d.near === 'rock' || d.near === 'shore') bv = -ring * 2;
      else bv = -ring * 10;
      const ix = ox + bi * p + 1, iy = oy + bj * p + 1;
      for (let y = iy; y + d.h <= iy + p - 1; y++) for (let x = ix; x + d.w <= ix + p - 1; x++) {
        if (!fits(w, band, occ, x, y, d.w, d.h, false)) continue;
        let v = bv + rng.range(0, 2) - Math.hypot(x + d.w / 2 - band.campX, y + d.h / 2 - band.campY) * 0.3;
        if (y + d.h === iy + p - 1) v += 3; // the front on the street
        if (x === ix || x + d.w === ix + p - 1) v += 1.5; // a side on the street
        if (y === iy) v += 1;
        if (type === 'field') v += w.tiles.fertility[(y + 1) * s + x + 1] * 0.03;
        if (d.near === 'rock') { const n = around(w, x, y, d.w, d.h, 2, ROCK(w)); if (!n) continue; v += n * 0.5; }
        if (d.near === 'shore') { const n = around(w, x, y, d.w, d.h, 1, WET(w)); if (!n) continue; v += n; }
        spots.push([v, x, y]);
      }
    }
  }
  spots.sort((a, b) => b[0] - a[0]);
  // only where the plaza reaches on dry land: a site across a river is reached over winter ice and
  // strands its builders when the ice melts
  const best = spots.slice(0, 6).map(([, x, y]) => [x, y]).find(([x, y]) => d.plaza || dryPath(w, band.campX, band.campY, x, y));
  if (!best) return null;
  const b = { id: w.state.nextBuildingId++, type, x: best[0], y: best[1], band: band.id, era: eraOf(band), color: townColor(band), built: false, work: 0, owners: [], sown: false, grow: 0 };
  for (let k = B(w).length - 1; k >= 0 && type !== 'field'; k--) { // fields under it are built over
    const f = B(w)[k];
    if (f.type === 'field' && f.x < b.x + d.w + 1 && b.x - 1 < f.x + 3 && f.y < b.y + d.h + 1 && b.y - 1 < f.y + 3) { for (let yy = f.y; yy < f.y + 3; yy++) for (let xx = f.x; xx < f.x + 3; xx++) occ[yy * s + xx] = 0; B(w).splice(k, 1); }
  }
  B(w).push(b);
  for (let yy = b.y; yy < b.y + d.h; yy++) for (let xx = b.x; xx < b.x + d.w; xx++) occ[yy * s + xx] = d.plaza ? 2 : type === 'field' ? 3 : 1;
  // building clears the ground: no trees on a building or its street, fields keep only their crop
  const clear = (xx, yy) => { if (xx < 0 || yy < 0 || xx >= s || yy >= s) return; const i = yy * s + xx; if (!w.tiles.treeAge[i] && w.tiles.vegDensity[i] <= 15) return; w.tiles.treeAge[i] = 0; w.tiles.vegDensity[i] = Math.min(w.tiles.vegDensity[i], 15); touch(w, i); };
  for (let yy = b.y; yy < b.y + d.h; yy++) for (let xx = b.x; xx < b.x + d.w; xx++) clear(xx, yy);
  if (type !== 'field' && CONFIG.TOWN_LAYOUT !== 'grid') clearAround(w, b, d, eraOf(band) >= E.industrial ? 3 : 1, clear);
  else if (type !== 'field') { // the block's streets, and in the industrial city the whole block
    const [bi, bj] = blockOf(band, b.x, b.y), x0 = ox + bi * p, y0 = oy + bj * p, all = eraOf(band) >= E.industrial;
    for (let yy = y0; yy <= y0 + p; yy++) for (let xx = x0; xx <= x0 + p; xx++) if (all || yy === y0 || yy === y0 + p || xx === x0 || xx === x0 + p) clear(xx, yy);
  }
  return b;
}

// The planner places at most one blueprint a day: storage, fields and homes first, then rebuilding
// old buildings in the new era's style, then the buildings the stage and era allow.
function plan(w, band, members, rng, need) {
  const all = buildingsOf(w, band), stage = stageOf(w, band), era = eraOf(band), n = members.length;
  const open = all.filter((b) => !b.built).length;
  if (open >= 1 + Math.floor(n / CONFIG.TOWN_BUILDERS_PER_SITE)) return;
  if (band.skip) for (const k in band.skip) if (band.skip[k] < w.tick) delete band.skip[k];
  const count = (t) => all.filter((b) => b.type === t).length;
  const occ = occupancy(w);
  const add = (type) => {
    const b = place(w, band, type, rng, occ);
    if (!b) (band.skip ||= {})[type] = w.tick + (BUILDINGS[type].near ? CONFIG.TOWN_SKIP_DAYS : 3) * TICKS_PER_DAY; // no free lot (or no rock or shore close by): try again later
    return b;
  };
  const ring = add;
  const fields = count('field'), wantFields = Math.ceil(n / (CONFIG.TOWN_PEOPLE_PER_FIELD * farmMul(band)));
  if (!count('bonfire') && !count('fountain')) return add('bonfire');
  if (!count('storage_pit') && !count('granary') && !count('warehouse')) return add('storage_pit');
  // food before comfort: the first fields come before more homes once the hamlet stands
  if (stage >= 1 && fields < wantFields / 2 && !band.skip?.field) return add('field');
  if (need.length) { // a new home of the best kind, for as many households as it holds
    const kinds = HOME_TYPES.filter((h) => can(h, stage, era)), type = kinds.length > 1 && rng.chance(CONFIG.TOWN_HOME_MIX) ? kinds[kinds.length - 2] : kinds[kinds.length - 1]; // a mix of the newest and the one before
    if (band.skip?.[type]) return;
    const b = ring(type);
    if (b) b.owners = need.slice(0, BUILDINGS[type].home);
    return;
  }
  if (stage >= 1 && fields < wantFields && !band.skip?.field) return add('field');
  if (era >= E.industrial) { // the growing city builds over the old fields in its middle; new ones go outside
    const tr = townRadius(w, band), R = townReach(w, band), grid = CONFIG.TOWN_LAYOUT === 'grid';
    const inner = all.find((b) => b.type === 'field' && b.built && (grid ? ringOf(band, b) < tr : Math.hypot(b.x + 1.5 - band.campX, b.y + 1.5 - band.campY) < R - 4));
    if (inner) { B(w).splice(B(w).indexOf(inner), 1); return; }
  }
  if (stage >= 2 && !count('granary') && !count('warehouse')) return replace(all, 'storage_pit', 'granary', ring);
  // rebuild one old building in the new style (a hut becomes a house, a house a stone house...):
  // the new one goes up first, the old one is pulled down when it is done
  const old = all.find((b) => b.built && BUILDINGS[b.type].until <= era); // windmills, wells, forges and wooden towers go when the age passes them by
  if (old) { B(w).splice(B(w).indexOf(old), 1); return; }
  // homes are rebuilt in the newest style until only TOWN_HOME_MIX of them keep the style before it
  const homeKinds = HOME_TYPES.filter((h) => can(h, stage, era)), newest = HOME_TYPES.indexOf(homeKinds[homeKinds.length - 1]);
  const homes = all.filter((b) => BUILDINGS[b.type].home), older = homes.filter((b) => HOME_TYPES.indexOf(b.type) < newest).length;
  const keep = older > homes.length * CONFIG.TOWN_HOME_MIX ? newest : HOME_TYPES.indexOf(homeKinds[Math.max(0, homeKinds.length - 2)]);
  for (const b of all) {
    if (!b.built || b.ruin || !NEXT[b.type] || all.some((o) => o.replaces === b.id)) continue;
    if (BUILDINGS[b.type].home && HOME_TYPES.indexOf(b.type) >= keep) continue; // last era's homes may stay
    const next = NEXT[b.type].find((t) => can(t, stage, era) && !band.skip?.[t]); // a rebuild with no room waits, the rest go on
    if (next && (count(next) < wantOf(next, n, fields) || BUILDINGS[next].home || BUILDINGS[next].plaza || next === 'granary' || next === 'warehouse')) return replace(all, b.type, next, ring, b);
  }
  for (const [type, want] of CIVIC) {
    if (!can(type, stage, era) || band.skip?.[type]) continue;
    const have = count(type) + (NEXT[type] || []).reduce((a, t) => a + count(t), 0) + (NEXT[NEXT[type]?.[0]] || []).reduce((a, t) => a + count(t), 0);
    if (have < want(n, fields, stage)) return ring(type);
  }
}
const wantOf = (type, n, fields) => { const c = CIVIC.find(([t]) => t === type); return c ? c[1](n, fields) : 1; };
function replace(all, from, to, ring, old = all.find((b) => b.type === from && b.built)) {
  if (!old) return null;
  const b = ring(to);
  if (b) { b.replaces = old.id; b.owners = [...(old.owners || [])]; }
  return b;
}
// better farming in later eras (plough, rotation, machines, fertiliser)
const farmMul = (band) => 1 + eraOf(band) * CONFIG.ERA_FARM_MUL;

// ---------- the daily town step (called from bandDay) ----------
export function townDay(w, band, members, rng, bus) {
  w.state.nextBuildingId ||= 1;
  if (!band.settled) {
    band.stayDays = (band.stayDays || 0) + 1;
    if (band.stayDays >= CONFIG.SETTLE_DAYS && members.length >= CONFIG.SETTLE_MIN_PEOPLE && band.poorDays < 2) {
      band.settled = w.tick;
      band.color = townColor(band);
      for (const p of members) addLog(w, p, 'settled', { band: band.name });
      if (bus) bus.emit('settled', { band: band.id, x: band.campX, y: band.campY });
    } else return;
  }
  const need = assignHomes(w, band, members);
  plan(w, band, members, rng, need);
  const mine = buildingsOf(w, band).filter((b) => b.built);
  // a well is the town's water; docks bring in fish
  const well = mine.find((b) => b.type === 'well');
  if (well) band.water = [well.x, well.y];
  band.store += mine.filter((b) => b.type === 'dock').length * CONFIG.DOCK_KCAL_DAY;
  fieldsDay(w, band);
  const stage = stageOf(w, band);
  // knowledge: people, schools, libraries and universities; enough of it opens the next era
  let mul = 1;
  for (const b of mine) mul += BUILDINGS[b.type].know || 0;
  band.know = (band.know || 0) + members.length * CONFIG.KNOW_PER_PERSON_DAY * mul;
  const era = eraOf(band);
  if (era + 1 < ERAS.length && band.know >= CONFIG.ERA_KNOW[era] && stage >= ERA_STAGE[era + 1]) {
    band.era = era + 1;
    if (bus) bus.emit('townEra', { band: band.id, era: ERAS[band.era], x: band.campX, y: band.campY });
  }
  if (stage !== (band.stage || 0)) {
    if (stage > (band.stage || 0) && bus) bus.emit('townGrew', { band: band.id, stage: STAGES[stage], x: band.campX, y: band.campY });
    band.stage = stage;
  }
}
// a town keeps more people before it sends colonists as it grows into later eras
export const townSplitSize = (band) => CONFIG.TOWN_SPLIT_SIZE + eraOf(band) * CONFIG.TOWN_SPLIT_PER_ERA;
export const hasGranary = (w, band) => band.settled && buildingsOf(w, band).some((b) => (b.type === 'granary' || b.type === 'warehouse') && b.built);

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
    // timber for wooden buildings and early eras, stone after; without it builders make do, slower
    const d = BUILDINGS[site.type], mat = d.wood || eraOf(band) < E.classical ? 'wood' : 'stone', need = hours * CONFIG.BUILD_MATERIAL_PER_HOUR;
    let speed = 1;
    if ((band[mat] || 0) >= need) band[mat] -= need; else speed = CONFIG.NO_MATERIAL_SPEED;
    site.work += hours * speed * (1 + skillLevel / 10) * (1 + eraOf(band) * CONFIG.ERA_BUILD_MUL); // tools and machines build faster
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
    const mills = Math.min(2, buildingsOf(w, band).filter((b) => b.type === 'windmill' && b.built).length);
    const yieldK = Math.min(site.grow, CONFIG.CROP_GROW_DAYS) / CONFIG.CROP_GROW_DAYS * CONFIG.FIELD_KCAL * (0.7 + skillLevel / 20) * farmMul(band) * (1 + mills * CONFIG.MILL_BONUS);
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
  const [cx, cy] = center(h), d = BUILDINGS[h.type];
  return Math.hypot(p.x - cx, p.y - cy) <= Math.max(1.6, d.w * 0.8) ? CONFIG.FIRE_WARMTH + d.warmth : null;
}
export const homeSpot = (h) => [h.x + (BUILDINGS[h.type].w >> 1), h.y + (BUILDINGS[h.type].h >> 1)];

// Lava destroys buildings; fire burns wooden ones down to the ground.
export function hazardsDay(w) {
  const s = w.size, t = w.tiles, list = B(w);
  for (let k = list.length - 1; k >= 0; k--) {
    const b = list[k], d = BUILDINGS[b.type];
    if (!d) { list.splice(k, 1); continue; }
    const i = (b.y + (d.h >> 1)) * s + b.x + (d.w >> 1);
    if (t.lava[i] || (d.wood && t.fire[i])) {
      if (b.type === 'field') { b.grow = 0; b.sown = false; if (!t.lava[i]) continue; }
      list.splice(k, 1);
    }
  }
  for (const b of list) if (!w.state.bands.some((x) => x.id === b.band)) b.ruin = (b.ruin || 0) + 1;
  for (let k = list.length - 1; k >= 0; k--) if (list[k].ruin > CONFIG.RUIN_DAYS) list.splice(k, 1);
}
export { plan as planTown }; // headless checks grow a town step by step
