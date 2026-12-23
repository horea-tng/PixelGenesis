// People AI (section 8, utility AI): every few ticks a person scores the tasks open to them from
// their needs, job, personality and the time of day, walks there along an A* path (node cap) and
// does the work. Babies are carried by their caretaker, toddlers follow. This file also registers
// the people systems with the simulation (movement every tick, thinking every few ticks, body and
// mind every game hour, family, bands and social life every game day).
import { CONFIG } from './config.js';
import { BIOMES } from './data.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER, dateOf, touch } from './world.js';
import { ensurePeople, alive, ageOf, ticksAtAge, near, rebuildGrid, tileOf, createPerson, spawnCouple, addLog, serializePeople, deserializePeople, relOf } from './entities.js';
import { soldierThink, stride } from './soldier.js';
import { civilianThink, inDanger } from './refuge.js';
import { bodyHour, bodyDay, eat, drink, tdee, fatPct, healthOf, injure } from './body.js';
import { mindHour, addMoodlet, emote, meetPersonal } from './mind.js';
import { bandOf, placeOf, bandDay, joinBand, walkable, findWaterNear, tileFood } from './settlement.js';
import { findPath, wayLength } from './path.js';
import { interact, socialDay, addSecret, learnSecret } from './social.js';
import { gainXp, skill, assignJobs, growthDay, jobSkill } from './skills.js';
import { expr } from './genetics.js';
import { animal, nearAnimals, startle, hunted, catchFish, kgOf } from './animals.js';
import { SPECIES } from './data.js';
import { outfit, lacks, craftOwn, carve, forge, itemsDay, blowOf, reachOf, armsOf, hitOf, paceOf, toolBoost, useItem, credit } from './items.js';
import { expedition, track, plantFlag } from './land.js';
import { mineWish, mineSpot, noWayTo, strike, unload, veinsDay } from './mining.js';
import { siteFor, workSite, workSpot, homeOf, hearthOf, homeSpot, storeSpot, building, buildingsOf, anvilSpot, staffOf, fellTree } from './town.js';
import { lack, raw, smelt } from './materials.js';
import { market, craft, wages } from './trade.js';

const ACT = { hunt: 3.2, sleep: 0.95, idle: 1.3, walk: 2.4, forage: 2.8, fish: 2.2, firewood: 3, build_shelter: 3, build: 3.2, toolmaking: 1.7, forge: 3, serve: 1.7, patrol: 2, make_art: 1.6, socialize: 1.4, play: 2.5, care_sick: 1.8, teach: 1.5, learn: 1.6, bathe: 2, warm: 1.2, eat: 1.3, drink: 1.3, explore: 2.4, flee: 4, hide: 1.3, sulk: 1.3, steal: 1.6 };
const HOUR = TICKS_PER_HOUR;
const EVEN_THEN = new Set(['drink', 'eat', 'sleep', 'warm', 'care_sick']); // what people do even close to where the armies fight: a battle goes on for days
const LEISURE = new Set(['socialize', 'play', 'learn', 'explore', 'make_art', 'sulk', 'teach', 'idle', 'bathe', 'warm', 'build_shelter', 'toolmaking']);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// Walk toward (x, y): plans a path once, follows it each tick. True when arrived; inside: only on the
// very tile (through the door), else a step away will do.
function goTo(w, p, x, y, inside = false) {
  const ai = p.ai;
  if (inside ? (p.x | 0) === x && (p.y | 0) === y : dist(p.x, p.y, x + 0.5, y + 0.5) < 0.9) { ai.path = null; return true; }
  if (!ai.path?.length || ai.pathGoal !== y * w.size + x) {
    const far = dist(p.x, p.y, x, y), cap = CONFIG.PATH_NODE_CAP * (far > 35 ? 2 : 1); // settlers and soldiers on a long march look further
    ai.path = findPath(w, p.x, p.y, x, y, cap);
    if (!ai.path || wayLength(w, p.x, p.y, ai.path) > far * 2 + CONFIG.DETOUR) ai.path = findPath(w, p.x, p.y, x, y, cap, true) || ai.path; // no dry way, or a very long one round: they swim the river
    ai.pathGoal = y * w.size + x;
    if (!ai.path) { if (ai.task?.rock) { const b = bandOf(w, p); if (b) noWayTo(w, b, ai.task.rock); } if (ai.task?.id === 'scout') ai.quest = null; ai.task = null; ai.fails = (ai.fails || 0) + 1; ai.pause = w.tick + CONFIG.NO_WAY_PAUSE; return false; } // no way there: stand and think a while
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
  return v * paceOf(p);
}

// Every tick: follow the path; babies ride with their carrier; bubbles and emotes fade.
function moveTick(w) {
  const s = w.size;
  for (const p of w.people) {
    if (p.bubble && --p.bubble.t <= 0) p.bubble = null;
    if (p.emote && --p.emote.t <= 0) p.emote = null;
    if (p.ai.carriedBy) { const c = alive(w, p.ai.carriedBy); if (c) { p.x = c.x + 0.3; p.y = c.y - 0.1; continue; } p.ai.carriedBy = null; }
    const path = p.ai.path, duty = p.soldier;
    if (!path || !path.length) { if (duty?.go) stride(w, p, (p.v || speedOf(p)) * (duty.v || 1) * (w.tiles.waterType[tileOf(w, p)] !== WATER.NONE && !w.tiles.road[tileOf(w, p)] ? 0.5 : 1)); continue; }
    // everyone walks a little to their own side of the way, so people pass and stand beside each other
    const next = path[0], tx = (next % s) + 0.5 + (p.id * 0.618 % 1 - 0.5) * CONFIG.WALK_SPREAD, ty = ((next / s) | 0) + 0.5 + (p.id * 0.755 % 1 - 0.5) * CONFIG.WALK_SPREAD;
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    let v = p.v || speedOf(p); // the pace of the last hour: age, legs, illness
    if (p.run > w.tick) v *= CONFIG.RUN;
    if (duty?.f && duty.v) v *= duty.v;
    const here = tileOf(w, p);
    if (p.ai.task?.drive) v *= CONFIG.TRUCK_SPEED;
    if (w.tiles.road[here]) v *= CONFIG.ROAD_SPEED; else if (w.tiles.waterType[here] !== WATER.NONE) v *= 0.5;
    if (d <= v) { p.x = tx; p.y = ty; path.shift(); } else { p.x += (dx / d) * v; p.y += (dy / d) * v; }
    if (dx) p.dir = dx > 0 ? 1 : -1;
  }
}

// ---------- caretakers (section 9): a baby is carried and fed by its mother or another adult ----------
function caretakerOf(w, p) {
  let c = alive(w, p.motherId);
  if (c && c.bandId === p.bandId && !c.soldier && healthOf(c) > CONFIG.DOWNED_HEALTH) return c;
  c = alive(w, p.adoptedBy);
  if (c && c.bandId === p.bandId && !c.soldier) return c;
  const band = bandOf(w, p);
  if (!band) return null;
  // adoption: a father, a nursing woman, or the adult woman with the fewest small children
  const dad = alive(w, p.fatherId);
  let best = dad && dad.bandId === p.bandId && !dad.soldier ? dad : null; // nobody takes a baby to the front
  if (!best) {
    let bestScore = -Infinity;
    for (const id of band.members) {
      const o = alive(w, id);
      if (!o || o.soldier || ageOf(w, o) < 16) continue;
      const score = (o.sex === 'F' ? 10 : 0) + (o.body.nursing ? 20 : 0) + (relOf(o, p.id).familiarity || 0) / 5 - o.children.length;
      if (score > bestScore) { bestScore = score; best = o; }
    }
  }
  if (best) { p.adoptedBy = best.id; addMoodlet(w, best, 'adopted'); addLog(w, p, 'adopted', { by: best.id }); }
  return best;
}

function careHour(w, p) {
  const age = p.age;
  if (age >= CONFIG.TODDLER_UNTIL) { const c = alive(w, p.ai.carriedBy); if (c?.move) p.move = { ...c.move }; p.ai.carriedBy = null; return; } // too big for the arm: on foot from here
  const c = caretakerOf(w, p);
  p.ai.act = age < 1 ? 1.1 : 1.6;
  if (!c) { p.ai.carriedBy = null; return; }
  p.ai.carriedBy = age < 1 || c.trek || c.move ? c.id : null; // on the flight, or on the way to a new town, the little ones ride too
  if (p.ai.carriedBy) p.ai.path = null;
  p.trek = 0; if (p.host !== c.host) p.host = c.host;
  const need = tdee(p) / CONFIG.HOURS_PER_DAY * (p.body.hunger < 50 ? 4 : 1.2); // a hungry child gets a real meal
  const band0 = placeOf(w, p);
  if (dist(c.x, c.y, p.x, p.y) >= 4) { // the camp, or whoever is at home, looks after a toddler whose carer is away
    if (age >= 1 && band0 && band0.store > need && p.body.hunger < 80 && (homeOf(w, p) || dist(p.x, p.y, band0.campX, band0.campY) < CONFIG.CAMP_RADIUS * 3)) band0.store -= eat(p, need);
    if (age >= 1 && p.body.thirst < 50 && band0?.water) drink(p);
    return;
  }
  // milk from a nursing mother who is not starving, else porridge from the band store
  const milk = c.id === p.motherId && c.body.nursing && fatPct(c.body) > CONFIG.ESSENTIAL_FAT_PCT.F + 2;
  if (milk || age < 0.5 && c.body.nursing) eat(p, need);
  else {
    const band = placeOf(w, p);
    if (band && band.store > need) band.store -= eat(p, need);
    else if (c.inventory.food > need) c.inventory.food -= eat(p, need);
  }
  if (c.body.thirst > 10) drink(p);
  p.body.asleep = c.body.asleep;
}

// ---------- choosing a task (utility scores) ----------
const urg = (v) => ((100 - v) / 100) ** 2 * 100;
function sleepy(w, p) {
  // the map is always in daylight, so sleep is spread out: a town never empties all at once
  const hour = (w.tick % TICKS_PER_DAY) / HOUR, shift = (expr(p.genome, 'chronotype') - 0.5) * 4 + (p.id * 0.382 % 1 - 0.5) * CONFIG.SLEEP_SPREAD, h = (hour - shift + 24) % 24;
  return h >= CONFIG.SLEEP_HOUR || h < CONFIG.WAKE_HOUR;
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

// Wake up, drop everything and run about `far` tiles away from (fx, fy): straight away, or aside when that is water.
export function runFrom(w, p, fx, fy, far, moodlet) {
  p.body.asleep = false;
  const a = Math.atan2(p.y - fy, p.x - fx);
  for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
    const x = Math.round(p.x + Math.cos(a + turn) * far), y = Math.round(p.y + Math.sin(a + turn) * far);
    if (x < 1 || y < 1 || x >= w.size - 1 || y >= w.size - 1 || !walkable(w, y * w.size + x)) continue;
    p.ai.task = { id: 'flee', x, y, hours: 0.5, phase: 'go' }; p.ai.path = null; p.mind.needs.safety = 0; emote(p, 'fear'); addMoodlet(w, p, moodlet);
    return true;
  }
  return false;
}

function choose(w, p, rng, band) {
  const b = p.body, m = p.mind, age = p.age, child = age < 13, opts = [];
  const camp = band ? [band.campX, band.campY] : [p.x | 0, p.y | 0];
  const atCampDist = dist(p.x, p.y, camp[0], camp[1]);
  const storeDays = band ? band.store / Math.max(1, (band.members.length + (band.guests || 0)) * CONFIG.BAND_KCAL_PER_HEAD_DAY) : 0;
  const jobBonus = (job) => (p.job === job ? 1.4 : 1);
  const workMul = (p.traits.includes('lazy') ? 0.8 : p.traits.includes('diligent') ? 1.2 : 1) * (p.traits.includes('workaholic') ? 1.15 : 1);
  const night = sleepy(w, p);
  opts.push(['drink', b.thirst < 60 ? 20 + urg(b.thirst) * 0.9 + (b.thirst < 35 ? 55 : 0) : 0]); // thirst kills first: it beats even hunger
  const hasFood = p.inventory.food > 150 || (band && band.store > 150);
  // a game day stands for weeks of body change, so a skipped meal costs dearly: real hunger beats sleep and chat
  opts.push(['eat', b.hunger < 60 && hasFood ? 20 + urg(b.hunger) * 0.8 + (b.hunger < 40 ? 40 : 0) : 0]);
  opts.push(['sleep', night ? 40 + (100 - b.rest) * 0.4 : b.rest < 20 ? 30 + urg(b.rest) / 5 : 0]);
  opts.push(['warm', band && band.fire && b.warmth < 60 ? 8 * urg(b.warmth) / 10 + 8 : 0]);
  opts.push(['socialize', m.needs.social < 60 ? 4 * urg(m.needs.social) / 10 * (0.6 + m.big.extraversion / 100) + (p.ai.date ? 4 : 0) : (p.ai.date ? 6 : 1)]);
  opts.push(['bathe', b.hygiene < 35 ? 2 * urg(b.hygiene) / 10 + 2 : 0]);
  if (!night) {
    const era = band?.era || 0, urban = !!band?.settled && era >= 5 && (band.stage || 0) >= 3; // a town of the later ages lives off its fields and docks: nobody goes picking berries unless the granary is nearly empty
    const season = dateOf(w.tick).season, target = CONFIG.STORE_TARGET_DAYS * (urban ? 1 : CONFIG.STORE_SEASON_MUL[season]);
    const foodNeed = band ? Math.max(0, 1 - storeDays / target) : 1, pick = urban ? 0 : 4;
    if (!child || age >= 8) {
      opts.push(['forage', (CONFIG.WORK_SCORE * foodNeed + (b.hunger < 40 && !hasFood ? 25 : 0) + pick) * jobBonus('gatherer') * workMul * (child ? 0.5 : 1)]);
      if (band && band.nearWater && age >= 10) opts.push(['fish', (CONFIG.WORK_SCORE * foodNeed * 0.9 + pick) * jobBonus('fisher') * workMul]);
      if (band && band.game > 0 && age >= 14) opts.push(['hunt', (CONFIG.WORK_SCORE * foodNeed * 0.9 + (p.job === 'hunter' ? CONFIG.HUNT_SCORE : pick)) * jobBonus('hunter') * workMul]);
    }
    if (band && !child) {
      opts.push(['firewood', band.fuel < CONFIG.FIRE_FUEL_TARGET ? (14 + (CONFIG.FIRE_FUEL_TARGET - band.fuel) * 3) * jobBonus('woodcutter') * workMul + (!band.fire && b.warmth < 50 ? 40 : 0) : 0]); // the fire is out and they are cold: this first
      const frail = b.damage.starve > CONFIG.FRAIL; // too weak for the long way out: they stay and eat until they are well again
      if (band.settled) { // a town fells trees for timber and breaks rocks for stone and ore
        const timber = lack(band, 0), ore = Math.min(1, mineWish(w, band)), free = !frail && (!p.job || p.job === 'builder' || p.job === 'gatherer' || p.job === 'fisher' || p.job === 'artisan' || p.job === 'worker'); // rocks to break, or the mine; whoever has no post of their own lends a hand
        opts.push(['chop', p.job === 'woodcutter' && !frail ? CONFIG.MINE_SCORE * (0.3 + timber) * workMul : free && timber > 0 ? (2 + 14 * timber) * workMul : 0]);
        if (ore > 0) opts.push(['mine', p.job === 'miner' && !frail ? CONFIG.MINE_SCORE * (0.5 + ore) * workMul : free ? (2 + 12 * ore) * workMul : 0]);
        const post = p.job === 'artisan' ? homeOf(w, p) : buildingsOf(w, band).find((q) => q.built && staffOf(q.type, era)?.[0] === p.job);
        if (post) opts.push(['serve', CONFIG.SERVE_SCORE * workMul]);
      }
      opts.push(['build_shelter', !band.settled && band.shelter < 2 && (season === 3 || season === 0 || p.job === 'builder') ? 9 * jobBonus('builder') * workMul : 0]);
      const site = siteFor(w, band, p);
      if (site) opts.push(['build', (site.type === 'field' && site.built ? CONFIG.FARM_SCORE * (1 + foodNeed) : CONFIG.BUILD_SCORE) * jobBonus(site.type === 'field' ? 'farmer' : 'builder') * workMul]);
      // whoever lacks a tool or a weapon makes one, unless the town has a smith; smiths and toolmakers work for all
      const short = p.job === 'smith' || p.job === 'toolmaker' ? Object.values(band.need || {}).some((n) => n > 0) : false;
      opts.push(['toolmaking', lacks(p, band.era || 0) ? (band.smithy ? 2 : CONFIG.FORGE_SCORE) : p.job === 'toolmaker' && short ? 10 * workMul : 0]);
      if (p.job === 'smith' && band.smithy) opts.push(['forge', (short && band.noMetal !== Math.floor(w.tick / TICKS_PER_DAY)) || (raw(band) > 1 && lack(band, 2, false) > 0) ? CONFIG.FORGE_SCORE * workMul : 0]);
      if (p.job === 'guard') opts.push(['patrol', CONFIG.PATROL_SCORE * workMul]);
      if (p.ai.quest && (p.job !== 'explorer' || frail)) p.ai.quest = null;
      if (p.ai.quest || (p.job === 'explorer' && !frail && band.kingdom && !(p.ai.rested > w.tick) && b.rest > 45 && b.hunger > 45 && b.thirst > 45 && storeDays > 1)) opts.push(['scout', CONFIG.SCOUT_SCORE]);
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
  const t = start(w, p, best, rng, band, camp);
  return t && w.state.fronts?.length && !EVEN_THEN.has(best) && (best !== 'firewood' || band?.fire) && inDanger(w, p, t) ? { id: 'idle', x: p.x | 0, y: p.y | 0, hours: 1, phase: 'go' } : t; // nobody goes fishing between the lines
}

// For work far from the town: food for the way and a skin of water, taken along when they set out from home.
function pack(p, band, days) {
  if (dist(p.x, p.y, band.campX, band.campY) > (band.reach || CONFIG.CAMP_RADIUS) + 6) return;
  unload(p, band); // a load still on their back from last time
  const bag = Math.max(0, Math.min(tdee(p) * days - p.inventory.food, band.store * 0.05));
  p.inventory.food += bag; band.store -= bag; p.inventory.water = Math.ceil(days * 2);
}
// Build the task: where to go and for how long (hours of work once there).
function start(w, p, id, rng, band, camp) {
  const season = dateOf(w.tick).season, R = CONFIG.FORAGE_RADIUS;
  const campSpot = () => [Math.round(camp[0] + rng.range(-CONFIG.CAMP_RADIUS, CONFIG.CAMP_RADIUS)), Math.round(camp[1] + rng.range(-CONFIG.CAMP_RADIUS, CONFIG.CAMP_RADIUS))];
  // where people of a town spend their free time: by their own door, at some other door, on the plaza; the
  // bigger the town, the more of it they use, so the plaza does not fill up
  const townSpot = () => {
    if (!band?.settled) return campSpot();
    const r = rng.float(), h = homeOf(w, p), list = buildingsOf(w, band), b = r < 0.4 ? h : r < 0.65 + Math.min(0.3, band.members.length / 600) ? list[rng.int(0, Math.max(0, list.length - 1))] : null;
    if (b?.door !== undefined && dist(b.x, b.y, camp[0], camp[1]) < band.reach + 3) { const x = b.door % w.size, y = (b.door / w.size) | 0, dx = rng.int(-1, 1), dy = rng.int(0, 1), i = (y + dy) * w.size + x + dx; return w.tiles.building[i] <= 0 && walkable(w, i) ? [x + dx, y + dy] : [x, y]; }
    const a = rng.range(0, Math.PI * 2), d = rng.range(1.8, CONFIG.PLAZA_RADIUS);
    return [Math.round(camp[0] + Math.cos(a) * d), Math.round(camp[1] + Math.sin(a) * d)];
  };
  // a spot by the camp counts only if it is a straight walk from the fire (not across a river or a lake)
  const reach = (spot) => { const n = Math.ceil(dist(spot[0], spot[1], camp[0], camp[1]) * 2); for (let k = 0; k <= n; k++) { const f = n ? k / n : 0; if (!walkable(w, Math.round(camp[1] + (spot[1] - camp[1]) * f) * w.size + Math.round(camp[0] + (spot[0] - camp[0]) * f))) return false; } return true; };
  const inMap = (spot) => spot[0] > 0 && spot[1] > 0 && spot[0] < w.size - 1 && spot[1] < w.size - 1;
  const walkSpot = (spot) => {
    if (spot && inMap(spot) && walkable(w, spot[1] * w.size + spot[0]) && w.tiles.building[spot[1] * w.size + spot[0]] <= 0 && (band?.settled || reach(spot))) return spot;
    const a = p.id * 2.4, side = [Math.round(camp[0] + Math.cos(a) * 2), Math.round(camp[1] + Math.sin(a) * 2)]; // else a place of one's own by the fire, not on it
    return inMap(side) && walkable(w, side[1] * w.size + side[0]) ? side : [camp[0], camp[1]];
  };
  const T = (x, y, hours, extra = {}) => ({ id, x, y, hours, phase: 'go', ...extra });
  // drink and wash from the bank: the dry tile beside the water nearest the person, not the water itself
  const shore = (s) => { let best = s, bd = Infinity; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = s[0] + dx, y = s[1] + dy; if (x < 0 || y < 0 || x >= w.size || y >= w.size || !walkable(w, y * w.size + x)) continue; const d = dist(p.x, p.y, x, y); if (d < bd) { bd = d; best = [x, y]; } } return best; };
  switch (id) {
    case 'drink': { // water right here, else the nearest of a town's jugs at home, wells and fountain; a camp goes to the water it knows
      const here = findWaterNear(w, p.x, p.y, 4);
      let h = null, hd = here ? 4 : Infinity;
      if ((band?.stage || 0) >= 1) for (const b of buildingsOf(w, band)) if (b.built && (b.id === p.homeId || b.type === 'well' || b.type === 'fountain')) { const d = dist(b.x, b.y, p.x, p.y); if (d < hd) { hd = d; h = b; } }
      if (h) return h.id === p.homeId ? T(...homeSpot(h), 0.3, { inside: true }) : T(...workSpot(w, h, rng), 0.3);
      const s = here || (band?.water && dist(p.x, p.y, band.water[0], band.water[1]) < CONFIG.WATER_SEARCH_RADIUS * 2 ? band.water : findWaterNear(w, p.x, p.y, CONFIG.WATER_SEARCH_RADIUS));
      return s ? T(...shore(s), 0.3) : null;
    }
    case 'bathe': { const s = findWaterNear(w, p.x, p.y, CONFIG.WATER_SEARCH_RADIUS); return s ? T(...shore(s), 1) : null; }
    case 'eat': { // at home or at the store or market, whichever is closer, else by the fire
      if (p.inventory.food > 150) return T(p.x | 0, p.y | 0, 0.5);
      const h = homeOf(w, p), s = band ? storeSpot(w, band, p) : null;
      if (h && (!s || dist(h.x, h.y, p.x, p.y) < dist(s[0], s[1], p.x, p.y) + 3)) return T(...homeSpot(h), 0.5, { inside: true });
      return T(...(s && rng.chance(0.7) ? s : walkSpot(townSpot())), 0.5);
    }
    case 'build': {
      const site = siteFor(w, band, p);
      if (!site) return null;
      return T(...workSpot(w, site, rng), CONFIG.BUILD_HOURS, { site: site.id });
    }
    case 'forge': { // at the nearest smithy or factory of the town
      const s = buildingsOf(w, band).reduce((a, b) => (b.built && (b.type === 'blacksmith' || b.type === 'factory') && (!a || dist(b.x, b.y, p.x, p.y) < dist(a.x, a.y, p.x, p.y)) ? b : a), null);
      if (!s) return null;
      const [x, y, inside] = anvilSpot(w, s, p);
      return T(x, y, CONFIG.FORGE_HOURS, { inside });
    }
    case 'serve': { // at their post in one of the town's buildings; a craftsman works at home
      const era = band.era || 0, list = p.job === 'artisan' ? [] : buildingsOf(w, band).filter((b) => b.built && staffOf(b.type, era)?.[0] === p.job), b = list[p.id % list.length] || homeOf(w, p);
      if (!b) return null;
      return b.type === 'market' || b.type === 'dock' ? T(...workSpot(w, b, rng), CONFIG.SERVE_HOURS) : T(...homeSpot(b), CONFIG.SERVE_HOURS, { inside: true });
    }
    case 'patrol': { const list = band.roads?.i, i = list?.length ? list[rng.int(0, list.length - 1)] : -1; return i >= 0 && walkable(w, i) && w.tiles.building[i] <= 0 ? T(i % w.size, (i / w.size) | 0, 0.5) : T(...walkSpot(townSpot()), 0.5); }
    case 'sleep': case 'warm': { if (id === 'sleep' && p.ai.quest && dist(p.x, p.y, camp[0], camp[1]) > 18) return T(p.x | 0, p.y | 0, 7); const h = hearthOf(w, band, p); return h ? T(...homeSpot(h), id === 'sleep' ? 8 : 1.5, { inside: true }) : T(...walkSpot(campSpot()), id === 'sleep' ? 8 : 1.5); }
    case 'idle': case 'build_shelter': case 'toolmaking': case 'make_art': return T(...walkSpot(townSpot()), id === 'idle' ? 1 : 2.5);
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
      const drive = (band?.era || 0) >= 7; // by truck
      if (best) return T(best[0], best[1], CONFIG.CHOP_HOURS, { drive });
      for (let k = 0; k < 40; k++) {
        const x = Math.round(camp[0] + rng.range(-R * 1.4, R * 1.4)), y = Math.round(camp[1] + rng.range(-R * 1.4, R * 1.4));
        if (x < 0 || y < 0 || x >= w.size || y >= w.size) continue;
        const i = y * w.size + x, d = dist(x, y, camp[0], camp[1]);
        if (w.tiles.treeAge[i] >= CONFIG.CHOP_MIN_AGE && walkable(w, i) && d < bestD) { bestD = d; best = [x, y]; }
      }
      if (best) pack(p, band, 0.5);
      return best ? T(best[0], best[1], CONFIG.CHOP_HOURS, { drive }) : null;
    }
    case 'mine': {
      const m = mineSpot(w, band, p);
      if (!m) return null;
      pack(p, band, Math.max(0.5, dist(m.x, m.y, camp[0], camp[1]) / 30)); // food and water for the way there and back
      return T(m.x, m.y, CONFIG.MINE_HOURS, m.shaft ? { shaft: m.shaft, inside: true } : { rock: m.rock, drive: (band.era || 0) >= 7 });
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
      const band2 = band, school = id === 'learn' && buildingsOf(w, band).find((b) => b.built && b.type === 'school');
      if (school) return T(...homeSpot(school), 3, { inside: true, school: true });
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
    case 'play': { const at = townSpot(); return T(...walkSpot([at[0] + rng.int(-3, 3), at[1] + rng.int(-3, 3)]), 1); }
    case 'scout': { // off to a place nobody has been to, with food for the way; an expedition broken off for water or sleep goes on after it
      if (p.ai.quest && w.tick - p.ai.quest.since > CONFIG.SCOUT_DAYS * TICKS_PER_DAY) p.ai.quest = null;
      const q = (p.ai.quest ||= expedition(w, p, band, rng));
      if (!q) { p.ai.rested = w.tick + TICKS_PER_DAY; return null; }
      pack(p, band, 2);
      return T(q.x, q.y, 0.6);
    }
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
    if (t.id === 'scout') track(w, p);
    if (goTo(w, p, t.x, t.y, t.inside)) { t.phase = 'work'; t.until = w.tick + Math.round(t.hours * HOUR); onArrive(w, p, t, null, rng, band); }
    else if (w.tick - (t.started ||= w.tick) > CONFIG.TASK_TIMEOUT_HOURS * HOUR * (t.id === 'scout' ? 2 : 1)) p.ai.task = null;
    return;
  }
  if (t.phase === 'back') { // carry the harvest home
    if (band && !t.to) t.to = storeSpot(w, band, p) || [band.campX, band.campY + 2]; // to the granary or the market, else to the fire
    if (!band || goTo(w, p, t.to[0], t.to[1])) {
      if (band) { band.store += p.inventory.food * 0.9; p.inventory.food = 0; unload(p, band); }
      p.ai.task = null;
    }
    return;
  }
  p.ai.act = ACT[t.id] || 1.4;
  // long work out of camp: eat from the bag, drink if water is at hand, else head home
  if (t.id === 'sleep' && (b.thirst < 12 || b.hunger < 8)) { b.asleep = false; p.ai.task = null; return; } // woken by thirst or hunger
  if (t.id !== 'sleep' && (b.hunger < 20 || b.thirst < 20)) {
    if (b.hunger < 20 && p.inventory.food > 100) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * CONFIG.MEAL_SHARE));
    if (b.thirst < 20) { const s = findWaterNear(w, p.x, p.y, 3); if (s) drink(p); else if (['forage', 'fish', 'firewood', 'mine'].includes(t.id)) { finish(w, p, t, rng, band); return; } else { p.ai.task = null; return; } }
  }
  if (t.id === 'sleep') {
    b.asleep = true;
    if ((b.rest >= 98 && !sleepy(w, p)) || w.tick >= t.until + 6 * HOUR) { b.asleep = false; addMoodlet(w, p, homeOf(w, p) || band?.fire && dist(p.x, p.y, band.campX, band.campY) < CONFIG.FIRE_RADIUS ? 'slept_by_fire' : 'slept_rough'); p.ai.task = null; }
    return;
  }
  if (t.target && t.id === 'socialize' && (w.tick + p.id) % HOUR < CONFIG.THINK_EVERY) { const o = alive(w, t.target); if (o && dist(o.x, o.y, p.x, p.y) < 2.5) interact(w, p, o, rng); }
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
  const reach = armsOf(p).shot ? Math.min(reachOf(p), CONFIG.HUNT_SHOT_RANGE) : CONFIG.HUNT_THROW_RANGE; // a bow or a gun kills from further off
  if (d > reach) {
    if (Math.abs((a.x | 0) - t.x) + Math.abs((a.y | 0) - t.y) > 3 || !p.ai.path) { t.x = a.x | 0; t.y = a.y | 0; p.ai.path = null; }
    goTo(w, p, t.x, t.y);
    if (!p.ai.task) return;
    startle(w, a, p.x, p.y, Math.min(0.8, hs / 20));
    return;
  }
  // in range: throw
  let dog = false;
  nearAnimals(w, p.x, p.y, 5, (o) => { if (o.owner === p.id) dog = true; });
  const chance = CONFIG.HUNT_BASE_CHANCE * (1 + hs / 10) * (p.gear.weapon ? 1 + CONFIG.HUNT_ARMS * Math.min(2, blowOf(p) * hitOf(p)) : 1) * (dog ? 1.3 : 1) * (p.age > 60 ? 0.7 : 1);
  gainXp(p, 'hunting', 0.5);
  if (armsOf(p).shot) { p.shot = [w.tick, a.x, a.y, armsOf(p).shot]; gainXp(p, 'archery', 0.3); }
  useItem(p, 'weapon');
  if (!rng.chance(Math.min(0.9, chance))) {
    startle(w, a, p.x, p.y, 0);
    const sp = SPECIES[a.sp];
    if ((sp.id === 'boar' || sp.id === 'bear' || sp.id === 'aurochs' || sp.id === 'elk') && rng.chance(CONFIG.HUNT_INJURY_CHANCE)) injure(w, p, 'leg', sp.id === 'bear' ? 'bite' : 'bruise', rng.range(15, 45), rng);
    return;
  }
  const meat = hunted(w, a, null);
  credit(w, p, a);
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
  if (t.id === 'drink' || t.id === 'forge') drink(p); // a smithy has its water trough
}

function finish(w, p, t, rng, band) {
  const season = dateOf(w.tick).season, m = p.mind, i = tileOf(w, p);
  const wear = () => useItem(p, 'tool');
  const ageMul = p.age < 13 ? 0.4 : p.age < 16 ? 0.75 : p.age > 65 ? 0.6 : 1;
  const weak = p.body.ill.some((d) => d.phase === 'ill') ? 0.6 : 1, better = 1 + (band?.era || 0) * CONFIG.ERA_GATHER_MUL; // saws, drills and trucks of the later ages
  m.needs.purpose = Math.min(100, m.needs.purpose + (['forage', 'fish', 'firewood', 'chop', 'mine', 'build_shelter', 'toolmaking', 'forge', 'serve', 'patrol', 'make_art', 'care_sick', 'teach', 'scout'].includes(t.id) ? 25 : 0));
  meetPersonal(p, t.id);
  switch (t.id) {
    case 'eat': {
      const want = tdee(p); // eat until full (eat() stops at a full stomach)
      if (p.inventory.food > 150) p.inventory.food -= eat(p, Math.min(want, p.inventory.food));
      else if (band && dist(p.x, p.y, band.campX, band.campY) < Math.max(CONFIG.CAMP_RADIUS * 2, (band.reach || 0) + 4)) { const e = eat(p, Math.min(want, band.store)); band.store -= e; if (e > 0 && band.store > Math.max(1, band.members.length + (band.guests || 0)) * 4000) { addMoodlet(w, p, 'good_meal'); band.store -= CONFIG.PACKED_KCAL; p.inventory.food += CONFIG.PACKED_KCAL; } } // full, and something for the road
      if (p.body.thirst < 70 && band?.water && dist(p.x, p.y, band.water[0], band.water[1]) < Math.max(CONFIG.CAMP_RADIUS + 2, band.settled ? band.reach || 0 : 0)) drink(p); // water skins at camp, jugs at home
      break;
    }
    case 'forage': {
      const food = tileFood(w, i, season) * t.hours * (0.6 + skill(p, 'foraging') / 25) * toolBoost(p, 1.25, 'sickle') * ageMul * weak * CONFIG.FORAGE_RETURN_MUL;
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
      const food = catchFish(w, p.x, p.y, CONFIG.FISH_KCAL_PER_HOUR * t.hours * (0.6 + skill(p, 'fishing') / 25) * toolBoost(p, 1.1, 'rod') * ageMul * weak * (season === 0 ? 0.6 : 1));
      p.inventory.food += food;
      gainXp(p, 'fishing', t.hours); wear();
      t.phase = 'back';
      return;
    }
    case 'firewood': if (band) { band.fuel += (t.scrub ? 0.5 : 1.5) * toolBoost(p, 1.5, 'axe') * ageMul; band.fire = true; } gainXp(p, 'woodcutting', 1); wear(); if (!t.scrub && w.tiles.vegDensity[i] > 5) { w.tiles.vegDensity[i] -= 3; touch(w, i); } t.phase = 'back'; return;
    case 'chop': { // axe blows add up; a tree falls after CHOP_WORK hours and gives timber and firewood
      if (!band || !w.tiles.treeAge[i]) break;
      const chops = (w.state.chops ||= {});
      chops[i] = (chops[i] || 0) + t.hours * toolBoost(p, 1.5, 'axe') * (0.6 + skill(p, 'woodcutting') / 25) * ageMul * weak * better;
      gainXp(p, 'woodcutting', t.hours); wear();
      if (chops[i] >= CONFIG.CHOP_WORK) {
        delete chops[i]; p.inventory.timber = (p.inventory.timber || 0) + fellTree(w, i); band.fuel += 1;
        t.phase = 'back'; // the timber is carried home
        return;
      }
      break;
    }
    case 'mine': { // a shift's worth breaks off the rock and is carried home
      if (!band || !strike(w, p, band, t, CONFIG.MINE_UNITS_PER_HOUR * t.hours * toolBoost(p, 1.5, 'pick') * (0.8 + skill(p, 'mining') / 15) * ageMul * weak * better, rng)) break;
      gainXp(p, 'mining', t.hours); wear();
      t.phase = 'back';
      return;
    }
    case 'build': {
      const site = band?.settled ? building(w, t.site) : null;
      if (site) { const kind = workSite(w, band, site, p, t.hours * toolBoost(p, 1.1, site.built ? 'hoe' : 'hammer') * ageMul * weak * (site.built ? 1 : wages(band, t.hours)), skill(p, site.built ? 'farming' : 'construction')); if (kind) gainXp(p, kind === 'farming' ? 'farming' : 'construction', t.hours); wear(); }
      break;
    }
    case 'build_shelter': if (band) { band.shelterWork += t.hours * (1 + skill(p, 'construction') / 10); if (band.shelter < 2 && band.shelterWork >= (band.shelter + 1) * CONFIG.SHELTER_WORK) { band.shelter++; band.shelterWork = 0; } } gainXp(p, 'construction', t.hours); break;
    case 'toolmaking': if (lacks(p, band?.era || 0)) craftOwn(w, p, band, rng); else if (band) forge(w, p, band, rng); break;
    case 'forge': if (band) { forge(w, p, band, rng); smelt(band, CONFIG.SMELT_UNITS * (0.8 + skill(p, 'smithing') / 15)); } break;
    case 'serve': { // what a shift is good for: trade, metal out of ore, knowledge, comfort
      if (!band) break;
      gainXp(p, jobSkill(p.job), t.hours);
      if (p.job === 'merchant') market(band); else if (p.job === 'artisan') craft(band, CONFIG.CRAFT_UNITS);
      else if (p.job === 'worker') { if (raw(band) > 1 && lack(band, 2, false) > 0) { smelt(band, CONFIG.SMELT_FACTORY); craft(band, CONFIG.CRAFT_UNITS / 2); } else craft(band, CONFIG.CRAFT_UNITS); }
      else if (p.job === 'teacher' || p.job === 'clerk') band.study = (band.study || 0) + CONFIG.STUDY_SHIFT;
      else if (p.job === 'priest') near(w, p.x, p.y, 10, (o) => { if (o.mind) { o.mind.needs.comfort = Math.min(100, o.mind.needs.comfort + 8); o.mind.needs.social = Math.min(100, o.mind.needs.social + 5); } });
      break;
    }
    case 'patrol': gainXp(p, 'melee', 0.5); gainXp(p, 'archery', 0.3); break;
    case 'make_art': carve(w, p, band, rng); if (band) { band.art++; band.wares = (band.wares || 0) + 1; } addMoodlet(w, p, 'made_art'); gainXp(p, 'art', t.hours); if (m.inspired) p.renown += 2; break;
    case 'care_sick': {
      const o = alive(w, t.target);
      if (o) { if (band && o.body.hunger < 60) band.store -= eat(o, Math.min(band.store, tdee(o) * 0.5)); if (o.body.thirst < 60) drink(o); for (const d of o.body.ill) d.cared = true; for (const x of o.body.injuries) x.bandaged = rng.chance(0.4 + skill(p, 'medicine') / 25); o.ai.caredBy = null; relOf(o, p.id).deeds = Math.min(100, relOf(o, p.id).deeds + 5); }
      gainXp(p, 'medicine', 1.5);
      break;
    }
    case 'teach': { const o = alive(w, t.target); if (o && dist(o.x, o.y, p.x, p.y) < 3) interact(w, p, o, rng, 'teach'); break; }
    case 'learn': { if (t.school) { gainXp(p, 'writing', 1.5); m.needs.learning = Math.min(100, m.needs.learning + 40); break; } const o = alive(w, t.target); if (o) { gainXp(p, jobSkill(o.job), 0.8); m.needs.learning = Math.min(100, m.needs.learning + 25); } break; }
    case 'play': m.needs.fun = Math.min(100, m.needs.fun + 35); near(w, p.x, p.y, 3, (o) => { if (o !== p && o.age >= 3 && o.age < 13) { o.mind.needs.fun = Math.min(100, o.mind.needs.fun + 10); relOf(p, o.id).familiarity = Math.min(100, relOf(p, o.id).familiarity + 1); } }); break;
    case 'scout': if (band && plantFlag(w, p, band)) { addMoodlet(w, p, 'planted_flag'); m.personal.nature.met = 100; } p.ai.quest = null; t.phase = 'back'; return;
    case 'explore': m.needs.fun = Math.min(100, m.needs.fun + 15); m.personal.nature.met = Math.min(100, m.personal.nature.met + 30); m.personal.alone.met = Math.min(100, m.personal.alone.met + 30); break;
    case 'bathe': p.body.hygiene = 100; break;
    case 'idle': case 'warm': m.needs.comfort = Math.min(100, m.needs.comfort + 10); if (band && band.art) m.needs.beauty = Math.min(100, m.needs.beauty + 10); break;
    default: break;
  }
  p.ai.task = null;
}

// The AI step of one person (every THINK_EVERY ticks).
function think(w, p, rng) {
  const ai = p.ai, b = p.body, own = bandOf(w, p), band = p.host ? placeOf(w, p) : own;
  if (p.age < CONFIG.TODDLER_UNTIL) { // toddlers follow, babies ride
    // toddlers follow their carer close to home (or round the camp) and stay there when the carer goes far
    if (p.age >= 1 && !ai.carriedBy) {
      const c = alive(w, p.adoptedBy) || alive(w, p.motherId), house = homeOf(w, p);
      const home = house ? homeSpot(house) : band ? [band.campX, band.campY] : null;
      const beside = c && (!home || dist(c.x, c.y, home[0], home[1]) < (house ? 6 : CONFIG.CAMP_RADIUS * 3));
      const goal = beside ? [c.x | 0, c.y | 0] : house ? home : home ? [home[0] + rng.int(-2, 2), home[1] + rng.int(-2, 2)] : null;
      if (goal && dist(goal[0] + 0.5, goal[1] + 0.5, p.x, p.y) > (c?.body.asleep || !beside && house ? 0.9 : 2) && !ai.path?.length) ai.path = findPath(w, p.x, p.y, goal[0], goal[1], 800);
    }
    return;
  }
  if (healthOf(p) < CONFIG.DOWNED_HEALTH) {
    ai.path = null; ai.task = null; ai.act = 1; b.asleep = false;
    const among = band && dist(p.x, p.y, band.campX, band.campY) < Math.max(CONFIG.CAMP_RADIUS * 3, band.reach || 0); // neighbours bring them bread and water
    if (among && b.hunger < 50) band.store -= eat(p, Math.min(band.store, tdee(p) * 0.5));
    else if (b.hunger < 50 && p.inventory.food > 0) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * 0.5));
    if (b.thirst < 40 && ((among && band.water) || findWaterNear(w, p.x, p.y, 2))) drink(p);
    return;
  }
  const threat = threatNear(w, p);
  if (threat && ai.task?.id !== 'flee' && !p.soldier?.f && !p.trek) runFrom(w, p, threat[0], threat[1], 10, 'saw_fire'); // soldiers hold their line, and those who flee the war walk on
  if (b.thirst < 30 && p.inventory.water && !b.asleep) { drink(p); p.inventory.water--; } // from the skin they took along
  if (b.hunger < 30 && p.inventory.food > 150 && !b.asleep) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * CONFIG.MEAL_SHARE)); // ...and a bite from the bag, without putting the work down
  if (band && !ai.task && (p.inventory.ore || p.inventory.timber) && dist(p.x, p.y, band.campX, band.campY) <= (band.reach || CONFIG.CAMP_RADIUS) + 2) unload(p, band); // whoever comes home with a load puts it down
  const freezing = b.warmth < 30 && b.feel < CONFIG.COMFORT_LOW_C, desperate = b.hunger < 25 || b.thirst < 25 || freezing;
  if (p.mind.breaking && !ai.task && !desperate) {
    const r = rng.range(4, p.mind.breaking.kind === 'extreme' ? 15 : 8), a = rng.range(0, 6.28);
    const x = Math.round(p.x + Math.cos(a) * r), y = Math.round(p.y + Math.sin(a) * r);
    if (p.mind.breaking.kind === 'major') near(w, p.x, p.y, 3, (o) => { if (o !== p && rng.chance(0.3)) interact(w, p, o, rng, 'insult'); });
    ai.task = x > 0 && y > 0 && x < w.size && y < w.size && walkable(w, y * w.size + x) ? { id: 'sulk', x, y, hours: 2, phase: 'go' } : null;
  }
  const drop = () => { // put the work down; what they have dug so far comes along
    const t = ai.task; if (t.id === 'mine' && t.phase === 'work') { t.hours = Math.max(0, t.hours - (t.until - w.tick) / HOUR); finish(w, p, t, rng, band); }
    ai.task = null; ai.path = null; b.asleep = false;
  };
  if (ai.task && ai.task.id !== 'warm' && (desperate && LEISURE.has(ai.task.id) || freezing && !['eat', 'drink', 'flee', 'sleep', band?.fire ? '' : 'firewood'].includes(ai.task.id))) drop(); // off to the hearth, whatever the work
  // starving or parched with food or water to be had: wake up, put the work down and see to it
  else if (ai.task && !['eat', 'drink', 'flee'].includes(ai.task.id) && (b.thirst < 25 || b.hunger < 25 && (p.inventory.food > 150 || (band?.store ?? 0) > 150))) drop();
  if (soldierThink(w, p, rng, own) || (!p.soldier && civilianThink(w, p, rng, own))) return; // the war decides what they do: a place in the line, or the road to somewhere safe
  if (!ai.task && ai.pause > w.tick) return;
  if (!ai.task) { b.asleep = false; ai.task = choose(w, p, rng, band); if (!ai.task) { ai.act = ACT.idle; return; } }
  work(w, p, rng, band);
}

// ---------- wandering strangers (section 9) ----------
// A camp is joined by one wanderer now and then; a young town draws couples who come to live there.
function stranger(w, band, rng, bus) {
  const a = rng.range(0, Math.PI * 2);
  const x = Math.round(band.campX + Math.cos(a) * 25), y = Math.round(band.campY + Math.sin(a) * 25);
  if (x < 1 || y < 1 || x >= w.size - 1 || y >= w.size - 1 || !walkable(w, y * w.size + x)) return;
  const age = rng.range(18, 28), come = band.settled ? spawnCouple(w, rng, x, y, { band, ageM: age + rng.range(0, 5), ageF: age }) : [createPerson(w, rng, { birth: w.tick - ticksAtAge(rng.range(16, 30)), cultureId: band.cultureId, x, y })];
  for (const p of come) {
    if (!band.settled) { joinBand(w, p, band); outfit(w, rng, p); }
    addLog(w, p, 'stranger_joined', { band: band.name });
  }
  if (bus && come.length) bus.emit('strangerJoined', { id: come[0].id, band: band.id, x, y });
}

// ---------- systems ----------
export function peopleSystems() {
  let bus = null, world = null;
  const move = { name: 'peopleMove', every: 1, init(w, b) { ensurePeople(w); bus = b; world = w; w.bus = b; }, tick: (w) => moveTick(w), serialize: () => null, deserialize() {} };
  // Everyone has their own moment for each step (by id), so the work is spread evenly over the ticks and
  // births, deaths and weddings come one by one instead of all at midnight.
  const due = [];
  const turn = (w, every, k = 1) => { due.length = 0; const slot = w.tick % every; for (const p of w.people) if (p.id * k % every === slot) due.push(p); return due; };
  const thinkS = {
    name: 'peopleThink', every: 1, init() {}, serialize: () => null, deserialize() {},
    tick(w) { for (const p of turn(w, CONFIG.THINK_EVERY)) if (p.alive) think(w, p, w.rng); },
  };
  const hour = {
    name: 'peopleHour', every: 1, init() {}, serialize: () => null, deserialize() {},
    tick(w) {
      if (w.tick % TICKS_PER_HOUR === 0) rebuildGrid(w);
      for (const p of turn(w, TICKS_PER_HOUR)) {
        if (!p.alive) continue;
        bodyHour(w, p, w.rng, bus);
        if (!p.alive) continue;
        p.health = healthOf(p); p.v = speedOf(p);
        careHour(w, p);
        mindHour(w, p, w.rng, bus);
      }
    },
  };
  const day = {
    name: 'people', every: 1, init() {},
    tick(w) {
      for (const p of turn(w, TICKS_PER_DAY, 7)) {
        if (!p.alive) continue;
        bodyDay(w, p, w.rng, bus);
        if (!p.alive) continue;
        growthDay(w, p, w.rng);
        socialDay(w, p, w.rng, bus);
      }
      if (w.tick % TICKS_PER_DAY) return;
      veinsDay(w);
      for (const band of w.state.bands.slice()) {
        bandDay(w, band, w.rng, bus);
        const members = band.members.map((id) => alive(w, id)).filter(Boolean);
        band.nearWater = !!findFishSpotNear(w, band);
        let game = 0;
        if (w.agrid) nearAnimals(w, band.campX, band.campY, CONFIG.FORAGE_RADIUS, (a) => { const sp = SPECIES[a.sp]; if (!a.owner && sp.diet !== 'carn' && !sp.tame && !sp.pest) game++; });
        band.game = game;
        assignJobs(w, band, members);
        itemsDay(w, band, members);
        for (let k = +band.wantsStranger; k > 0; k--) stranger(w, band, w.rng, bus); band.wantsStranger = 0;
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
