// Settlements and buildings (section 12) and the first economy (section 13). A band that has found a
// place to stay settles: its camp fire becomes the plaza, a planner lays out lots and the people build
// them. Towns grow like WorldBox ones: houses scattered around the plaza with trees between them, a
// winding road from every door that joins the roads already there, public buildings near the plaza,
// farmland in one patch outside, docks on the water and mines by the rock.
// Towns gather knowledge and move through nine eras, from stone huts to glass towers. Homes are
// rebuilt where they stand, the centre first and in the newest style, so an old town keeps its shape
// while it grows up (Decision 2026-12-22 Fast history).
import { CONFIG } from './config.js';
import { BIOME, MINERAL, MINERALS } from './data.js';
import { hash01 } from './rng.js';
import { WATER, DECAL, TICKS_PER_DAY, TICKS_PER_HOUR, touch, markChunk } from './world.js';
import { alive, ageOf, addLog } from './entities.js';
import { hurt } from './body.js';
import { dayTemp } from './climate.js';
import { search, findPath } from './path.js';
import { GOODS, bill, canPay, pay, gain, refund } from './materials.js';

export const ERAS = ['stone', 'bronze', 'iron', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'contemporary'];
export const STAGES = ['camp', 'hamlet', 'village', 'town', 'city', 'great_city', 'metropolis'];
const E = Object.fromEntries(ERAS.map((e, i) => [e, i]));
const S = Object.fromEntries(STAGES.map((e, i) => [e, i]));
// the least stage a town must have reached to enter each era
export const ERA_STAGE = [0, S.hamlet, S.village, S.village, S.town, S.town, S.city, S.city, S.city];

// w, h: footprint in tiles. work: builder hours. stage, era: needed. home: households it holds.
// up: the building it replaces when the town can afford better. know: research bonus.
// wood: can burn, built of timber until the industrial age (materials.js: what everything takes; free: nothing).
// staff: whose place of work it is, and for how many of them (skills.js). plaza: stands on the camp fire. near: placing rule ('edge', 'rock', 'shore').
// Ends of a type: until (the age that takes it down), last (a type of home: rebuilt after it), begun (no new one after it, but it stays: a town of cars does not start a castle).
export const BUILDINGS = {
  // homes, from the first hut to glass towers (all but the hut on the same 3x3 lot, so each can be
  // rebuilt into the next where it stands)
  hut: { w: 2, h: 2, work: 24, warmth: 8, stage: 0, era: 0, home: 1, wood: true, last: E.bronze },
  house: { w: 3, h: 3, work: 60, warmth: 13, stage: S.hamlet, small: E.iron, era: 0, home: 1, wood: true },
  stone_house: { w: 3, h: 3, work: 90, warmth: 15, stage: S.village, era: E.classical, home: 2, last: E.renaissance },
  townhouse: { w: 3, h: 3, work: 120, warmth: 16, stage: S.town, era: E.renaissance, home: 3, last: E.renaissance },
  tenement: { w: 3, h: 3, work: 170, warmth: 17, stage: S.town, era: E.industrial, home: 4 },
  apartment: { w: 3, h: 3, work: 240, warmth: 18, stage: S.city, era: E.modern, home: 6 },
  tower: { w: 3, h: 3, work: 360, warmth: 18, stage: S.great_city, era: E.contemporary, home: 9 },
  // food, water and storage
  storage_pit: { w: 2, h: 2, work: 12, stage: 0, era: 0, free: true },
  granary: { w: 3, h: 3, work: 80, stage: S.hamlet, era: 0, wood: true, up: 'storage_pit' },
  warehouse: { w: 4, h: 4, work: 200, stage: S.city, era: E.industrial, up: 'granary', staff: ['worker', 3] },
  field: { w: 3, h: 3, work: 8, stage: 0, era: 0, free: true },
  well: { w: 2, h: 2, work: 30, stage: S.hamlet, era: 0, until: E.industrial },
  windmill: { w: 3, h: 3, work: 110, stage: S.village, era: E.iron, until: E.modern, wood: true, near: 'edge' },
  dock: { w: 3, h: 3, work: 80, stage: S.hamlet, era: 0, wood: true, near: 'shore', staff: ['fisher', 2] },
  mine: { w: 3, h: 3, work: 90, stage: S.village, era: E.bronze, near: 'rock', know: 0.1 },
  // the plaza
  bonfire: { w: 2, h: 2, work: 4, stage: 0, era: 0, plaza: true, free: true },
  fountain: { w: 3, h: 3, work: 90, stage: S.town, small: E.renaissance, era: E.classical, plaza: true, up: 'bonfire' },
  // faith
  shrine: { w: 2, h: 2, work: 50, stage: S.hamlet, era: 0, staff: ['priest', 1] },
  temple: { w: 4, h: 4, work: 200, stage: S.town, era: E.classical, begun: E.renaissance, up: 'shrine', staff: ['priest', 2] },
  cathedral: { w: 5, h: 6, work: 420, stage: S.city, era: E.medieval, begun: E.industrial, up: 'temple', staff: ['priest', 3] },
  // trade, crafts, order
  market: { w: 4, h: 4, work: 110, stage: S.village, era: E.bronze, wood: true, staff: ['merchant', 4] },
  blacksmith: { bare: true, w: 3, h: 3, work: 90, stage: S.village, era: E.bronze, until: E.modern, know: 0.05 },
  watchtower: { w: 2, h: 2, work: 70, stage: S.village, era: E.iron, until: E.industrial, wood: true, near: 'edge' },
  barracks: { w: 4, h: 3, work: 150, stage: S.town, era: E.iron },
  castle: { w: 7, h: 6, work: 520, stage: S.town, era: E.medieval, begun: E.renaissance },
  town_hall: { w: 4, h: 4, work: 240, stage: S.town, era: E.renaissance, staff: ['clerk', 4] },
  // knowledge and health
  school: { w: 3, h: 3, work: 110, stage: S.town, era: E.classical, know: 0.3, staff: ['teacher', 2] },
  library: { w: 4, h: 3, work: 180, stage: S.town, era: E.medieval, know: 0.4, staff: ['teacher', 1] },
  university: { w: 6, h: 4, work: 360, stage: S.city, era: E.renaissance, know: 0.6, staff: ['teacher', 5] },
  hospital: { w: 4, h: 4, work: 280, stage: S.city, era: E.industrial, staff: ['healer', 4] },
  // industry and the modern city
  factory: { w: 5, h: 4, work: 260, stage: S.town, era: E.industrial, near: 'edge', know: 0.1, staff: ['worker', 10] },
  power_plant: { w: 5, h: 5, work: 320, stage: S.city, era: E.modern, near: 'edge', staff: ['worker', 5] },
  office: { w: 3, h: 3, work: 260, stage: S.city, era: E.modern, know: 0.1, staff: ['clerk', 8] },
  skyscraper: { w: 4, h: 4, work: 560, stage: S.great_city, era: E.contemporary, know: 0.15, staff: ['clerk', 14] },
  stadium: { w: 7, h: 6, work: 520, stage: S.great_city, era: E.modern, near: 'edge' },
  park: { w: 4, h: 4, work: 50, stage: S.city, era: E.industrial },
};
for (const [id, d] of Object.entries(BUILDINGS)) d.id = id;
export const HOME_TYPES = Object.keys(BUILDINGS).filter((k) => BUILDINGS[k].home);
// The ages from which a type is built in a new style (building_art.js, building_late.js). A building whose own
// age lies before the latest of them, or of a type nobody builds any more (last), is out of date: it is renovated.
const STYLES = { house: [2, 3, 6, 7, 8], tenement: [7, 8], apartment: [8], granary: [2, 3, 6, 7], dock: [2, 4, 6, 7], mine: [6], market: [6, 7], barracks: [6, 7], school: [3, 6, 7], shrine: [3, 7], watchtower: [4], windmill: [3], hospital: [7], town_hall: [6], university: [6], fountain: [5] };
const style = (type, era) => (STYLES[type] || []).filter((e) => e <= era).length;
export const outdated = (b, era) => BUILDINGS[b.type].last < era || style(b.type, b.era || 0) < style(b.type, era);
// Whose place of work a building is, and for how many of them; the port of a modern town has dockers instead of fishermen.
export const staffOf = (type, era) => { const s = BUILDINGS[type].staff; return s && type === 'dock' && era >= E.industrial ? ['worker', s[1]] : s; };
// Households a home holds; from the industrial age on even a small house is built for two.
export const roomFor = (type, era) => BUILDINGS[type].home + (type === 'house' && era >= E.industrial ? 1 : 0);
const NEXT = {}; // type -> the types that replace it
for (const [id, d] of Object.entries(BUILDINGS)) if (d.up) (NEXT[d.up] ||= []).push(id);

// How many of each building a town wants (n people, f fields). Order is priority.
const CIVIC = [
  ['well', (n) => Math.min(3, 1 + Math.floor(n / 70))],
  ['blacksmith', () => 1],
  ['dock', (n) => 1 + Math.floor(n / 120)],
  ['shrine', () => 1],
  ['market', (n) => 1 + Math.floor(n / 180)],
  ['windmill', (n, f) => Math.min(4, Math.ceil(f / 5))],
  ['mine', (n) => 1 + Math.floor(n / 160)],
  ['watchtower', (n) => Math.min(4, 1 + Math.floor(n / 60))],
  ['school', (n) => 1 + Math.floor(n / 160)],
  ['castle', () => 1],
  ['barracks', () => 1],
  ['town_hall', () => 1],
  ['library', () => 1],
  ['factory', (n) => Math.max(1, Math.min(4, Math.floor(n / 80)))],
  ['university', () => 1],
  ['hospital', (n) => 1 + Math.floor(n / 220)],
  ['office', (n) => Math.min(8, Math.floor(n / 45))],
  ['power_plant', () => 1],
  ['park', (n) => 1 + Math.floor(n / 110)],
  ['skyscraper', (n) => Math.min(8, Math.floor(n / 50))],
  ['stadium', () => 1],
];

// Kingdom colours for roofs and flags (WorldBox shows each town in its kingdom's colour).
const COLORS = ['#d33ad6', '#d8443a', '#3a7ad8', '#e0b030', '#2aa6a0', '#e07a2a', '#8a4ad8', '#4aa83a', '#d85a8a', '#5a5ad0'];
export const townColor = (band) => band.color || COLORS[(band.id * 7) % COLORS.length];
export const eraOf = (band) => band.era || 0;
const can = (type, stage, era) => { const d = BUILDINGS[type]; return (d.stage <= stage || d.small <= era) && d.era <= era && !(d.until <= era) && !(d.last < era) && !(d.begun < era); }; // small: from that age on even the smallest place has one
const isHome = (b) => !!BUILDINGS[b.type]?.home;

// ---------- the register: buildings by town and by id, and the tiles they stand on ----------
// tiles.building holds a building's id on its footprint, -1 - id on a field, -1 where nothing stands.
const B = (w) => (w.state.buildings ||= []);
function index(w) {
  const list = B(w);
  if (w._bix && w._bix.list === list) return w._bix;
  const ix = (w._bix = { list, byBand: new Map(), byId: new Map() });
  for (const b of list) enter(ix, b);
  if (!w.state.townMap) { // a save from before towns kept their tiles
    w.state.townMap = 1; w.tiles.building.fill(-1);
    for (const b of list) mark(w, b, true);
  }
  return ix;
}
function enter(ix, b) { ix.byId.set(b.id, b); let l = ix.byBand.get(b.band); if (!l) ix.byBand.set(b.band, (l = [])); l.push(b); }
function footprint(w, b, fn, type = b.type) { const d = BUILDINGS[type], s = w.size; for (let y = Math.max(0, b.y); y < Math.min(s, b.y + d.h); y++) for (let x = Math.max(0, b.x); x < Math.min(s, b.x + d.w); x++) fn(y * s + x, x, y); }
function mark(w, b, on, type = b.type) {
  const t = w.tiles.building, v = b.type === 'field' ? -1 - b.id : b.id;
  if (BUILDINGS[type]) footprint(w, b, (i) => { if (on) t[i] = v; else if (t[i] === v) t[i] = -1; }, type);
}
// Roads and yards are painted into the map's chunks: the chunks around a changed spot redraw.
function repaint(w, x, y, m = 1) { const s = w.size, c = (v) => Math.max(0, Math.min(s - 1, v)); for (const yy of [y - m, y + m]) for (const xx of [x - m, x + m]) markChunk(w, c(yy) * s + c(xx)); }
const repaintLot = (w, b) => { const d = BUILDINGS[b.up || b.type]; if (d) repaint(w, b.x + (d.w >> 1), b.y + (d.h >> 1), (Math.max(d.w, d.h) >> 1) + 2); };
function add(w, b) { enter(index(w), b); B(w).push(b); mark(w, b, true); repaintLot(w, b); return b; }
function remove(w, b) {
  const ix = index(w), l = ix.byBand.get(b.band), k = B(w).indexOf(b);
  if (k >= 0) B(w).splice(k, 1);
  if (l) l.splice(l.indexOf(b), 1);
  ix.byId.delete(b.id); mark(w, b, false, b.up || b.type); repaintLot(w, b);
}
const NONE = [];
export const townById = (w, id) => (id ? w.state.bands.find((b) => b.id === id) || null : null);
export const buildingsOf = (w, band) => index(w).byBand.get(band.id) || NONE;
export const building = (w, id) => index(w).byId.get(id) || null;
const fieldAt = (w, i) => (w.tiles.building[i] < -1 ? building(w, -1 - w.tiles.building[i]) : null);
const sizeOf = (b) => BUILDINGS[b.up || b.type];
const center = (b) => [b.x + sizeOf(b).w / 2, b.y + sizeOf(b).h / 2];

export function stageOf(w, band) {
  let homes = 0, storage = false;
  for (const b of buildingsOf(w, band)) if (b.built) { if (isHome(b)) homes++; else if (b.type === 'storage_pit' || b.type === 'granary' || b.type === 'warehouse') storage = true; }
  const n = band.members.length, P = CONFIG.STAGE_PEOPLE;
  if (homes < CONFIG.HAMLET_HOMES) return 0;
  if (n < P[2] || !storage) return 1;
  let s = 2;
  while (s < 6 && n >= P[s + 1] && (s < 5 || eraOf(band) >= E.industrial)) s++;
  return s;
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
  const homes = buildingsOf(w, band).filter(isHome);
  const heads = new Map();
  for (const p of members) { const h = headOf(w, p); p.homeId = null; if (h !== null) { let l = heads.get(h); if (!l) heads.set(h, (l = [])); l.push(p); } }
  const at = new Map(); // household -> its home
  for (const h of homes) {
    h.owners ||= h.owner != null ? [h.owner] : []; delete h.owner;
    h.owners = h.owners.filter((o) => heads.has(o) && !at.get(o)?.built);
    for (const o of h.owners) at.set(o, h);
  }
  const need = [];
  for (const [head, people] of heads) {
    const home = at.get(head);
    if (home?.built) { for (const p of people) p.homeId = home.id; continue; }
    if (!home) need.push(head); // otherwise their home is being built
  }
  let k = need.length - 1;
  for (const home of homes) { // free places in built homes
    if (!home.built || home.ruin) continue;
    while (k >= 0 && home.owners.length < roomFor(home.type, home.era || 0)) {
      home.owners.push(need[k]);
      for (const p of heads.get(need[k])) p.homeId = home.id;
      need.splice(k--, 1);
    }
  }
  return need;
}

// ---------- roads ----------
// band.roads: a tree of road tiles, each with the tile that comes next on the way to the plaza.
// tiles.road: 1 a road, 2 the plaza, 3 a town wall.
const WALL = 3, isRoad = (v) => v === 1 || v === 2;
export const onPlaza = (band, x, y) => Math.hypot(x - band.campX, y - band.campY) <= CONFIG.PLAZA_RADIUS;
function clearTile(w, i, veg = 10, band = null) { // band: who fells the tree and keeps some of its timber
  const t = w.tiles;
  if (!t.treeAge[i] && t.vegDensity[i] <= veg) return;
  if (band && t.treeAge[i] >= CONFIG.CHOP_MIN_AGE) gain(band, 0, CONFIG.TREE_WOOD * CONFIG.DIG_SHARE);
  t.treeAge[i] = 0; t.vegDensity[i] = Math.min(t.vegDensity[i], veg); touch(w, i);
}
// A tree comes down; returns the timber it gives. ago: ticks since, for one of which only the stump is left.
export function fellTree(w, i, ago = 0) {
  const age = w.tiles.treeAge[i]; clearTile(w, i, 20);
  (w.state.felled ||= []).push({ x: i % w.size, y: (i / w.size) | 0, tick: w.tick - ago }); // a falling tree, drawn for a moment
  if (w.state.felled.length > 40) w.state.felled.shift();
  return CONFIG.TREE_WOOD * Math.min(1, age / CONFIG.TREE_MATURE_YEARS);
}
// A load for the town's store: stone to build with, metal, or ore for the smiths.
export function stow(band, m, n) {
  const M = MINERALS[m];
  if (M.gives === 'stone') gain(band, 1, n); else if (M.gives > 0) gain(band, 2, n * M.gives); else { band.ores ||= {}; band.ores[M.id] = (band.ores[M.id] || 0) + n; }
}
// A rock in the way of a house or a street is broken up by the builders.
function dig(w, band, i) {
  const t = w.tiles;
  if (!t.resource[i]) return;
  if (band) stow(band, t.resource[i] - 1, t.resourceAmount[i] * (MINERALS[t.resource[i] - 1].ore ? 1 : CONFIG.DIG_SHARE)); // nobody throws ore away
  t.resource[i] = 0; t.resourceAmount[i] = 0; markChunk(w, i);
}
const byPlaza = (band, x, y) => Math.hypot(x - band.campX, y - band.campY) <= CONFIG.PLAZA_RADIUS + 1.6;
function plaza(w, band) { // the open square around the fire
  const R = Math.ceil(CONFIG.PLAZA_RADIUS) + 2, s = w.size;
  for (let y = band.campY - R; y <= band.campY + R; y++) for (let x = band.campX - R; x <= band.campX + R; x++) {
    if (x < 0 || y < 0 || x >= s || y >= s || !byPlaza(band, x, y) || w.tiles.waterType[y * s + x]) continue;
    clearTile(w, y * s + x); if (!onPlaza(band, x, y)) continue; dig(w, band, y * s + x);
    w.tiles.road[y * s + x] = 2; repaint(w, x, y);
  }
  band.roads ||= { i: [], n: [] };
  // a river through the square: a part nobody can walk to from the fire gets a bridge, or is given up
  let near = onFoot(w, band, R);
  for (let y = band.campY - R; y <= band.campY + R; y++) for (let x = band.campX - R; x <= band.campX + R; x++) {
    const i = y * s + x;
    if (x < 0 || y < 0 || x >= s || y >= s || !onPlaza(band, x, y) || w.tiles.road[i] !== 2 || near.has(i)) continue;
    const path = roadFrom(w, i, { goal: (j) => near.has(j) && w.tiles.road[j] === 2 });
    if (path) { layRoad(w, band, i, path); near = onFoot(w, band, R); } else w.tiles.road[i] = 0;
  }
}
// The tiles people can always walk to from the plaza without going further than R tiles from it: rivers
// freeze and swell, so only a bridge counts, or with wade also water that is shallow now.
export function onFoot(w, band, R, wade = false) {
  const s = w.size, t = w.tiles, at = band.campY * s + band.campX, seen = new Set([at]);
  const open = (j) => t.road[j] > 0 || (t.waterType[j] === WATER.NONE ? t.height[j] >= CONFIG.SEA_LEVEL && !t.lava[j] : wade && t.waterType[j] === WATER.FRESH && t.waterDepth[j] <= CONFIG.WADE_DEPTH);
  for (const c of seen) for (const j of [c - 1, c + 1, c - s, c + s]) if (!seen.has(j) && j >= 0 && j < w.n && Math.abs(j % s - band.campX) <= R && Math.abs(((j / s) | 0) - band.campY) <= R && open(j)) seen.add(j);
  return seen;
}
// The way from a door to the nearest road: around houses, not right beside another road, over a
// narrow river on a bridge, a little crooked everywhere. lot: the ground of the house it is for, kept clear.
function roadFrom(w, start, { cap = CONFIG.ROAD_NODE_CAP, far = null, lot = null, goal = null } = {}) {
  const t = w.tiles, s = w.size;
  const beside = (i) => isRoad(t.road[i - 1]) || isRoad(t.road[i + 1]) || isRoad(t.road[i - s]) || isRoad(t.road[i + s]);
  const cost = (i) => {
    if (lot) { const x = i % s - lot.x, y = ((i / s) | 0) - lot.y; if (x >= 0 && y >= 0 && x < lot.w && y < lot.h) return Infinity; }
    if (t.road[i]) return t.road[i] === WALL ? 4 : 0.3; // a road through the wall opens a gate
    if (t.building[i] > 0 || t.lava[i]) return Infinity;
    if (t.waterType[i] !== WATER.NONE) return t.waterType[i] === WATER.FRESH && t.height[i] >= CONFIG.SEA_LEVEL ? (t.waterFlow[i] ? 5 : 9) : Infinity;
    if (t.height[i] < CONFIG.SEA_LEVEL) return Infinity;
    return 1 + hash01(i % s, (i / s) | 0, 31) * 1.1 + (t.building[i] < -1 ? 6 : 0) + (t.biome[i] === BIOME.mountain ? 2 : 0) + (beside(i) ? 1.3 : 0) + (t.resource[i] ? 3 : 0);
  };
  if (start < 0 || start >= w.n || cost(start) === Infinity) return null;
  const h = far ? (i) => Math.hypot(i % s - far[0], ((i / s) | 0) - far[1]) * 0.9 : undefined;
  return search(w, start, goal || (far ? (i) => t.road[i] === 2 && Math.hypot(i % s - far[0], ((i / s) | 0) - far[1]) <= CONFIG.PLAZA_RADIUS + 1 : (i) => isRoad(t.road[i])), cost, cap, h, (i) => t.waterType[i] !== WATER.NONE && !t.road[i]); // a river is crossed on a bridge, never between two of its corners
}
function layRoad(w, band, start, path) {
  const t = w.tiles, all = [start, ...path];
  for (let k = 0; k < all.length - 1; k++) {
    const i = all[k];
    if (isRoad(t.road[i])) continue; // already a road: joins it
    t.road[i] = 1; band.roads.i.push(i); band.roads.n.push(all[k + 1]); clearTile(w, i, 10, band); dig(w, band, i); repaint(w, i % w.size, (i / w.size) | 0);
    const f = fieldAt(w, i); if (f) remove(w, f); // rarely, a road goes through a field
  }
  band.roadsV = (band.roadsV || 0) + 1;
}
function dropRoads(w, band) {
  dropWall(w, band);
  if (!band.roads) return;
  for (const i of band.roads.i) { w.tiles.road[i] = 0; markChunk(w, i); }
  const R = Math.ceil(CONFIG.PLAZA_RADIUS), s = w.size;
  for (let y = band.campY - R; y <= band.campY + R; y++) for (let x = band.campX - R; x <= band.campX + R; x++) if (x >= 0 && y >= 0 && x < s && y < s && onPlaza(band, x, y)) { w.tiles.road[y * s + x] = 0; markChunk(w, y * s + x); }
  band.roads = null;
}
// Medieval and renaissance towns stand behind a ring wall with a gate on each side, and one wherever a road
// passes. Masons raise it stone by stone, a stretch a day. When the town has outgrown it a new one goes up
// further out, and only then the old one comes down; in the industrial age its stone goes into houses.
function takeDown(w, band, list) { let n = 0; for (const i of list || []) if (w.tiles.road[i] === WALL) { w.tiles.road[i] = 0; n++; } if (n) refund(band, [0, n * CONFIG.WALL_STONE, 0], CONFIG.SALVAGE); }
// The ring that stands: the old one until the new one is closed.
export const rampart = (band) => (band.wallOld?.length ? band.wallOld : band.wall) || [];
function dropWall(w, band) { takeDown(w, band, band.wall); takeDown(w, band, band.wallOld); band.wall = band.gates = band.wallOld = band.wallTodo = null; band.wallR = 0; }
function townWall(w, band) {
  if (band.alarm) return; // not under the eyes of the enemy
  const era = eraOf(band), step = CONFIG.WALL_STEP, s = w.size, t = w.tiles, cx = band.campX, cy = band.campY;
  if (era < E.medieval || era > E.renaissance || (band.stage || 0) < S.town) { if (band.wallR) dropWall(w, band); return; }
  const open = (i) => !t.road[i] && t.building[i] <= 0 && t.waterType[i] === WATER.NONE && t.height[i] >= CONFIG.SEA_LEVEL && !t.lava[i];
  if (!band.wallTodo?.length) {
    if (band.wallOld) { takeDown(w, band, band.wallOld); band.wallOld = null; }
    const R = Math.ceil((band.reach + 1) / step) * step;
    if (R <= (band.wallR || 0)) return;
    const turn = (hash01(band.id, 5, 5) - 0.5) * 0.8, ring = [], best = Array.from({ length: 8 }, () => [Infinity, -1]);
    for (let y = Math.max(1, cy - R - 1); y <= Math.min(s - 2, cy + R + 1); y++) for (let x = Math.max(1, cx - R - 1); x <= Math.min(s - 2, cx + R + 1); x++) {
      const i = y * s + x, a = (Math.atan2(y - cy, x - cx) - turn) / (Math.PI / 2), side = Math.round(a), off = (a - side) * (Math.PI / 2) * R;
      if (Math.abs(Math.hypot(x - cx, y - cy) - R) > 0.6 || Math.abs(off) < 1.6 || !open(i)) continue;
      ring.push([a, i]);
      const g = ((side + 4) % 4) * 2 + (off > 0 ? 1 : 0); if (Math.abs(off) < best[g][0]) best[g] = [Math.abs(off), i];
    }
    if (!ring.length) return;
    band.wallOld = band.wall || null; band.wall = []; band.wallR = R; band.wallTodo = ring.sort((p, q) => p[0] - q[0]).map(([, i]) => i);
    band.gates = best.filter(([d]) => d < 5).map(([, i]) => i);
  }
  // one stretch, for as much as half of the stone that lies ready
  for (let n = Math.min(CONFIG.WALL_TILES_DAY, Math.floor((band.stone || 0) / 2 / CONFIG.WALL_STONE)); n > 0 && band.wallTodo.length; n--) {
    const i = band.wallTodo.shift(), x = i % s, y = (i / s) | 0;
    if (!open(i)) continue;
    const f = fieldAt(w, i); if (f) remove(w, f);
    pay(band, [0, CONFIG.WALL_STONE, 0]); t.road[i] = WALL; band.wall.push(i); dig(w, band, i);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.hypot(dx, dy) < 2.3 && x + dx >= 0 && y + dy >= 0 && x + dx < s && y + dy < s) clearTile(w, (y + dy) * s + x + dx, 60); // a clear strip on both sides
  }
}
// the tiles around a lot where its door can open: below it first, then the sides, then behind
function doorsOf(w, b, d) {
  const s = w.size, out = [];
  for (const [x, y] of [[b.x + (d.w >> 1), b.y + d.h], [b.x + d.w, b.y + d.h - 1], [b.x - 1, b.y + d.h - 1], [b.x + (d.w >> 1), b.y - 1]]) if (x > 0 && y > 0 && x < s - 1 && y < s - 1) out.push(y * s + x);
  return out;
}
// The door of a building at (x, y) and the way from it to the nearest road, or null when none can be made.
function approach(w, x, y, d) {
  for (const door of doorsOf(w, { x, y }, d)) {
    if (d.near === 'shore' && w.tiles.waterType[door] !== WATER.NONE) continue;
    const road = isRoad(w.tiles.road[door]) ? [] : roadFrom(w, door, { lot: { x, y, w: d.w, h: d.h } });
    if (road) return { door, road };
  }
  return null;
}
// A road between two towns of one kingdom, from plaza to plaza. Each keeps the half that leads to its own
// plaza; band.outs: where those halves begin, for the carts.
export function linkTowns(w, a, b) {
  if (!a.roads || !b.roads) return false;
  const s = w.size, R = Math.ceil(CONFIG.PLAZA_RADIUS), off = (i) => Math.hypot(i % s - b.campX, ((i / s) | 0) - b.campY);
  let start = -1;
  for (let y = a.campY - R; y <= a.campY + R; y++) for (let x = a.campX - R; x <= a.campX + R; x++) { const i = y * s + x; if (w.tiles.road[i] === 2 && (start < 0 || off(i) < off(start))) start = i; }
  const path = start < 0 ? null : roadFrom(w, start, { cap: CONFIG.ROAD_LINK_CAP, far: [b.campX, b.campY] });
  if (!path || path.length < 4) return false;
  const all = [start, ...path], m = all.length >> 1;
  layRoad(w, a, all[m], all.slice(0, m).reverse());
  b.roads.i.push(all[m]); b.roads.n.push(all[m + 1]); // the step where the halves meet
  layRoad(w, b, all[m + 1], all.slice(m + 2));
  (a.outs ||= []).push(all[m]); (b.outs ||= []).push(all[m]);
  return true;
}

// ---------- lots ----------
// Free for a building: dry land, no road and no other building (fields may be built over).
function free(w, x, y, bw, bh, o = {}) {
  const s = w.size, t = w.tiles;
  if (x < 2 || y < 3 || x + bw >= s - 2 || y + bh >= s - 3) return false;
  for (let yy = y; yy < y + bh; yy++) for (let xx = x; xx < x + bw; xx++) {
    const i = yy * s + xx, b = t.building[i];
    if (b > 0 && b !== o.self) return false;
    if (b < -1 && o.keepFields) return false;
    if (t.lava[i] || (t.road[i] === WALL ? o.keepFields : (t.road[i] || t.decals[i] & DECAL.TORN) && !o.plaza)) return false; // houses may be built over the old wall, fields not
    if (t.waterType[i] !== WATER.NONE || t.height[i] < CONFIG.SEA_LEVEL) return false;
  }
  return true;
}
const count = (w, x, y, bw, bh, r, test) => { const s = w.size; let n = 0; for (let yy = Math.max(0, y - r); yy < Math.min(s, y + bh + r); yy++) for (let xx = Math.max(0, x - r); xx < Math.min(s, x + bw + r); xx++) if (test(yy * s + xx)) n++; return n; };
export const reachOf = (w, band) => { // how far from the plaza the town's houses stand, in tiles
  let r = CONFIG.PLAZA_RADIUS + 2;
  for (const b of buildingsOf(w, band)) if (b.type !== 'field' && !BUILDINGS[b.type].near) { const [x, y] = center(b); r = Math.max(r, Math.hypot(x - band.campX, y - band.campY) + 1.5); }
  return r;
};

const quarter = (x, y) => (y >> 3) * 1000 + (x >> 3); // band.away: the parts of town builders could not get to lately
// The best lots for a building, best first: [score, x, y].
function lots(w, band, type, d) {
  const s = w.size, t = w.tiles, cx = band.campX, cy = band.campY, R = band.reach || CONFIG.PLAZA_RADIUS + 2, field = type === 'field';
  const lot = type === 'hut' ? 3 : d.w, lotH = type === 'hut' ? 3 : d.h; // a hut gets the lot of the house it will become
  const lim = Math.ceil(d.near === 'shore' ? R + CONFIG.DOCK_RANGE : d.near === 'rock' ? R + 16 : R + (field ? 12 : 9)), out = [];
  const short = band.store < band.members.length * CONFIG.BAND_KCAL_PER_HEAD_DAY * CONFIG.FARMLAND_KEPT_DAYS;
  const seas = new Map(), sea = (i) => { // is this the sea or a big lake, or a pond nobody can sail far on
    let big = seas.get(i); if (big !== undefined) return big;
    const body = [i], seen = new Set(body); for (let k = 0; k < body.length && body.length < 300; k++) for (const j of [body[k] - 1, body[k] + 1, body[k] - s, body[k] + s]) if (!seen.has(j) && (t.waterType[j] === WATER.SALT || (t.waterType[j] === WATER.FRESH && !t.waterFlow[j]))) { seen.add(j); body.push(j); }
    big = body.length >= 300; for (const j of body) seas.set(j, big); return big;
  };
  const taken = (i) => t.building[i] > 0, foot = field && onFoot(w, band, lim + 4, true);
  for (let y = Math.max(2, cy - lim); y <= Math.min(s - 6, cy + lim); y++) for (let x = Math.max(2, cx - lim); x <= Math.min(s - 6, cx + lim); x++) {
    // distance from the plaza to the lot (its nearest side), north and south stretched: sprites stand tall
    const dx = Math.max(x - cx, 0, cx - (x + lot - 1)), dy = Math.max(y - cy, 0, cy - (y + lotH - 1)), dist = Math.hypot(dx, dy * 1.1);
    if (dist > lim || dist < CONFIG.PLAZA_RADIUS + 1 || band.away?.[quarter(x, y)] > w.tick) continue;
    const jitter = hash01(x, y, band.id * 17 + 3);
    let v;
    if (d.near === 'shore') { // a pier over the water, reached from the bank
      const wet = count(w, x, y, d.w, d.h, 0, (i) => t.waterType[i] !== WATER.NONE && !t.road[i] && t.building[i] === -1), still = count(w, x, y, d.w, d.h, 0, (i) => t.waterType[i] === WATER.SALT || (t.waterType[i] === WATER.FRESH && !t.waterFlow[i]));
      if (wet < 9 || still < 9 || !count(w, x, y, d.w, d.h, 1, (i) => t.waterType[i] === WATER.NONE && t.height[i] >= CONFIG.SEA_LEVEL && t.building[i] === -1)) continue;
      const open = sea((y + 1) * s + x + 1); if (!open && dist > R + 16) continue;
      out.push([-dist + jitter * 2 + (open ? CONFIG.DOCK_SEA : 0), x, y]); continue; // to the open sea they go a longer way than to a pond
    }
    if (!free(w, x, y, lot, lotH, { keepFields: field })) continue;
    if (field) { // farmland outside the houses, field beside field
      if (dist < R - 1 || !foot.has((y + 1) * s + x + 1) || count(w, x, y, 3, 3, 1, taken)) continue; // not across a river without a bridge
      const beside = count(w, x, y, 3, 3, 1, (i) => t.building[i] < -1);
      v = -Math.abs(dist - R - 1) * 0.7 + beside * 0.8 + t.fertility[(y + 1) * s + x + 1] * 0.04 + jitter;
      if (count(w, x, y, 3, 3, 0, (i) => t.biome[i] === BIOME.mountain || t.biome[i] === BIOME.beach)) v -= 6;
      out.push([v, x, y]); continue;
    }
    if (count(w, x, y, lot, lotH, 1, taken)) continue; // a tile of ground between neighbours
    if (d.near === 'rock') { const n = count(w, x, y, d.w, d.h, 2, (i) => t.biome[i] === BIOME.mountain || (t.resource[i] > 0 && t.resourceAmount[i] > 0)); if (!n) continue; out.push([-dist * 0.6 + Math.min(n, 12) * 0.5 + jitter, x, y]); continue; }
    v = d.near === 'edge' ? -Math.abs(dist - R - 2.5) * 1.2 : d.home ? -Math.max(dist, 4.6) : -dist * 1.15;
    v += jitter * (d.home ? CONFIG.TOWN_SCATTER : 1.5); // scattered, not in rings
    const door = (y + lotH) * s + x + (lot >> 1);
    if (t.road[door]) v += 2; else if (t.road[door + s] || t.road[door - 1] || t.road[door + 1]) v += 1; // a door on a road
    if (d.home) { // no rows: a neighbour whose front stands on the very same line is worse
      const base = (y + lotH - 1) * s;
      for (const xx of [x - 2, x - 3, x + lot + 1, x + lot + 2]) if (xx > 0 && xx < s && taken(base + xx) && !taken(base + s + xx)) { v -= 2.5; break; }
      for (const yy of [y - 3, y - 2, y + lotH + 1, y + lotH + 2]) if (yy > 0 && yy < s && taken(yy * s + x + (lot >> 1))) { v -= 2.5; break; } // nor one right behind the other: a tall house hides the door behind it
      if (dist < CONFIG.PLAZA_RADIUS + 3) v -= 3; // the first row round the plaza is for public buildings
    }
    if (count(w, x, y, lot, lotH, 0, (i) => t.building[i] < -1)) { if (short) continue; v -= 7; } // farmland only when there is no other ground, and never while food is short
    v -= Math.min(6, count(w, x, y, lot, lotH, 0, (i) => t.resource[i] > 0) * 2); // rather not on the rocks the miners want
    out.push([v, x, y]);
  }
  return out.sort((a, b) => b[0] - a[0]);
}

function place(w, band, type) {
  const d = BUILDINGS[type], s = w.size;
  let at = null, road = null, start = -1;
  if (d.plaza) {
    const x = band.campX - ((d.w - 1) >> 1), y = band.campY - ((d.h - 1) >> 1);
    const old = buildingsOf(w, band).find((b) => BUILDINGS[b.type].plaza);
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) if (!at && (old || !(dx || dy)) && free(w, x + dx, y + dy, d.w, d.h, { plaza: true, self: old?.id })) at = [x + dx, y + dy]; // the fountain may stand a step aside, off a stream
    if (!at && !old) for (let r = 1; r <= 8 && !at; r++) for (let dy = -r; dy <= r && !at; dy++) for (let dx = -r; dx <= r; dx++) { // the camp sits on a shore or a stream: the plaza goes on the nearest dry spot
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !free(w, x + dx, y + dy, d.w, d.h, { plaza: true })) continue;
      dropRoads(w, band); band.campX += dx; band.campY += dy; plaza(w, band); at = [x + dx, y + dy]; break;
    }
    if (!at) return null;
  } else {
    const next = new Map(band.roads.i.map((i, k) => [i, band.roads.n[k]]));
    const steps = ({ door, road }) => { let i = road.length ? road[road.length - 1] : door, n = road.length; while (next.has(i) && n++ < 999) i = next.get(i); return byPlaza(band, i % s, (i / s) | 0) ? n : Infinity; };
    for (const [, x, y] of lots(w, band, type, d).slice(0, 12)) {
      const px = type === 'hut' ? x + (hash01(x, y, 5) < 0.5 ? 0 : 1) : x, py = type === 'hut' ? y + 1 : y; // the hut stands at the front of its lot
      if (type === 'field') { at = [x, y]; break; }
      const way = approach(w, px, py, d);
      if (way && steps(way) <= Math.hypot(px - band.campX, py - band.campY) * 2 + 8) { ({ door: start, road } = way); at = [px, py]; break; } // only where a road leads to the plaza without a long way round
    }
    if (!at) return null;
  }
  const b = { id: (w.state.nextBuildingId = (w.state.nextBuildingId || 0) + 1), type, x: at[0], y: at[1], band: band.id, era: eraOf(band), color: townColor(band), built: false, work: 0, start: w.tick, owners: [], sown: false, grow: 0 };
  settleOn(w, band, b, d);
  if (d.plaza) for (const o of buildingsOf(w, band)) if (BUILDINGS[o.type].plaza) b.replaces = o.id;
  add(w, b);
  if (road) { b.door = start; layRoad(w, band, start, road); }
  return b;
}
// Building clears its lot: fields under it are given up, trees go from it and from in front of it.
function settleOn(w, band, b, d) {
  const s = w.size, field = b.type === 'field', m = field ? 0 : 1;
  for (let y = b.y - m; y < b.y + d.h + m * 2; y++) for (let x = b.x - m; x < b.x + d.w + m; x++) {
    if (x < 0 || y < 0 || x >= s || y >= s) continue;
    const i = y * s + x, inside = x >= b.x && y >= b.y && x < b.x + d.w && y < b.y + d.h;
    if (inside) { const f = !field && fieldAt(w, i); if (f) remove(w, f); if (w.tiles.road[i] === WALL) w.tiles.road[i] = 0; dig(w, band, i); }
    clearTile(w, i, inside ? 5 : 30, inside ? band : null);
  }
}

// A building comes down: part of what it was made of can be used again.
const salvage = (w, band, b) => { refund(band, bill(BUILDINGS[b.type], b.era || 0), CONFIG.SALVAGE); remove(w, b); };
// Start rebuilding a home into a better one where it stands, or doing up any building in the style of the day
// (to: its own type); it stays in use meanwhile.
export const workOf = (b) => BUILDINGS[b.up || b.type].work * (b.up === b.type ? CONFIG.RENOVATE_SHARE : b.up ? CONFIG.REBUILD_SHARE : 1);
function rebuild(w, b, to) {
  if (to === b.type) { b.up = to; b.work = 0; repaintLot(w, b); return true; }
  const d = BUILDINGS[b.type], n = BUILDINGS[to];
  for (const ox of [(d.w - n.w) >> 1, 0, d.w - n.w]) for (const oy of [d.h - n.h, 0]) {
    const x = b.x + ox, y = b.y + oy;
    if (!free(w, x, y, n.w, n.h, { self: b.id }) || (n.w > d.w && count(w, x, y, n.w, n.h, 1, (i) => w.tiles.building[i] > 0 && w.tiles.building[i] !== b.id && w.tiles.road[i] === 0) > 2)) continue;
    mark(w, b, false); settleOn(w, w.state.bands.find((o) => o.id === b.band), { x, y, type: to }, n);
    b.x = x; b.y = y; b.up = to; b.work = 0; mark(w, b, true, to); repaintLot(w, b);
    return true;
  }
  if (b.type === 'hut') { remove(w, b); return true; } // no room for more on this spot: the family gets a new house elsewhere
  b.stuck = w.tick + CONFIG.TOWN_SKIP_DAYS * TICKS_PER_DAY; // no room: tried again later
  return false;
}

// ---------- the planner ----------
// Runs every PLAN_HOURS and starts a few sites at once: a roof for every household and food first,
// then the granary, better homes and the buildings the stage and era allow. A site begins when the store can
// pay for it; for what it cannot pay yet the town saves up (band.goal), and band.want is all it still means to
// build: both send people out for timber, stone and ore (materials.js, skills.js, mining.js).
const farmMul = (band) => 1 + eraOf(band) * CONFIG.ERA_FARM_MUL; // plough, rotation, machines, fertiliser
// How many times more land this town needs than one on decent soil: known from how fast its crops have grown.
export const poorSoil = (band) => Math.max(1, Math.min(3, CONFIG.CROP_USUAL / (band.growth ?? CONFIG.CROP_USUAL)));
export function planTown(w, band, members, need = assignHomes(w, band, members)) {
  const limit = Math.min(CONFIG.TOWN_SITES_MAX, 2 + Math.floor(members.length / CONFIG.TOWN_PEOPLE_PER_SITE));
  if (!band.roads) {
    plaza(w, band);
    for (const b of buildingsOf(w, band)) if (b.door === undefined && b.type !== 'field' && !BUILDINGS[b.type].plaza) { // a town from before roads were kept (an older save)
      const d = BUILDINGS[b.type], way = approach(w, b.x, b.y, d);
      if (way) { b.door = way.door; layRoad(w, band, way.door, way.road); }
    }
  }
  band.reach = reachOf(w, band);
  if (band.skip) for (const k in band.skip) if (band.skip[k] < w.tick) delete band.skip[k];
  // a site nobody has laid a hand on for days: if there is no way to it, or a long one (a river has risen), it is given up, so it does not keep the builders from the rest
  for (const b of buildingsOf(w, band).slice()) if (!b.built && !b.up && !b.work && w.tick - (b.start ?? 0) > CONFIG.SITE_GIVE_UP_DAYS * TICKS_PER_DAY) {
    const at = b.door ?? (b.y + 1) * w.size + b.x + 1, way = findPath(w, band.campX, band.campY, at % w.size, (at / w.size) | 0);
    b.start = w.tick; if (way && way.length < CONFIG.SITE_FAR) continue;
    (band.away ||= {})[quarter(b.x, b.y)] = w.tick + CONFIG.TOWN_SKIP_DAYS * 3 * TICKS_PER_DAY; if (b.cost) refund(band, b.cost); remove(w, b);
  }
  band.want = backlog(w, band, members.length, need); band.goal = null;
  for (let k = 0; k < CONFIG.TOWN_PLANS_AT_ONCE; k++) {
    let open = 0;
    for (const b of buildingsOf(w, band)) if (!b.built || b.up) open++;
    if (open >= limit || !planOne(w, band, members.length, need)) return;
  }
}
// How many of a public building a town has, the bigger ones that replaced it included.
const held = (got, type) => got(type) + (NEXT[type] || []).reduce((a, t) => a + held(got, t), 0);
// All that the town still means to build, in wood, stone and metal.
function backlog(w, band, n, need) {
  const era = eraOf(band), stage = stageOf(w, band), kinds = HOME_TYPES.filter((h) => can(h, stage, era)), sum = [0, 0, 0], have = {};
  const add = (type, share) => bill(BUILDINGS[type], era, share).forEach((v, k) => { sum[k] += v; });
  for (const b of buildingsOf(w, band)) {
    have[b.type] = (have[b.type] || 0) + 1; if (b.up && b.up !== b.type) have[b.up] = (have[b.up] || 0) + 1;
    if (!b.built || b.up || b.ruin || !outdated(b, era)) continue;
    if (!isHome(b) || kinds.includes(b.type)) add(b.type, CONFIG.RENOVATE_SHARE); else if (kinds.length) add(kinds[kinds.length >> 1], CONFIG.REBUILD_SHARE);
  }
  if (need.length && kinds.length) add(kinds[kinds.length >> 1], need.length / roomFor(kinds[kinds.length >> 1], era));
  for (const [type, want] of CIVIC) if (can(type, stage, era)) { const miss = want(n, have.field || 0) - held((t) => have[t] || 0, type); if (miss > 0) add(type, miss); }
  sum[1] += (band.wallTodo?.length || 0) * CONFIG.WALL_STONE;
  return sum;
}
function planOne(w, band, n, need) {
  const all = buildingsOf(w, band), stage = stageOf(w, band), era = eraOf(band), have = {};
  for (const b of all) { have[b.type] = (have[b.type] || 0) + 1; if (b.up) have[b.up] = (have[b.up] || 0) + 1; }
  const got = (t) => have[t] || 0, ok = (t) => can(t, stage, era) && !band.skip?.[t];
  // What the store cannot pay for yet the town saves up for, and all that comes after it in the order waits. When
  // it gets no nearer for days (no metal to be had), it turns to something else for a while. Null: not now.
  let saving = false;
  const afford = (type, share = 1) => {
    const cost = bill(BUILDINGS[type], era, share), waits = (band.waits ||= {});
    if (!cost.some(Boolean)) return cost;
    if (saving) return null;
    if (canPay(band, cost)) { delete waits[type]; return cost; }
    const wait = (waits[type] ||= { n: 0, best: 0 }), there = Math.min(...cost.map((v, k) => (v ? Math.min(1, (band[GOODS[k]] || 0) / v) : 1)));
    if (there > wait.best + 0.03) { wait.best = there; wait.n = 0; }
    if (++wait.n > CONFIG.GOAL_DAYS * CONFIG.HOURS_PER_DAY / CONFIG.PLAN_HOURS) { delete waits[type]; (band.skip ||= {})[type] = w.tick + CONFIG.GOAL_DAYS * TICKS_PER_DAY; return null; }
    saving = true; band.goal = { type, cost, redo: share < 1 };
    return null;
  };
  const start = (type) => {
    const cost = afford(type), b = cost && place(w, band, type);
    if (b) pay(band, (b.cost = cost)); else if (cost) (band.skip ||= {})[type] = w.tick + (BUILDINGS[type].near ? CONFIG.TOWN_SKIP_DAYS : 1) * TICKS_PER_DAY; // no free lot (or no rock or shore close by): try again later
    return b;
  };
  const redo = (b, to) => { const cost = afford(to, to === b.type ? CONFIG.RENOVATE_SHARE : CONFIG.REBUILD_SHARE); if (!cost || !rebuild(w, b, to)) return null; if (b.up) pay(band, (b.cost = cost)); return b; };
  if (!got('bonfire') && !got('fountain')) return start('bonfire');
  if (!got('storage_pit') && !got('granary') && !got('warehouse')) { const kind = era >= E.classical && ok('granary') ? 'granary' : 'storage_pit'; if (ok(kind)) return start(kind); }
  const homes = all.filter(isHome), kinds = HOME_TYPES.filter((h) => ok(h));
  // farmland for everyone, and more while the store runs low: soils and summers differ from place to place
  const days = band.store / (n * CONFIG.BAND_KCAL_PER_HEAD_DAY), fields = got('field'), wantFields = Math.ceil(n * poorSoil(band) / (CONFIG.TOWN_PEOPLE_PER_FIELD * farmMul(band)) * (days < 4 ? 2 : days < 9 ? 1.4 : 1));
  const home = () => { // new homes go up at the edge of town, smaller than those in the centre
    const back = kinds.length > 2 ? 1 + (hash01(w.state.nextBuildingId || 0, band.id, 9) < 0.4 ? 1 : 0) : kinds.length > 1 && need.length < 3 ? 1 : 0, type = kinds[Math.max(0, kinds.length - 1 - back)];
    const b = type && start(type);
    if (b) b.owners = need.splice(0, roomFor(type, era));
    return b;
  };
  if (need.length && homes.length < 3) { const b = home(); if (b) return b; }
  // a new age: what looks like the old one is done up, from the plaza outward, before most other work
  const upgrade = betterHome(w, band, homes, kinds);
  band.turn = ((band.turn || 0) + 1) % 3;
  if (upgrade?.old && band.turn) { const b = redo(upgrade.b, upgrade.to); if (b || !saving) return b; }
  const farms = all.filter((b) => b.type === 'field' && !b.built).length < Math.max(4, n / 25); // not every builder off to the fields at once
  if (farms && fields < wantFields / 2 && ok('field')) return start('field');
  if (need.length) { const b = home(); if (b) return b; }
  if (farms && fields < wantFields && ok('field')) return start('field');
  // windmills, wells, forges and wooden towers go when the age passes them by
  const old = all.find((b) => b.built && BUILDINGS[b.type].until <= era);
  if (old) { salvage(w, band, old); return old; }
  if (era >= E.industrial) { // the growing city builds over the fields in its middle; new ones go outside
    const inner = all.find((b) => b.type === 'field' && b.built && Math.hypot(b.x + 1.5 - band.campX, b.y + 1.5 - band.campY) < band.reach - 5);
    if (inner) { remove(w, inner); return inner; }
  }
  // public buildings; a bigger one (temple, granary, fountain) goes up first, then the old one comes down
  for (const b of all) {
    if (!b.built || b.ruin || !NEXT[b.type] || all.some((o) => o.replaces === b.id)) continue;
    const next = NEXT[b.type].find(ok);
    if (!next || got(next)) continue;
    const nb = start(next);
    if (nb) { nb.replaces = b.id; return nb; }
  }
  // then the public buildings that look out of date; homes and new public buildings take turns
  const rest = upgrade?.old ? null : all.find((b) => b.built && !b.up && !b.ruin && !isHome(b) && outdated(b, era)), wish = CIVIC.find(([type, want]) => ok(type) && held(got, type) < want(n, fields));
  if (rest && band.turn) { const b = redo(rest, rest.type); if (b || !saving) return b; }
  if (wish && (band.turn || !upgrade)) { const b = start(wish[0]); if (b) return b; }
  return upgrade ? redo(upgrade.b, upgrade.to) : null;
}
// The home to work on next: one of a bygone age before all others, the nearest to the plaza first, else the one
// that is smallest for its part of town. The biggest kinds stand in the centre, so a great city has a skyline.
function betterHome(w, band, homes, kinds) {
  const era = eraOf(band), best = kinds.length - 1;
  if (best < 0) return null;
  const list = homes.filter((b) => b.built && !b.up && !b.ruin && !(b.stuck > w.tick)).map((b) => { const [x, y] = center(b); return [Math.hypot(x - band.campX, y - band.campY), b]; }).sort((a, b) => a[0] - b[0]);
  const turn = (w.tick - (band.eraTick ?? -1e9)) / (CONFIG.RENEW_DAYS / CONFIG.ERA_PACE * TICKS_PER_DAY); // the share of its homes, from the plaza outward, that a new age has reached
  let pick = null, gap = 0;
  for (let k = 0; k < list.length; k++) {
    const b = list[k][1], f = k / homes.length, at = kinds.indexOf(b.type), old = outdated(b, era);
    let want = Math.max(0, best - (f < 0.35 ? 0 : f < 0.65 ? 1 : f < 0.88 ? 2 : 3));
    while (want < best && roomFor(kinds[want], era) < (b.owners?.length || 0)) want++; // nobody loses their roof
    if (old && f > turn) continue;
    if (old) return { b, to: kinds[Math.max(at, want)], old };
    if (want - at > gap) { gap = want - at; pick = { b, to: kinds[want], old }; }
  }
  return pick;
}

// ---------- the town's steps ----------
// Settling: people who have found water and gathered at the fire stay there and start to build.
function settle(w, band, members, bus) {
  const here = members.filter((p) => Math.hypot(p.x - band.campX, p.y - band.campY) < CONFIG.CAMP_RADIUS * 4).length;
  if (members.length < CONFIG.SETTLE_MIN_PEOPLE || here < Math.min(3, members.length) || !band.water || band.poorDays >= 2) { band.stayTicks = 0; return; }
  band.stayTicks = (band.stayTicks || 0) + TICKS_PER_HOUR;
  if (band.stayTicks < CONFIG.SETTLE_HOURS * TICKS_PER_HOUR) return;
  band.settled = w.tick; band.color = townColor(band);
  for (const p of members) addLog(w, p, 'settled', { band: band.name });
  if (bus) bus.emit('settled', { band: band.id, x: band.campX, y: band.campY });
}
// Every hour: camps that may settle, plans for the towns whose turn it is; once a day ruins and hazards.
export function townSystem() {
  let bus = null;
  return {
    name: 'towns', every: TICKS_PER_HOUR, init(w, b) { bus = b; }, serialize: () => null, deserialize() {},
    tick(w) {
      const hour = Math.round(w.tick / TICKS_PER_HOUR);
      for (const band of w.state.bands) {
        if (band.settled && (hour + band.id) % CONFIG.PLAN_HOURS) continue;
        const members = band.members.map((id) => alive(w, id)).filter(Boolean);
        if (!band.settled) settle(w, band, members, bus); else if (members.length && !band.alarm && !band.refuge) planTown(w, band, members); // nobody builds under fire
      }
      if (w.tick % TICKS_PER_DAY) return;
      hazardsDay(w);
      // towns of one kingdom are joined by a road once both stand on their feet
      for (const a of w.state.bands) {
        if (!a.settled || !a.kingdom || (a.stage || 0) < 2 || a.linkDay > w.tick) continue;
        a.linkDay = w.tick + CONFIG.ROAD_LINK_DAYS * TICKS_PER_DAY; a.links ||= [];
        let to = null, bestD = CONFIG.ROAD_LINK_REACH;
        for (const b of w.state.bands) { const d = b === a || b.kingdom !== a.kingdom || !b.roads || (b.stage || 0) < 1 || a.links.includes(b.id) || b.links?.includes(a.id) ? Infinity : Math.hypot(a.campX - b.campX, a.campY - b.campY); if (d < bestD) { bestD = d; to = b; } }
        if (to) { a.links.push(to.id); linkTowns(w, a, to); }
      }
    },
  };
}
// Once a day: water, fish, crops, trees, knowledge, stage and era.
export function townDay(w, band, members, rng, bus) {
  if (!band.settled) return;
  let mul = 1, well = null;
  for (const b of buildingsOf(w, band)) if (b.built) { mul += BUILDINGS[b.type].know || 0; if (b.type === 'well') well ||= b; }
  if (well) band.water = [well.x, well.y];
  // a hungry town is fed from the fullest granary of its kingdom
  const day = CONFIG.BAND_KCAL_PER_HEAD_DAY, need = members.length * day, spare = (o) => o.store - o.members.length * day * (band.store < need ? CONFIG.RELIEF_BELOW_DAYS : CONFIG.RELIEF_KEEP_DAYS); // for a starving town the others go short themselves
  if (band.kingdom && band.store < need * CONFIG.RELIEF_BELOW_DAYS) {
    const rich = w.state.bands.reduce((a, o) => (o !== band && o.kingdom === band.kingdom && spare(o) > (a ? spare(a) : 0) ? o : a), null);
    if (rich) { const give = Math.min(spare(rich) / 2, need * CONFIG.RELIEF_DAYS); rich.store -= give; band.store += give; }
  }
  band.reach = reachOf(w, band);
  tidy(w, band);
  fieldsDay(w, band);
  townWall(w, band);
  if (!band.alarm && !band.refuge) mend(w, band); // nobody mends anything under fire
  // what the town learned today: people, schools, libraries and universities (ages.js adds it up for the whole kingdom)
  band.learn = (members.length * CONFIG.KNOW_PER_PERSON_DAY + (band.study || 0)) * mul * (w.state.kingdoms?.find((k) => k.id === band.kingdom)?.policy === 'build' ? 1.2 : 1);
  const paving = [0, eraOf(band) < E.classical ? 0 : (band.roads?.i.length || 0) * CONFIG.ROAD_STONE / CONFIG.PAVE_DAYS, 0];
  band.study = 0;
  if ((band.paved ?? 1) < 1 && canPay(band, paving)) { pay(band, paving); band.paved = Math.min(1, band.paved + 1 / CONFIG.PAVE_DAYS); for (const i of band.roads?.i || []) markChunk(w, i); } // the streets are repaved from the plaza outward, as far as the stone goes
  const stage = stageOf(w, band);
  if (stage !== (band.stage || 0)) {
    if (stage > (band.stage || 0) && bus) bus.emit('townGrew', { band: band.id, stage: STAGES[stage], x: band.campX, y: band.campY });
    band.stage = stage;
  }
}
// After a disaster: cracks in the houses are filled, and broken streets, squares and walls laid again, a few tiles a day
// and as far as the stone in the store goes.
function mend(w, band) {
  const t = w.tiles, s = w.size, R = Math.ceil(CONFIG.PLAZA_RADIUS), at = band.campY * s + band.campX;
  for (const b of buildingsOf(w, band)) if (b.hp < 1 && !b.fire) b.hp = Math.min(1, b.hp + CONFIG.REPAIR_DAY);
  if (w.state.breach) for (const i of band.wall || []) delete w.state.breach[i];
  if (!band.roads) return;
  if (t.height[at] < CONFIG.SEA_LEVEL) return resettle(w, band);
  let n = CONFIG.MEND_ROADS;
  const cost = (v) => [0, v === WALL ? CONFIG.WALL_STONE : eraOf(band) < E.classical ? 0 : CONFIG.ROAD_STONE, 0];
  const fix = (i, v) => { if (n > 0 && canPay(band, cost(v)) && !t.road[i] && !t.lava[i] && !t.fire[i] && t.building[i] <= 0 && (t.height[i] >= CONFIG.SEA_LEVEL || v === 1)) { pay(band, cost(v)); t.road[i] = v; t.decals[i] = 0; clearTile(w, i); markChunk(w, i); n--; } };
  for (let y = band.campY - R; y <= band.campY + R; y++) for (let x = band.campX - R; x <= band.campX + R; x++) if (x >= 0 && y >= 0 && x < s && y < s && onPlaza(band, x, y) && !t.waterType[y * s + x]) fix(y * s + x, 2);
  for (const i of band.roads.i) fix(i, 1);
  for (const i of band.wall || []) fix(i, WALL);
}
// The middle of the town is under the sea: the plaza moves to the nearest dry open ground and the streets are laid anew from there.
function resettle(w, band) {
  const s = w.size, t = w.tiles;
  for (let r = 1; r < CONFIG.RESETTLE_REACH; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = band.campX + dx, y = band.campY + dy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !free(w, x - 3, y - 3, 7, 7, { plaza: true })) continue;
    dropRoads(w, band); band.campX = x; band.campY = y; band.outs = null; band.links = null;
    for (const b of buildingsOf(w, band)) b.door = undefined;
    return;
  }
}
// Trees stay between the houses (WorldBox towns are green), but thinned out, and never on a road.
function tidy(w, band) {
  const r = Math.ceil(band.reach) + 1, s = w.size, t = w.tiles, share = eraOf(band) >= E.industrial ? CONFIG.TOWN_TREE_SHARE / 2 : CONFIG.TOWN_TREE_SHARE;
  for (let y = Math.max(0, band.campY - r); y <= Math.min(s - 1, band.campY + r); y++) for (let x = Math.max(0, band.campX - r); x <= Math.min(s - 1, band.campX + r); x++) {
    const i = y * s + x;
    if (t.resource[i] === MINERAL.clay && (band.stage || 0) >= S.town && Math.hypot(x - band.campX, y - band.campY) <= r) dig(w, band, i); // a town levels the mounds of clay between its houses
    if (!t.treeAge[i] || Math.hypot(x - band.campX, y - band.campY) > r) continue;
    const front = y > 1 && (t.building[i - s] > 0 || t.building[i - 2 * s] > 0); // in front of a door
    if (t.road[i] || t.building[i] !== -1 || front || byPlaza(band, x, y) || hash01(x, y, 71) >= share) clearTile(w, i, 60);
  }
}
export const hasGranary = (w, band) => !!band.settled && buildingsOf(w, band).some((b) => (b.type === 'granary' || b.type === 'warehouse') && b.built);

// Crops grow with warmth and soil water, several harvests in a warm year; frost kills them, and
// drought, floods and poor years show in the harvest.
function fieldsDay(w, band) {
  const s = w.size, t = w.tiles;
  let sum = 0, growing = 0;
  for (const f of buildingsOf(w, band)) {
    if (f.type !== 'field' || !f.built) continue;
    const i = (f.y + 1) * s + f.x + 1, temp = dayTemp(w, i, w.tick);
    f.warm = temp >= CONFIG.CROP_MIN_C + 1;
    if (!f.sown) continue;
    if (temp < CONFIG.CROP_FROST_C) { f.sown = false; f.grow = 0; continue; }
    let g = temp < CONFIG.CROP_MIN_C ? 0 : Math.min(1, (temp - CONFIG.CROP_MIN_C) / 8);
    g *= Math.max(eraOf(band) * CONFIG.IRRIGATION, Math.min(1, t.soilWater[i] / CONFIG.CROP_SOIL_WATER)) * (0.5 + t.fertility[i] / 200);
    if (t.flood[i] > 40 || t.fire[i]) g = 0;
    if (w.state.timers.poor_harvest > w.tick) g *= 0.6;
    if (w.state.timers.bountiful_year > w.tick) g *= 1.3;
    f.grow += g;
    if (g > 0) { sum += g; growing++; }
  }
  if (growing) band.growth = (band.growth ?? CONFIG.CROP_USUAL) * 0.8 + 0.2 * sum / growing;
}
// What a field still needs: sowing while it is warm, the harvest when ripe or before the cold.
export const fieldWork = (w, f) => (!f.sown ? (f.warm !== false ? 'sow' : null) : f.grow >= CONFIG.CROP_GROW_DAYS || (f.warm === false && f.grow >= 1) ? 'harvest' : null);

// ---------- jobs for the AI ----------
// An unfinished building or a field that needs work: a near one, but not the same one for everybody.
export function siteFor(w, band, p) {
  if (!band || !band.settled) return null;
  let best = null, bestD = Infinity;
  const all = buildingsOf(w, band), hungry = band.store < band.members.length * CONFIG.BAND_KCAL_PER_HEAD_DAY * CONFIG.RELIEF_BELOW_DAYS || !all.some((b) => b.type === 'field' && b.built); // the fields first then
  for (const b of all) {
    if (b.built && !b.up && !(b.type === 'field' && fieldWork(w, b))) continue;
    const [cx, cy] = center(b), d = Math.hypot(cx - p.x, cy - p.y) + hash01(p.id, b.id, 3) * CONFIG.SITE_SPREAD + (hungry && b.type !== 'field' ? 99 : 0);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}
// Where a worker stands: among the furrows of a field, round the walls of a house.
export function workSpot(w, site, rng) {
  const d = sizeOf(site), s = w.size;
  if (site.type === 'field') return [site.x + rng.int(0, 2), site.y + rng.int(0, 2)];
  const spots = [];
  for (let x = site.x - 1; x <= site.x + d.w; x++) spots.push([x, site.y + d.h]);
  for (let y = site.y + Math.max(0, d.h - 2); y < site.y + d.h; y++) spots.push([site.x - 1, y], [site.x + d.w, y]);
  const ok = spots.filter(([x, y]) => x > 0 && y > 0 && x < s && y < s && w.tiles.building[y * s + x] <= 0 && w.tiles.waterType[y * s + x] === WATER.NONE && w.tiles.height[y * s + x] >= CONFIG.SEA_LEVEL);
  return ok.length ? ok[rng.int(0, ok.length - 1)] : site.door !== undefined ? [site.door % s, (site.door / s) | 0] : [site.x, site.y + d.h - 1];
}
export function workSite(w, band, site, p, hours, skillLevel) {
  if (!site.built || site.up) {
    site.work += hours * CONFIG.BUILD_PACE * (1 + skillLevel / 10) * (1 + eraOf(band) * CONFIG.ERA_BUILD_MUL); // tools and machines build faster
    if (site.work < workOf(site)) return 'construction';
    if (site.up) { site.type = site.up; site.up = null; }
    site.era = eraOf(band); delete site.cost;
    site.built = true; site.done = w.tick; repaintLot(w, site);
    if (site.replaces) { const old = building(w, site.replaces); if (old) { salvage(w, band, old); mark(w, site, true); } site.replaces = null; }
    addLog(w, p, 'built', { what: site.type });
    return 'built';
  }
  const job = fieldWork(w, site);
  if (job === 'sow') { site.sown = true; site.grow = 0; return 'farming'; }
  if (job === 'harvest') {
    const mills = Math.min(2, buildingsOf(w, band).filter((b) => b.type === 'windmill' && b.built).length);
    const yieldK = Math.min(site.grow, CONFIG.CROP_GROW_DAYS) / CONFIG.CROP_GROW_DAYS * CONFIG.FIELD_KCAL * (0.8 + skillLevel / 25) * farmMul(band) * (1 + mills * CONFIG.MILL_BONUS);
    band.store += yieldK; band.harvest = (band.harvest || 0) + yieldK;
    site.grow = 0; site.sown = false;
    return 'farming';
  }
  return null;
}
// The home a person sleeps in and the warmth it gives (hearth inside).
export function homeOf(w, p) {
  const h = p.homeId && !p.host && building(w, p.homeId); // who has fled sleeps as a guest
  return h && h.built ? h : null;
}
export function homeWarmth(w, p) {
  const h = homeOf(w, p), near = h && Math.hypot(p.x - center(h)[0], p.y - center(h)[1]) <= Math.max(1.8, sizeOf(h).w * 0.8), at = near ? h : indoors(w, p); // one's own hearth, or a guest at another
  return at ? CONFIG.FIRE_WARMTH + (BUILDINGS[at.type].warmth || 0) : null;
}
// Where someone sleeps and warms up: at home, and who has no home yet at the nearest neighbour's.
export function hearthOf(w, band, p) {
  const own = homeOf(w, p);
  if (own || !band) return own;
  const far = (b) => Math.hypot(b.x - p.x, b.y - p.y);
  return buildingsOf(w, band).reduce((a, b) => (b.built && isHome(b) && (!a || far(b) < far(a)) ? b : a), null);
}
export const homeSpot = (h) => [h.x + (sizeOf(h).w >> 1), h.y + sizeOf(h).h - 1]; // just inside the door
// Where a smith works: at the anvil beside the door in the open, some inside; a factory's workers all inside.
export function anvilSpot(w, b, p) {
  const s = w.size, side = b.type === 'factory' || b.door === undefined ? 0 : p.id % 3 - 1, i = side ? b.door + side : -1;
  return side && w.tiles.building[i] <= 0 && !w.tiles.road[i] && w.tiles.waterType[i] === WATER.NONE && w.tiles.height[i] >= CONFIG.SEA_LEVEL ? [i % s, (i / s) | 0, false] : [...homeSpot(b), true];
}
// indoors: on the footprint of a finished building (not a field or the plaza fire); drawn as inside
export function indoors(w, p) {
  const v = w.tiles.building[(p.y | 0) * w.size + (p.x | 0)], b = v > 0 ? building(w, v) : null;
  return b && b.built && !BUILDINGS[b.type].plaza && b.type !== 'market' && b.type !== 'park' && b.type !== 'dock' ? b : null;
}
// Where goods are brought and meals are had: the nearest store or market, else the fire.
export function storeSpot(w, band, p) {
  let best = null, bestD = Infinity;
  for (const b of buildingsOf(w, band)) {
    if (!b.built || b.door === undefined || !(b.type === 'granary' || b.type === 'warehouse' || b.type === 'market' || b.type === 'storage_pit')) continue;
    const x = b.door % w.size, y = (b.door / w.size) | 0, d = Math.hypot(x - p.x, y - p.y);
    if (d < bestD) { bestD = d; best = [x, y]; }
  }
  return best;
}

// ---------- damage ----------
// What it takes to bring a building down, next to a plain wooden house: a site little, stone, size and later ages more.
const toughness = (b) => { const d = BUILDINGS[b.type]; return (b.built ? 1 : 0.4) * (d.wood ? 1 : CONFIG.STONE_TOUGH) * (0.8 + d.w * d.h / 45) * (1 + (b.era || 0) * CONFIG.ERA_TOUGH); };
// A blow against a building (1: a wooden house falls). cause: what hit it, for the dead under it and the news.
export function damage(w, b, hit, cause, bus) {
  if (b.type === 'field') { b.sown = false; b.grow = 0; if (hit > 0.9 || cause === 'lava') remove(w, b); return false; }
  b.hp = (b.hp ?? 1) - hit / toughness(b); b.hit = w.tick;
  if (b.hp > 0) return false;
  wreck(w, b, cause, bus);
  return true;
}
// It falls: whoever is inside is buried, a ruin smokes there for a few days, the ground is free again.
function wreck(w, b, cause, bus) {
  const d = sizeOf(b), inside = (p) => p.x >= b.x && p.y >= b.y && p.x < b.x + d.w && p.y < b.y + d.h;
  for (let k = (w.people?.length || 0) - 1; k >= 0; k--) { const p = w.people[k]; if (p && inside(p)) hurt(w, p, w.rng.range(...CONFIG.RUBBLE_HURTS), 'fracture', cause === 'fire' || cause === 'lava' ? cause : 'rubble', bus); }
  if (b.built && !BUILDINGS[b.type].plaza) {
    const list = (w.state.wrecks ||= []);
    list.push({ type: b.type, x: b.x, y: b.y, id: b.id, tick: w.tick, burnt: cause === 'fire' || cause === 'lava' });
    if (list.length > CONFIG.WRECKS_MAX) list.shift();
  }
  douse(w, b);
  const band = w.state.bands.find((o) => o.id === b.band);
  if (cause === 'fire' || cause === 'lava') { footprint(w, b, (i) => { w.tiles.decals[i] |= DECAL.ASH; }, b.up || b.type); remove(w, b); } else if (band) salvage(w, band, b); else remove(w, b); // beams and stones that did not burn are used again
  if (bus) bus.emit('wrecked', { type: b.type, x: b.x, y: b.y, cause, band: b.band });
}
// A house on fire: its tiles burn (people run from them, rain and floods put them out) until it is ash.
const fireproof = (b) => b.type === 'field' || BUILDINGS[b.type].plaza || b.type === 'park';
export function setAlight(w, b) {
  if (b.fire || fireproof(b)) return false;
  b.fire = 1;
  footprint(w, b, (i) => { w.tiles.fire[i] = CONFIG.FIRE_START; touch(w, i); }, b.up || b.type);
  return true;
}
function douse(w, b) { b.fire = 0; footprint(w, b, (i) => { if (w.tiles.fire[i]) { w.tiles.fire[i] = 0; touch(w, i); } }, b.up || b.type); }
// One step of every burning house (with the fire on the ground, fire.js): wood goes fast, stone slowly and may
// go out; sparks jump to the neighbours, more in a dry age; the people of a town fight it, the better the later.
export function burnTowns(w, dry, bus) {
  const r = w.rng;
  for (const b of B(w).filter((o) => o.fire)) {
    const d = BUILDINGS[b.type], size = sizeOf(b), wood = d.wood, [cx, cy] = center(b), band = w.state.bands.find((o) => o.id === b.band);
    if (!w.tiles.fire[(cy | 0) * w.size + (cx | 0)] || r.float() < (wood ? CONFIG.BURN_OUT_WOOD : CONFIG.BURN_OUT_STONE) + (band ? Math.min(1, band.members.length / 60) * CONFIG.FIREMEN * (1 + eraOf(band)) : 0)) { douse(w, b); continue; }
    for (const o of B(w)) { // sparks
      if (o === b || o.fire || Math.abs(o.x - b.x) > 9 || Math.abs(o.y - b.y) > 9) continue;
      const e = sizeOf(o), gap = Math.max(o.x - b.x - size.w, b.x - o.x - e.w, o.y - b.y - size.h, b.y - o.y - e.h);
      if (gap <= CONFIG.SPARK_REACH && r.float() < (BUILDINGS[o.type].wood ? CONFIG.SPARK_WOOD : CONFIG.SPARK_STONE) * dry) setAlight(w, o);
    }
    damage(w, b, (wood ? CONFIG.BURN_WOOD : CONFIG.BURN_STONE) * r.range(0.6, 1.4), 'fire', bus);
  }
}
// A street, square or wall torn up by a blast or a crack; the town lays it again in time (mend).
export function tearUp(w, i) { if (w.tiles.road[i] && !w.tiles.waterType[i]) { w.tiles.road[i] = 0; w.tiles.decals[i] |= DECAL.TORN; repaint(w, i % w.size, (i / w.size) | 0); } }
// A hole in the town wall at tile i, once it has taken enough. The masons close it in peace (mend).
export function breach(w, i, blow) {
  const hit = (w.state.breach ||= {});
  if (w.tiles.road[i] !== WALL) return false;
  hit[i] = (hit[i] || 0) + blow / CONFIG.WALL_STANDS;
  if (hit[i] < 1) return false;
  delete hit[i]; tearUp(w, i);
  (w.state.scars ||= []).push({ k: 'heap', x: i % w.size, y: (i / w.size) | 0, w: 1, h: 1, t: w.tick, id: i });
  return true;
}
// The building on tile i, if any (a field too).
export const standing = (w, i) => { const v = w.tiles.building[i]; return v === -1 ? null : building(w, v > 0 ? v : -1 - v); };
// Every building with a part within r of (x, y): fn(building, distance to its nearest wall).
export function buildingsNear(w, x, y, r, fn) {
  for (const b of B(w).slice()) {
    const d = sizeOf(b); if (!d) continue;
    const dx = Math.max(b.x - x, 0, x - (b.x + d.w - 1)), dy = Math.max(b.y - y, 0, y - (b.y + d.h - 1)), at = Math.hypot(dx, dy);
    if (at <= r) fn(b, at);
  }
}

// Once a day: what the sea has taken is gone, old wrecks are cleared away, and the buildings and roads of a town
// that is gone fall into ruin and vanish.
export function hazardsDay(w) {
  const s = w.size, t = w.tiles, bands = new Set(w.state.bands.map((b) => b.id));
  if (w.state.wrecks) w.state.wrecks = w.state.wrecks.filter((o) => w.tick - o.tick < CONFIG.WRECK_DAYS * TICKS_PER_DAY);
  for (const b of B(w).slice()) {
    const d = BUILDINGS[b.type];
    if (!d) { remove(w, b); continue; }
    const i = (b.y + (d.h >> 1)) * s + b.x + (d.w >> 1);
    if (t.height[i] < CONFIG.SEA_LEVEL && b.type !== 'dock') { remove(w, b); continue; }
    if (!bands.has(b.band)) { b.ruin = (b.ruin || 0) + 1; b.sown = false; if (b.ruin > CONFIG.RUIN_DAYS) remove(w, b); }
  }
}
export { dropRoads };
