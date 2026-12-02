// People AI (section 8, utility AI): every few ticks a person scores the tasks open to them from
// their needs, job, personality and the time of day, walks there along an A* path (node cap) and
// does the work. Babies are carried by their caretaker, toddlers follow. This file also registers
// the people systems with the simulation (movement every tick, thinking every few ticks, body and
// mind every game hour, family, bands and social life every game day).
import { CONFIG } from './config.js';
import { ITEMS, BIOMES, MINERALS } from './data.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER, dateOf, touch } from './world.js';
import { ensurePeople, alive, ageOf, near, rebuildGrid, tileOf, createPerson, addLog, serializePeople, deserializePeople, relOf } from './entities.js';
import { bodyHour, bodyDay, eat, drink, tdee, fatPct, healthOf, injure } from './body.js';
import { mindHour, addMoodlet, emote, meetPersonal } from './mind.js';
import { bandOf, bandDay, joinBand, walkable, findWaterNear, tileFood } from './settlement.js';
import { interact, socialDay, addSecret, learnSecret } from './social.js';
import { gainXp, skill, assignJobs, growthDay, jobSkill } from './skills.js';
import { expr } from './genetics.js';
import { animal, nearAnimals, startle, hunted, catchFish, kgOf } from './animals.js';
import { SPECIES } from './data.js';
import { siteFor, workSite, homeOf, homeSpot, BUILDINGS } from './town.js';

const ACT = { hunt: 3.2, sleep: 0.95, idle: 1.3, walk: 2.4, forage: 2.8, fish: 2.2, firewood: 3, build_shelter: 3, build: 3.2, toolmaking: 1.7, make_art: 1.6, socialize: 1.4, play: 2.5, care_sick: 1.8, teach: 1.5, learn: 1.6, bathe: 2, warm: 1.2, eat: 1.3, drink: 1.3, explore: 2.4, flee: 4, sulk: 1.3, steal: 1.6 };
const HOUR = TICKS_PER_HOUR;
const LEISURE = new Set(['socialize', 'play', 'learn', 'explore', 'make_art', 'sulk', 'teach', 'idle', 'bathe', 'warm', 'build_shelter', 'toolmaking']);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// ---------- path finding: A* on the tile grid with a node cap (section 1) ----------
// swim: rivers, lakes and the sea near shore can be swum (slow, with a drowning risk in body.js);
// used when no dry path exists, so nobody is stranded on an island of a river bend.
const swimmable = (w, i) => !w.tiles.lava[i] && (w.tiles.waterType[i] === WATER.FRESH || w.tiles.height[i] >= CONFIG.SEA_LEVEL - CONFIG.SWIM_SEA_DEPTH);
export function findPath(w, sx, sy, tx, ty, cap = CONFIG.PATH_NODE_CAP, swim = false) {
  const s = w.size, start = (sy | 0) * s + (sx | 0), goal = (ty | 0) * s + (tx | 0);
  if (start === goal) return [goal]; // step to the tile centre
  const ok = swim ? (i) => walkable(w, i) || swimmable(w, i) : (i) => walkable(w, i);
  if (!ok(goal)) return null;
  const g = new Map([[start, 0]]), came = new Map(), heap = [[0, start]], gx = goal % s, gy = (goal / s) | 0;
  const h = (i) => { const dx = Math.abs(i % s - gx), dy = Math.abs(((i / s) | 0) - gy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  let n = 0;
  while (heap.length && n++ < cap) {
    const [, cur] = popHeap(heap);
    if (cur === goal) {
      const path = [];
      for (let c = goal; c !== start; c = came.get(c)) path.push(c);
      return path.reverse();
    }
    const cx = cur % s, cy = (cur / s) | 0, gc = g.get(cur);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= s || ny >= s) continue;
      const ni = ny * s + nx;
      if (!ok(ni) || (dx && dy && (!ok(cy * s + nx) || !ok(ny * s + cx)))) continue;
      const step = (dx && dy ? 1.414 : 1) * (w.tiles.waterType[ni] !== WATER.NONE ? (walkable(w, ni) ? 3 : 6) : 1) + (w.tiles.fire[ni] ? 20 : 0);
      const ng = gc + step;
      if (ng >= (g.get(ni) ?? Infinity)) continue;
      g.set(ni, ng); came.set(ni, cur);
      pushHeap(heap, [ng + h(ni), ni]);
    }
  }
  return null;
}
function pushHeap(hp, x) { hp.push(x); let i = hp.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (hp[p][0] <= hp[i][0]) break; [hp[p], hp[i]] = [hp[i], hp[p]]; i = p; } }
function popHeap(hp) {
  const top = hp[0], last = hp.pop();
  if (hp.length) { hp[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hp.length && hp[l][0] < hp[m][0]) m = l; if (r < hp.length && hp[r][0] < hp[m][0]) m = r; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; i = m; } }
  return top;
}

// Walk toward (x, y): plans a path once, follows it each tick. True when arrived.
function goTo(w, p, x, y) {
  const ai = p.ai;
  if (dist(p.x, p.y, x + 0.5, y + 0.5) < 0.9) { ai.path = null; return true; }
  if (!ai.path || ai.pathGoal !== y * w.size + x) {
    ai.path = findPath(w, p.x, p.y, x, y) || findPath(w, p.x, p.y, x, y, CONFIG.PATH_NODE_CAP, true);
    ai.pathGoal = y * w.size + x;
    if (!ai.path) { ai.task = null; ai.fails = (ai.fails || 0) + 1; return false; }
  }
  ai.act = ACT.walk;
  return false;
}

export function speedOf(p) {
  let v = CONFIG.WALK_TILES_PER_TICK * (0.85 + 0.3 * expr(p.genome, 'speed'));
  for (const t of p.traits) v *= t === 'fast' ? 1.15 : t === 'slow' ? 0.85 : t === 'crippled' ? 0.6 : 1;
  const a = p.age ?? 20;
  if (a < 13) v *= 0.7 + a * 0.02; else if (a > 60) v *= Math.max(0.5, 1 - (a - 60) * 0.015);
  if (p.body.ill.some((d) => d.phase === 'ill')) v *= 0.7;
  return v;
}

// Every tick: follow the path; babies ride with their carrier; bubbles and emotes fade.
function moveTick(w) {
  const s = w.size;
  for (const p of w.people) {
    if (p.bubble && --p.bubble.t <= 0) p.bubble = null;
    if (p.emote && --p.emote.t <= 0) p.emote = null;
    if (p.ai.carriedBy) { const c = alive(w, p.ai.carriedBy); if (c) { p.x = c.x + 0.3; p.y = c.y - 0.1; continue; } p.ai.carriedBy = null; }
    const path = p.ai.path;
    if (!path || !path.length) continue;
    const next = path[0], tx = (next % s) + 0.5, ty = ((next / s) | 0) + 0.5;
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    let v = speedOf(p);
    if (w.tiles.waterType[tileOf(w, p)] !== WATER.NONE) v *= 0.5;
    if (d <= v) { p.x = tx; p.y = ty; path.shift(); } else { p.x += (dx / d) * v; p.y += (dy / d) * v; }
    if (dx) p.dir = dx > 0 ? 1 : -1;
  }
}

// ---------- caretakers (section 9): a baby is carried and fed by its mother or another adult ----------
function caretakerOf(w, p) {
  let c = alive(w, p.motherId);
  if (c && c.bandId === p.bandId && healthOf(c) > CONFIG.DOWNED_HEALTH) return c;
  c = alive(w, p.adoptedBy);
  if (c && c.bandId === p.bandId) return c;
  const band = bandOf(w, p);
  if (!band) return null;
  // adoption: a father, a nursing woman, or the adult woman with the fewest small children
  const dad = alive(w, p.fatherId);
  let best = dad && dad.bandId === p.bandId ? dad : null;
  if (!best) {
    let bestScore = -Infinity;
    for (const id of band.members) {
      const o = alive(w, id);
      if (!o || ageOf(w, o) < 16) continue;
      const score = (o.sex === 'F' ? 10 : 0) + (o.body.nursing ? 20 : 0) + (relOf(o, p.id).familiarity || 0) / 5 - o.children.length;
      if (score > bestScore) { bestScore = score; best = o; }
    }
  }
  if (best) { p.adoptedBy = best.id; addMoodlet(w, best, 'adopted'); addLog(w, p, 'adopted', { by: best.id }); }
  return best;
}

function careHour(w, p) {
  const age = p.age;
  if (age >= CONFIG.TODDLER_UNTIL) return;
  const c = caretakerOf(w, p);
  p.ai.act = age < 1 ? 1.1 : 1.6;
  if (!c) { p.ai.carriedBy = null; return; }
  if (age < 1) p.ai.carriedBy = c.id; else p.ai.carriedBy = null;
  const need = tdee(p) / CONFIG.HOURS_PER_DAY * 1.2;
  const band0 = bandOf(w, p);
  if (dist(c.x, c.y, p.x, p.y) >= 4) { // the camp looks after a toddler whose carer is away
    if (age >= 1 && band0 && band0.store > need && p.body.hunger < 80 && dist(p.x, p.y, band0.campX, band0.campY) < CONFIG.CAMP_RADIUS * 3) band0.store -= eat(p, need);
    if (age >= 1 && p.body.thirst < 50 && band0?.water) drink(p);
    return;
  }
  // milk from a nursing mother who is not starving, else porridge from the band store
  const milk = c.id === p.motherId && c.body.nursing && fatPct(c.body) > CONFIG.ESSENTIAL_FAT_PCT.F + 2;
  if (milk || age < 0.5 && c.body.nursing) eat(p, need);
  else {
    const band = bandOf(w, p);
    if (band && band.store > need) band.store -= eat(p, need);
    else if (c.inventory.food > need) c.inventory.food -= eat(p, need);
  }
  if (c.body.thirst > 10) drink(p);
  p.body.asleep = c.body.asleep;
}

// ---------- choosing a task (utility scores) ----------
const urg = (v) => ((100 - v) / 100) ** 2 * 100;
function sleepy(w, p) {
  const hour = (w.tick % TICKS_PER_DAY) / HOUR, shift = (expr(p.genome, 'chronotype') - 0.5) * 4;
  return hour >= CONFIG.SLEEP_HOUR + shift || hour < CONFIG.WAKE_HOUR + shift;
}

function threatNear(w, p) {
  const s = w.size, x = p.x | 0, y = p.y | 0, r = CONFIG.THREAT_RADIUS;
  for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= s || yy >= s) continue;
    const i = yy * s + xx;
    if (w.tiles.fire[i] || w.tiles.lava[i]) return [xx, yy];
  }
  return null;
}

function choose(w, p, rng, band) {
  const b = p.body, m = p.mind, age = p.age, child = age < 13, opts = [];
  const camp = band ? [band.campX, band.campY] : [p.x | 0, p.y | 0];
  const atCampDist = dist(p.x, p.y, camp[0], camp[1]);
  const storeDays = band ? band.store / Math.max(1, band.members.length * CONFIG.BAND_KCAL_PER_HEAD_DAY) : 0;
  const jobBonus = (job) => (p.job === job ? 1.4 : 1);
  const workMul = (p.traits.includes('lazy') ? 0.8 : p.traits.includes('diligent') ? 1.2 : 1) * (p.traits.includes('workaholic') ? 1.15 : 1);
  const night = sleepy(w, p);
  opts.push(['drink', b.thirst < 60 ? 20 + urg(b.thirst) * 0.9 : 0]);
  const hasFood = p.inventory.food > 150 || (band && band.store > 150);
  opts.push(['eat', b.hunger < 60 && hasFood ? 20 + urg(b.hunger) * 0.8 : 0]);
  opts.push(['sleep', night ? 40 + (100 - b.rest) * 0.4 : b.rest < 20 ? 30 + urg(b.rest) / 5 : 0]);
  opts.push(['warm', band && band.fire && b.warmth < 60 ? 8 * urg(b.warmth) / 10 + 8 : 0]);
  opts.push(['socialize', m.needs.social < 60 ? 4 * urg(m.needs.social) / 10 * (0.6 + m.big.extraversion / 100) + (p.ai.date ? 4 : 0) : (p.ai.date ? 6 : 1)]);
  opts.push(['bathe', b.hygiene < 35 ? 2 * urg(b.hygiene) / 10 + 2 : 0]);
  if (!night) {
    const season = dateOf(w.tick).season, target = CONFIG.STORE_TARGET_DAYS * (season === 3 ? CONFIG.AUTUMN_STORE_MUL : 1);
    const foodNeed = band ? Math.max(0, 1 - storeDays / target) : 1;
    if (!child || age >= 8) {
      opts.push(['forage', (CONFIG.WORK_SCORE * foodNeed + (b.hunger < 40 && !hasFood ? 25 : 0) + 4) * jobBonus('gatherer') * workMul * (child ? 0.5 : 1)]);
      if (band && band.nearWater && age >= 10) opts.push(['fish', (CONFIG.WORK_SCORE * foodNeed * 0.9 + 4) * jobBonus('fisher') * workMul]);
      if (band && band.game > 0 && age >= 14) opts.push(['hunt', (CONFIG.WORK_SCORE * foodNeed * 0.9 + 4) * jobBonus('hunter') * workMul]);
    }
    if (band && !child) {
      opts.push(['firewood', band.fuel < CONFIG.FIRE_FUEL_TARGET ? (14 + (CONFIG.FIRE_FUEL_TARGET - band.fuel) * 3) * jobBonus('woodcutter') * workMul : 0]);
      if (band.settled) { // a town fells trees for timber and mines its deposits for stone and ore
        const n = band.members.length, woodNeed = Math.max(0, 1 - (band.wood || 0) / (CONFIG.WOOD_PER_PERSON * n)), stoneNeed = Math.max(0, 1 - (band.stone || 0) / (CONFIG.STONE_PER_PERSON * n));
        opts.push(['chop', woodNeed > 0 ? (3 + 9 * woodNeed) * jobBonus('woodcutter') * workMul * (p.job === 'woodcutter' ? 1.6 : 1) : p.job === 'woodcutter' && (band.wood || 0) < 3 * CONFIG.WOOD_PER_PERSON * n ? 8 * workMul : 0]); // the town's woodcutters keep at it
        const ores = Object.values(band.ores || {}).reduce((a, b) => a + b, 0), oreNeed = Math.max(0, 1 - ores / (CONFIG.ORE_PER_PERSON * n));
        if ((band.stage || 0) >= 1 && (stoneNeed > 0 ? depositsNear(w, band).length : oreNeed > 0 && depositsNear(w, band, true).length)) opts.push(['mine', (2 + 8 * Math.max(stoneNeed, oreNeed * 0.6)) * jobBonus('miner') * workMul * (p.job === 'miner' ? 1.6 : 1)]);
      }
      opts.push(['build_shelter', !band.settled && band.shelter < 2 && (season === 3 || season === 0 || p.job === 'builder') ? 9 * jobBonus('builder') * workMul : 0]);
      const site = siteFor(w, band, p);
      if (site) opts.push(['build', (site.built ? CONFIG.FARM_SCORE : 13) * jobBonus(site.built ? 'farmer' : 'builder') * workMul]);
      const hasTool = p.inventory.tools.length > 0;
      opts.push(['toolmaking', !hasTool ? 10 * jobBonus('toolmaker') : p.job === 'toolmaker' && band.tools < band.members.length ? 8 : 0]);
      opts.push(['make_art', m.personal.create.weight * (100 - m.personal.create.met) / 60 * (m.inspired ? 2 : 1)]);
      opts.push(['explore', (m.personal.nature.weight + m.personal.alone.weight) * (100 - m.personal.nature.met) / 120 + (m.goal === 'see_world' ? 3 : 0)]);
      const sick = band.members.map((id) => alive(w, id)).find((o) => o && o !== p && !o.ai.caredBy && (o.body.ill.some((d) => d.phase === 'ill') || o.body.injuries.some((x) => !x.bandaged)));
      if (sick) opts.push(['care_sick', (p.job === 'healer' ? 30 : 4 + m.personal.help.weight * 1.5)]);
      if (age >= 18 && band.members.some((id) => { const k = alive(w, id); return k && k.age >= 4 && k.age < 15; })) opts.push(['teach', m.personal.help.weight * 0.8 + skill(p, 'teaching') * 0.3]);
      if ((p.traits.includes('deceitful') || p.traits.includes('greedy')) && b.hunger < 30 && !hasFood) opts.push(['steal', 18]);
    }
    if (child) {
      opts.push(['play', m.needs.fun < 80 ? 3 * urg(m.needs.fun) / 10 + 6 : 3]);
      if (age >= 4) opts.push(['learn', m.needs.learning < 70 ? 3 * urg(m.needs.learning) / 10 + 4 : 1]);
    }
  }
  opts.push(['idle', atCampDist > CONFIG.CAMP_RADIUS * 3 ? 4 : 2]);
  let best = 'idle', bestV = -1;
  for (const [id, v] of opts) { const s = v + rng.range(0, CONFIG.AI_NOISE); if (v > 0 && s > bestV) { bestV = s; best = id; } }
  return start(w, p, best, rng, band, camp);
}

// Build the task: where to go and for how long (hours of work once there).
function start(w, p, id, rng, band, camp) {
  const season = dateOf(w.tick).season, R = CONFIG.FORAGE_RADIUS;
  const campSpot = () => [Math.round(camp[0] + rng.range(-CONFIG.CAMP_RADIUS, CONFIG.CAMP_RADIUS)), Math.round(camp[1] + rng.range(-CONFIG.CAMP_RADIUS, CONFIG.CAMP_RADIUS))];
  const walkSpot = (spot) => (spot && walkable(w, spot[1] * w.size + spot[0]) ? spot : [camp[0], camp[1]]);
  const T = (x, y, hours, extra = {}) => ({ id, x, y, hours, phase: 'go', ...extra });
  switch (id) {
    case 'drink': { // the camp's known water first, unless other water is right here
      const here = findWaterNear(w, p.x, p.y, 4);
      const s = here || (band?.water && dist(p.x, p.y, band.water[0], band.water[1]) < CONFIG.WATER_SEARCH_RADIUS * 2 ? band.water : findWaterNear(w, p.x, p.y, CONFIG.WATER_SEARCH_RADIUS));
      return s ? T(s[0], s[1], 0.3) : null;
    }
    case 'bathe': { const s = findWaterNear(w, p.x, p.y, CONFIG.WATER_SEARCH_RADIUS); return s ? T(s[0], s[1], 1) : null; }
    case 'eat': return p.inventory.food > 150 ? T(p.x | 0, p.y | 0, 0.5) : T(...walkSpot(campSpot()), 0.5);
    case 'build': {
      const site = siteFor(w, band, p);
      if (!site) return null;
      const d = BUILDINGS[site.type];
      return T(site.x + rng.int(0, d.w - 1), site.y + rng.int(0, d.h - 1), CONFIG.BUILD_HOURS, { site: site.id });
    }
    case 'sleep': { const h = homeOf(w, p); if (h) return T(...homeSpot(h), 8); } // falls through to the camp
    // eslint-disable-next-line no-fallthrough
    case 'warm': case 'idle': case 'build_shelter': case 'toolmaking': case 'make_art': return T(...walkSpot(campSpot()), id === 'sleep' ? 8 : id === 'idle' ? 1 : id === 'warm' ? 1.5 : 2.5);
    case 'forage': {
      let best = null, bestV = 0;
      for (let k = 0; k < CONFIG.FORAGE_SAMPLES; k++) {
        const x = Math.round(camp[0] + rng.range(-R, R)), y = Math.round(camp[1] + rng.range(-R, R));
        if (x < 0 || y < 0 || x >= w.size || y >= w.size) continue;
        const i = y * w.size + x;
        if (!walkable(w, i)) continue;
        const v = tileFood(w, i, season) / (1 + dist(x, y, p.x, p.y) / 12);
        if (v > bestV) { bestV = v; best = [x, y]; }
      }
      return best ? T(best[0], best[1], CONFIG.FORAGE_HOURS) : null;
    }
    case 'hunt': { // the best game within the foraging range: big, near, not a dangerous hunter
      let best = null, bestV = 0;
      nearAnimals(w, camp[0], camp[1], R, (a) => {
        const sp = SPECIES[a.sp];
        if (a.owner || sp.diet === 'carn' || sp.tame || sp.pest) return;
        const v = Math.min(kgOf(w, a), 300) / (dist(a.x, a.y, p.x, p.y) + 8) * (sp.id === 'bear' || sp.id === 'aurochs' ? 0.4 : 1) * (1 + rng.range(0, 0.5));
        if (v > bestV) { bestV = v; best = a; }
      });
      return best ? T(best.x | 0, best.y | 0, CONFIG.HUNT_HOURS, { prey: best.id, until: w.tick + CONFIG.HUNT_HOURS * HOUR }) : null;
    }
    case 'fish': {
      const s = findFishSpot(w, camp, rng);
      return s ? T(s[0], s[1], CONFIG.FISH_HOURS) : null;
    }
    case 'firewood': {
      for (let k = 0; k < 20; k++) {
        const x = Math.round(camp[0] + rng.range(-R, R)), y = Math.round(camp[1] + rng.range(-R, R));
        if (x < 0 || y < 0 || x >= w.size || y >= w.size) continue;
        const i = y * w.size + x;
        if (walkable(w, i) && (w.tiles.treeAge[i] > 0 || w.tiles.vegDensity[i] > 50) && w.tiles.vegSpecies[i] !== 255) return T(x, y, 2);
      }
      return T(...walkSpot(campSpot()), 2, { scrub: true });
    }
    case 'chop': { // first a tree someone already started on, else a grown tree near town, the nearer the better
      let best = null, bestD = Infinity;
      for (const k in w.state.chops || {}) {
        const i = +k, x = i % w.size, y = (i / w.size) | 0, d = dist(x, y, camp[0], camp[1]);
        if (w.tiles.treeAge[i] && d < R * 1.6 && d < bestD) { bestD = d; best = [x, y]; }
      }
      if (best) return T(best[0], best[1], CONFIG.CHOP_HOURS);
      for (let k = 0; k < 40; k++) {
        const x = Math.round(camp[0] + rng.range(-R * 1.4, R * 1.4)), y = Math.round(camp[1] + rng.range(-R * 1.4, R * 1.4));
        if (x < 0 || y < 0 || x >= w.size || y >= w.size) continue;
        const i = y * w.size + x, d = dist(x, y, camp[0], camp[1]);
        if (w.tiles.treeAge[i] >= CONFIG.CHOP_MIN_AGE && walkable(w, i) && d < bestD) { bestD = d; best = [x, y]; }
      }
      return best ? T(best[0], best[1], CONFIG.CHOP_HOURS) : null;
    }
    case 'mine': {
      const list = depositsNear(w, band, (band.stone || 0) >= CONFIG.STONE_PER_PERSON * band.members.length); // enough stone: only ore and gems
      if (!list.length) return null;
      const i = list[rng.int(0, Math.min(5, list.length - 1))];
      return T(i % w.size, (i / w.size) | 0, CONFIG.MINE_HOURS);
    }
    case 'socialize': {
      const date = p.ai.date && alive(w, p.ai.date);
      let target = date && dist(date.x, date.y, p.x, p.y) < CONFIG.SOCIAL_RADIUS && (!band || dist(date.x, date.y, camp[0], camp[1]) < CONFIG.LEISURE_RANGE) ? date : null;
      if (!target) {
        let bestV = -Infinity;
        near(w, p.x, p.y, CONFIG.SOCIAL_RADIUS, (o) => {
          if (o === p || o.age < 3 || o.body.asleep) return;
          if (band && dist(o.x, o.y, camp[0], camp[1]) > CONFIG.LEISURE_RANGE) return; // company is found around camp
          const r = p.rel.get(o.id), v = (r ? r.familiarity / 10 + (r.deeds + r.talk) / 10 : 2) + rng.range(0, 4) - dist(o.x, o.y, p.x, p.y) / 5;
          if (v > bestV) { bestV = v; target = o; }
        });
      }
      return target ? T(target.x | 0, target.y | 0, 1, { target: target.id }) : null;
    }
    case 'care_sick': case 'teach': case 'steal': case 'learn': {
      const band2 = band;
      let target = null;
      for (const tid of band2.members) {
        const o = alive(w, tid);
        if (!o || o === p) continue;
        if (id === 'care_sick' && !o.ai.caredBy && (o.body.ill.some((d) => d.phase === 'ill') || o.body.injuries.some((x) => !x.bandaged))) { target = o; break; }
        if (id === 'teach' && o.age >= 4 && o.age < 15) { target = o; if (rng.chance(0.3)) break; }
        if (id === 'steal' && o.inventory.food > 300) { target = o; break; }
        if (id === 'learn' && o.age >= 16 && o.ai.task && ['forage', 'fish', 'toolmaking', 'firewood', 'build_shelter', 'make_art', 'care_sick'].includes(o.ai.task.id) && dist(o.x, o.y, camp[0], camp[1]) < CONFIG.LEISURE_RANGE) { target = o; break; }
      }
      if (!target) return id === 'learn' ? start(w, p, 'play', rng, band, camp) : null;
      if (id === 'care_sick') target.ai.caredBy = p.id;
      return T(target.x | 0, target.y | 0, id === 'steal' ? 0.2 : 1.5, { target: target.id });
    }
    case 'play': return T(...walkSpot([Math.round(camp[0] + rng.range(-6, 6)), Math.round(camp[1] + rng.range(-6, 6))]), 1);
    case 'explore': { const a = rng.range(0, Math.PI * 2), d = rng.range(10, CONFIG.EXPLORE_RANGE); const x = Math.round(camp[0] + Math.cos(a) * d), y = Math.round(camp[1] + Math.sin(a) * d); return x > 0 && y > 0 && x < w.size && y < w.size && walkable(w, y * w.size + x) ? T(x, y, 1) : null; }
    default: return null;
  }
}

function findFishSpot(w, camp, rng) {
  const s = w.size, R = CONFIG.FORAGE_RADIUS;
  for (let k = 0; k < 30; k++) {
    const x = Math.round(camp[0] + rng.range(-R, R)), y = Math.round(camp[1] + rng.range(-R, R));
    if (x < 1 || y < 1 || x >= s - 1 || y >= s - 1) continue;
    const i = y * s + x;
    if (!walkable(w, i) || w.tiles.waterType[i] !== WATER.NONE) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = (y + dy) * s + x + dx;
      if (w.tiles.waterType[j] !== WATER.NONE && w.tiles.ice[j] < 20) return [x, y, w.tiles.waterType[j]];
    }
  }
  return null;
}

// ---------- doing the task ----------
function work(w, p, rng, band) {
  const t = p.ai.task, b = p.body;
  if (t.prey && t.phase === 'go') return stalk(w, p, t, rng, band);
  // moving targets: follow the person
  if (t.target && t.phase === 'go') {
    const o = alive(w, t.target);
    if (!o) { p.ai.task = null; return; }
    if (dist(o.x, o.y, p.x, p.y) < 1.6) { p.ai.path = null; t.phase = 'work'; t.until = w.tick + Math.round(t.hours * HOUR); onArrive(w, p, t, o, rng, band); return; }
    if (Math.abs((o.x | 0) - t.x) + Math.abs((o.y | 0) - t.y) > 3) { t.x = o.x | 0; t.y = o.y | 0; p.ai.path = null; }
    goTo(w, p, t.x, t.y);
    if (w.tick - (t.started ||= w.tick) > CONFIG.CHASE_TIMEOUT_HOURS * HOUR || (band && dist(o.x, o.y, band.campX, band.campY) > CONFIG.LEISURE_RANGE * 1.5 && t.id !== 'care_sick')) p.ai.task = null;
    return;
  }
  if (t.phase === 'go') {
    if (goTo(w, p, t.x, t.y)) { t.phase = 'work'; t.until = w.tick + Math.round(t.hours * HOUR); onArrive(w, p, t, null, rng, band); }
    else if (w.tick - (t.started ||= w.tick) > CONFIG.TASK_TIMEOUT_HOURS * HOUR) p.ai.task = null;
    return;
  }
  if (t.phase === 'back') { // carry the harvest home
    if (!band || goTo(w, p, band.campX, band.campY)) {
      if (band) { band.store += p.inventory.food * 0.9; p.inventory.food = 0; }
      p.ai.task = null;
    }
    return;
  }
  p.ai.act = ACT[t.id] || 1.4;
  // long work out of camp: eat from the bag, drink if water is at hand, else head home
  if (t.id === 'sleep' && (b.thirst < 12 || b.hunger < 8)) { b.asleep = false; p.ai.task = null; return; } // woken by thirst or hunger
  if (t.id !== 'sleep' && (b.hunger < 20 || b.thirst < 20)) {
    if (b.hunger < 20 && p.inventory.food > 100) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * CONFIG.MEAL_SHARE));
    if (b.thirst < 20) { const s = findWaterNear(w, p.x, p.y, 3); if (s) drink(p); else if (['forage', 'fish', 'firewood'].includes(t.id)) { finish(w, p, t, rng, band); return; } else { p.ai.task = null; return; } }
  }
  if (t.id === 'sleep') {
    b.asleep = true;
    if ((b.rest >= 98 && !sleepy(w, p)) || w.tick >= t.until + 6 * HOUR) { b.asleep = false; addMoodlet(w, p, homeOf(w, p) || band?.fire && dist(p.x, p.y, band.campX, band.campY) < CONFIG.FIRE_RADIUS ? 'slept_by_fire' : 'slept_rough'); p.ai.task = null; }
    return;
  }
  if (t.target && t.id === 'socialize' && w.tick % HOUR === 0) { const o = alive(w, t.target); if (o && dist(o.x, o.y, p.x, p.y) < 2.5) interact(w, p, o, rng); }
  if (w.tick < t.until) return;
  finish(w, p, t, rng, band);
}

// Hunting (section 11): stalk the animal (it may notice inside its fear radius, less often for a
// skilled hunter), throw from close range; a kill is butchered and carried home.
function stalk(w, p, t, rng, band) {
  const a = animal(w, t.prey);
  if (!a || w.tick > t.until) { p.ai.task = null; p.ai.path = null; return; }
  const d = dist(a.x, a.y, p.x, p.y), hs = skill(p, 'hunting');
  p.ai.act = ACT.hunt;
  if (d > CONFIG.HUNT_THROW_RANGE) {
    if (Math.abs((a.x | 0) - t.x) + Math.abs((a.y | 0) - t.y) > 3 || !p.ai.path) { t.x = a.x | 0; t.y = a.y | 0; p.ai.path = null; }
    goTo(w, p, t.x, t.y);
    if (!p.ai.task) return;
    startle(w, a, p.x, p.y, Math.min(0.8, hs / 20));
    return;
  }
  // in range: throw
  const spear = p.inventory.tools.some((x) => x.id === 'spear');
  let dog = false;
  nearAnimals(w, p.x, p.y, 5, (o) => { if (o.owner === p.id) dog = true; });
  const chance = CONFIG.HUNT_BASE_CHANCE * (1 + hs / 10) * (spear ? 1.5 : 1) * (dog ? 1.3 : 1) * (p.age > 60 ? 0.7 : 1);
  gainXp(p, 'hunting', 0.5);
  if (!rng.chance(Math.min(0.9, chance))) {
    startle(w, a, p.x, p.y, 0);
    const sp = SPECIES[a.sp];
    if ((sp.id === 'boar' || sp.id === 'bear' || sp.id === 'aurochs' || sp.id === 'elk') && rng.chance(CONFIG.HUNT_INJURY_CHANCE)) injure(w, p, 'leg', sp.id === 'bear' ? 'bite' : 'bruise', rng.range(15, 45), rng);
    return;
  }
  const meat = hunted(w, a, null);
  const carry = Math.min(meat, CONFIG.HUNT_CARRY_KCAL);
  if (meat > carry) w.state.corpses.push({ id: w.state.nextCorpseId++, x: a.x, y: a.y, sp: a.sp, kg: Math.round(kgOf(w, a) * 10) / 10, meat: meat - carry, t: w.tick });
  p.inventory.food += carry;
  gainXp(p, 'hunting', 3);
  p.mind.needs.purpose = Math.min(100, p.mind.needs.purpose + 25);
  if (carry > 20000) p.renown = (p.renown || 0) + 1;
  addLog(w, p, 'hunted', { sp: SPECIES[a.sp].id });
  t.phase = 'back'; p.ai.path = null;
}

function onArrive(w, p, t, o, rng, band) {
  if (t.id === 'socialize' && o) interact(w, p, o, rng);
  if (t.id === 'steal' && o) {
    const take = Math.min(o.inventory.food, 600);
    o.inventory.food -= take; p.inventory.food += take;
    if (!p.traits.includes('deceitful') && !p.traits.includes('cruel')) addMoodlet(w, p, 'stole');
    const s = addSecret(w, 'theft', p.id, o.id);
    near(w, p.x, p.y, 4, (x) => { if (x !== p && x.age >= 6 && rng.chance(0.5)) learnSecret(w, x, s, rng); });
    if (rng.chance(0.4)) { learnSecret(w, o, s, rng); addMoodlet(w, o, 'robbed'); }
    p.ai.task = null;
  }
  if (t.id === 'drink') drink(p);
}

// Deposits a town can reach: the nearest few dozen within MINE_RADIUS of the plaza, kept for a day.
const PLAIN = new Set(['stone', 'clay', 'salt']);
function depositsNear(w, band, oresOnly = false) {
  const key = oresOnly ? '_ores' : '_deps';
  if (band[key] && band[key].day === Math.floor(w.tick / TICKS_PER_DAY)) return band[key].list;
  const s = w.size, R = CONFIG.MINE_RADIUS, list = [];
  for (let y = Math.max(0, band.campY - R); y <= Math.min(s - 1, band.campY + R); y++) for (let x = Math.max(0, band.campX - R); x <= Math.min(s - 1, band.campX + R); x++) {
    const i = y * s + x;
    if (w.tiles.resource[i] && w.tiles.resourceAmount[i] > 0 && walkable(w, i) && !(oresOnly && PLAIN.has(MINERALS[w.tiles.resource[i] - 1].id))) list.push([dist(x, y, band.campX, band.campY), i]);
  }
  list.sort((a, b) => a[0] - b[0]);
  band[key] = { day: Math.floor(w.tick / TICKS_PER_DAY), list: list.slice(0, 30).map(([, i]) => i) };
  return band[key].list;
}

function finish(w, p, t, rng, band) {
  const season = dateOf(w.tick).season, m = p.mind, i = tileOf(w, p);
  const tool = p.inventory.tools.find((x) => x.id === 'stone_tool');
  const toolMul = tool ? ITEMS[0].forage : 1;
  const wear = () => { if (tool && --tool.dur <= 0) p.inventory.tools.splice(p.inventory.tools.indexOf(tool), 1); };
  const ageMul = p.age < 13 ? 0.4 : p.age < 16 ? 0.75 : p.age > 65 ? 0.6 : 1;
  const weak = p.body.ill.some((d) => d.phase === 'ill') ? 0.6 : 1;
  m.needs.purpose = Math.min(100, m.needs.purpose + (['forage', 'fish', 'firewood', 'chop', 'mine', 'build_shelter', 'toolmaking', 'make_art', 'care_sick', 'teach'].includes(t.id) ? 25 : 0));
  meetPersonal(p, t.id);
  switch (t.id) {
    case 'eat': {
      const want = tdee(p); // eat until full (eat() stops at a full stomach)
      if (p.inventory.food > 150) p.inventory.food -= eat(p, Math.min(want, p.inventory.food));
      else if (band && dist(p.x, p.y, band.campX, band.campY) < CONFIG.CAMP_RADIUS * 2) { const e = eat(p, Math.min(want, band.store)); band.store -= e; if (e > 0 && band.store > band.members.length * 4000) addMoodlet(w, p, 'good_meal'); }
      if (p.body.thirst < 70 && band?.water && dist(p.x, p.y, band.water[0], band.water[1]) < CONFIG.CAMP_RADIUS + 2) drink(p); // water skins at camp
      break;
    }
    case 'forage': {
      const food = tileFood(w, i, season) * t.hours * (0.6 + skill(p, 'foraging') / 25) * toolMul * ageMul * weak * CONFIG.FORAGE_RETURN_MUL;
      const veg = w.tiles.vegDensity[i];
      w.tiles.vegDensity[i] = Math.max(0, veg - Math.round(food / CONFIG.FORAGE_KCAL_PER_VEG));
      touch(w, i);
      p.inventory.food += food;
      gainXp(p, 'foraging', t.hours);
      wear();
      const biome = BIOMES[w.tiles.biome[i]];
      if (skill(p, 'foraging') < 4 && biome.flora.includes('poison_plant') && rng.chance(CONFIG.POISON_CHANCE)) injure(w, p, 'torso', 'poison', rng.range(20, 40), rng);
      if (p.body.hunger < 40) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * CONFIG.MEAL_SHARE));
      t.phase = 'back';
      return;
    }
    case 'fish': {
      const food = catchFish(w, p.x, p.y, CONFIG.FISH_KCAL_PER_HOUR * t.hours * (0.6 + skill(p, 'fishing') / 25) * ageMul * weak * (season === 0 ? 0.6 : 1));
      p.inventory.food += food;
      gainXp(p, 'fishing', t.hours);
      t.phase = 'back';
      return;
    }
    case 'firewood': if (band) band.fuel += (t.scrub ? 0.5 : 1.5) * (tool ? ITEMS[0].wood : 1) * ageMul; gainXp(p, 'woodcutting', 1); wear(); if (!t.scrub && w.tiles.vegDensity[i] > 5) { w.tiles.vegDensity[i] -= 3; touch(w, i); } t.phase = 'back'; return;
    case 'chop': { // axe blows add up; a tree falls after CHOP_WORK hours and gives timber and firewood
      if (!band || !w.tiles.treeAge[i]) break;
      const chops = (w.state.chops ||= {});
      chops[i] = (chops[i] || 0) + t.hours * (tool ? 1.5 : 1) * (0.6 + skill(p, 'woodcutting') / 25) * ageMul * weak;
      gainXp(p, 'woodcutting', t.hours); wear();
      if (chops[i] >= CONFIG.CHOP_WORK) {
        delete chops[i];
        const age = w.tiles.treeAge[i];
        w.tiles.treeAge[i] = 0; w.tiles.vegDensity[i] = Math.min(w.tiles.vegDensity[i], 20); touch(w, i);
        band.wood = (band.wood || 0) + CONFIG.TREE_WOOD * Math.min(1, age / CONFIG.TREE_MATURE_YEARS); band.fuel += 1;
        (w.state.felled ||= []).push({ x: i % w.size, y: (i / w.size) | 0, tick: w.tick }); // a falling tree, drawn for a moment
        if (w.state.felled.length > 40) w.state.felled.shift();
      }
      break;
    }
    case 'mine': { // stone and ore out of the deposit; an empty deposit is gone from the map
      const r = w.tiles.resource[i];
      if (!band || !r) break;
      const take = Math.min(w.tiles.resourceAmount[i], Math.ceil(CONFIG.MINE_UNITS_PER_HOUR * t.hours * (tool ? 1.5 : 1) * (0.6 + skill(p, 'mining') / 25) * ageMul * weak));
      w.tiles.resourceAmount[i] -= take;
      if (w.tiles.resourceAmount[i] <= 0) { w.tiles.resource[i] = 0; w.tiles.resourceAmount[i] = 0; touch(w, i); band._deps = band._ores = null; }
      const id = MINERALS[r - 1].id;
      if (id === 'stone' || id === 'clay' || id === 'salt') band.stone = (band.stone || 0) + take;
      else { band.ores ||= {}; band.ores[id] = (band.ores[id] || 0) + take; }
      gainXp(p, 'mining', t.hours); wear();
      break;
    }
    case 'build': {
      const site = band && (band.settled ? w.state.buildings.find((b) => b.id === t.site) : null);
      if (site) { const kind = workSite(w, band, site, p, t.hours * ageMul * weak, skill(p, site.built ? 'farming' : 'construction')); if (kind) gainXp(p, kind === 'farming' ? 'farming' : 'construction', t.hours); }
      break;
    }
    case 'build_shelter': if (band) { band.shelterWork += t.hours * (1 + skill(p, 'construction') / 10); if (band.shelter < 2 && band.shelterWork >= (band.shelter + 1) * CONFIG.SHELTER_WORK) { band.shelter++; band.shelterWork = 0; } } gainXp(p, 'construction', t.hours); break;
    case 'toolmaking': p.inventory.tools.push({ id: 'stone_tool', dur: ITEMS[0].durability * (0.6 + skill(p, 'carpentry') / 25) }); if (band) band.tools++; gainXp(p, 'carpentry', t.hours); break;
    case 'make_art': if (band) band.art++; addMoodlet(w, p, 'made_art'); gainXp(p, 'art', t.hours); if (m.inspired) p.renown += 2; break;
    case 'care_sick': {
      const o = alive(w, t.target);
      if (o) { if (band && o.body.hunger < 60) band.store -= eat(o, Math.min(band.store, tdee(o) * 0.5)); if (o.body.thirst < 60) drink(o); for (const d of o.body.ill) d.cared = true; for (const x of o.body.injuries) x.bandaged = rng.chance(0.4 + skill(p, 'medicine') / 25); o.ai.caredBy = null; relOf(o, p.id).deeds = Math.min(100, relOf(o, p.id).deeds + 5); }
      gainXp(p, 'medicine', 1.5);
      break;
    }
    case 'teach': { const o = alive(w, t.target); if (o && dist(o.x, o.y, p.x, p.y) < 3) interact(w, p, o, rng, 'teach'); break; }
    case 'learn': { const o = alive(w, t.target); if (o) { gainXp(p, jobSkill(o.job), 0.8); m.needs.learning = Math.min(100, m.needs.learning + 25); } break; }
    case 'play': m.needs.fun = Math.min(100, m.needs.fun + 35); near(w, p.x, p.y, 3, (o) => { if (o !== p && o.age >= 3 && o.age < 13) { o.mind.needs.fun = Math.min(100, o.mind.needs.fun + 10); relOf(p, o.id).familiarity = Math.min(100, relOf(p, o.id).familiarity + 1); } }); break;
    case 'explore': m.needs.fun = Math.min(100, m.needs.fun + 15); m.personal.nature.met = Math.min(100, m.personal.nature.met + 30); m.personal.alone.met = Math.min(100, m.personal.alone.met + 30); break;
    case 'bathe': p.body.hygiene = 100; break;
    case 'idle': case 'warm': m.needs.comfort = Math.min(100, m.needs.comfort + 10); if (band && band.art) m.needs.beauty = Math.min(100, m.needs.beauty + 10); break;
    default: break;
  }
  p.ai.task = null;
}

// The AI step of one person (every THINK_EVERY ticks).
function think(w, p, rng) {
  const ai = p.ai, b = p.body, band = bandOf(w, p);
  if (p.age < CONFIG.TODDLER_UNTIL) { // toddlers follow, babies ride
    // toddlers follow their carer around camp and stay at camp when the carer goes far
    if (p.age >= 1) {
      const c = alive(w, p.adoptedBy) || alive(w, p.motherId);
      const home = band ? [band.campX, band.campY] : null;
      const atCamp = c && home && dist(c.x, c.y, home[0], home[1]) < CONFIG.CAMP_RADIUS * 3;
      const goal = c && (atCamp || !home) ? [c.x | 0, c.y | 0] : home ? [home[0] + rng.int(-2, 2), home[1] + rng.int(-2, 2)] : null;
      if (goal && dist(goal[0], goal[1], p.x, p.y) > 2 && !ai.path?.length) ai.path = findPath(w, p.x, p.y, goal[0], goal[1], 800);
    }
    return;
  }
  if (healthOf(p) < CONFIG.DOWNED_HEALTH) {
    ai.path = null; ai.task = null; ai.act = 1; b.asleep = false;
    if (band && b.hunger < 50 && dist(p.x, p.y, band.campX, band.campY) < CONFIG.CAMP_RADIUS * 3) band.store -= eat(p, Math.min(band.store, tdee(p) * 0.5));
    else if (b.hunger < 50 && p.inventory.food > 0) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * 0.5));
    if (b.thirst < 40 && findWaterNear(w, p.x, p.y, 2)) drink(p);
    return;
  }
  const threat = threatNear(w, p);
  if (threat && ai.task?.id !== 'flee') {
    b.asleep = false;
    const dx = p.x - threat[0], dy = p.y - threat[1], d = Math.hypot(dx, dy) || 1;
    const x = Math.round(p.x + dx / d * 10), y = Math.round(p.y + dy / d * 10);
    if (x > 0 && y > 0 && x < w.size && y < w.size && walkable(w, y * w.size + x)) { ai.task = { id: 'flee', x, y, hours: 0.5, phase: 'go' }; ai.path = null; p.mind.needs.safety = 0; emote(p, 'fear'); addMoodlet(w, p, 'saw_fire'); }
  }
  const desperate = b.hunger < 25 || b.thirst < 25;
  if (p.mind.breaking && !ai.task && !desperate) {
    const r = rng.range(4, p.mind.breaking.kind === 'extreme' ? 15 : 8), a = rng.range(0, 6.28);
    const x = Math.round(p.x + Math.cos(a) * r), y = Math.round(p.y + Math.sin(a) * r);
    if (p.mind.breaking.kind === 'major') near(w, p.x, p.y, 3, (o) => { if (o !== p && rng.chance(0.3)) interact(w, p, o, rng, 'insult'); });
    ai.task = x > 0 && y > 0 && x < w.size && y < w.size && walkable(w, y * w.size + x) ? { id: 'sulk', x, y, hours: 2, phase: 'go' } : null;
  }
  if (ai.task && desperate && LEISURE.has(ai.task.id)) { ai.task = null; ai.path = null; }
  if (!ai.task) { b.asleep = false; ai.task = choose(w, p, rng, band); if (!ai.task) { ai.act = ACT.idle; return; } }
  work(w, p, rng, band);
}

// ---------- wandering strangers (section 9) ----------
function stranger(w, band, rng, bus) {
  const a = rng.range(0, Math.PI * 2);
  const x = Math.round(band.campX + Math.cos(a) * 25), y = Math.round(band.campY + Math.sin(a) * 25);
  if (x < 1 || y < 1 || x >= w.size - 1 || y >= w.size - 1 || !walkable(w, y * w.size + x)) return;
  const p = createPerson(w, rng, { birth: w.tick - Math.round(rng.range(16, 30) * CONFIG.DAYS_PER_MONTH * CONFIG.MONTHS_PER_YEAR * TICKS_PER_DAY), cultureId: band.cultureId, x, y });
  joinBand(w, p, band);
  addLog(w, p, 'stranger_joined', { band: band.name });
  if (bus) bus.emit('strangerJoined', { id: p.id, band: band.id, x, y });
}

// ---------- systems ----------
export function peopleSystems() {
  let bus = null, world = null;
  const move = { name: 'peopleMove', every: 1, init(w, b) { ensurePeople(w); bus = b; world = w; }, tick: (w) => moveTick(w), serialize: () => null, deserialize() {} };
  const thinkS = {
    name: 'peopleThink', every: CONFIG.THINK_EVERY, init() {}, serialize: () => null, deserialize() {},
    tick(w) { for (const p of w.people.slice()) if (p.alive) think(w, p, w.rng); },
  };
  const hour = {
    name: 'peopleHour', every: TICKS_PER_HOUR, init() {}, serialize: () => null, deserialize() {},
    tick(w) {
      rebuildGrid(w);
      for (const p of w.people.slice()) {
        if (!p.alive) continue;
        bodyHour(w, p, w.rng, bus);
        if (!p.alive) continue;
        p.health = healthOf(p);
        careHour(w, p);
        mindHour(w, p, w.rng, bus);
      }
    },
  };
  const day = {
    name: 'people', every: TICKS_PER_DAY, init() {},
    tick(w) {
      for (const p of w.people.slice()) {
        if (!p.alive) continue;
        bodyDay(w, p, w.rng, bus);
        if (!p.alive) continue;
        growthDay(w, p, w.rng);
        socialDay(w, p, w.rng, bus);
      }
      for (const band of w.state.bands.slice()) {
        bandDay(w, band, w.rng, bus);
        const members = band.members.map((id) => alive(w, id)).filter(Boolean);
        band.nearWater = !!findFishSpotNear(w, band);
        let game = 0;
        if (w.agrid) nearAnimals(w, band.campX, band.campY, CONFIG.FORAGE_RADIUS, (a) => { const sp = SPECIES[a.sp]; if (!a.owner && sp.diet !== 'carn' && !sp.tame && !sp.pest) game++; });
        band.game = game;
        assignJobs(w, band, members);
        if (band.wantsStranger) { band.wantsStranger = false; stranger(w, band, w.rng, bus); }
      }
    },
    serialize: () => serializePeople(world),
    deserialize: (d) => deserializePeople(world, d),
  };
  return [move, thinkS, hour, day];
}
const findFishSpotNear = (w, band) => {
  const s = w.size, r = 8;
  for (let dy = -r; dy <= r; dy += 2) for (let dx = -r; dx <= r; dx += 2) {
    const x = band.campX + dx, y = band.campY + dy;
    if (x >= 0 && y >= 0 && x < s && y < s && w.tiles.waterType[y * s + x] !== WATER.NONE) return true;
  }
  return false;
};
