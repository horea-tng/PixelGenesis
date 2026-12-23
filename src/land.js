// The land of the towns (section 18). A country is not a circle: it goes where its people go. The map is
// divided into small cells; every town holds a list of them (band.land, saved). The most adventurous of a town
// set out for places nobody has been to, and plant a flag there: the way they walked and the ground around the
// flag become their country's. Between that, a town takes in the places its people walk and work in, richer
// ground first. What nobody visits is given up when the town cannot hold more. In war soldiers take the land
// they stand on. The cells are drawn with wavy edges, so no border is a straight line.
import { CONFIG } from './config.js';
import { MINERAL, BIOME } from './data.js';
import { WATER, TICKS_PER_DAY } from './world.js';
import { noise2 } from './noise.js';
import { Rng } from './rng.js';
import { expr } from './genetics.js';
import { addLog } from './entities.js';
import { findPath, walkable } from './path.js';
import { buildingsOf, stageOf } from './town.js';
import { wishes } from './mining.js';
import { enemiesOf } from './kingdoms.js';

const C = CONFIG.LAND_CELL, across = (w) => Math.ceil(w.size / C);
export const cellAt = (w, x, y) => Math.min(across(w) - 1, (y / C) | 0) * across(w) + Math.min(across(w) - 1, (x / C) | 0);
export const cellSpot = (w, c) => [(c % across(w)) * C + (C >> 1), ((c / across(w)) | 0) * C + (C >> 1)];
const beside = (w, c) => { const n = across(w), x = c % n, y = (c / n) | 0; return [x > 0 && c - 1, x < n - 1 && c + 1, y > 0 && c - n, y < n - 1 && c + n].filter((v) => v !== false); };
const around = (w, c, r) => { const n = across(w), x = c % n, y = (c / n) | 0, out = []; for (let b = Math.max(0, y - r); b <= Math.min(n - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(n - 1, x + r); a++) out.push(b * n + a); return out; };

// Which town holds each cell: made from the towns' lists, never saved.
export function lands(w) {
  if (!w.land) { w.land = { town: new Int32Array(across(w) ** 2), version: 1 }; for (const b of w.state.bands) if (b.land) { b.land = b.land.filter((c) => !w.land.town[c]); for (const c of b.land) w.land.town[c] = b.id; } }
  return w.land;
}
const townById = (w, id) => (id ? w.state.bands.find((b) => b.id === id) : null);
export const holder = (w, x, y) => townById(w, lands(w).town[cellAt(w, x, y)]) || null; // the town whose land this is
export function give(w, c, band) { // a cell changes hands (band null: nobody's any more)
  const L = lands(w), old = townById(w, L.town[c]);
  if (old === band) return;
  if (old) { old.land = old.land.filter((o) => o !== c); if (old.kept) old.kept = old.kept.filter((o) => o !== c); }
  if (band) (band.land ||= []).push(c);
  L.town[c] = band ? band.id : 0; L.version++;
}
const dryOf = (w, c) => { const [x, y] = cellSpot(w, c), t = w.tiles; let n = 0; for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) { const i = Math.min(w.size - 1, y + b) * w.size + Math.min(w.size - 1, x + a); if (t.height[i] >= CONFIG.SEA_LEVEL && t.waterType[i] !== WATER.SALT) n++; } return n; };
export const claimable = (w, c) => dryOf(w, c) >= 2;
// How good a cell is to have: ore the town wants, woods, good soil; mountains and deserts are worth little.
function goods(w, c, want) {
  const s = w.size, t = w.tiles, [x, y] = cellSpot(w, c); let v = 0;
  for (let b = y - 2; b < y + 2; b++) for (let a = x - 2; a < x + 2; a++) {
    const i = b * s + a; if (a < 0 || b < 0 || a >= s || b >= s) continue;
    if (t.resource[i]) v += (want ? want[t.resource[i] - 1] : 0.3) * 1.2;
    v += t.waterType[i] === WATER.FRESH ? 0.05 : t.treeAge[i] ? 0.03 : t.biome[i] === BIOME.mountain ? 0 : t.fertility[i] * 0.0006;
  }
  return v;
}
export const landCap = (w, band) => Math.round((CONFIG.LAND_BASE + band.members.length * CONFIG.LAND_PER_PERSON + stageOf(w, band) * CONFIG.LAND_PER_STAGE) * (band.expand > w.tick || policyOf(w, band) === 'expand' ? CONFIG.LAND_EXPAND_MUL : 1));
const policyOf = (w, band) => w.state.kingdoms?.find((k) => k.id === band.kingdom)?.policy;

// The first land of a new town: the ground around its fire (in a save from before: what its circle held near by).
function start(w, band) {
  const L = lands(w), n = Math.max(CONFIG.LAND_START, Math.min(landCap(w, band) * 0.6, band.kingdom && band.members.length > 40 ? 999 : 0)), home = cellAt(w, band.campX, band.campY), seen = new Set([home]);
  band.land = [];
  for (const c of seen) { // outward in rings, over land only
    if (band.land.length >= n) break;
    if (!L.town[c] && (claimable(w, c) || c === home)) give(w, c, band);
    if (claimable(w, c)) for (const o of beside(w, c)) seen.add(o);
  }
}
// What a square is worth to a town: footprints, what grows or lies there, how far off it is.
function valuer(w, b) {
  const want = wishes(w, b), n = across(w), home = cellAt(w, b.campX, b.campY), hx = home % n, hy = (home / n) | 0, trail = b.trail || {};
  return (c) => (trail[c] || 0) + beside(w, c).reduce((a, o) => a + (trail[o] || 0), 0) * 0.2 + goods(w, c, want) - Math.hypot(c % n - hx, ((c / n) | 0) - hy) * CONFIG.LAND_FAR;
}
// A town takes in the best squares along its border, as many as `steps`, each worth more than `least`. Hollows fill first.
export function grow(w, b, steps, least, keep = false) { // keep: land the player asked for, not given up again
  if (!b.land || steps <= 0) return 0;
  const L = lands(w), value = valuer(w, b), edge = new Map(); let n = 0;
  for (const c of b.land) for (const o of beside(w, c)) if (!L.town[o] && !edge.has(o) && claimable(w, o)) edge.set(o, value(o) + beside(w, o).filter((q) => L.town[q] === b.id).length * 0.25);
  for (const [c, v] of [...edge].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, steps)) if (v > least) { give(w, c, b); if (keep) (b.kept ||= []).push(c); n++; }
  return n;
}
// Once an hour: footprints outside the border, and the next piece of what the explorers have claimed.
export function landHour(w) {
  const L = lands(w);
  for (const p of w.people) {
    if (p.age < 13 || p.body.asleep || !p.bandId || p.soldier) continue;
    const c = cellAt(w, p.x, p.y), b = L.town[c] ? null : townById(w, p.bandId);
    if (b?.land && claimable(w, c)) (b.trail ||= {})[c] = Math.min(CONFIG.LAND_TRAIL_MAX, (b.trail[c] || 0) + (p.job === 'explorer' ? 2 : 1));
  }
  for (const b of w.state.bands) {
    let n = CONFIG.LAND_CLAIMS_HOUR;
    while (b.land && b.claims?.length && n > 0) { const c = b.claims.shift(); if (!L.town[c] && claimable(w, c)) { give(w, c, b); n--; } }
  }
}
// Once a day: towns grow into what they use, up to what they can hold, and give up what is cut off or idle.
export function landDay(w) {
  const L = lands(w);
  if (w.state.flags) w.state.flags = w.state.flags.filter((f) => { const b = townById(w, L.town[cellAt(w, f.x, f.y)]); return w.tick - f.tick < TICKS_PER_DAY * (b && b.kingdom === f.k ? CONFIG.FLAG_DAYS : 2); });
  for (const id of [...new Set(L.town)]) if (id && !townById(w, id)) for (let c = 0; c < L.town.length; c++) if (L.town[c] === id) { L.town[c] = 0; L.version++; } // a town that is gone holds nothing
  for (const b of w.state.bands) {
    if (!b.settled || !b.kingdom || !b.members.length) continue;
    if (!b.land) start(w, b);
    const value = valuer(w, b), cap = landCap(w, b), home = cellAt(w, b.campX, b.campY), trail = (b.trail ||= {}), must = new Set([home]);
    for (const q of buildingsOf(w, b)) if (!q.ruin) must.add(cellAt(w, q.x + 1, q.y + 1)); // where a town has built is its own
    for (const c of must) if (L.town[c] !== b.id && (!L.town[c] || !(townById(w, L.town[c])?.land || []).length || !buildingsOf(w, townById(w, L.town[c])).some((q) => cellAt(w, q.x + 1, q.y + 1) === c))) give(w, c, b);
    const room = Math.round(cap * CONFIG.LAND_QUIET_SHARE) - b.land.length; // a quiet town fills a good half of what it could hold; the rest is for those who go and find it
    grow(w, b, Math.min(room, Math.ceil(2 + Math.sqrt(b.members.length) * CONFIG.LAND_STEPS)), 0);
    // a hollow shut in by the country on three sides or more belongs to it
    const own = (c) => { const o = L.town[c]; return o === b.id || (o && townById(w, o)?.kingdom === b.kingdom); };
    for (const c of new Set(b.land.flatMap((o) => beside(w, o)))) if (!L.town[c] && claimable(w, c) && beside(w, c).filter(own).length >= 3) give(w, c, b);
    // land no longer joined to the town through its own country is lost
    const seen = new Set([home]);
    for (const c of seen) for (const o of around(w, c, 1)) if (!seen.has(o) && own(o)) seen.add(o);
    for (const c of b.land.slice()) if (!seen.has(c) && !must.has(c) && !b.kept?.includes(c)) give(w, c, null);
    const over = b.land.length - cap;
    if (over > 0) { // too much to hold: what is least used goes, from the rim
      const rim = b.land.filter((c) => !must.has(c) && !b.kept?.includes(c) && beside(w, c).filter((o) => !own(o)).length > 1).map((c) => [value(c), c]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
      for (const [, c] of rim.slice(0, Math.min(over, 6))) give(w, c, null);
    }
    for (const c in trail) { trail[c] *= CONFIG.LAND_TRAIL_FADES; if (trail[c] < 0.3) delete trail[c]; }
  }
}

// ---------- the explorers ----------
// How adventurous somebody is, 0 to about 1: open to new things, brave, curious, dreaming of the wide world.
export function daring(p) {
  const T = p.traits, b = p.mind?.big;
  return Math.max(0, Math.min(1, (b ? b.openness : 50) / 160 + expr(p.genome, 'strength') * 0.1 + (T.includes('curious') ? 0.2 : 0) + (T.includes('brave') ? 0.15 : 0) + (T.includes('nature_lover') ? 0.1 : 0) + (p.mind?.goal === 'see_world' ? 0.25 : 0) - (T.includes('cowardly') ? 0.3 : 0) - (T.includes('lazy') ? 0.15 : 0)));
}
// Where to go next: a place nobody holds, the further the bolder the explorer, rather with ore, woods and good
// ground, and rather on in the direction they went before.
export function expedition(w, p, band, rng) {
  const L = lands(w), want = wishes(w, band), d0 = daring(p), far = CONFIG.SCOUT_MIN + (CONFIG.SCOUT_MAX - CONFIG.SCOUT_MIN) * d0, out = [];
  for (let k = 0; k < CONFIG.SCOUT_LOOKS; k++) {
    const a = rng.range(0, Math.PI * 2), d = rng.range(0.45, 1) * far, x = Math.round(band.campX + Math.cos(a) * d), y = Math.round(band.campY + Math.sin(a) * d);
    if (x < 3 || y < 3 || x > w.size - 4 || y > w.size - 4 || !walkable(w, y * w.size + x) || w.tiles.waterType[y * w.size + x] !== WATER.NONE) continue;
    const c = cellAt(w, x, y);
    if (L.town[c]) continue;
    const turn = p.ai.heading === undefined ? 0 : Math.cos(a - p.ai.heading), near = around(w, c, 1).reduce((s, o) => s + (L.town[o] ? -0.5 : goods(w, o, want)), 0);
    out.push([near + (d / far) * 3 * (0.5 + d0) + turn * 1.5 - (w.state.flags || []).filter((f) => Math.hypot(f.x - x, f.y - y) < 10).length * 3 + rng.range(0, 2), x, y, a]);
  }
  out.sort((a, b) => b[0] - a[0]);
  for (const [, x, y, a] of out.slice(0, 3)) if (findPath(w, p.x, p.y, x, y, CONFIG.PATH_NODE_CAP * 2)) { p.ai.heading = a; return { x, y, way: [], since: w.tick }; }
  return null;
}
export function track(w, p) { const q = p.ai.quest; if (!q) return; const c = cellAt(w, p.x, p.y); if (q.way[q.way.length - 1] !== c && !q.way.includes(c)) q.way.push(c); } // the cells they walk through
// They have arrived: the flag goes up, and the way there and the ground around it are claimed, from home outward.
export function plantFlag(w, p, band) {
  const q = p.ai.quest, x = Math.round(p.x), y = Math.round(p.y), L = lands(w), here = cellAt(w, x, y);
  p.ai.quest = null; p.ai.rested = w.tick + CONFIG.SCOUT_REST_DAYS * TICKS_PER_DAY;
  if (!band.kingdom || (L.town[here] && townById(w, L.town[here])?.kingdom !== band.kingdom)) return false; // somebody was here first
  const claims = [...(q?.way || []), ...around(w, here, 1).sort((a, b) => Math.abs(a - here) - Math.abs(b - here))];
  band.claims = [...new Set([...claims.filter((c) => !L.town[c]), ...(band.claims || [])])].slice(0, 80);
  for (const c of claims) (band.trail ||= {})[c] = CONFIG.LAND_TRAIL_MAX; // remembered for a good while
  const near = (w.state.flags ||= []).findIndex((f) => f.k === band.kingdom && Math.hypot(f.x - x, f.y - y) < 9); if (near >= 0) w.state.flags.splice(near, 1); // one flag to a place
  w.state.flags.push({ x, y, k: band.kingdom, by: p.id, tick: w.tick }); if (w.state.flags.length > 160) w.state.flags.shift();
  // what is worth telling: the best thing within a few steps
  const s = w.size, seen = new Set(); let find = null;
  for (let b = Math.max(0, y - 5); b <= Math.min(s - 1, y + 5); b++) for (let a = Math.max(0, x - 5); a <= Math.min(s - 1, x + 5); a++) if (w.tiles.resource[b * s + a]) seen.add(w.tiles.resource[b * s + a]);
  for (const id of ['mythril', 'adamantine', 'gold', 'gems', 'silver', 'iron', 'copper', 'coal', 'tin']) if (seen.has(MINERAL[id])) { find = id; break; }
  p.flags = (p.flags || 0) + 1; p.renown += 2;
  const d = Math.round(Math.hypot(x - band.campX, y - band.campY));
  addLog(w, p, 'explored', { d, mineral: find });
  w.bus?.emit('explored', { by: p.id, band: band.id, kingdom: band.kingdom, mineral: find, d, news: p.flags === 1 || d >= CONFIG.SCOUT_NEWS || ['mythril', 'adamantine', 'gold', 'gems'].includes(find), x, y });
  return true;
}
// A soldier with nobody against him takes the ground he stands on, where it touches his own country.
export function takeGround(w, p, band) {
  const L = lands(w), c = cellAt(w, p.x, p.y), old = townById(w, L.town[c]);
  if (!old || !band.land || !p.soldier || old.kingdom === band.kingdom || !enemiesOf(w, band.kingdom).includes(old.kingdom) || !beside(w, c).some((o) => townById(w, L.town[o])?.kingdom === band.kingdom)) return;
  if (buildingsOf(w, old).some((q) => q.type !== 'field' && cellAt(w, q.x + 1, q.y + 1) === c)) return; // the streets are taken with the town
  const from = old.kingdom; give(w, c, band); (band.trail ||= {})[c] = CONFIG.LAND_TRAIL_MAX;
  return from; // whom it was taken from
}

// ---------- the map of countries (runtime only, for drawing and for who borders on whom) ----------
export function territory(w) {
  const n = w.size * w.size, s = w.size, L = lands(w), N = across(w);
  if (!w.terr || w.terr.owner.length !== n) {
    w.terr = { owner: new Uint16Array(n), cell: new Int32Array(n), version: 0, borders: new Map() };
    const salt = new Rng(`${w.seed}:land`).u32() & 0x7fffffff, k = (v) => Math.max(0, Math.min(s - 1, Math.round(v)));
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) w.terr.cell[y * s + x] = cellAt(w, k(x + noise2(x / 7, y / 7, salt) * CONFIG.LAND_WAVES), k(y + noise2(x / 7, y / 7, salt + 9) * CONFIG.LAND_WAVES)); // wavy edges
  }
  const of = new Map(w.state.bands.filter((b) => b.settled && b.kingdom && b.members.length).map((b) => [b.id, b.kingdom])), k = L.town.length, who = new Uint16Array(k);
  for (let c = 0; c < k; c++) who[c] = of.get(L.town[c]) || 0;
  const { owner, cell } = w.terr, t = w.tiles;
  for (let i = 0; i < n; i++) owner[i] = t.height[i] < CONFIG.SEA_LEVEL || t.waterType[i] ? 0 : who[cell[i]]; // land only, as in WorldBox
  const borders = new Map();
  for (let c = 0; c < k; c++) for (const o of [c % N < N - 1 ? c + 1 : -1, c + N < k ? c + N : -1]) { const a = who[c], b = o < 0 ? 0 : who[o]; if (a && b && a !== b) { const key = a < b ? `${a}:${b}` : `${b}:${a}`; borders.set(key, (borders.get(key) || 0) + C); } }
  w.terr.borders = borders; w.terr.made = L.version; w.terr.version++;
}
export const kingdomAt = (w, i) => { const b = townById(w, lands(w).town[cellAt(w, i % w.size, (i / w.size) | 0)]); return b ? b.kingdom : 0; }; // whose country a tile is, for the simulation
