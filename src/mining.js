// Mining (section 13): the rocks and ore outcrops of the map are broken up and carried home. A town looks
// at what it lacks (stone to build with, the metals its age works, coal for its furnaces), picks a rock or
// two within reach, and its miners keep at each until it is gone; then they start on the next. Where the
// surface is worked out, the mine building brings ore up from below. New veins come to light slowly.
// Whatever lies in the town or at its gates is always picked up, wanted or not, and draws more hands the more
// there is of it: what the player gives a town, it takes (Decision 2026-12-23 Gold is money).
import { CONFIG } from './config.js';
import { MINERALS, MINERAL } from './data.js';
import { WATER, TICKS_PER_DAY, markChunk } from './world.js';
import { hash01, Rng } from './rng.js';
import { depositAt } from './worldgen.js';
import { addLog } from './entities.js';
import { walkable, stepsFrom } from './path.js';
import { buildingsOf, stow } from './town.js';
import { RAW, gain, lack, missing } from './materials.js';
import { ERA_ORE } from './ages.js';
import { kingdomAt } from './land.js';

const today = (w) => Math.floor(w.tick / TICKS_PER_DAY);
// How much of a rock is left, as it is drawn: whole, broken into, rubble.
export const rockStage = (units) => (units > CONFIG.ROCK_WHOLE ? 0 : units > CONFIG.ROCK_RUBBLE ? 1 : 2);

// How badly the town wants each mineral, 0 to about 1: what its age asks for, less what lies in store.
export function wishes(w, band) {
  const n = Math.max(1, band.members.length), era = band.era || 0, day = today(w);
  if (band.wish?.day === day) return band.wish.by;
  // what it lacks to build with comes first: stone or metal, by how much of each is missing
  const left = (have, each = CONFIG.ORE_PER_PERSON) => Math.max(CONFIG.MINE_IDLE, 1 - (have || 0) / (each * n)), need = missing(band, 1) + missing(band, 2) || 1;
  const build = (k) => Math.max(CONFIG.MINE_IDLE, lack(band, k) * CONFIG.MINE_BUILD * missing(band, k) / need), stone = build(1), metal = band.noMetal >= day - 1 ? 1 : build(2);
  const next = band.struck?.[MINERAL[ERA_ORE[era + 1]] - 1] === undefined ? ERA_ORE[era + 1] : null; // what the next age lives on is looked for before it comes
  const by = MINERALS.map((m) => (m.id === next ? CONFIG.ORE_NEXT_WISH : 0) + m.want[era] * (m.gives === 'stone' ? stone : m.gives > 0 ? metal : Math.max(RAW.includes(m.id) ? metal : 0, left(band.ores?.[m.id], m.id === 'gold' ? CONFIG.RICH_GOLD : undefined)) * (m.want[era] >= 1 && band.noMetal >= day - 1 ? 2 : 1)));
  band.wish = { day, by };
  return by;
}
// The rocks a town can get at today, nearest first: a short walk from its plaza (not across a lake) and not on somebody else's land.
function rocksNear(w, band) {
  if (band.rocks?.day === today(w)) return band.rocks.list;
  const t = w.tiles, list = [];
  for (const [i, d] of stepsFrom(w, band.campX, band.campY, Math.max(CONFIG.MINE_RADIUS, (band.reach || 0) * 1.5 + CONFIG.MINE_DOOR))) if (t.resource[i] && t.resourceAmount[i] > 0 && [0, band.kingdom].includes(kingdomAt(w, i))) list.push([Math.round(d), i]);
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  band.rocks = { day: today(w), list };
  return list;
}
const atDoor = (w, band, i) => Math.hypot(i % w.size - band.campX, ((i / w.size) | 0) - band.campY) <= (band.reach || CONFIG.CAMP_RADIUS) + CONFIG.MINE_DOOR;
// How much a rock is worth going to: what is in it, and more when it lies in the town or at its gates.
const worthOf = (w, band, i) => wishes(w, band)[w.tiles.resource[i] - 1] + (atDoor(w, band, i) ? CONFIG.MINE_DOOR_WISH : 0);
// How many more miners it takes to bring in what lies there within a few days.
export function rush(w, band, n) {
  const t = w.tiles, units = rocksNear(w, band).reduce((s, [, i]) => s + (t.resource[i] && MINERALS[t.resource[i] - 1].gives !== 'stone' && atDoor(w, band, i) ? t.resourceAmount[i] : 0), 0); // boulders lie everywhere
  return Math.min(Math.floor(n * CONFIG.MINE_RUSH), Math.floor(units / (CONFIG.MINE_HOURS * CONFIG.MINE_UNITS_PER_HOUR * 2 * CONFIG.MINE_RUSH_DAYS)));
}
// The rocks being worked, chosen each morning and whenever one is gone: what the town lacks most, near by,
// and rather the ones already broken into; of what lies at its door, one of every kind.
function faces(w, band) {
  const t = w.tiles, good = (i) => t.resource[i] && t.resourceAmount[i] > 0 && !(band.noWay?.[i] > w.tick), day = today(w);
  if (band.faces && band.facesDay === day && band.faces.every(good)) return band.faces;
  const begun = new Set(band.faces), kinds = new Set(), most = 1 + Math.floor((band.miners || 0) / 2);
  for (const k in band.noWay) if (band.noWay[k] <= w.tick) delete band.noWay[k];
  band.facesDay = day;
  return (band.faces = rocksNear(w, band).filter(([, i]) => good(i)).map(([d, i]) => [worthOf(w, band, i) * (begun.has(i) ? 3 : 1) / (CONFIG.MINE_NEAR + d), i])
    .filter(([v]) => v > 0).sort((p, q) => q[0] - p[0] || p[1] - q[1])
    .filter(([, i], k) => { const m = t.resource[i], first = !kinds.has(m) && atDoor(w, band, i); if (k < most || first) kinds.add(m); return k < most || first; }).map(([, i]) => i));
}
const shafts = (w, band) => buildingsOf(w, band).filter((b) => b.type === 'mine' && b.built);
// The rocks worth going to: with a mine in town, only those of something it badly wants and those at its door; for the rest they go below.
function worthIt(w, band) {
  const want = wishes(w, band), least = shafts(w, band).length ? Math.max(...want) * CONFIG.MINE_SURFACE : 0;
  return faces(w, band).filter((i) => want[w.tiles.resource[i] - 1] >= least || atDoor(w, band, i));
}
// How much the town wants somebody at the rocks now (0: nothing to do there).
export function mineWish(w, band) {
  const want = wishes(w, band);
  return Math.max(shafts(w, band).length ? Math.max(...want) * 0.7 : 0, ...worthIt(w, band).map((i) => worthOf(w, band, i)));
}
// Where somebody goes to mine: a free side of the rock that is nearest and least crowded, or down the mine.
export function mineSpot(w, band, p) {
  const s = w.size, t = w.tiles, crowd = new Map();
  for (const id of band.members) { const r = w.byId.get(id)?.ai?.task?.rock; if (r) crowd.set(r, (crowd.get(r) || 0) + 1); }
  let best = null, bestD = Infinity;
  const shift = CONFIG.MINE_HOURS * CONFIG.MINE_UNITS_PER_HOUR * (1 + (band.era || 0) * CONFIG.ERA_GATHER_MUL); // about what one man breaks off in a shift: no more men to a rock than it has work for
  for (const i of worthIt(w, band)) if ((crowd.get(i) || 0) * shift < t.resourceAmount[i]) { const d = Math.hypot(i % s - p.x, ((i / s) | 0) - p.y) + (crowd.get(i) || 0) * 5; if (d < bestD) { bestD = d; best = i; } }
  if (best === null) { const list = shafts(w, band), b = list[p.id % list.length]; return b ? { shaft: b.id, x: b.x + 1, y: b.y + 2 } : null; }
  const x = best % s, y = (best / s) | 0, side = [[-1, 0], [1, 0], [0, 1], [-1, 1], [1, 1], [0, -1], [-1, -1], [1, -1]].map(([dx, dy], k) => [x + dx, y + dy, k + ((p.id * 5) % 3) * (k < 5 ? 1 : 0) + ((x + dx - p.x) * dx > 0 ? 1.5 : 0)])
    .filter(([a, b]) => { const j = b * s + a; return a > 0 && b > 0 && a < s && b < s && walkable(w, j) && t.waterType[j] === WATER.NONE && t.building[j] <= 0 && !t.resource[j]; }).sort((a, b) => a[2] - b[2])[0];
  return { rock: best, x: side ? side[0] : x, y: side ? side[1] : y };
}
export function noWayTo(w, band, i) { (band.noWay ||= {})[i] = w.tick + CONFIG.TOWN_SKIP_DAYS * TICKS_PER_DAY; } // behind a cliff or a river: left alone for a while

// A shift at the rock is over: what broke off goes into the bag. True when there is something to carry home.
export function strike(w, p, band, task, units, rng) {
  const t = w.tiles, i = task.rock;
  let m = -1, n = 0;
  if (task.shaft) { // below ground there is a little of everything the hills hold
    const want = wishes(w, band), sum = want.reduce((a, b) => a + b, 0);
    if (!sum) return false;
    let r = rng.float() * sum; m = want.findIndex((v) => (r -= v) <= 0); n = Math.ceil(units * CONFIG.SHAFT_SHARE);
  } else {
    if (!t.resource[i]) return false;
    m = t.resource[i] - 1; n = Math.min(t.resourceAmount[i], Math.ceil(units));
    const was = rockStage(t.resourceAmount[i]);
    t.resourceAmount[i] -= n;
    if (!t.resourceAmount[i]) {
      t.resource[i] = 0;
      const gone = (w.state.rubble ||= []); gone.push({ x: i % w.size, y: (i / w.size) | 0, tick: w.tick, m }); if (gone.length > 40) gone.shift();
    }
    if (!t.resource[i] || rockStage(t.resourceAmount[i]) !== was) markChunk(w, i);
  }
  const old = p.inventory.ore; // two kinds at once: the lesser load is left behind
  p.inventory.ore = old && old.m === m ? { m, n: old.n + n } : { m, n };
  if (MINERALS[m].ore && !band.struck?.[m]) { // the first of its kind for this town
    (band.struck ||= {})[m] = w.tick;
    addLog(w, p, 'struck', { mineral: MINERALS[m].id }); p.renown += 3;
    if (!w.state.bands.some((o) => o !== band && o.kingdom && o.kingdom === band.kingdom && o.struck?.[m] !== undefined)) w.bus?.emit('oreFound', { by: p.id, band: band.id, mineral: MINERALS[m].id, x: Math.round(p.x), y: Math.round(p.y) });
  }
  return true;
}
// What somebody carries, ore or timber, goes into the town's store.
export function unload(p, band) {
  if (p.inventory.timber) { gain(band, 0, p.inventory.timber); p.inventory.timber = 0; }
  const o = p.inventory.ore;
  if (!o) return;
  p.inventory.ore = null;
  stow(band, o.m, o.n);
  band.mined = (band.mined || 0) + o.n;
}

// Rain and landslides lay new veins bare, a few a day on the whole map, away from the streets.
export function veinsDay(w) {
  const s = w.size, t = w.tiles, salt = new Rng(`${w.seed}:veins`).u32() & 0x7fffffff, day = today(w);
  for (let k = Math.round(CONFIG.VEIN_TRIES * w.n / 65536); k > 0; k--) {
    const i = w.rng.int(0, w.n - 1), x = i % s, y = (i / s) | 0;
    if (t.resource[i] || t.treeAge[i] || t.road[i] || t.building[i] !== -1 || t.waterType[i] !== WATER.NONE || t.height[i] < CONFIG.SEA_LEVEL || w.state.bands.some((b) => Math.hypot(b.campX - x, b.campY - y) < (b.reach || 4) + 1)) continue;
    const m = depositAt(w, x, y, salt, 0, day);
    if (!m) continue;
    t.resource[i] = m; t.resourceAmount[i] = Math.round(CONFIG.ORE_AMOUNT_MIN + hash01(x, y, day) * (CONFIG.ORE_AMOUNT_MAX - CONFIG.ORE_AMOUNT_MIN));
    markChunk(w, i);
  }
}
