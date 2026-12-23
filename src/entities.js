// People registry (sections 6, 7, 9): creating a person from genes and parents, the spatial hash
// for neighbour queries, death and the compact archive of the dead (family trees and the
// chronicle stay complete), kin lookups, and the spawning rules of section 9 (person, couple,
// family, tribe). The systems that move and think live in ai.js, body.js, mind.js, social.js.
import { CONFIG } from './config.js';
import { RACES, SKILLS } from './data.js';
import { TICKS_PER_DAY, WATER } from './world.js';
import { randomGenome, childGenome, kinship, looks, genomeToArray, arrayToGenome } from './genetics.js';
import { createCulture, cultureOf, firstName, surname } from './culture.js';
import { createBody, serializeBody, deserializeBody } from './body.js';
import { createMind, serializeMind, deserializeMind } from './mind.js';
import { createBand, joinBand, leaveBand, bandOf, addGrave } from './settlement.js';
import { onDeath } from './social.js';
import { noGear, outfit, credit, estate, label } from './items.js';
import { gain } from './materials.js';

export const TICKS_PER_YEAR = TICKS_PER_DAY * CONFIG.DAYS_PER_MONTH * CONFIG.MONTHS_PER_YEAR;
// People live faster than the calendar (Decision 2026-12-22 Fast history): childhood runs CHILD_PACE and
// adult life ADULT_PACE years per game year, so new generations fill a town while you watch. Every age
// in the game goes through these two functions.
const GROWN_TICKS = CONFIG.GROWN_AGE / CONFIG.CHILD_PACE * TICKS_PER_YEAR;
export const lifeAge = (ticks) => (ticks < GROWN_TICKS ? ticks / TICKS_PER_YEAR * CONFIG.CHILD_PACE : CONFIG.GROWN_AGE + (ticks - GROWN_TICKS) / TICKS_PER_YEAR * CONFIG.ADULT_PACE);
export const ticksAtAge = (age) => Math.round(age < CONFIG.GROWN_AGE ? age / CONFIG.CHILD_PACE * TICKS_PER_YEAR : GROWN_TICKS + (age - CONFIG.GROWN_AGE) / CONFIG.ADULT_PACE * TICKS_PER_YEAR);
export const lifePace = (age) => (age < CONFIG.GROWN_AGE ? CONFIG.CHILD_PACE : CONFIG.ADULT_PACE); // years lived per game year at this age
export const ageOf = (w, p) => lifeAge(w.tick - p.birth);
export const raceOf = (p) => RACES.find((r) => r.id === p.race) || RACES[0];

// Life stage from age (section 9): baby, toddler, child, teen, adult, elder.
export function stageOf(w, p) {
  const a = ageOf(w, p), r = raceOf(p);
  return a < 1 ? 'baby' : a < 3 ? 'toddler' : a < 13 ? 'child' : a < r.adult ? 'teen' : a < r.elder ? 'adult' : 'elder';
}

// People live in world.people (alive, ordered by id) with world.byId for every id ever (alive or archived).
export function ensurePeople(w) {
  if (w.people) return;
  w.people = []; w.byId = new Map(); w.dead = new Map(); w.grid = new Map();
  w.state.nextPersonId ||= 1;
  w.state.cultures ||= []; w.state.nextCultureId ||= 1;
  w.state.bands ||= []; w.state.nextBandId ||= 1;
  w.state.graves ||= [];
  w.state.secrets ||= []; w.state.nextSecretId ||= 1;
}
export const person = (w, id) => w.byId.get(id) || null; // alive person or archived record
export const alive = (w, id) => { const p = w.byId.get(id); return p && p.alive ? p : null; };
export const tileOf = (w, p) => (p.y | 0) * w.size + (p.x | 0);

export function createPerson(w, rng, o) {
  ensurePeople(w);
  const race = RACES.find((r) => r.id === (o.race || 'human'));
  const sex = o.sex || (rng.chance(0.5) ? 'F' : 'M');
  const mother = o.motherId ? person(w, o.motherId) : null, father = o.fatherId ? person(w, o.fatherId) : null;
  const genome = o.genome || (mother?.genome && father?.genome ? childGenome(rng, mother.genome, father.genome, sex, father ? ageOf(w, father) : 30) : randomGenome(rng, sex, race));
  const culture = cultureOf(w, o.cultureId);
  const p = {
    id: w.state.nextPersonId++, alive: true, race: race.id, sex, cultureId: culture.id, bandId: null, homeId: null,
    name: { first: o.first || firstName(culture, sex, rng), last: '' }, epithet: null,
    birth: o.birth ?? w.tick, x: o.x, y: o.y, px: o.x, py: o.y, dir: 1,
    genome, devZ: rng.gauss(0, 1), looks: looks(genome),
    motherId: o.motherId || null, fatherId: o.fatherId || null, legalFatherId: o.legalFatherId ?? o.fatherId ?? null,
    spouseId: null, exSpouses: [], children: [], adoptedBy: null,
    traits: [], schemes: [], renown: 0, notoriety: 0, status: 'commoner',
    skills: new Float32Array(SKILLS.length), job: null, inventory: { food: 0 }, gear: noGear(), kills: 0, shot: null, hurt: -99,
    rel: new Map(), log: [],
    ai: { task: null, path: null, pathGoal: -1, pause: 0, fails: 0, act: 1.4, date: null, caredBy: null, carrying: null, carriedBy: null },
    bubble: null, emote: null,
    // set by the systems; listed here so every person has the same shape (the engine reads them much faster)
    age: 0, stage: 'adult', health: 100, v: 0, run: 0, soldier: null, host: 0, trek: 0, left: 0, fled: 0, move: null, affairWith: null, f: 0, body: null, mind: null,
  };
  p.name.last = surname(culture, father, mother, rng);
  const ageYears = ageOf(w, p);
  p.body = createBody(w, p, race, ageYears, rng);
  p.mind = createMind(w, p, rng, mother, father, culture, ageYears);
  w.people.push(p);
  w.byId.set(p.id, p);
  if (mother) mother.children.push(p.id);
  if (father && father !== mother) father.children.push(p.id);
  return p;
}

// Death (section 7): every death logs a cause; the body is buried by the band (a grave stays on
// the map); the person moves to the compact archive.
export function kill(w, p, cause, by = null, bus = null) {
  if (!p.alive) return;
  p.alive = false;
  p.death = w.tick;
  p.cause = cause;
  p.killer = by;
  addLog(w, p, 'died', { cause });
  onDeath(w, p);
  const killer = by ? alive(w, by) : null;
  if (killer) { p.slainWith = killer.gear.weapon ? label(killer.gear.weapon) : null; credit(w, killer, p, cause); }
  estate(w, p, killer);
  const carried = p.ai.carrying && alive(w, p.ai.carrying);
  if (carried) carried.ai.carriedBy = null;
  if (p.ai.carriedBy) { const c = alive(w, p.ai.carriedBy); if (c) c.ai.carrying = null; }
  if (bus) bus.emit('death', { id: p.id, cause, by, x: Math.round(p.x), y: Math.round(p.y) });
  addGrave(w, p);
  leaveBand(w, p);
  w.people.splice(w.people.indexOf(p), 1);
  const rec = archive(p);
  w.dead.set(p.id, rec);
  w.byId.set(p.id, rec);
}

export function archive(p) {
  return {
    id: p.id, alive: false, race: p.race, sex: p.sex, cultureId: p.cultureId, name: p.name, epithet: p.epithet,
    birth: p.birth, death: p.death, cause: p.cause, killer: p.killer, slainWith: p.slainWith, motherId: p.motherId, fatherId: p.fatherId,
    legalFatherId: p.legalFatherId, spouseId: p.spouseId, exSpouses: p.exSpouses, children: p.children,
    traits: p.traits.filter((t) => !['tall', 'short'].includes(t)), log: p.log.slice(-CONFIG.ARCHIVE_LOG),
    looks: p.looks, x: Math.round(p.x), y: Math.round(p.y), bandId: p.bandId,
  };
}

export function addLog(w, p, key, params = {}) {
  p.log.push({ tick: w.tick, key, params });
  if (p.log.length > CONFIG.LOG_MAX) p.log.shift();
}

// ---------- family ----------
export const parentsOf = (w) => (id) => { const p = person(w, id); return p ? [p.motherId, p.fatherId] : [null, null]; };
export const birthOf = (w) => (id) => person(w, id)?.birth ?? 0;
export const kinOf = (w, a, b) => kinship(a, b, parentsOf(w), birthOf(w));
export const inbreeding = (w, p) => kinOf(w, p.motherId, p.fatherId);

// Relationship between a and b as seen from a (section 10): parent, child, sibling, half_sibling,
// grandparent, grandchild, aunt_uncle, nephew_niece, cousin, spouse, in_law, step, or null.
export function kinType(w, a, b) {
  if (!a || !b || a.id === b.id) return null;
  if (a.spouseId === b.id) return 'spouse';
  if (b.id === a.motherId || b.id === a.fatherId) return 'parent';
  if (a.id === b.motherId || a.id === b.fatherId) return 'child';
  const sameM = a.motherId && a.motherId === b.motherId, sameF = a.fatherId && a.fatherId === b.fatherId;
  if (sameM && sameF) return 'sibling';
  if (sameM || sameF) return 'half_sibling';
  const ap = [a.motherId, a.fatherId].map((id) => person(w, id)).filter(Boolean);
  const bp = [b.motherId, b.fatherId].map((id) => person(w, id)).filter(Boolean);
  if (ap.some((x) => x.id === b.id) || ap.some((x) => x.motherId === b.id || x.fatherId === b.id)) return 'grandparent';
  if (bp.some((x) => x.motherId === a.id || x.fatherId === a.id)) return 'grandchild';
  const siblings = (x, y) => x && y && x.id !== y.id && ((x.motherId && x.motherId === y.motherId) || (x.fatherId && x.fatherId === y.fatherId));
  if (ap.some((x) => siblings(x, b))) return 'nephew_niece';
  if (bp.some((y) => siblings(a, y))) return 'aunt_uncle';
  if (ap.some((x) => bp.some((y) => siblings(x, y)))) return 'cousin';
  const spouse = a.spouseId && person(w, a.spouseId);
  if (spouse && (b.id === spouse.motherId || b.id === spouse.fatherId || siblings(spouse, b))) return 'in_law';
  if (ap.some((x) => x.spouseId === b.id)) return 'step';
  return null;
}

// Marriage taboo (section 10): no siblings or parents, and no cousins unless the culture allows it.
export function canMarry(w, a, b) {
  if (a.sex === b.sex && !CONFIG.SAME_SEX_MARRIAGE) return false;
  const k = kinType(w, a, b);
  if (['parent', 'child', 'sibling', 'half_sibling', 'grandparent', 'grandchild', 'aunt_uncle', 'nephew_niece', 'step'].includes(k)) return false;
  if (k === 'cousin' && !cultureOf(w, a.cultureId)?.cousinMarriage) return false;
  return true;
}

// ---------- spatial hash (section 1: cells of 16 tiles) ----------
export function rebuildGrid(w) {
  const g = w.grid, C = CONFIG.SPATIAL_CELL_TILES;
  g.clear();
  for (const p of w.people) {
    const key = ((p.y / C) | 0) * 4096 + ((p.x / C) | 0);
    let cell = g.get(key);
    if (!cell) g.set(key, (cell = []));
    cell.push(p);
  }
}
export function near(w, x, y, r, fn) {
  const C = CONFIG.SPATIAL_CELL_TILES;
  for (let cy = ((y - r) / C) | 0; cy <= ((y + r) / C) | 0; cy++) {
    for (let cx = ((x - r) / C) | 0; cx <= ((x + r) / C) | 0; cx++) {
      const cell = w.grid.get(cy * 4096 + cx);
      if (!cell) continue;
      for (const p of cell) if (p.alive && (p.x - x) ** 2 + (p.y - y) ** 2 <= r * r) fn(p);
    }
  }
}

// ---------- spawning (section 9) ----------
function landNear(w, x, y) {
  const t = w.tiles, s = w.size;
  x = Math.round(x); y = Math.round(y);
  for (let r = 0; r < 30; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= s || yy >= s) continue;
      const i = yy * s + xx;
      if (t.height[i] >= CONFIG.SEA_LEVEL && t.waterType[i] === WATER.NONE && !t.lava[i]) return [xx, yy];
    }
  }
  return null;
}

// The band a newcomer joins: the nearest band of the race within reach, or a new one that founds a
// new culture and language (section 9).
function bandFor(w, rng, x, y, race) {
  let best = null, bestD = CONFIG.JOIN_BAND_RADIUS;
  for (const b of w.state.bands) {
    if (!b.members.length || cultureOf(w, b.cultureId)?.raceId !== race) continue;
    const d = Math.hypot(b.campX - x, b.campY - y);
    if (d < bestD) { bestD = d; best = b; }
  }
  if (best) return best;
  const culture = createCulture(w, race, rng);
  return createBand(w, rng, culture, x, y);
}

const yearsAgo = (w, years) => w.tick - ticksAtAge(years);

export function spawnPerson(w, rng, x, y, o = {}) {
  ensurePeople(w);
  const at = landNear(w, x, y);
  if (!at) return null;
  const band = o.band || bandFor(w, rng, at[0], at[1], o.race || 'human');
  const p = createPerson(w, rng, { sex: o.sex, birth: yearsAgo(w, o.age ?? rng.range(18, 30)), cultureId: band.cultureId, x: at[0] + rng.range(-1, 1), y: at[1] + rng.range(-1, 1), ...o.extra });
  joinBand(w, p, band);
  outfit(w, rng, p, band.era || 0);
  band.store += CONFIG.SETTLER_KCAL; gain(band, 0, CONFIG.SETTLER_WOOD); // everyone placed brings provisions and poles for a hut, so the first days go into building
  return p;
}

// Two unrelated adults of opposite sex with high mutual attraction (section 9): a couple.
export function spawnCouple(w, rng, x, y, o = {}) {
  const a = spawnPerson(w, rng, x, y, { sex: 'M', age: o.ageM, band: o.band });
  if (!a) return [];
  const b = spawnPerson(w, rng, x, y, { sex: 'F', age: o.ageF, band: bandOf(w, a) });
  marrySilently(w, a, b);
  return [a, b];
}

function marrySilently(w, a, b) {
  a.spouseId = b.id; b.spouseId = a.id;
  for (const [x, y] of [[a, b], [b, a]]) {
    const r = relOf(x, y.id);
    r.familiarity = 80; r.deeds = 40; r.attraction = 75; r.trust = 70; r.labels = ['spouse'];
  }
  b.homeId = a.homeId;
}

// Two parents and 1-4 children with a real shared genome and family tree (section 9).
export function spawnFamily(w, rng, x, y, o = {}) {
  const ageF = o.ageF ?? rng.range(24, 36), ageM = ageF + rng.range(-2, 6);
  const [dad, mom] = spawnCouple(w, rng, x, y, { ageM, ageF, band: o.band });
  if (!dad) return [];
  const kids = [], n = o.kids ?? rng.int(1, 4);
  let age = Math.max(0.2, ageF - rng.range(18, 22));
  for (let k = 0; k < n && age > 0.1; k++) {
    const kid = createPerson(w, rng, { birth: yearsAgo(w, age), motherId: mom.id, fatherId: dad.id, cultureId: mom.cultureId, x: mom.x + rng.range(-1, 1), y: mom.y + rng.range(-1, 1) });
    joinBand(w, kid, bandOf(w, mom), mom.homeId); outfit(w, rng, kid, bandOf(w, mom).era || 0);
    kids.push(kid);
    age -= rng.range(2.5, 4.5);
  }
  return [dad, mom, ...kids];
}

// 10-30 people in 3-6 families with one elder and a chief (section 9). The elder is a parent of one
// of the founders, so the tribe has a real lineage; the other families are unrelated so their
// children can marry.
export function spawnTribe(w, rng, x, y) {
  const all = [];
  const families = rng.int(3, 6);
  let band = null;
  for (let f = 0; f < families; f++) {
    const fam = spawnFamily(w, rng, (band ? band.campX : x) + rng.range(-3, 3), (band ? band.campY : y) + rng.range(-3, 3), { band, kids: rng.int(1, 4) });
    if (!fam.length) continue;
    band ||= bandOf(w, fam[0]);
    all.push(...fam);
  }
  if (!band || !all.length) return all;
  const founder = all.find((p) => p.spouseId);
  const elder = createPerson(w, rng, { sex: rng.chance(0.5) ? 'F' : 'M', birth: yearsAgo(w, rng.range(52, 64)), cultureId: band.cultureId, x: band.campX, y: band.campY });
  if (founder) { founder.motherId = elder.sex === 'F' ? elder.id : founder.motherId; founder.fatherId = elder.sex === 'M' ? elder.id : founder.fatherId; elder.children.push(founder.id); }
  joinBand(w, elder, band); outfit(w, rng, elder, band.era || 0);
  all.push(elder);
  while (all.length < CONFIG.TRIBE_MIN) { const p = spawnPerson(w, rng, band.campX, band.campY, { band, age: rng.range(15, 30) }); if (!p) break; all.push(p); }
  return all;
}

// Relationship record of a toward b (created on first need; capped in social.js).
export function relOf(a, bId) {
  let r = a.rel.get(bId);
  if (!r) { r = { familiarity: 0, deeds: 0, talk: 0, gossip: 0, trust: 30, attraction: 0, respect: 0, fear: 0, favors: 0, labels: [], last: 0 }; a.rel.set(bId, r); }
  return r;
}

// ---------- save ----------
export function serializePeople(w) {
  ensurePeople(w);
  return {
    pace: 1, // ages run on the life clock (saves from before it are converted on load)
    people: w.people.map((p) => ({
      ...p, genome: genomeToArray(p.genome), skills: Array.from(p.skills), rel: [...p.rel.entries()],
      body: serializeBody(p.body), mind: serializeMind(p.mind), looks: undefined,
    })),
    dead: [...w.dead.values()],
    grid: [...w.grid].map(([k, c]) => [k, c.filter((p) => p.alive).map((p) => p.id)]), // rebuilt hourly: saved so a load continues exactly
  };
}
export function deserializePeople(w, data) {
  w.people = null;
  ensurePeople(w);
  if (!data) return;
  if (!data.pace) { // a save from before the life clock: everyone keeps the age they had
    for (const d of data.dead) d.birth = d.death - ticksAtAge((d.death - d.birth) / TICKS_PER_YEAR);
    for (const p of data.people) p.birth = w.tick - ticksAtAge((w.tick - p.birth) / TICKS_PER_YEAR);
  }
  for (const d of data.dead) { w.dead.set(d.id, d); w.byId.set(d.id, d); }
  for (const s of data.people) {
    const genome = arrayToGenome(s.genome);
    const p = { gear: noGear(), kills: 0, shot: null, hurt: -99, ...s, genome, looks: looks(genome), skills: Float32Array.from(s.skills), rel: new Map(s.rel), body: deserializeBody(s.body), mind: deserializeMind(s.mind) };
    w.people.push(p);
    w.byId.set(p.id, p);
    if (!s.gear) outfit(w, w.rng, p, bandOf(w, p)?.era || 0); // a save from before people owned things
  }
  if (data.grid) w.grid = new Map(data.grid.map(([k, ids]) => [k, ids.map((id) => w.byId.get(id)).filter((p) => p && p.alive)]));
  else rebuildGrid(w);
}
