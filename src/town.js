// Settlements and buildings (section 12) and the first economy (section 13). A band that has found a
// place to stay settles: its camp fire becomes the plaza, a planner lays out lots and the people build
// them. Towns grow like WorldBox ones: houses scattered around the plaza with trees between them, a
// winding road from every door that joins the roads already there, public buildings near the plaza,
// farmland in one patch outside, docks on the water and mines by the rock.
// Towns gather knowledge and move through nine eras, from stone huts to glass towers. Homes are
// rebuilt where they stand, the centre first and in the newest style, so an old town keeps its shape
// while it grows up (Decision 2026-12-22 Fast history).
import { CONFIG } from './config.js';
import { BIOME } from './data.js';
import { hash01 } from './rng.js';
import { WATER, TICKS_PER_DAY, TICKS_PER_HOUR, touch, markChunk } from './world.js';
import { alive, ageOf, addLog } from './entities.js';
import { dayTemp } from './climate.js';
import { search } from './path.js';

export const ERAS = ['stone', 'bronze', 'iron', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'contemporary'];
export const STAGES = ['camp', 'hamlet', 'village', 'town', 'city', 'great_city', 'metropolis'];
const E = Object.fromEntries(ERAS.map((e, i) => [e, i]));
const S = Object.fromEntries(STAGES.map((e, i) => [e, i]));
// the least stage a town must have reached to enter each era
const ERA_STAGE = [0, S.hamlet, S.village, S.village, S.town, S.town, S.city, S.city, S.great_city];

// w, h: footprint in tiles. work: builder hours. stage, era: needed. home: households it holds.
// up: the building it replaces when the town can afford better. know: research bonus.
// wood: can burn. plaza: stands on the camp fire. near: placing rule ('edge', 'rock', 'shore').
export const BUILDINGS = {
  // homes, from the first hut to glass towers (all but the hut on the same 3x3 lot, so each can be
  // rebuilt into the next where it stands)
  hut: { w: 2, h: 2, work: 24, warmth: 8, stage: 0, era: 0, home: 1, wood: true },
  house: { w: 3, h: 3, work: 60, warmth: 13, stage: S.hamlet, era: 0, home: 1, wood: true },
  stone_house: { w: 3, h: 3, work: 90, warmth: 15, stage: S.village, era: E.classical, home: 2 },
  townhouse: { w: 3, h: 3, work: 120, warmth: 16, stage: S.town, era: E.renaissance, home: 3 },
  tenement: { w: 3, h: 3, work: 170, warmth: 17, stage: S.town, era: E.industrial, home: 5 },
  apartment: { w: 3, h: 3, work: 240, warmth: 18, stage: S.city, era: E.modern, home: 8 },
  tower: { w: 3, h: 3, work: 360, warmth: 18, stage: S.great_city, era: E.contemporary, home: 14 },
  // food, water and storage
  storage_pit: { w: 2, h: 2, work: 12, stage: 0, era: 0 },
  granary: { w: 3, h: 3, work: 80, stage: S.hamlet, era: 0, wood: true, up: 'storage_pit' },
  warehouse: { w: 4, h: 4, work: 200, stage: S.city, era: E.industrial, up: 'granary' },
  field: { w: 3, h: 3, work: 8, stage: 0, era: 0 },
  well: { w: 2, h: 2, work: 30, stage: S.hamlet, era: 0, until: E.industrial },
  windmill: { w: 3, h: 3, work: 110, stage: S.village, era: E.iron, until: E.modern, wood: true, near: 'edge' },
  dock: { w: 3, h: 3, work: 80, stage: S.hamlet, era: 0, wood: true, near: 'shore' },
  mine: { w: 3, h: 3, work: 90, stage: S.village, era: E.bronze, near: 'rock', know: 0.1 },
  // the plaza
  bonfire: { w: 2, h: 2, work: 4, stage: 0, era: 0, plaza: true },
  fountain: { w: 3, h: 3, work: 90, stage: S.town, era: E.classical, plaza: true, up: 'bonfire' },
  // faith
  shrine: { w: 2, h: 2, work: 50, stage: S.hamlet, era: 0 },
  temple: { w: 4, h: 4, work: 200, stage: S.town, era: E.classical, up: 'shrine' },
  cathedral: { w: 5, h: 6, work: 420, stage: S.city, era: E.medieval, up: 'temple' },
  // trade, crafts, order
  market: { w: 4, h: 4, work: 110, stage: S.village, era: E.bronze, wood: true },
  blacksmith: { w: 3, h: 3, work: 90, stage: S.village, era: E.bronze, until: E.modern, know: 0.05 },
  watchtower: { w: 2, h: 2, work: 70, stage: S.village, era: E.iron, until: E.industrial, wood: true, near: 'edge' },
  barracks: { w: 4, h: 3, work: 150, stage: S.town, era: E.iron },
  castle: { w: 7, h: 6, work: 520, stage: S.town, era: E.medieval },
  town_hall: { w: 4, h: 4, work: 240, stage: S.town, era: E.renaissance },
  // knowledge and health
  school: { w: 3, h: 3, work: 110, stage: S.town, era: E.classical, know: 0.3 },
  library: { w: 4, h: 3, work: 180, stage: S.town, era: E.medieval, know: 0.4 },
  university: { w: 6, h: 4, work: 360, stage: S.city, era: E.renaissance, know: 0.6 },
  hospital: { w: 4, h: 4, work: 280, stage: S.city, era: E.industrial },
  // industry and the modern city
  factory: { w: 5, h: 4, work: 260, stage: S.town, era: E.industrial, near: 'edge', know: 0.1 },
  power_plant: { w: 5, h: 5, work: 320, stage: S.city, era: E.modern, near: 'edge' },
  office: { w: 3, h: 3, work: 260, stage: S.city, era: E.modern, know: 0.1 },
  skyscraper: { w: 4, h: 4, work: 560, stage: S.great_city, era: E.contemporary, know: 0.15 },
  stadium: { w: 7, h: 6, work: 520, stage: S.great_city, era: E.modern, near: 'edge' },
  park: { w: 4, h: 4, work: 50, stage: S.city, era: E.industrial },
};
for (const [id, d] of Object.entries(BUILDINGS)) d.id = id;
export const HOME_TYPES = Object.keys(BUILDINGS).filter((k) => BUILDINGS[k].home);
const NEXT = {}; // type -> the types that replace it
for (const [id, d] of Object.entries(BUILDINGS)) if (d.up) (NEXT[d.up] ||= []).push(id);

// How many of each building a town wants (n people, f fields). Order is priority.
const CIVIC = [
  ['well', (n) => Math.min(3, 1 + Math.floor(n / 70))],
  ['dock', (n) => 1 + Math.floor(n / 120)],
  ['shrine', () => 1],
  ['blacksmith', () => 1],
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
const can = (type, stage, era) => BUILDINGS[type].stage <= stage && BUILDINGS[type].era <= era && !(BUILDINGS[type].until <= era);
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
    while (k >= 0 && home.owners.length < BUILDINGS[home.type].home) {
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
function clearTile(w, i, veg = 10) {
  const t = w.tiles;
  if (!t.treeAge[i] && t.vegDensity[i] <= veg) return;
  t.treeAge[i] = 0; t.vegDensity[i] = Math.min(t.vegDensity[i], veg); touch(w, i);
}
const byPlaza = (band, x, y) => Math.hypot(x - band.campX, y - band.campY) <= CONFIG.PLAZA_RADIUS + 1.6;
function plaza(w, band) { // the open square around the fire
  const R = Math.ceil(CONFIG.PLAZA_RADIUS) + 2, s = w.size;
  for (let y = band.campY - R; y <= band.campY + R; y++) for (let x = band.campX - R; x <= band.campX + R; x++) {
    if (x < 0 || y < 0 || x >= s || y >= s || !byPlaza(band, x, y) || w.tiles.waterType[y * s + x]) continue;
    clearTile(w, y * s + x); if (!onPlaza(band, x, y)) continue;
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
    return 1 + hash01(i % s, (i / s) | 0, 31) * 1.1 + (t.building[i] < -1 ? 6 : 0) + (t.biome[i] === BIOME.mountain ? 2 : 0) + (beside(i) ? 1.3 : 0);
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
    t.road[i] = 1; band.roads.i.push(i); band.roads.n.push(all[k + 1]); clearTile(w, i); repaint(w, i % w.size, (i / w.size) | 0);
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
// Medieval and renaissance towns stand behind a ring wall with a gate on each side, and one wherever a
// road passes. It is built anew further out when the town outgrows it, and comes down in the industrial age.
function dropWall(w, band) { for (const i of band.wall || []) if (w.tiles.road[i] === WALL) w.tiles.road[i] = 0; band.wall = band.gates = null; band.wallR = 0; }
function townWall(w, band) {
  const era = eraOf(band), step = CONFIG.WALL_STEP, R = era >= E.medieval && era <= E.renaissance && (band.stage || 0) >= S.town ? Math.ceil((band.reach + 1) / step) * step : 0;
  if (R === (band.wallR || 0)) return;
  dropWall(w, band);
  band.wallR = R;
  if (!R) return;
  const s = w.size, t = w.tiles, cx = band.campX, cy = band.campY, turn = (hash01(band.id, 5, 5) - 0.5) * 0.8;
  const ring = [], best = Array.from({ length: 8 }, () => [Infinity, -1]);
  for (let y = Math.max(1, cy - R - 1); y <= Math.min(s - 2, cy + R + 1); y++) for (let x = Math.max(1, cx - R - 1); x <= Math.min(s - 2, cx + R + 1); x++) {
    const i = y * s + x, a = (Math.atan2(y - cy, x - cx) - turn) / (Math.PI / 2), side = Math.round(a), off = (a - side) * (Math.PI / 2) * R;
    if (Math.abs(Math.hypot(x - cx, y - cy) - R) > 0.6 || Math.abs(off) < 1.6) continue;
    if (t.road[i] || t.building[i] > 0 || t.waterType[i] !== WATER.NONE || t.height[i] < CONFIG.SEA_LEVEL || t.lava[i]) continue;
    const f = fieldAt(w, i); if (f) remove(w, f);
    t.road[i] = WALL; ring.push(i); clearTile(w, i);
    const g = ((side + 4) % 4) * 2 + (off > 0 ? 1 : 0); if (Math.abs(off) < best[g][0]) best[g] = [Math.abs(off), i];
  }
  for (let y = cy - R - 2; y <= cy + R + 2; y++) for (let x = cx - R - 2; x <= cx + R + 2; x++) if (x >= 0 && y >= 0 && x < s && y < s && Math.abs(Math.hypot(x - cx, y - cy) - R) < 2.3) clearTile(w, y * s + x, 60); // a clear strip on both sides
  band.wall = ring; band.gates = best.filter(([d]) => d < 5).map(([, i]) => i);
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
    if (t.lava[i] || (t.road[i] === WALL ? o.keepFields : t.road[i] && !o.plaza)) return false; // houses may be built over the old wall, fields not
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

// The best lots for a building, best first: [score, x, y].
function lots(w, band, type, d) {
  const s = w.size, t = w.tiles, cx = band.campX, cy = band.campY, R = band.reach || CONFIG.PLAZA_RADIUS + 2, field = type === 'field';
  const lot = type === 'hut' ? 3 : d.w, lotH = type === 'hut' ? 3 : d.h; // a hut gets the lot of the house it will become
  const lim = Math.ceil(d.near === 'rock' || d.near === 'shore' ? R + 16 : R + (field ? 12 : 9)), out = [];
  const taken = (i) => t.building[i] > 0, foot = field && onFoot(w, band, lim + 4, true);
  for (let y = Math.max(2, cy - lim); y <= Math.min(s - 6, cy + lim); y++) for (let x = Math.max(2, cx - lim); x <= Math.min(s - 6, cx + lim); x++) {
    // distance from the plaza to the lot (its nearest side), north and south stretched: sprites stand tall
    const dx = Math.max(x - cx, 0, cx - (x + lot - 1)), dy = Math.max(y - cy, 0, cy - (y + lotH - 1)), dist = Math.hypot(dx, dy * 1.1);
    if (dist > lim || dist < CONFIG.PLAZA_RADIUS + 1) continue;
    const jitter = hash01(x, y, band.id * 17 + 3);
    let v;
    if (d.near === 'shore') { // a pier over the water, reached from the bank
      const wet = count(w, x, y, d.w, d.h, 0, (i) => t.waterType[i] !== WATER.NONE && !t.road[i] && t.building[i] === -1), sea = count(w, x, y, d.w, d.h, 0, (i) => t.waterType[i] === WATER.SALT || (t.waterType[i] === WATER.FRESH && !t.waterFlow[i]));
      if (wet < 9 || sea < 9 || !count(w, x, y, d.w, d.h, 1, (i) => t.waterType[i] === WATER.NONE && t.height[i] >= CONFIG.SEA_LEVEL && t.building[i] === -1)) continue;
      out.push([-dist + jitter * 2, x, y]); continue;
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
    if (count(w, x, y, lot, lotH, 0, (i) => t.building[i] < -1)) v -= 7; // farmland only when there is no other ground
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
  const b = { id: (w.state.nextBuildingId = (w.state.nextBuildingId || 0) + 1), type, x: at[0], y: at[1], band: band.id, era: eraOf(band), color: townColor(band), built: false, work: 0, owners: [], sown: false, grow: 0 };
  settleOn(w, b, d);
  if (d.plaza) for (const o of buildingsOf(w, band)) if (BUILDINGS[o.type].plaza) b.replaces = o.id;
  add(w, b);
  if (road) { b.door = start; layRoad(w, band, start, road); }
  return b;
}
// Building clears its lot: fields under it are given up, trees go from it and from in front of it.
function settleOn(w, b, d) {
  const s = w.size, field = b.type === 'field', m = field ? 0 : 1;
  for (let y = b.y - m; y < b.y + d.h + m * 2; y++) for (let x = b.x - m; x < b.x + d.w + m; x++) {
    if (x < 0 || y < 0 || x >= s || y >= s) continue;
    const i = y * s + x, inside = x >= b.x && y >= b.y && x < b.x + d.w && y < b.y + d.h;
    if (inside) { const f = !field && fieldAt(w, i); if (f) remove(w, f); if (w.tiles.road[i] === WALL) w.tiles.road[i] = 0; }
    clearTile(w, i, inside ? 5 : 30);
  }
}

// Start rebuilding a home into a better one where it stands; people live in it meanwhile.
function rebuild(w, b, to) {
  const d = BUILDINGS[b.type], n = BUILDINGS[to];
  for (const ox of [(d.w - n.w) >> 1, 0, d.w - n.w]) for (const oy of [d.h - n.h, 0]) {
    const x = b.x + ox, y = b.y + oy;
    if (!free(w, x, y, n.w, n.h, { self: b.id }) || (n.w > d.w && count(w, x, y, n.w, n.h, 1, (i) => w.tiles.building[i] > 0 && w.tiles.building[i] !== b.id && w.tiles.road[i] === 0) > 2)) continue;
    mark(w, b, false); settleOn(w, { x, y, type: to }, n);
    b.x = x; b.y = y; b.up = to; b.work = 0; mark(w, b, true, to); repaintLot(w, b);
    return true;
  }
  if (b.type === 'hut') { remove(w, b); return true; } // no room for more on this spot: the family gets a new house elsewhere
  b.stuck = w.tick + CONFIG.TOWN_SKIP_DAYS * TICKS_PER_DAY; // no room: tried again later
  return false;
}

// ---------- the planner ----------
// Runs every PLAN_HOURS and starts a few sites at once: a roof for every household and food first,
// then the granary, better homes and the buildings the stage and era allow.
const farmMul = (band) => 1 + eraOf(band) * CONFIG.ERA_FARM_MUL; // plough, rotation, machines, fertiliser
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
  for (let k = 0; k < CONFIG.TOWN_PLANS_AT_ONCE; k++) {
    let open = 0;
    for (const b of buildingsOf(w, band)) if (!b.built || b.up) open++;
    if (open >= limit || !planOne(w, band, members.length, need)) return;
  }
}
function planOne(w, band, n, need) {
  const all = buildingsOf(w, band), stage = stageOf(w, band), era = eraOf(band), have = {};
  for (const b of all) { have[b.type] = (have[b.type] || 0) + 1; if (b.up) have[b.up] = (have[b.up] || 0) + 1; }
  const got = (t) => have[t] || 0, ok = (t) => can(t, stage, era) && !band.skip?.[t];
  const start = (type) => {
    const b = place(w, band, type);
    if (!b) (band.skip ||= {})[type] = w.tick + (BUILDINGS[type].near ? CONFIG.TOWN_SKIP_DAYS : 1) * TICKS_PER_DAY; // no free lot (or no rock or shore close by): try again later
    return b;
  };
  if (!got('bonfire') && !got('fountain')) return start('bonfire');
  if (!got('storage_pit') && !got('granary') && !got('warehouse') && ok('storage_pit')) return start('storage_pit');
  const homes = all.filter(isHome), kinds = HOME_TYPES.filter((h) => can(h, stage, era));
  // farmland for everyone, and more while the store runs low: soils and summers differ from place to place
  const days = band.store / (n * CONFIG.BAND_KCAL_PER_HEAD_DAY), fields = got('field'), wantFields = Math.ceil(n / (CONFIG.TOWN_PEOPLE_PER_FIELD * farmMul(band)) * (days < 4 ? 2 : days < 9 ? 1.4 : 1));
  const home = () => { // new homes go up at the edge of town, a style or two behind the centre
    const back = kinds.length > 3 ? 1 + (hash01(w.state.nextBuildingId || 0, band.id, 9) < 0.4 ? 1 : 0) : 0, type = kinds[Math.max(0, kinds.length - 1 - back)];
    if (band.skip?.[type]) return null;
    const b = start(type);
    if (b) b.owners = need.splice(0, BUILDINGS[type].home);
    return b;
  };
  if (need.length && homes.length < 3) { const b = home(); if (b) return b; }
  if (fields < wantFields / 2 && ok('field')) return start('field');
  if (need.length) { const b = home(); if (b) return b; }
  if (fields < wantFields && ok('field')) return start('field');
  // windmills, wells, forges and wooden towers go when the age passes them by
  const old = all.find((b) => b.built && BUILDINGS[b.type].until <= era);
  if (old) { remove(w, old); return old; }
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
  // homes and public buildings take turns
  const upgrade = betterHome(w, band, homes, kinds), wish = CIVIC.find(([type, want]) => ok(type) && got(type) + (NEXT[type] || []).reduce((a, t) => a + got(t) + (NEXT[t] || []).reduce((x, u) => x + got(u), 0), 0) < want(n, fields));
  band.turn = ((band.turn || 0) + 1) % 3;
  if (wish && (band.turn || !upgrade)) { const b = start(wish[0]); if (b) return b; }
  return upgrade && rebuild(w, upgrade[0], upgrade[1]) ? upgrade[0] : null;
}
// The home that lags furthest behind the style its part of town should have: the newest in the
// centre, the ones before it further out, so a great city has a skyline and old quarters.
function betterHome(w, band, homes, kinds) {
  const best = kinds.length - 1;
  if (best < 1) return null;
  const list = homes.filter((b) => b.built && !b.up && !b.ruin && !(b.stuck > w.tick)).map((b) => { const [x, y] = center(b); return [Math.hypot(x - band.campX, y - band.campY), b]; }).sort((a, b) => a[0] - b[0]);
  let pick = null, gap = 0;
  list.forEach(([, b], k) => {
    const f = k / homes.length, want = Math.max(1, best - (f < 0.3 ? 0 : f < 0.6 ? 1 : f < 0.85 ? 2 : 3)), lag = want - kinds.indexOf(b.type);
    if (lag > gap) { gap = lag; pick = [b, kinds[want]]; }
  });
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
        if (!band.settled) settle(w, band, members, bus); else if (members.length) planTown(w, band, members);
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
  let docks = 0, mul = 1, well = null;
  for (const b of buildingsOf(w, band)) if (b.built) { mul += BUILDINGS[b.type].know || 0; if (b.type === 'dock') docks++; if (b.type === 'well') well ||= b; }
  if (well) band.water = [well.x, well.y];
  band.store += docks * CONFIG.DOCK_KCAL_DAY;
  // a hungry town is fed from the fullest granary of its kingdom
  const day = CONFIG.BAND_KCAL_PER_HEAD_DAY, need = members.length * day, spare = (o) => o.store - o.members.length * day * CONFIG.RELIEF_KEEP_DAYS;
  if (band.kingdom && band.store < need * CONFIG.RELIEF_BELOW_DAYS) {
    const rich = w.state.bands.reduce((a, o) => (o !== band && o.kingdom === band.kingdom && spare(o) > (a ? spare(a) : 0) ? o : a), null);
    if (rich) { const give = Math.min(spare(rich) / 2, need * CONFIG.RELIEF_DAYS); rich.store -= give; band.store += give; }
  }
  band.reach = reachOf(w, band);
  tidy(w, band);
  fieldsDay(w, band);
  townWall(w, band);
  // knowledge: people, schools, libraries and universities; enough of it opens the next era
  const stage = stageOf(w, band), era = eraOf(band);
  band.know = (band.know || 0) + members.length * CONFIG.KNOW_PER_PERSON_DAY * mul;
  if (era + 1 < ERAS.length && band.know >= CONFIG.ERA_KNOW[era] && stage >= ERA_STAGE[era + 1]) {
    band.era = era + 1;
    for (const i of band.roads?.i || []) markChunk(w, i); // repaved in the new style
    if (bus) bus.emit('townEra', { band: band.id, era: ERAS[band.era], x: band.campX, y: band.campY });
  }
  if (stage !== (band.stage || 0)) {
    if (stage > (band.stage || 0) && bus) bus.emit('townGrew', { band: band.id, stage: STAGES[stage], x: band.campX, y: band.campY });
    band.stage = stage;
  }
}
// Trees stay between the houses (WorldBox towns are green), but thinned out, and never on a road.
function tidy(w, band) {
  const r = Math.ceil(band.reach) + 1, s = w.size, t = w.tiles, share = eraOf(band) >= E.industrial ? CONFIG.TOWN_TREE_SHARE / 2 : CONFIG.TOWN_TREE_SHARE;
  for (let y = Math.max(0, band.campY - r); y <= Math.min(s - 1, band.campY + r); y++) for (let x = Math.max(0, band.campX - r); x <= Math.min(s - 1, band.campX + r); x++) {
    const i = y * s + x;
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
  for (const f of buildingsOf(w, band)) {
    if (f.type !== 'field' || !f.built) continue;
    const i = (f.y + 1) * s + f.x + 1, temp = dayTemp(w, i, w.tick);
    f.warm = temp >= CONFIG.CROP_MIN_C + 1;
    if (!f.sown) continue;
    if (temp < CONFIG.CROP_FROST_C) { f.sown = false; f.grow = 0; continue; }
    let g = temp < CONFIG.CROP_MIN_C ? 0 : Math.min(1, (temp - CONFIG.CROP_MIN_C) / 8);
    g *= Math.max(0, Math.min(1, t.soilWater[i] / CONFIG.CROP_SOIL_WATER)) * (0.5 + t.fertility[i] / 200);
    if (t.flood[i] > 40 || t.fire[i]) g = 0;
    if (w.state.timers.poor_harvest > w.tick) g *= 0.6;
    if (w.state.timers.bountiful_year > w.tick) g *= 1.3;
    f.grow += g;
  }
}
// What a field still needs: sowing while it is warm, the harvest when ripe or before the cold.
export const fieldWork = (w, f) => (!f.sown ? (f.warm !== false ? 'sow' : null) : f.grow >= CONFIG.CROP_GROW_DAYS || (f.warm === false && f.grow >= 1) ? 'harvest' : null);

// ---------- jobs for the AI ----------
// An unfinished building or a field that needs work: a near one, but not the same one for everybody.
export function siteFor(w, band, p) {
  if (!band || !band.settled) return null;
  let best = null, bestD = Infinity;
  const hungry = band.store < band.members.length * CONFIG.BAND_KCAL_PER_HEAD_DAY * CONFIG.RELIEF_BELOW_DAYS; // the fields first then
  for (const b of buildingsOf(w, band)) {
    if (b.built && !b.up && !(b.type === 'field' && fieldWork(w, b))) continue;
    const [cx, cy] = center(b), d = Math.hypot(cx - p.x, cy - p.y) + hash01(p.id, b.id, 3) * CONFIG.SITE_SPREAD + (hungry && !(b.built && b.type === 'field') ? 99 : 0);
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
    // timber for wooden buildings and early eras, stone after; without it builders make do, slower
    const d = BUILDINGS[site.up || site.type], mat = d.wood || eraOf(band) < E.classical ? 'wood' : 'stone', need = hours * CONFIG.BUILD_MATERIAL_PER_HOUR;
    let speed = CONFIG.BUILD_PACE;
    if ((band[mat] || 0) >= need) band[mat] -= need; else speed *= CONFIG.NO_MATERIAL_SPEED;
    site.work += hours * speed * (1 + skillLevel / 10) * (1 + eraOf(band) * CONFIG.ERA_BUILD_MUL); // tools and machines build faster
    if (site.work < d.work * (site.up ? CONFIG.REBUILD_SHARE : 1)) return 'construction';
    if (site.up) { site.type = site.up; site.up = null; site.era = eraOf(band); }
    site.built = true; site.done = w.tick; repaintLot(w, site);
    if (site.replaces) { const old = building(w, site.replaces); if (old) { remove(w, old); mark(w, site, true); } site.replaces = null; }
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
  const h = p.homeId && building(w, p.homeId);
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

// Lava and the sea destroy buildings; fire burns wooden ones down to the ground. The buildings and roads of a
// town that is gone fall into ruin and vanish.
export function hazardsDay(w) {
  const s = w.size, t = w.tiles, bands = new Set(w.state.bands.map((b) => b.id));
  for (const b of B(w).slice()) {
    const d = BUILDINGS[b.type];
    if (!d) { remove(w, b); continue; }
    const i = (b.y + (d.h >> 1)) * s + b.x + (d.w >> 1);
    if (t.lava[i] || (d.wood && t.fire[i]) || (t.height[i] < CONFIG.SEA_LEVEL && b.type !== 'dock')) { remove(w, b); continue; }
    if (b.type === 'field' && t.fire[i]) { b.grow = 0; b.sown = false; }
    if (!bands.has(b.band)) { b.ruin = (b.ruin || 0) + 1; b.sown = false; if (b.ruin > CONFIG.RUIN_DAYS) remove(w, b); }
  }
}
export { dropRoads };
