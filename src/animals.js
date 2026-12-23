// Animals and the ecosystem (section 4): individual animals with a 7-locus genome, an energy
// budget on the same two clocks as people (a game day of food is a real day's food; reserves drain
// BIO_DAYS_PER_GAME_DAY times faster), real gestation and maturity, herds that follow a leader,
// packs and prides that hunt together, colonies with burrows as refuges, flight from predators and
// people, habituation near camps, seasonal migration and hibernation, corpses that become meat,
// bones and soil, dung, rats in camp stores, dogs bonded to people and fish stocks per sea area.
// Subspecies (section 4.1) form when an isolated population drifts past a genetic distance.
//
// Every animal thinks once a game hour (spread over the ticks by id); chasers and fleers think
// every ANIMAL_THINK_ACTIVE ticks. Movement is straight-line with sidesteps around water (no A*).
import { CONFIG } from './config.js';
import { SPECIES, SP, ANIMAL_LOCI, SUBSPECIES_PREFIX, BIOMES } from './data.js';
import { Rng } from './rng.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER, dateOf, touch } from './world.js';
import { TICKS_PER_YEAR, near, alive } from './entities.js';
import { walkable, drinkable, findWaterNear } from './settlement.js';
import { dayTemp } from './climate.js';
import { addMoodlet } from './mind.js';

const K = ANIMAL_LOCI.length;
const territorial = (sp) => !!sp.territory; // colonies, pairs, packs, prides and territorial loners (hares)
export const LOC = Object.fromEntries(ANIMAL_LOCI.map((l, i) => [l, i]));
const HOUR = TICKS_PER_HOUR, BIO = CONFIG.BIO_DAYS_PER_GAME_DAY;
const dist = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); };
const ticksOfDays = (realDays) => Math.round(realDays / BIO * TICKS_PER_DAY);
const ticksOfMonths = (m) => Math.round(m / 12 * TICKS_PER_YEAR);
const CELL = CONFIG.ANIMAL_CELL_TILES;

// ---------- registry ----------
export function ensureAnimals(w) {
  if (w.animals) return;
  w.animals = []; w.abyId = new Map(); w.agrid = new Map(); w.aleaders = new Map(); w.adeaths = new Map(); w.aterr = new Map(); w.ahomeless = new Set(); w.aactive = []; w.abrowse = new Map(); w.acount = []; w.acountPrey = 0;
  const s = w.state;
  s.nextAnimalId ||= 1; s.subs ||= []; s.corpses ||= []; s.bones ||= []; s.nextCorpseId ||= 1;
  s.extinct ||= []; s.fish ||= null;
}
export const animal = (w, id) => { const a = w.abyId.get(id); return a && a.alive ? a : null; };
export const speciesOf = (a) => SPECIES[a.sp];
export const ageYears = (w, a) => (w.tick - a.birth) / TICKS_PER_YEAR;
export const subOf = (w, id) => w.state.subs.find((s) => s.id === id) || null;

// ---------- genome ----------
export const ex = (a, l) => (a.g[LOC[l]] + a.g[LOC[l] + K]) / 2; // expressed value, 0-1 (0.5 species norm)
const ez = (a, l) => ex(a, l) - 0.5; // -0.5..0.5
function genomeFrom(rng, mean) {
  const g = new Array(K * 2);
  for (let i = 0; i < K; i++) for (const k of [0, K]) g[i + k] = clamp01(rng.gauss(mean[i], CONFIG.ANIMAL_ALLELE_SD));
  return g;
}
function childGenomeOf(rng, m, f) {
  const g = new Array(K * 2);
  for (let i = 0; i < K; i++) {
    g[i] = m[i + (rng.chance(0.5) ? K : 0)];
    g[i + K] = f[i + (rng.chance(0.5) ? K : 0)];
  }
  for (let i = 0; i < K * 2; i++) if (rng.chance(CONFIG.ANIMAL_MUTATION_RATE)) g[i] = clamp01(g[i] + rng.gauss(0, CONFIG.ANIMAL_MUTATION_SD));
  return g;
}
const meanGenome = (list) => {
  const m = new Array(K).fill(0);
  for (const a of list) for (let i = 0; i < K; i++) m[i] += (a.g[i] + a.g[i + K]) / 2;
  return m.map((v) => v / Math.max(1, list.length));
};
export const geneDistance = (m1, m2) => Math.sqrt(m1.reduce((s, v, i) => s + (v - m2[i]) ** 2, 0) / K);

// ---------- body ----------
export function adultKg(a) { return SPECIES[a.sp].kg * (1 + CONFIG.ANIMAL_SIZE_EFFECT * 2 * ez(a, 'size')); }
export function kgOf(w, a) {
  const sp = SPECIES[a.sp], f = Math.min(1, (w.tick - a.birth) / ticksOfMonths(sp.mature));
  return adultKg(a) * (0.08 + 0.92 * Math.sqrt(f));
}
// Field energy needs (kcal per real day = per game day): Kleiber's law times a field activity factor.
export const needPerDay = (kg) => CONFIG.KLEIBER_KCAL * kg ** 0.75 * CONFIG.FIELD_METABOLISM;
// Reserves: the real days a fed animal lasts, but never less than MIN_RESERVE_GAME_DAYS of game time,
// so a hunter has a fair number of hunts between meals despite the compressed biology (Decision 015).
// Hunters fast longer (a wolf goes two weeks between kills): their floor is HUNTER_RESERVE_GAME_DAYS.
const reserveKcal = (a, kg) => needPerDay(kg) * Math.max(SPECIES[a.sp].reserve, (SPECIES[a.sp].diet === 'carn' ? CONFIG.HUNTER_RESERVE_GAME_DAYS : CONFIG.MIN_RESERVE_GAME_DAYS) * BIO) * (1 + CONFIG.ANIMAL_SIZE_EFFECT * ez(a, 'size'));
export const isAdult = (w, a) => w.tick - a.birth >= ticksOfMonths(SPECIES[a.sp].mature);
const isYoung = (w, a) => w.tick - a.birth < ticksOfMonths(SPECIES[a.sp].mature) * CONFIG.WEAN_SHARE;
export function runSpeed(w, a) { // tiles per tick
  const sp = SPECIES[a.sp];
  let v = sp.run / HOUR * (1 + 0.4 * 2 * ez(a, 'speed'));
  const age = ageYears(w, a);
  if (isYoung(w, a)) v *= 0.6; else if (!isAdult(w, a)) v *= 0.85;
  if (age > sp.life * 0.8) v *= 0.75;
  if (a.res < 0.25) v *= 0.75;
  if (a.preg && a.preg.due - w.tick < ticksOfDays(SPECIES[a.sp].gest) * 0.3) v *= 0.8;
  return v;
}
// Comfort range: fur and big bodies push the cold limit down (Bergmann), heat genes push the hot
// limit up, and fur and size cost heat tolerance.
export function comfort(a) {
  const sp = SPECIES[a.sp], fur = 2 * ez(a, 'fur'), size = 2 * ez(a, 'size'), heat = 2 * ez(a, 'heat');
  return [sp.tMin - CONFIG.FUR_COLD_C * fur - CONFIG.SIZE_COLD_C * size, sp.tMax + CONFIG.HEAT_GENE_C * heat - CONFIG.FUR_COLD_C * 0.5 * fur - CONFIG.SIZE_COLD_C * 0.5 * size];
}
const tileAt = (w, a) => (a.y | 0) * w.size + (a.x | 0);

// ---------- creation and death ----------
function newSub(w, sp, parent, mean, born = w.tick, home = null, prefix = null) {
  w.state.nextSubId ||= 1;
  const s = { id: w.state.nextSubId++, sp, parent, born, ext: null, mean: mean.slice(), pop: 0, home, prefix, hue: 0 };
  s.hue = (mean[LOC.hue] - 0.5) * 80 + (((s.id * 2654435761) >>> 0) % 21 - 10);
  w.state.subs.push(s);
  return s;
}
export function baseSub(w, spId) {
  return w.state.subs.find((s) => s.sp === spId && s.parent === null && !s.ext) || newSub(w, spId, null, new Array(K).fill(0.5));
}

// Every animal object has the same fields in the same order (one hidden class keeps the hot loops fast).
function shape(o) {
  return {
    id: o.id, sp: o.sp, sub: o.sub, sex: o.sex, birth: o.birth, x: o.x, y: o.y, tx: o.tx, ty: o.ty, dir: o.dir ?? 1, alive: true,
    g: o.g, res: o.res, thirst: o.thirst ?? 1, preg: o.preg ?? null, mom: o.mom ?? null, grp: o.grp, tame: o.tame ?? 0, owner: o.owner ?? null,
    st: o.st ?? 'idle', tgt: o.tgt ?? null, until: o.until ?? 0, home: o.home, kids: o.kids ?? 0, maxAge: o.maxAge,
    v: o.v ?? 0, sprint: o.sprint ?? 0, win: o.win ?? 0, fleeStart: o.fleeStart ?? 0, intake: o.intake ?? 0, nursing: o.nursing ?? 0, gut: o.gut ?? 0,
    mv: o.mv ?? true, death: 0, cause: null, summer: o.summer ?? null,
    calc: o.calc ?? -1e9, kg: o.kg ?? 0, need: o.need ?? 0, cap: o.cap ?? 1, temp: o.temp ?? 15, stress: o.stress ?? 0, hour: o.hour ?? 0, // cached body values (recalc); hour: tick of its last hourly step
  };
}
export function createAnimal(w, rng, o) {
  const sp = SPECIES[o.sp], sub = o.sub ?? baseSub(w, o.sp).id, s = subOf(w, sub);
  const a = shape({
    id: w.state.nextAnimalId++, sp: o.sp, sub, sex: o.sex || (rng.chance(0.5) ? 'F' : 'M'), birth: o.birth ?? w.tick,
    x: o.x + 0.5, y: o.y + 0.5, tx: o.x, ty: o.y,
    g: o.g || genomeFrom(rng, s ? s.mean : new Array(K).fill(0.5)),
    res: o.res ?? 0.8, mom: o.mom || null, grp: o.grp || 0, tame: o.tame || 0, owner: o.owner || null, home: o.home || [o.x, o.y],
    maxAge: Math.round(TICKS_PER_YEAR * sp.life * Math.max(0.4, rng.gauss(1, 0.18))),
  });
  if (!a.grp) a.grp = a.id;
  a.hour = w.tick - (a.id % HOUR); // hours spread over the ticks
  w.animals.push(a); w.abyId.set(a.id, a);
  return a;
}

// small prey is eaten almost whole (bones, skin and all); big carcasses leave more behind
const meatShare = (kg) => (kg < CONFIG.SMALL_PREY_KG ? CONFIG.SMALL_PREY_MEAT_SHARE : CONFIG.MEAT_SHARE);
export function killAnimal(w, a, cause, bus = null, meat = true) {
  if (!a.alive) return;
  a.alive = false; a.death = w.tick; a.cause = cause;
  w.abyId.delete(a.id);
  const dk = `${SPECIES[a.sp].id}:${cause}`;
  w.adeaths.set(dk, (w.adeaths.get(dk) || 0) + 1); // death causes by species (tests and the F3 overlay)
  if (w.adebug) w.adebug.push(a); // the dead, for checks that study them
  if (meat && cause !== 'hunted' && cause !== 'eaten') {
    const kg = kgOf(w, a);
    w.state.corpses.push({ id: w.state.nextCorpseId++, x: a.x, y: a.y, sp: a.sp, kg: Math.round(kg * 10) / 10, meat: kg * meatShare(kg) * CONFIG.MEAT_KCAL_PER_KG, t: w.tick });
  }
  const owner = a.owner && alive(w, a.owner);
  if (owner) { addMoodlet(w, owner, 'pet_died'); if (bus) bus.emit('petDied', { animal: a.id, owner: a.owner }); }
  if (bus && cause !== 'eaten' && cause !== 'starvation' && cause !== 'old_age' && cause !== 'predator' && cause !== 'thirst' && cause !== 'cold' && cause !== 'heat') bus.emit('animalDeath', { id: a.id, sp: SPECIES[a.sp].id, cause, x: a.x | 0, y: a.y | 0 });
}

// Spawn a group (herd, pack, colony) of one species at (x, y). Returns the animals made.
export function spawnGroup(w, rng, spId, x, y, n = null, o = {}) {
  const sp = SPECIES[spId], made = [];
  n ??= rng.int(sp.group[0], sp.group[1]);
  const spot = landAround(w, x, y, 3);
  if (!spot) return made;
  let grp = o.grp || 0; // o.grp, o.home: join an existing group
  for (let k = 0; k < n; k++) {
    const p = landAround(w, spot[0] + rng.int(-2, 2), spot[1] + rng.int(-2, 2), 2) || spot;
    // a group starts with a pair, a loner gets either sex
    const ageY = o.adults || k < 2 ? rng.range(sp.mature / 12 * 1.1, Math.max(sp.mature / 12 * 1.2, sp.life * 0.6)) : rng.range(0.1, sp.life * 0.6);
    const a = createAnimal(w, rng, { sp: spId, x: p[0], y: p[1], sex: n > 1 && k === 0 ? 'F' : n > 1 && k === 1 ? 'M' : null, birth: w.tick - Math.round(ageY * TICKS_PER_YEAR), grp, home: o.home || spot, sub: o.sub, res: 0.9 });
    if (!grp) grp = a.grp; else a.grp = grp;
    made.push(a);
  }
  return made;
}
function landAround(w, x, y, r) {
  const s = w.size;
  for (let d = 0; d <= r; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
    const xx = Math.round(x) + dx, yy = Math.round(y) + dy;
    if (xx < 1 || yy < 1 || xx >= s - 1 || yy >= s - 1) continue;
    if (landOk(w, yy * s + xx)) return [xx, yy];
  }
  return null;
}
const landOk = (w, i) => walkable(w, i) && w.tiles.waterType[i] === WATER.NONE;
// A home on dry land near (x, y), or where the animal stands.
const landHome = (w, x, y, a) => landAround(w, Math.max(1, Math.min(w.size - 2, x)), Math.max(1, Math.min(w.size - 2, y)), 4) || [a.x | 0, a.y | 0];

// World creation: groups of every wild species on the land that suits it.
export function seedAnimals(w) {
  const rng = new Rng(`${w.seed}:animals`), t = w.tiles, s = w.size;
  const biomeSets = SPECIES.map((sp) => new Set(sp.biomes.map((b) => BIOMES.findIndex((x) => x.id === b))));
  for (let si = 0; si < SPECIES.length; si++) {
    const sp = SPECIES[si];
    if (!sp.biomes.length) continue; // dogs and rats only come from people
    const ok = [];
    for (let i = 0; i < w.n; i += 3) {
      if (!biomeSets[si].has(t.biome[i]) || !landOk(w, i)) continue;
      if (t.temperature[i] < sp.tMin + 5 || t.temperature[i] > sp.tMax - 5) continue;
      if (!waterFor(w, i % s, (i / s) | 0)) continue;
      ok.push(i);
    }
    // as many groups as a share of the plants (or, for hunters, of the prey) can feed
    let food = 0;
    for (const i of ok) food += 3 * CONFIG.GROWTH_RATE * BIOMES[t.biome[i]].veg / 2 * CONFIG.GRAZE_KCAL_PER_VEG;
    const groupNeed = (sp.group[0] + sp.group[1]) / 2 * needPerDay(sp.kg) * 0.8;
    const share = sp.diet === 'carn' ? CONFIG.SEED_PREDATOR_SHARE : sp.diet === 'omni' ? CONFIG.SEED_PREDATOR_SHARE * 2 : CONFIG.SEED_GRAZER_SHARE;
    const raw = food * share / groupNeed;
    let groups = Math.min(CONFIG.SEED_MAX_GROUPS, Math.floor(raw) + (rng.chance(raw % 1) ? 1 : 0));
    // enough packs to outlast bad luck, but no more than their land has room for
    if (sp.diet === 'carn') groups = Math.max(groups, Math.min(CONFIG.SEED_MIN_HUNTER_GROUPS, Math.floor(ok.length * 3 / ((sp.territory || CONFIG.TERRITORY_TILES) ** 2 * 2))));
    const terr = territorial(sp), homes = [], tr = sp.territory || CONFIG.TERRITORY_TILES;
    for (let k = 0, tries = 0; k < groups && tries < groups * 4; tries++) {
      const i = ok[rng.int(0, ok.length - 1)], x = i % s, y = (i / s) | 0;
      if (terr && homes.some(([hx, hy]) => (hx - x) ** 2 + (hy - y) ** 2 < tr ** 2)) continue;
      homes.push([x, y]); spawnGroup(w, rng, si, x, y); k++;
    }
  }
}

// ---------- spatial hash (rebuilt every game hour) ----------
function rebuildAGrid(w) {
  const g = w.agrid; g.clear();
  (w.pgrid ||= new Map()).clear();
  w.acount = new Array(SPECIES.length).fill(0); w.acountPrey = 0; // living count per species (search images)
  for (const a of w.animals) {
    if (!a.alive) continue;
    w.acount[a.sp]++; if (SPECIES[a.sp].diet !== 'carn') w.acountPrey++;
    const k = ((a.y / CELL) | 0) * 4096 + ((a.x / CELL) | 0);
    let c = g.get(k); if (!c) g.set(k, (c = [])); c.push(a);
    if (HUNTS[a.sp]) { let q = w.pgrid.get(k); if (!q) w.pgrid.set(k, (q = [])); q.push(a); } // hunters only, for prey looking out
  }
}
const HUNTS = SPECIES.map((s) => s.diet === 'carn' || (s.diet === 'omni' && !!s.preyOn));
export function nearAnimals(w, x, y, r, fn) {
  for (let cy = ((y - r) / CELL) | 0; cy <= ((y + r) / CELL) | 0; cy++) for (let cx = ((x - r) / CELL) | 0; cx <= ((x + r) / CELL) | 0; cx++) {
    const c = w.agrid.get(cy * 4096 + cx);
    if (c) for (const a of c) if (a.alive && (a.x - x) ** 2 + (a.y - y) ** 2 <= r * r) fn(a);
  }
}

// ---------- movement ----------
function moveAnimal(w, a) {
  if (a.st === 'hibernate' || a.st === 'rest') return;
  const dx = a.tx + 0.5 - a.x, dy = a.ty + 0.5 - a.y, d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.3) {
    if (a.st === 'drink' && a.thirst < 0.9) { const s = waterFor(w, a.x, a.y); if (s) { const [gx, gy] = waterLeg(w, a, s); if (gx !== a.tx || gy !== a.ty) return setGoal(a, gx, gy, w); } } // next leg of the walk to water
    a.mv = false; return;
  }
  const run = a.st === 'flee' || (a.st === 'hunt' && a.sprint) || a.st === 'eat'; // hurrying to a kill or carrion
  if (!a.v) a.v = runSpeed(w, a);
  let v = a.v * (run ? 1 : CONFIG.ANIMAL_WALK_SHARE);
  if (a.st === 'flee' && w.tick - a.fleeStart > SPECIES[a.sp].endurance) v *= CONFIG.TIRED_SPEED; // winded
  const step = Math.min(d, v);
  for (let k = 0; k < 5; k++) {
    const c = TURN_COS[k], s = TURN_SIN[k], ux = (dx * c - dy * s) / d, uy = (dx * s + dy * c) / d;
    const nx = a.x + ux * step, ny = a.y + uy * step;
    if (nx < 0.5 || ny < 0.5 || nx >= w.size - 0.5 || ny >= w.size - 0.5) continue;
    if (!walkable(w, (ny | 0) * w.size + (nx | 0))) continue;
    a.x = nx; a.y = ny;
    if (ux) a.dir = ux > 0 ? 1 : -1;
    return;
  }
  a.tx = a.x | 0; a.ty = a.y | 0; a.mv = false; // blocked: stop here, the next think picks a new goal
}
const TURNS = [0, 0.7, -0.7, 1.5, -1.5], TURN_COS = TURNS.map(Math.cos), TURN_SIN = TURNS.map(Math.sin);
const setGoal = (a, x, y, w) => { a.tx = Math.max(1, Math.min(w.size - 2, Math.round(x))); a.ty = Math.max(1, Math.min(w.size - 2, Math.round(y))); a.mv = true; };

// ---------- the hourly body ----------
function bodyHour(w, a, rng, bus) {
  const sp = SPECIES[a.sp];
  if (w.tick - a.birth > a.maxAge) return killAnimal(w, a, 'old_age', bus);
  const i = tileAt(w, a), t = w.tiles;
  if (t.fire[i] || t.lava[i]) return killAnimal(w, a, 'fire', bus, !t.lava[i]);
  if (t.radiation[i] > CONFIG.RADIATION_SHOWS && rng.chance(t.radiation[i] / 255 * CONFIG.RADIATION_KILLS)) return killAnimal(w, a, 'radiation', bus);
  if (t.flood[i] > CONFIG.FLOOD_DROWNS && rng.chance(CONFIG.FLOOD_DROWN_CHANCE)) return killAnimal(w, a, 'drowned', bus);
  if (t.waterType[i] !== WATER.NONE && !walkable(w, i)) { // caught in deep water (a flood, a river): swim for the nearest shore
    const shore = landAround(w, a.x, a.y, 6);
    if (shore) { a.x = shore[0] + 0.5; a.y = shore[1] + 0.5; a.tx = shore[0]; a.ty = shore[1]; }
    else if (rng.chance(0.2)) return killAnimal(w, a, 'drowned', bus, false);
  }
  // body values change slowly: worked out a few times a day (mass, speed, needs, reserve, heat stress)
  if (w.tick - a.calc >= CONFIG.ANIMAL_RECALC_TICKS) recalc(w, a);
  const kg = a.kg, stress = a.stress, temp = a.temp;
  let need = a.need;
  if (a.st === 'hibernate') need *= CONFIG.HIBERNATION_METABOLISM;
  if (a.preg) need *= 1.25;
  if (a.nursing > 0) { need *= 1 + CONFIG.LACTATION_PER_YOUNG * a.nursing; a.nursing = 0; }
  // the young drink milk: the mother pays (counted on her next hour)
  if (isYoung(w, a)) {
    const m = a.mom && animal(w, a.mom);
    // grazers' young run at the mother's side; hunters' young wait at the den and she comes back to feed them
    if (m && (sp.diet !== 'herb' || dist(m.x, m.y, a.x, a.y) < 4) && m.res > 0.15) { a.intake = (a.intake || 0) + need * 1.3; m.nursing = (m.nursing || 0) + 1; a.thirst = 1; }
  }
  // provisioning: grown pups of hunters are fed by the adults of their pack or by their mother (regurgitated meat)
  const nursingMother = a.kids && w.tick - a.kids < ticksOfMonths(sp.mature) * CONFIG.WEAN_SHARE;
  if (sp.diet !== 'herb' && !isYoung(w, a) && (!isAdult(w, a) || nursingMother) && a.res < 0.8 && a.gut < need) {
    let giver = null;
    nearAnimals(w, a.x, a.y, CONFIG.PROVISION_RANGE, (o) => { if (!giver && o !== a && (o.grp === a.grp || o.id === a.mom) && o.gut > need * 2 && isAdult(w, o) && o.sp === a.sp) giver = o; });
    if (giver) { const d = Math.min(giver.gut / 2, need * 6); giver.gut -= d; a.gut += d; }
  }
  const cap = a.cap;
  if (a.gut > 0) { const d = Math.min(a.gut, need * (a.res < 1 ? CONFIG.APPETITE_HUNGRY : 1)); a.gut -= d; a.intake += d; a.thirst = Math.min(1, a.thirst + d / need / 10); }
  a.res = Math.max(0, Math.min(1, a.res + ((a.intake || 0) - need) * BIO / cap));
  a.intake = 0;
  // water: fresh green plants hold water, so grazers on lush land drink less often
  // grazers on green land get their water from the plants; meat eaters get some from their prey
  const green = sp.diet === 'carn' ? 0 : Math.min(1, t.vegDensity[i] / CONFIG.GREEN_VEG);
  const waterDays = CONFIG.WATER_DAYS / Math.max(0.02, 1 - green) * (temp > 28 ? 0.7 : 1);
  a.thirst = Math.max(0, a.thirst - 1 / (24 * waterDays) * (a.st === 'hibernate' ? 0.1 : 1));
  if (a.thirst < 0.9 && nearDrink(w, a)) a.thirst = 1;
  if (a.res <= 0 && rng.chance(CONFIG.STARVE_HAZARD_PER_HOUR)) return killAnimal(w, a, 'starvation', bus);
  if (a.thirst <= 0 && rng.chance(CONFIG.THIRST_HAZARD_PER_HOUR)) return killAnimal(w, a, 'thirst', bus);
  if (stress > CONFIG.THERMAL_LETHAL_C && rng.chance((stress - CONFIG.THERMAL_LETHAL_C) * CONFIG.THERMAL_HAZARD)) return killAnimal(w, a, temp < 10 ? 'cold' : 'heat', bus);
  if (a.preg && w.tick >= a.preg.due) giveBirthAnimal(w, a, rng, bus);
  // colony animals without a burrow of their own are exposed (hawks, stoats, weather)
  if (sp.prey && territorial(sp) && (w.ahomeless?.has(a.grp) || (sp.social === 'colony' && groupSize(w, a) < 2)) && rng.chance(CONFIG.HOMELESS_HAZARD_PER_DAY / 24)) killAnimal(w, a, 'exposure', bus);
  // big grazers wandering without a range of their own (dispersing herds) die more often too
  else if (sp.social === 'herd' && sp.diet !== 'carn' && territorial(sp) && w.ahomeless?.has(a.grp) && rng.chance(CONFIG.HOMELESS_GRAZER_HAZARD_PER_DAY / 24)) killAnimal(w, a, 'exposure', bus);
  // hunters without land of their own trespass on others' and die in fights with the residents
  else if ((sp.diet === 'carn' || sp.preyOn) && territorial(sp) && isAdult(w, a) && w.ahomeless?.has(a.grp) && rng.chance(CONFIG.TRESPASS_HAZARD_PER_DAY / (groupSize(w, a) > 1 ? 24 : 72))) killAnimal(w, a, 'fight', bus); // lone dispersers keep out of the way and die a third as often
}
function recalc(w, a) {
  a.calc = w.tick;
  a.kg = kgOf(w, a); a.v = runSpeed(w, a); a.cap = reserveKcal(a, a.kg);
  a.temp = dayTemp(w, tileAt(w, a), w.tick);
  const [lo, hi] = comfort(a);
  a.stress = Math.max(0, lo - a.temp) + Math.max(0, a.temp - hi);
  a.need = needPerDay(a.kg) / 24 * (1 + CONFIG.THERMAL_COST_PER_C * a.stress)
    * (1 + CONFIG.GENE_UPKEEP * (Math.max(0, 2 * ez(a, 'fur')) + Math.max(0, 2 * ez(a, 'speed')) + Math.max(0, 2 * ez(a, 'heat'))));
}

// Water within a short walk counts as drunk (the trip to the bank is not simulated step by step).
function nearDrink(w, a) {
  const s = waterFor(w, a.x, a.y);
  return !!s && drinkable(w, nearestDrinkable(w, s)) && dist(s[0], s[1], a.x, a.y) <= CONFIG.DRINK_REACH;
}
function nearestDrinkable(w, [x, y]) {
  const s = w.size;
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < s && yy < s && drinkable(w, yy * s + xx)) return yy * s + xx; }
  return y * s + x;
}

function giveBirthAnimal(w, a, rng, bus) {
  const { n, father } = a.preg, f = w.abyId.get(father);
  const fg = f ? f.g : a.g;
  for (let k = 0; k < n; k++) {
    const c = createAnimal(w, rng, { sp: a.sp, x: a.x | 0, y: a.y | 0, g: childGenomeOf(rng, a.g, fg), mom: a.id, grp: a.grp, home: a.home, sub: a.sub, res: 0.7, owner: SPECIES[a.sp].tame ? a.owner : null, tame: a.tame * 0.5 });
    c.x = a.x; c.y = a.y;
  }
  a.kids = w.tick; a.preg = null;
  if (bus) bus.emit('animalBirth', { id: a.id, n });
}

// Mating: an adult female in breeding condition takes the strongest compatible male near her.
// Pack and pride females breed only as the group's alpha; herd males compete by rank (size, boldness).
const rankOf = (w, a) => kgOf(w, a) * (1 + ez(a, 'bold')) * (ageYears(w, a) < SPECIES[a.sp].life * 0.8 ? 1 : 0.6);
function tryMate(w, a, rng) {
  const sp = SPECIES[a.sp];
  if (a.sex !== 'F' || a.preg || !isAdult(w, a) || a.res < (sp.diet !== 'carn' && (sp.graze ?? 1) >= 0.5 ? CONFIG.MATE_RESERVE_GRAZER : CONFIG.MATE_RESERVE)) return;
  const gest = ticksOfDays(sp.gest);
  if (!sp.births.includes(dateOf(w.tick + gest).season)) return;
  if (youngestKidAge(w, a) < ticksOfMonths(sp.mature) * CONFIG.WEAN_SHARE) return;
  if ((sp.social === 'pack' || sp.social === 'pride') && w.aleaders.get(a.grp) !== a.id) return;
  if (sp.social === 'colony' && groupSize(w, a) < 2) return; // no burrow, no young
  if (w.ahomeless?.has(a.grp)) return; // no territory of their own
  // crowded colonies, packs and prides stop breeding (dominant females suppress the others)
  if (territorial(sp) && groupSize(w, a) >= sp.group[1] * CONFIG.GROUP_FULL_MUL + (sp.social === 'pair' || sp.social === 'solitary' ? 6 : 0)) return;
  if (territorial(sp) && groupSize(w, a) + (w.abreeding?.get(a.grp) || 0) * (sp.young[0] + sp.young[1]) / 2 >= sp.group[1] * CONFIG.GROUP_FULL_MUL + (sp.social === 'pair' || sp.social === 'solitary' ? 6 : 0)) return; // litters already on the way fill the range
  if (!rng.chance(CONFIG.MATE_CHANCE_PER_HOUR)) return;
  // grazers breed only where the pasture is good: crowded, grazed-down land halts births before it starves anyone
  if (sp.pest) { // camp rats live off the store: as many as it can feed, and none away from people
    const band = w.state.bands?.find((b) => dist(b.campX, b.campY, a.x, a.y) < CONFIG.CAMP_RADIUS * 3);
    if (!band) return;
    let n = 0; nearAnimals(w, band.campX, band.campY, CONFIG.CAMP_RADIUS * 3, (m) => { if (m.sp === a.sp) n++; });
    if (n >= Math.min(band.store / CONFIG.RAT_STORE_PER_RAT, band.members.length * CONFIG.RATS_PER_PERSON)) return;
  } else if (sp.diet !== 'carn' && (sp.graze ?? 1) >= 0.5 && !rng.chance(Math.min(1, (localVeg(w, a) / CONFIG.BREED_VEG) ** CONFIG.BREED_VEG_POWER))) return;
  // hunters breed only when their land holds enough live prey for the whole group plus the litter
  if (sp.diet === 'carn' && preyKgAround(w, a) < CONFIG.PREY_KG_PER_HUNTER * kgOf(w, a) / 45 * (groupSize(w, a) + sp.young[1])) return;
  let best = null, bestR = 0;
  const sa = subOf(w, a.sub);
  const pick = (m) => { // loners with big ranges look farther
    if (m.sp !== a.sp || m.sex !== 'M' || !isAdult(w, m)) return;
    if (m.sub !== a.sub) { const sm = subOf(w, m.sub); if (!sa || !sm || geneDistance(sa.mean, sm.mean) > CONFIG.NO_INTERBREED_DISTANCE) return; }
    const r = rankOf(w, m) * (m.grp === a.grp ? 1.3 : 1);
    if (r > bestR) { bestR = r; best = m; }
  };
  const r0 = Math.max(CONFIG.MATE_RADIUS, (sp.territory || 0) * 1.6);
  nearAnimals(w, a.x, a.y, r0, pick);
  if (!best) nearAnimals(w, a.x, a.y, r0 * CONFIG.MATE_FAR_MUL, pick); // rare animals roam farther to find a mate
  if (!best) return;
  const base = rng.int(sp.young[0], sp.young[1]);
  const n = Math.max(1, Math.round(base * (1 + ez(a, 'litter')) * (0.6 + 0.4 * a.res)));
  a.preg = { due: w.tick + gest, n, father: best.id };
  if (territorial(sp)) { w.abreeding ||= new Map(); w.abreeding.set(a.grp, (w.abreeding.get(a.grp) || 0) + 1); }
}
function preyKgAround(w, a) {
  let kg = 0;
  nearAnimals(w, a.x, a.y, CONFIG.PREY_COUNT_RADIUS, (p) => { if (prefersPrey(a, p) && !p.owner) kg += kgOf(w, p); });
  return kg;
}
function localVeg(w, a) {
  const s = w.size, t = w.tiles.vegDensity;
  let sum = 0, n = 0;
  for (let dy = -6; dy <= 6; dy += 3) for (let dx = -6; dx <= 6; dx += 3) {
    const x = (a.x | 0) + dx, y = (a.y | 0) + dy;
    if (x < 0 || y < 0 || x >= s || y >= s || !landOk(w, y * s + x)) continue;
    const j = y * s + x, leaves = SPECIES[a.sp].browse && w.tiles.treeAge[j] > 0 && (w.abrowse.get(j) || 0) < CONFIG.BROWSE_KCAL_PER_TILE_DAY * 0.5;
    sum += leaves ? Math.max(t[j], CONFIG.BREED_VEG + 10) : t[j]; n++;
  }
  return n ? sum / n : 0;
}
const youngestKidAge = (w, a) => (a.kids ? w.tick - a.kids : Infinity); // kids: tick of the last birth

// ---------- thinking ----------
const leaderOf = (w, a) => { const id = w.aleaders.get(a.grp); return id && id !== a.id ? animal(w, id) : null; };
const prefersPrey = (pred, prey) => {
  const sp = SPECIES[pred.sp];
  if (sp.preyOn) return sp.preyOn.includes(SPECIES[prey.sp].id);
  const ps = SPECIES[prey.sp];
  return ps.diet !== 'carn' && !ps.preyOn && !ps.tame && prey.sp !== pred.sp; // not other hunters (foxes, bears) or dogs
};

function think(w, a, rng, hourly) {
  const sp = SPECIES[a.sp];
  if (a.st === 'hunt') return hunt(w, a, rng);
  if (a.st === 'flee') {
    if (w.tick < a.until) return;
    a.st = 'idle';
  }
  if (!hourly) return;
  const season = dateOf(w.tick).season, i = tileAt(w, a);
  // hibernation: bears sleep through the cold months on their reserves
  if (sp.hibernates && isAdult(w, a)) {
    const cold = season === 0 && dayTemp(w, i, w.tick) < CONFIG.HIBERNATE_BELOW_C;
    if (cold && a.st !== 'hibernate' && a.res > 0.3) { a.st = 'hibernate'; return; }
    if (a.st === 'hibernate') { if (cold && a.res > 0.05) return; a.st = 'idle'; }
  }
  if ((w.state.fires.length || w.state.lava.length) && fireNear(w, a)) return flee(w, a, ...fireNear(w, a));
  // people: flee unless used to them (habituation grows where people pass and do not hunt)
  if (w.grid && w.people?.length && !sp.tame) {
    let p0 = null;
    const r = sp.fear * (1 - Math.min(0.9, a.tame)) * (1 - ez(a, 'bold'));
    near(w, a.x, a.y, Math.max(1, r * 1.6), (p) => { if (!p0 && p.age >= 6) p0 = p; });
    if (p0) {
      if (sp.habituates) a.tame = Math.min(1, a.tame + CONFIG.HABITUATION_PER_HOUR);
      if (dist(p0.x, p0.y, a.x, a.y) < r) return flee(w, a, p0.x, p0.y);
    }
  }
  if (sp.tame) return petThink(w, a, rng);
  tryMate(w, a, rng);
  // the young stay at their mother's side
  if (isYoung(w, a)) {
    const m = a.mom && animal(w, a.mom);
    if (m && sp.diet === 'herb') { setGoal(a, m.x + rng.range(-1, 1), m.y + rng.range(-1, 1), w); a.st = 'follow'; }
    else if (m) { setGoal(a, a.home[0] + rng.range(-1, 1), a.home[1] + rng.range(-1, 1), w); a.st = 'rest'; a.until = w.tick + HOUR; }
    if (sp.diet !== 'carn') graze(w, a, rng, 0.5);
    else if (m && m.st === 'eat') eatCorpse(w, a);
    return;
  }
  if (a.thirst < 0.35) {
    const s = waterFor(w, a.x, a.y);
    if (s) { const [gx, gy] = waterLeg(w, a, s); setGoal(a, gx, gy, w); a.st = 'drink'; return; }
    if (a.thirst < 0.2) { const ang = (a.id * 2.399) % 6.283; setGoal(a, a.x + Math.cos(ang) * 30, a.y + Math.sin(ang) * 30, w); a.st = 'drink'; a.home = landHome(w, a.tx, a.ty, a); return; }
  }
  if (sp.pest && ratsRaid(w, a)) return;
  if (sp.diet === 'carn' || (sp.diet === 'omni' && a.res < CONFIG.HUNT_RESERVE && sp.preyOn)) {
    if (a.st === 'eat' && eatCorpse(w, a)) return;
    if (a.res < CONFIG.HUNT_RESERVE && a.gut < gutCap(w, a) * 0.3 && findFood(w, a, rng)) return;
    if (a.st === 'rest' && w.tick < a.until) return;
  }
  if (sp.diet !== 'carn') { graze(w, a, rng, sp.graze ?? 1); return; }
  // hungry hunters roam their range in search of prey; fed ones stay near home
  if (a.res < CONFIG.HUNT_RESERVE && !leaderOf(w, a)) {
    const ang = rng.range(0, 6.283), d = (sp.sight || 8) * rng.range(0.8, 1.5);
    let x = a.x + Math.cos(ang) * d, y = a.y + Math.sin(ang) * d;
    if (dist(x, y, a.home[0], a.home[1]) > (sp.territory || CONFIG.TERRITORY_TILES) * 1.5) { x = (x + a.home[0]) / 2; y = (y + a.home[1]) / 2; }
    setGoal(a, x, y, w); a.st = 'walk';
    return;
  }
  wander(w, a, rng, 6);
}

function wander(w, a, rng, r) {
  const sp = SPECIES[a.sp], lead = leaderOf(w, a);
  let cx = lead ? lead.x : a.home[0], cy = lead ? lead.y : a.home[1];
  if (!lead && sp.migrates && !(sp.social === 'colony')) [cx, cy] = migrationGoal(w, a);
  const spread = lead ? 2 + Math.sqrt(groupSize(w, a)) : r;
  setGoal(a, cx + rng.range(-spread, spread), cy + rng.range(-spread, spread), w);
  a.st = 'walk';
  if (!lead) a.home = landHome(w, cx, cy, a);
}
const groupSize = (w, a) => w.agroupSize?.get(a.grp) || 1;
// Seasonal migration: herd leaders drift toward the equator in autumn and winter, back in spring.
// The herd keeps its summer range (summer); in autumn and winter it walks MIGRATION_RANGE tiles toward
// the equator, and back in spring. Bounded, so a herd never wanders off its climate.
function migrationGoal(w, a) {
  const season = dateOf(w.tick).season;
  a.summer ||= a.home.slice();
  if (season === 2) a.summer = a.home.slice(); // follows the summer grazing
  const away = season === 3 || season === 0, eq = w.size / 2;
  const hy = a.summer[1] + (away ? Math.sign(eq - a.summer[1]) * CONFIG.MIGRATION_RANGE : 0);
  const gx = a.home[0], gy = a.home[1] + Math.sign(hy - a.home[1]) * Math.min(Math.abs(hy - a.home[1]), CONFIG.MIGRATION_TILES_PER_HOUR);
  return [gx, Math.max(2, Math.min(w.size - 3, gy))];
}

// Nearest water per 8-tile cell that can be walked to, cached for the day (rivers and lakes change slowly).
// Returns [water x, water y, path]: the path is the walk from the cell centre in tiles, so animals
// steer round lakes and cliffs instead of pressing against them.
function waterFor(w, x, y) {
  const k = ((y / CELL) | 0) * 4096 + ((x / CELL) | 0);
  if (!w.awater) w.awater = new Map();
  const c = w.awater.get(k);
  // snow melts and pools dry up within the day: a stale point is looked up again
  if (c === undefined || (c && !drinkable(w, nearestDrinkable(w, c)))) w.awater.set(k, walkToWater(w, ((x / CELL) | 0) * CELL + CELL / 2, ((y / CELL) | 0) * CELL + CELL / 2, CONFIG.ANIMAL_WATER_SEARCH)
    || walkToWater(w, ((x / CELL) | 0) * CELL + CELL / 2, ((y / CELL) | 0) * CELL + CELL / 2, CONFIG.ANIMAL_WATER_SEARCH * 2)); // dry land: look twice as far
  return w.awater.get(k);
}
// The next leg towards water: from the path tile nearest the animal, a few tiles further along.
function waterLeg(w, a, s) {
  const p = s[2];
  if (!p || dist(s[0], s[1], a.x, a.y) <= CONFIG.WATER_WAYPOINT_TILES) return [s[0], s[1]];
  let bi = 0, bd = Infinity;
  for (let k = 0; k < p.length; k++) { const d = dist(p[k] % w.size, (p[k] / w.size) | 0, a.x, a.y); if (d < bd) { bd = d; bi = k; } }
  const j = p[Math.min(p.length - 1, bi + CONFIG.WATER_WAYPOINT_TILES)];
  return [j % w.size, (j / w.size) | 0];
}
let bfsPrev = null, bfsSeen = null, bfsStamp = 0, bfsQ = null;
// Breadth-first walk over walkable land from (x, y) to the first tile at or beside fresh water.
function walkToWater(w, x, y, maxR) {
  const s = w.size, n = s * s;
  if (!bfsPrev || bfsPrev.length !== n) { bfsPrev = new Int32Array(n); bfsSeen = new Uint32Array(n); bfsQ = new Int32Array(n); bfsStamp = 0; }
  const stamp = ++bfsStamp;
  let start = Math.min(s - 2, Math.max(1, y | 0)) * s + Math.min(s - 2, Math.max(1, x | 0));
  if (!walkable(w, start)) { const l = landAround(w, x, y, 4); if (!l) return findWaterNear(w, x, y, maxR); start = l[1] * s + l[0]; }
  const sx = start % s, sy = (start / s) | 0;
  let head = 0, tail = 0; bfsQ[tail++] = start; bfsSeen[start] = stamp; bfsPrev[start] = -1;
  while (head < tail) {
    const i = bfsQ[head++], ix = i % s, iy = (i / s) | 0;
    if (drinkable(w, i) || drinkable(w, i + 1) || drinkable(w, i - 1) || drinkable(w, i + s) || drinkable(w, i - s)) {
      const path = []; for (let j = i; j !== -1; j = bfsPrev[j]) path.push(j);
      return [ix, iy, path.reverse()];
    }
    for (const j of [i + 1, i - 1, i + s, i - s]) {
      const jx = j % s, jy = (j / s) | 0;
      if (bfsSeen[j] === stamp || jx < 1 || jy < 1 || jx >= s - 1 || jy >= s - 1) continue;
      if (Math.abs(jx - sx) > maxR || Math.abs(jy - sy) > maxR || !walkable(w, j)) continue;
      bfsSeen[j] = stamp; bfsPrev[j] = i; bfsQ[tail++] = j;
    }
  }
  return null;
}

// Grazing: eat from the tile, move on when it is bare; herds keep near the leader, colonies near the burrow.
// Predators near (x, y) that could eat animal a, each marked calm when resting or eating.
// Only the hunters' grid is searched (a few hundred animals, not thousands of rabbits).
function threats(w, a, x, y, r) {
  const out = [];
  if (SPECIES[a.sp].diet === 'carn' || SPECIES[a.sp].tame || !w.pgrid) return out;
  for (let cy = ((y - r) / CELL) | 0; cy <= ((y + r) / CELL) | 0; cy++) for (let cx = ((x - r) / CELL) | 0; cx <= ((x + r) / CELL) | 0; cx++) {
    const c = w.pgrid.get(cy * 4096 + cx);
    if (c) for (const o of c) {
      if (!o.alive || o.sp === a.sp || (o.x - x) ** 2 + (o.y - y) ** 2 > r * r || !isAdult(w, o) || !prefersPrey(o, a)) continue;
      out.push({ x: o.x, y: o.y, calm: o.st === 'rest' || o.st === 'eat' || o.st === 'hibernate' });
    }
  }
  return out;
}
function graze(w, a, rng, eff) {
  const t = w.tiles, i = tileAt(w, a), sp = SPECIES[a.sp], kg = a.kg || kgOf(w, a);
  let want = a.need * (a.res < 1 ? CONFIG.APPETITE_HUNGRY : 1) * eff;
  // browsers take part of their food from the trees, which grazing does not touch
  if (sp.browse && t.treeAge[i] > 0) {
    const used = w.abrowse.get(i) || 0, b = Math.min(want * CONFIG.BROWSE_SHARE, CONFIG.BROWSE_KCAL_PER_TILE_DAY - used);
    if (b > 0) { a.intake += b; want -= b; w.abrowse.set(i, used + b); }
  }
  const veg = t.vegDensity[i];
  if (veg > CONFIG.GRAZE_MIN_VEG && eff > 0) {
    // big grazers get more out of coarse plants (Jarman-Bell): kcal per point of vegetation grows with mass
    const perVeg = CONFIG.GRAZE_KCAL_PER_VEG * (kg / 50) ** CONFIG.GRAZE_MASS_EXPONENT;
    const kcal = Math.min(want, (veg - CONFIG.GRAZE_MIN_VEG) * perVeg);
    a.intake = (a.intake || 0) + kcal;
    const take = kcal / perVeg, whole = Math.floor(take);
    const dv = whole + (rng.chance(take - whole) ? 1 : 0);
    if (dv) { t.vegDensity[i] = veg - dv; touch(w, i); }
    if (rng.chance(kg * CONFIG.DUNG_CHANCE_PER_KG) && t.fertility[i] < 100) t.fertility[i]++; // dung
    if (kcal >= want * 0.8 && dist(a.x, a.y, a.tx + 0.5, a.ty + 0.5) < 1 && !threats(w, a, a.x, a.y, sp.fear * CONFIG.PREDATOR_WARY * 0.5).length) { a.st = 'graze'; return; }
  }
  // look for better grazing around the group's centre
  const lead = leaderOf(w, a);
  let [cx, cy] = lead ? [lead.x, lead.y] : sp.social === 'colony' ? a.home : [a.x, a.y];
  if (!lead && sp.migrates) [cx, cy] = migrationGoal(w, a);
  const R = lead ? 3 + Math.sqrt(groupSize(w, a)) : sp.social === 'colony' ? CONFIG.COLONY_RANGE : CONFIG.GRAZE_SEARCH + sp.run * 0.5;
  let best = null, bestV = -1;
  // grazing near a predator is worth less: herds drift away from hunters, hunting or not, and
  // tolerate a resting or eating one closer
  const wary = sp.fear * CONFIG.PREDATOR_WARY, near = threats(w, a, cx, cy, R + wary);
  for (let k = 0; k < (lead ? 6 : 12); k++) {
    const x = Math.round(cx + rng.range(-R, R)), y = Math.round(cy + rng.range(-R, R));
    if (x < 1 || y < 1 || x >= w.size - 1 || y >= w.size - 1) continue;
    const j = y * w.size + x;
    if (!landOk(w, j)) continue;
    let fear = 0;
    for (const o of near) { const dd = dist(o.x, o.y, x, y), rr = wary * (o.calm ? CONFIG.PREDATOR_CALM_SHARE : 1); if (dd < rr) fear = Math.max(fear, 1 - dd / rr); }
    let v = t.vegDensity[j] * (1 - CONFIG.PREDATOR_AVOID * fear) - dist(x, y, a.x, a.y) * 0.5; // never worse than bare ground
    if (a.thirst < CONFIG.THIRSTY_GRAZE) { const wt = waterFor(w, x, y); if (!wt || dist(wt[0], wt[1], x, y) > CONFIG.DRINK_REACH) v -= 40; } // thirsty herds graze near water
    if (v > bestV) { bestV = v; best = [x, y]; }
  }
  if (best) { setGoal(a, best[0], best[1], w); a.st = 'graze'; if (!lead && sp.social !== 'colony') a.home = best; }
}

// Predators and hungry omnivores: a fresh corpse first, then the weakest prey in sight.
const HOME_BIOMES = SPECIES.map((sp) => new Set(sp.biomes.map((b) => BIOMES.findIndex((x) => x.id === b))));
function findFood(w, a, rng) {
  const sp = SPECIES[a.sp], sight = sp.sight || 8;
  // carrion is smelled from far; a corpse is worth the trip only if meat is left on arrival
  let corpse = null, bestMeat = CONFIG.CORPSE_MIN_KCAL;
  const range = sight * CONFIG.SCENT_RANGE_MUL, runH = SPECIES[a.sp].run;
  for (const c of w.state.corpses) {
    const d = dist(c.x, c.y, a.x, a.y);
    if (d > range || c.meat < CONFIG.CORPSE_MIN_KCAL) continue;
    const left = Math.min(c.meat, gutCap(w, a)) * Math.pow(0.5, d / runH / CONFIG.MEAT_HALF_LIFE_HOURS) / (1 + d / 20);
    if (left > bestMeat) { bestMeat = left; corpse = c; }
  }
  if (corpse) { setGoal(a, corpse.x, corpse.y, w); a.st = 'eat'; a.tgt = corpse.id; return true; }
  const lead = leaderOf(w, a), lt = lead && lead.st === 'hunt' && animal(w, lead.tgt);
  if (lt && kgOf(w, lt) > kgOf(w, a) * 0.5) { startHunt(w, a, lt); return true; }
  const pack = sp.social === 'pack' || sp.social === 'pride' ? groupSize(w, a) : 1;
  const myKg = kgOf(w, a);
  // prey switching: hunters favour the prey they meet most, so a rare species gets a respite
  const seen = new Map();
  nearAnimals(w, a.x, a.y, sight, (p) => { if (prefersPrey(a, p)) seen.set(p.sp, (seen.get(p.sp) || 0) + 1); });
  let best = null, bestV = 0, seenAll = 0;
  for (const n of seen.values()) seenAll += n;
  nearAnimals(w, a.x, a.y, sight, (p) => {
    if (!prefersPrey(a, p) || p.owner) return;
    if (sp.huntsAtHome && !HOME_BIOMES[a.sp].has(w.tiles.biome[tileAt(w, p)])) return; // big cats hunt their open country, not the forest
    // fawns and calves lie still in cover while the herd grazes: mostly overlooked unless close
    if (isYoung(w, p) && SPECIES[p.sp].social === 'herd' && dist(p.x, p.y, a.x, a.y) > 3 && rng.chance(CONFIG.YOUNG_HIDDEN_CHANCE)) return;
    const pk = kgOf(w, p), vu = vulnerability(w, p);
    if (pk > myKg * Math.min(pack, 6) * CONFIG.PREY_KG_RATIO) return;
    if (pk > myKg && vu <= 1 && pack < 3) return; // a healthy adult bigger than the hunter needs a pack
    const share = Math.min(seen.get(p.sp) / seenAll, (w.acount[p.sp] || 0) / (w.acountPrey || 1) * CONFIG.SEARCH_IMAGE_MUL), v = pk ** 0.6 * vu * vu / (dist(p.x, p.y, a.x, a.y) + 3) * (p.st === 'hide' ? 0.1 : 1) * (share / (share + CONFIG.PREY_SWITCH_SHARE)) ** 2;
    if (v > bestV) { bestV = v; best = p; }
  });
  if (!best) return false;
  startHunt(w, a, best);
  // the pack joins
  // the pack joins for big game; small game is caught alone
  if (pack > 1 && kgOf(w, best) > myKg * 0.5) nearAnimals(w, a.x, a.y, 10, (m) => { if (m.grp === a.grp && m !== a && m.st !== 'hunt' && isAdult(w, m)) startHunt(w, m, best); });
  return true;
}
const vulnerability = (w, p) => (isYoung(w, p) ? 1.6 : !isAdult(w, p) ? 1.3 : 1) * (ageYears(w, p) > SPECIES[p.sp].life * 0.8 ? 1.6 : 1) * (p.res < 0.3 ? 1.5 : 1);
// Hunting: stalk at a walk (the prey may notice inside its fear radius), then sprint from the
// charge distance for as long as the predator's stamina lasts; prey tire after a sprint too.
function startHunt(w, a, prey) {
  if (a.st !== 'hunt' && a.st !== 'flee' && w.aactive) w.aactive.push(a);
  a.st = 'hunt'; a.tgt = prey.id; a.sprint = 0; a.until = w.tick + CONFIG.STALK_HOURS * HOUR;
}
// The outcome of a chase is drawn when the sprint starts, from what decides it in life: how weak the
// prey is, the pack's mass against the prey's, running speed and cover. The chase on screen plays it
// out: a won chase ends with the kill at contact (or when the hunter's stamina runs out close by),
// a lost one with the prey getting away. Drawing it up front keeps predation rates stable.
export function huntOdds(w, a, prey) {
  let pack = 0;
  nearAnimals(w, a.x, a.y, 6, (m) => { if (m.st === 'hunt' && m.tgt === prey.id) pack++; });
  const ps = SPECIES[prey.sp], vu = vulnerability(w, prey);
  const mass = Math.min(1, 0.3 + 0.7 * kgOf(w, a) * Math.max(1, pack) / kgOf(w, prey));
  const speed = Math.min(1.6, Math.max(0.4, runSpeed(w, a) / runSpeed(w, prey))) ** 2;
  const cover = w.tiles.treeAge[tileAt(w, prey)] > 0 && ps.social === 'herd' ? CONFIG.FOREST_COVER : 1;
  return Math.min(0.9, CONFIG.HUNT_ODDS * (SPECIES[a.sp].huntSkill ?? 1) * vu * vu * mass * speed * cover * (1 - 0.5 * ez(prey, 'bold')));
}
function hunt(w, a, rng) {
  const prey = animal(w, a.tgt), sp = SPECIES[a.sp];
  const giveUp = () => { a.st = 'rest'; a.until = w.tick + HOUR; a.tgt = null; a.sprint = 0; };
  if (!prey) return giveUp();
  if (prey.st === 'hide') return giveUp(); // gone down the burrow
  const d = dist(prey.x, prey.y, a.x, a.y);
  if (w.tick > a.until) { if (a.sprint && a.win && d < CONFIG.HUNT_CATCH_RANGE) return kill(w, a, prey); return giveUp(); }
  setGoal(a, prey.x, prey.y, w);
  if (!a.sprint) {
    if (d <= (sp.charge || 5) || prey.st === 'flee') {
      a.sprint = w.tick; a.until = w.tick + Math.round((sp.stamina || 1) * HOUR);
      a.win = rng.chance(huntOdds(w, a, prey)) ? 1 : 0;
      if (w.ahunts) { const k = `${sp.id}>${SPECIES[prey.sp].id}`, r = w.ahunts.get(k) || [0, 0, 0]; r[0]++; r[1] += a.win; r[2] += huntOdds(w, a, prey); w.ahunts.set(k, r); } // diagnostics
      for (const m of packOn(w, a, prey)) if (!m.sprint) { m.sprint = w.tick; m.until = a.until; m.win = a.win; }
      if (prey.st !== 'flee') flee(w, prey, a.x, a.y);
    } else if (d < SPECIES[prey.sp].fear && rng.chance(CONFIG.NOTICE_CHANCE)) flee(w, prey, a.x, a.y);
    return;
  }
  if (d < SPECIES[prey.sp].fear * 1.5 && prey.st !== 'flee') flee(w, prey, a.x, a.y);
  if (d > 1.2) return;
  if (a.win) return kill(w, a, prey);
  if (w.tick - a.sprint > HOUR / 2) giveUp(); // dodged at the last moment
}
const packOn = (w, a, prey) => { const l = []; nearAnimals(w, a.x, a.y, 10, (m) => { if (m !== a && m.st === 'hunt' && m.tgt === prey.id) l.push(m); }); return l; };
function kill(w, a, prey) {
  const kg = kgOf(w, prey);
  const kk = `${SPECIES[a.sp].id}>${SPECIES[prey.sp].id}`;
  w.akills ||= new Map(); w.akills.set(kk, (w.akills.get(kk) || 0) + 1); // who eats whom (tests, F3)
  const pack = packOn(w, a, prey);
  killAnimal(w, prey, 'predator', null, true);
  const c = w.state.corpses[w.state.corpses.length - 1];
  c.kg = Math.round(kg * 10) / 10;
  for (const m of [a, ...pack]) { m.st = 'eat'; m.tgt = c.id; m.sprint = 0; setGoal(m, c.x, c.y, w); }
}
function eatCorpse(w, a) {
  const c = w.state.corpses.find((x) => x.id === a.tgt) || nearestCorpse(w, a, 2);
  if (!c || c.meat < 50) { a.st = a.gut > gutCap(w, a) * 0.5 ? 'rest' : 'idle'; a.until = w.tick + HOUR * 2; return false; } // nothing left: rest only if fed
  if (dist(c.x, c.y, a.x, a.y) > 1.5) { setGoal(a, c.x, c.y, w); return true; }
  a.tgt = c.id;
  // gorge: meat fills the gut, which feeds the body at need over the next days (a wolf eats 10 kg at once)
  const e = Math.min(c.meat, gutCap(w, a) - a.gut);
  c.meat -= e; a.gut += e;
  if (a.gut >= gutCap(w, a) * 0.95 || e < 1) { a.st = 'rest'; a.until = w.tick + HOUR * 4; }
  return true;
}
const gutCap = (w, a) => kgOf(w, a) * CONFIG.GUT_SHARE * CONFIG.MEAT_KCAL_PER_KG;
const nearestCorpse = (w, a, r) => w.state.corpses.find((c) => dist(c.x, c.y, a.x, a.y) < r && c.meat > 50) || null;

export function flee(w, a, fx, fy) {
  const sp = SPECIES[a.sp];
  // colony animals dive into the burrow when it is close: the predator loses them
  if (sp.social === 'colony' && dist(a.home[0], a.home[1], a.x, a.y) < CONFIG.BURROW_RADIUS) { a.st = 'hide'; a.until = w.tick + HOUR; setGoal(a, a.home[0], a.home[1], w); return; }
  const dx = a.x - fx, dy = a.y - fy, d = Math.hypot(dx, dy) || 1;
  setGoal(a, a.x + dx / d * (sp.fear + 8), a.y + dy / d * (sp.fear + 8), w);
  // alarm: the herd bolts together
  if (sp.social === 'herd' && a.st !== 'flee') nearAnimals(w, a.x, a.y, CONFIG.ALARM_RADIUS, (o) => { if (o !== a && o.grp === a.grp && o.st !== 'flee') { o.fleeStart = w.tick; o.st = 'flee'; o.until = w.tick + CONFIG.FLEE_TICKS; setGoal(o, o.x + dx / d * (sp.fear + 8), o.y + dy / d * (sp.fear + 8), w); if (w.aactive) w.aactive.push(o); } });
  if (a.st !== 'flee') { a.fleeStart = w.tick; if (w.aactive && a.st !== 'hunt') w.aactive.push(a); }
  a.st = 'flee'; a.until = w.tick + CONFIG.FLEE_TICKS;
}
function fireNear(w, a) {
  const s = w.size, x = a.x | 0, y = a.y | 0;
  for (let dy = -4; dy <= 4; dy += 2) for (let dx = -4; dx <= 4; dx += 2) {
    const xx = x + dx, yy = y + dy;
    if (xx >= 0 && yy >= 0 && xx < s && yy < s && (w.tiles.fire[yy * s + xx] || w.tiles.lava[yy * s + xx])) return [xx, yy];
  }
  return null;
}

// Rats raid the store of a camp they live in.
function ratsRaid(w, a) {
  const band = w.state.bands?.find((b) => dist(b.campX, b.campY, a.x, a.y) < CONFIG.CAMP_RADIUS * 3);
  if (!band || band.store <= 0) return false;
  const e = Math.min(band.store, needPerDay(kgOf(w, a)) / 24 * CONFIG.APPETITE_HUNGRY);
  band.store -= e; a.intake = (a.intake || 0) + e;
  setGoal(a, band.campX + (a.id % 5) - 2, band.campY + ((a.id >> 3) % 5) - 2, w);
  a.st = 'graze';
  return true;
}

// Dogs: follow the owner, eat camp scraps, help on hunts (ai.js), comfort the owner (mind).
function petThink(w, a, rng) {
  let o = a.owner && alive(w, a.owner);
  if (!o) { // a new owner from the old owner's band, or a stray near people
    o = null;
    if (w.grid) near(w, a.x, a.y, 12, (p) => { if (!o && p.age >= 10) o = p; });
    a.owner = o ? o.id : null;
  }
  tryMate(w, a, rng);
  const band = o && w.state.bands.find((b) => b.id === o.bandId);
  if (band && band.store > 0 && a.res < 0.9 && dist(a.x, a.y, band.campX, band.campY) < CONFIG.CAMP_RADIUS * 2) {
    const e = Math.min(band.store, needPerDay(kgOf(w, a)) / 24 * CONFIG.APPETITE_HUNGRY);
    band.store -= e; a.intake = (a.intake || 0) + e;
  } else if (a.res < 0.5 && findFood(w, a, rng)) return;
  if (o) { setGoal(a, o.x + rng.range(-1.5, 1.5), o.y + rng.range(-1.5, 1.5), w); a.st = 'follow'; }
  else wander(w, a, rng, 5);
}

// A wild wolf pup raised near people turns into a dog bonded to one of them.
function domesticate(w, a, rng, bus) {
  if (a.sp !== SP.wolf || a.tame < 1 || isAdult(w, a) || !w.grid) return;
  let o = null;
  near(w, a.x, a.y, 8, (p) => { if (!o && p.age >= 10) o = p; });
  if (!o) return;
  const parent = subOf(w, a.sub);
  let dogSub = w.state.subs.find((s) => s.sp === SP.dog && !s.ext);
  if (!dogSub) dogSub = newSub(w, SP.dog, parent ? parent.id : null, parent ? parent.mean : new Array(K).fill(0.5));
  a.sp = SP.dog; a.sub = dogSub.id; a.owner = o.id; a.grp = a.id; a.mom = null;
  if (bus) bus.emit('dogTamed', { animal: a.id, owner: o.id, x: a.x | 0, y: a.y | 0 });
}
// Hook for phase 6 (pens and herding): a person tames an animal of a domesticable species.
export function tameAnimal(w, a, person) {
  if (!SPECIES[a.sp].domestic && a.sp !== SP.dog) return false;
  a.owner = person.id; a.tame = 1;
  return true;
}

// People startle animals (hunters in ai.js): the animal notices with a chance that falls with the
// hunter's stealth and the animal's habituation.
export function startle(w, a, x, y, stealth = 0) {
  const sp = SPECIES[a.sp], d = dist(x, y, a.x, a.y), r = sp.fear * (1 - Math.min(0.9, a.tame)) * (1 - ez(a, 'bold'));
  if (d > r) return false;
  if (w.rng.chance(CONFIG.NOTICE_CHANCE * (1 - stealth))) { flee(w, a, x, y); return true; }
  return false;
}
// A kill by people: wariness spreads through the survivors nearby.
export function hunted(w, a, bus) {
  const kg = kgOf(w, a);
  killAnimal(w, a, 'hunted', bus, false);
  nearAnimals(w, a.x, a.y, 12, (o) => { if (o.sp === a.sp) o.tame = 0; });
  return kg * meatShare(kg) * CONFIG.MEAT_KCAL_PER_KG;
}

// ---------- daily: groups, leaders, dispersal, corpses, fish, rats, subspecies ----------
function groupsDay(w, rng) {
  const groups = new Map();
  for (const a of w.animals) if (a.alive) { let g = groups.get(a.grp); if (!g) groups.set(a.grp, (g = [])); g.push(a); }
  w.aleaders.clear(); w.agroupSize = new Map(); w.aterr = new Map(); w.abreeding = new Map(); w.ahomeless = new Set();
  // the biggest groups hold their territory; a group whose home overlaps one is homeless and cannot breed
  for (const [id, list] of groups) { const n = list.filter((a) => a.preg).length; if (n) w.abreeding.set(id, n); }
  for (const [id, list] of [...groups].sort((p, q) => q[1].length - p[1].length || p[0] - q[0])) {
    const s0 = SPECIES[list[0].sp];
    if (!territorial(s0)) continue;
    const lead = list.reduce((m, a) => (isAdult(w, a) && (!m || ageYears(w, a) > ageYears(w, m)) ? a : m), null) || list[0], h = lead.home;
    if ((list.length > 1 || s0.social === 'solitary') && !territoryTaken(w, s0, h[0], h[1], -1)) claimTerritory(w, s0, h[0], h[1], id);
    else w.ahomeless.add(id); // a lone wolf or fox counts as homeless until it finds a mate or a pack
  }
  for (const [id, list] of groups) {
    const sp = SPECIES[list[0].sp];
    // leaders: the oldest adult female of a herd (lead mare, matriarch); the alpha female of a pack
    let lead = null, best = -1;
    for (const a of list) {
      if (!isAdult(w, a)) continue;
      const v = (a.sex === 'F' ? 2 : 1) * (sp.social === 'herd' ? ageYears(w, a) + 1 : rankOf(w, a));
      if (v > best) { best = v; lead = a; }
    }
    w.aleaders.set(id, (lead || list[0]).id);
    w.agroupSize.set(id, list.length);
    if (sp.social === 'solitary' && territorial(sp)) { for (const a of list) if (a.id !== w.aleaders.get(id) && isAdult(w, a)) leave(w, a, rng, list); continue; }
    if (sp.social === 'solitary' || sp.social === 'pair' || sp.tame) continue;
    // males that lose the contest leave and found their own group; oversized groups split
    if (sp.social !== 'colony') {
      const males = list.filter((a) => a.sex === 'M' && isAdult(w, a)).sort((p, q) => rankOf(w, q) - rankOf(w, p));
      if (males.length > 1) for (const m of males.slice(sp.social === 'herd' ? 2 : 1)) if (rng.chance(CONFIG.DISPERSAL_CHANCE)) leave(w, m, rng, list);
    }
    if (list.length > sp.group[1] * CONFIG.GROUP_FULL_MUL) {
      const half = list.slice(list.length >> 1), grp = half[0].id;
      const ang = rng.range(0, 6.283), d = (sp.territory || CONFIG.TERRITORY_TILES) * rng.range(1, 1.6);
      const hx = Math.round(half[0].x + Math.cos(ang) * d), hy = Math.round(half[0].y + Math.sin(ang) * d);
      // a colony or pack needs its own territory: with no free land nearby the extra young disperse alone
      const free = hx > 1 && hy > 1 && hx < w.size - 2 && hy < w.size - 2 && landOk(w, hy * w.size + hx) && !territoryTaken(w, sp, hx, hy, -1);
      if (free) { claimTerritory(w, sp, hx, hy, grp); w.ahomeless.delete(grp); }
      for (const a of half) { a.grp = free ? grp : a.id; a.home = free ? [hx, hy] : landHome(w, a.x + rng.range(-25, 25), a.y + rng.range(-25, 25), a); if (!free) setGoal(a, a.home[0], a.home[1], w); }
    }
  }
}
function leave(w, a, rng, list) {
  // a female of another group nearby may take him in; otherwise he wanders off alone
  a.grp = a.id; a.home = landHome(w, a.x + rng.range(-20, 20), a.y + rng.range(-20, 20), a);
  setGoal(a, a.home[0], a.home[1], w);
  list.splice(list.indexOf(a), 1);
}

// Territories: the homes of the colonies, packs and prides of each species, kept for the day and
// updated as groups found new homes, so two groups never settle closer than TERRITORY_TILES.
function territoryTaken(w, sp, x, y, except) {
  const homes = w.aterr.get(sp.id) || [], r2 = (sp.territory || CONFIG.TERRITORY_TILES) ** 2;
  return homes.some((h) => h.grp !== except && (h.x - x) ** 2 + (h.y - y) ** 2 < r2);
}
function claimTerritory(w, sp, x, y, grp) {
  let homes = w.aterr.get(sp.id);
  if (!homes) w.aterr.set(sp.id, (homes = []));
  homes.push({ x, y, grp });
}

// Lone animals join a group of their species nearby (bachelor males, orphans, dispersers).
function joinGroups(w, rng) {
  for (const a of w.animals) {
    if (!a.alive || a.grp !== a.id) continue;
    const sp = SPECIES[a.sp];
    if (sp.social === 'solitary' || sp.tame || groupSize(w, a) > 1) continue;
    if (sp.social === 'pair' && !isAdult(w, a)) continue;
    let g = null;
    const full = sp.group[1] * CONFIG.GROUP_FULL_MUL, r = sp.social === 'pack' || sp.social === 'pride' || sp.social === 'pair' ? CONFIG.DISPERSAL_SEARCH : 15;
    nearAnimals(w, a.x, a.y, r, (o) => { if (!g && o.sp === a.sp && o.grp !== a.grp && (sp.social !== 'pair' ? groupSize(w, o) < full : groupSize(w, o) < 2 && o.sex !== a.sex)) g = o; });
    if (g && rng.chance(0.5)) { a.grp = g.grp; a.home = g.home; w.agroupSize.set(g.grp, groupSize(w, g) + 1); }
    else if (!g && sp.social === 'colony' && isAdult(w, a) && !territoryTaken(w, sp, a.x, a.y, -1)) { a.home = [a.x | 0, a.y | 0]; w.agroupSize.set(a.grp, 2); claimTerritory(w, sp, a.home[0], a.home[1], a.grp); w.ahomeless.delete(a.grp); } // founds a burrow on free land
  }
}

function corpsesHour(w) {
  const keep = Math.pow(0.5, 1 / CONFIG.MEAT_HALF_LIFE_HOURS), cs = w.state.corpses;
  for (let k = cs.length - 1; k >= 0; k--) {
    const c = cs[k];
    c.meat *= keep;
    if (c.meat < CONFIG.CORPSE_MIN_KCAL * 0.2) { // picked clean or rotten: bones are left
      w.state.bones.push({ x: c.x | 0, y: c.y | 0, kg: c.kg, t: w.tick });
      cs[k] = cs[cs.length - 1]; cs.pop();
    }
  }
}
function bonesDay(w) {
  const bs = w.state.bones, life = CONFIG.BONE_DAYS * TICKS_PER_DAY;
  let n = 0;
  for (const b of bs) {
    if (w.tick - b.t < life) { bs[n++] = b; continue; }
    const i = b.y * w.size + b.x; // bones return to the soil
    w.tiles.fertility[i] = Math.min(100, w.tiles.fertility[i] + Math.max(1, Math.round(b.kg * CONFIG.BONE_FERTILITY_PER_KG)));
  }
  bs.length = n;
}

// Fish stocks: one per sea or lake area of FISH_CELL tiles, a share 0-1 of what the water can hold.
export function fishCell(w, x, y) { return ((y / CONFIG.FISH_CELL) | 0) * Math.ceil(w.size / CONFIG.FISH_CELL) + ((x / CONFIG.FISH_CELL) | 0); }
function ensureFish(w) {
  const n = Math.ceil(w.size / CONFIG.FISH_CELL) ** 2;
  if (!w.state.fish || w.state.fish.length !== n) w.state.fish = new Array(n).fill(1);
}
export function catchFish(w, x, y, kcal) {
  ensureFish(w);
  const c = fishCell(w, x, y), stock = w.state.fish[c], got = kcal * stock;
  w.state.fish[c] = Math.max(0, stock - got / CONFIG.FISH_CELL_KCAL);
  return got;
}
function fishDay(w) {
  ensureFish(w);
  const f = w.state.fish;
  for (let k = 0; k < f.length; k++) f[k] = Math.min(1, f[k] + CONFIG.FISH_REGROWTH * f[k] * (1 - f[k]) + 0.002);
}

function pestsDay(w, rng) {
  for (const b of w.state.bands || []) {
    let rats = 0;
    nearAnimals(w, b.campX, b.campY, CONFIG.CAMP_RADIUS * 3, (a) => { if (a.sp === SP.rat) rats++; });
    if (!rats && b.store > b.members.length * CONFIG.RAT_STORE_PER_PERSON && rng.chance(CONFIG.RAT_ARRIVAL_CHANCE)) {
      spawnGroup(w, rng, SP.rat, b.campX + rng.int(-3, 3), b.campY + rng.int(-3, 3), 4, { adults: true });
    }
    // people kill some rats each day (traps, sticks)
    let kills = Math.ceil(b.members.length / 4);
    if (rats) nearAnimals(w, b.campX, b.campY, CONFIG.CAMP_RADIUS * 3, (a) => { if (a.sp === SP.rat && kills > 0 && rng.chance(0.5)) { kills--; killAnimal(w, a, 'hunted', null, false); } });
  }
}

// Subspecies (section 4.1): once a year, every subspecies is split into populations (cells with
// members, joined when within SPECIATION_LINK cells of each other). A population of at least
// SPECIATION_MIN_POP whose mean genome has drifted SUBSPECIES_DISTANCE from its subspecies' founding
// mean becomes a new subspecies, named after the gene that moved most.
export function speciationYear(w, bus) {
  const C = CONFIG.SPECIATION_CELL, cols = Math.ceil(w.size / C);
  const bySub = new Map();
  for (const a of w.animals) if (a.alive) { let l = bySub.get(a.sub); if (!l) bySub.set(a.sub, (l = [])); l.push(a); }
  for (const s of w.state.subs) {
    const list = bySub.get(s.id) || [];
    s.pop = list.length;
    if (!list.length && !s.ext) { s.ext = w.tick; if (bus) bus.emit('subExtinct', { sub: s.id, sp: SPECIES[s.sp].id }); checkSpeciesExtinct(w, s.sp, bus); }
  }
  for (const [subId, list] of bySub) {
    const s = subOf(w, subId);
    if (!s || list.length < CONFIG.SPECIATION_MIN_POP) continue;
    // populations: union of occupied cells within SPECIATION_LINK of each other
    const cells = new Map();
    for (const a of list) { const k = ((a.y / C) | 0) * cols + ((a.x / C) | 0); let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(a); }
    const keys = [...cells.keys()], parent = new Map(keys.map((k) => [k, k]));
    const find = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
    const L = CONFIG.SPECIATION_LINK;
    for (const k of keys) {
      const cx = k % cols, cy = (k / cols) | 0;
      for (let dy = -L; dy <= L; dy++) for (let dx = -L; dx <= L; dx++) {
        const nk = (cy + dy) * cols + cx + dx;
        if (cells.has(nk)) parent.set(find(k), find(nk));
      }
    }
    const pops = new Map();
    for (const k of keys) { const r = find(k); let p = pops.get(r); if (!p) pops.set(r, (p = [])); p.push(...cells.get(k)); }
    for (const pop of pops.values()) {
      if (pop.length < CONFIG.SPECIATION_MIN_POP) continue;
      const m = meanGenome(pop), d = geneDistance(m, s.mean);
      if (d < CONFIG.SUBSPECIES_DISTANCE) continue;
      // name: the locus that moved most
      let li = 0, lv = 0;
      for (let i = 0; i < K; i++) if (Math.abs(m[i] - s.mean[i]) > lv) { lv = Math.abs(m[i] - s.mean[i]); li = i; }
      const prefix = SUBSPECIES_PREFIX[ANIMAL_LOCI[li]][m[li] > s.mean[li] ? 1 : 0];
      const cx = pop.reduce((v, a) => v + a.x, 0) / pop.length, cy = pop.reduce((v, a) => v + a.y, 0) / pop.length;
      const home = BIOMES[w.tiles.biome[(cy | 0) * w.size + (cx | 0)]].id;
      const ns = newSub(w, s.sp, s.id, m, w.tick, home, prefix);
      ns.pop = pop.length;
      for (const a of pop) a.sub = ns.id;
      if (pop.length === list.length) { s.ext = w.tick; s.into = ns.id; s.pop = 0; } // the whole subspecies changed
      else s.pop -= pop.length;
      if (bus) bus.emit('newSubspecies', { sub: ns.id, sp: SPECIES[s.sp].id, parent: s.id, x: cx | 0, y: cy | 0 });
    }
  }
}
function checkSpeciesExtinct(w, spId, bus) {
  if (w.state.extinct.includes(spId)) return;
  if (w.animals.some((a) => a.alive && a.sp === spId)) return;
  if (!w.state.subs.some((s) => s.sp === spId)) return;
  w.state.extinct.push(spId);
  if (bus) bus.emit('extinction', { sp: SPECIES[spId].id });
}
// The display name parts of a subspecies: { prefix, biome } for i18n (null prefix: the species name).
export const subName = (s) => ({ prefix: s.prefix, home: s.home });

export function speciesCounts(w) {
  const c = new Array(SPECIES.length).fill(0);
  for (const a of w.animals) if (a.alive) c[a.sp]++;
  return Object.fromEntries(SPECIES.map((s, i) => [s.id, c[i]]));
}

// ---------- serialization ----------
const FIELDS = ['win', 'id', 'sp', 'sub', 'sex', 'birth', 'x', 'y', 'tx', 'ty', 'dir', 'res', 'thirst', 'preg', 'mom', 'grp', 'tame', 'owner', 'st', 'tgt', 'until', 'home', 'kids', 'maxAge', 'v', 'sprint', 'fleeStart', 'intake', 'nursing', 'gut', 'mv', 'hour', 'summer', 'calc', 'kg', 'need', 'cap', 'temp', 'stress'];
// The runtime tables (spatial hash, leaders, territories, today's browse and water lookups, the
// active list) are saved too: they are rebuilt on their own cadence, and a load must continue
// exactly where the run was (section 26 save round trip).
const ids = (list) => list.filter((a) => a.alive).map((a) => a.id);
function serializeAnimals(w) {
  // the dead of this hour keep their place (the tick loop visits animals by position until the hourly clean-up)
  const animals = w.animals.map((a) => { if (!a.alive) return { id: a.id, dead: 1 }; const o = {}; for (const f of FIELDS) if (a[f] !== undefined) o[f] = a[f]; o.g = a.g; return o; });
  return {
    animals,
    grid: [...w.agrid].map(([k, c]) => [k, ids(c)]), leaders: [...w.aleaders], sizes: [...(w.agroupSize || [])],
    terr: [...w.aterr].map(([k, h]) => [k, h.map((x) => [x.x, x.y, x.grp])]), homeless: [...(w.ahomeless || [])], breeding: [...(w.abreeding || [])],
    browse: [...w.abrowse], water: w.awater ? [...w.awater] : null, active: ids(w.aactive), count: w.acount, countPrey: w.acountPrey,
  };
}
function deserializeAnimals(w, data) {
  w.animals = []; w.abyId = new Map(); w.agrid = new Map(); w.aleaders = new Map(); w.adeaths = new Map(); w.aterr = new Map(); w.aactive = []; w.abrowse = new Map();
  const list = Array.isArray(data) ? data : data?.animals || [];
  for (const o of list) {
    if (o.dead) { w.animals.push(shape({ id: o.id, sp: 0, g: [], home: [0, 0], alive: false })); w.animals[w.animals.length - 1].alive = false; continue; }
    const a = shape(o); w.animals.push(a); w.abyId.set(a.id, a);
  }
  if (Array.isArray(data) || !data) { rebuildAGrid(w); groupsDayLeadersOnly(w); for (const a of w.animals) if (a.st === 'hunt' || a.st === 'flee') w.aactive.push(a); return; }
  const get = (id) => w.abyId.get(id);
  w.agrid = new Map(data.grid.map(([k, c]) => [k, c.map(get).filter(Boolean)]));
  w.pgrid = new Map(); for (const [k, c] of w.agrid) { const q = c.filter((a) => HUNTS[a.sp]); if (q.length) w.pgrid.set(k, q); }
  w.aleaders = new Map(data.leaders); w.agroupSize = new Map(data.sizes);
  w.aterr = new Map(data.terr.map(([k, h]) => [k, h.map(([x, y, grp]) => ({ x, y, grp }))]));
  w.ahomeless = new Set(data.homeless); w.abreeding = new Map(data.breeding);
  w.abrowse = new Map(data.browse); w.awater = data.water ? new Map(data.water) : null;
  w.aactive = data.active.map(get).filter(Boolean);
  w.acount = data.count || []; w.acountPrey = data.countPrey || 0;
}
function groupsDayLeadersOnly(w) {
  const groups = new Map();
  for (const a of w.animals) { let g = groups.get(a.grp); if (!g) groups.set(a.grp, (g = [])); g.push(a); }
  w.agroupSize = new Map();
  for (const [id, list] of groups) {
    const sp = SPECIES[list[0].sp];
    let lead = null, best = -1;
    for (const a of list) { if (!isAdult(w, a)) continue; const v = (a.sex === 'F' ? 2 : 1) * (sp.social === 'herd' ? ageYears(w, a) + 1 : rankOf(w, a)); if (v > best) { best = v; lead = a; } }
    w.aleaders.set(id, (lead || list[0]).id); w.agroupSize.set(id, list.length);
  }
}

// ---------- system ----------
export function animalSystem() {
  let bus = null, world = null;
  return {
    name: 'animals', every: 1,
    init(w, b) {
      bus = b; world = w; ensureAnimals(w);
      if (!w.state.animalsSeeded) { w.state.animalsSeeded = true; if (w.settings?.animals !== false) seedAnimals(w); }
      rebuildAGrid(w); groupsDayLeadersOnly(w);
    },
    tick(w) {
      const rng = w.rng;
      if (w.tick % HOUR === 0) {
        w.animals = w.animals.filter((a) => a.alive);
        rebuildAGrid(w);
        corpsesHour(w);
      }
      if (w.tick % TICKS_PER_DAY === 1) {
        w.awater = null; w.abrowse.clear(); // tree leaves grow back over the day
        groupsDay(w, rng); joinGroups(w, rng); fishDay(w); pestsDay(w, rng); bonesDay(w);
        for (const a of w.animals) {
          if (!a.alive) continue;
          domesticate(w, a, rng, bus);
          const o = a.owner && alive(w, a.owner); // a dog at its person's side lifts their mood
          if (o && dist(o.x, o.y, a.x, a.y) < 8) addMoodlet(w, o, 'pet_bond');
        }
        if (Math.floor(w.tick / TICKS_PER_DAY) % (CONFIG.DAYS_PER_MONTH * CONFIG.MONTHS_PER_YEAR) === 0) speciationYear(w, bus);
      }
      const list = w.animals, n = list.length;
      // Each tick visits a fifth of the animals (a calm animal walks MOVE_EVERY steps at once) plus
      // every chasing or fleeing animal, which moves every tick; each animal's hour comes on its own tick.
      const tick = w.tick, ME = CONFIG.ANIMAL_MOVE_EVERY, AT = CONFIG.ANIMAL_THINK_ACTIVE;
      for (let k = tick % ME; k < n; k += ME) {
        const a = list[k];
        if (!a.alive) continue;
        const run = a.st === 'hunt' || a.st === 'flee';
        if (a.mv && !run) for (let m = 0; m < ME && a.mv; m++) moveAnimal(w, a);
        if (tick - a.hour >= HOUR) {
          a.hour = tick;
          bodyHour(w, a, rng, bus);
          if (a.alive) think(w, a, rng, true);
          if ((a.st === 'hunt' || a.st === 'flee') && !w.aactive.includes(a)) w.aactive.push(a);
        } else if (a.st === 'eat' && !a.mv) eatCorpse(w, a);
        else if (a.st === 'hide' && tick >= a.until) a.st = 'idle';
      }
      const act = w.aactive;
      let na = 0;
      for (let k = 0; k < act.length; k++) {
        const a = act[k];
        if (!a.alive || (a.st !== 'hunt' && a.st !== 'flee')) continue;
        if (a.mv) moveAnimal(w, a);
        if ((a.id + tick) % AT === 0) think(w, a, rng, false);
        if (a.st === 'hunt' || a.st === 'flee') act[na++] = a;
        else if (a.st === 'eat' && a.mv) act[na++] = a; // walks to the kill at running pace
      }
      act.length = na;
    },
    serialize: () => serializeAnimals(world),
    deserialize: (d) => deserializeAnimals(world, d),
  };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
