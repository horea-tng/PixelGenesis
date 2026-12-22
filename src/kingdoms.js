// Kingdoms, territory, armies and war (phases 7 and 8, WorldBox style).
// A band that settles founds a kingdom, or joins the kingdom of a settled town of its own culture
// nearby (its mother town). Each town claims the land around it, more as it grows; the claims of a
// kingdom's towns are its territory, drawn in its colour. Kingdoms whose borders touch can go to
// war: towns draft their able men, half march on the nearest enemy town, half guard home. A town
// left without defenders while enemy soldiers hold its plaza is taken by the attacker. Wars end
// in a truce after a while, or when one side has no towns left.
import { CONFIG } from './config.js';
import { alive, ageOf, kill, near, addLog } from './entities.js';
import { injure, healthOf, eat, tdee } from './body.js';
import { findPath } from './path.js';
import { stageOf, eraOf, buildingsOf } from './town.js';
import { skill, gainXp } from './skills.js';
import { handOut, armsOf, reachOf, blowOf, hitOf, guardOf, useItem } from './items.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from './world.js';

const KCOLORS = ['#d33ad6', '#e8392e', '#2f6ff0', '#f0c020', '#1fc0b4', '#f07a1a', '#8a3af0', '#3ac02a', '#f0508a', '#4a4ae0', '#20d0f0', '#c0f020']; // bright, unlike any ground
const S = (w) => { w.state.kingdoms ||= []; w.state.wars ||= []; w.state.nextKingdomId ||= 1; return w.state; };
export const kingdomOf = (w, band) => (band?.kingdom ? S(w).kingdoms.find((k) => k.id === band.kingdom) : null);
export const kingdomById = (w, id) => S(w).kingdoms.find((k) => k.id === id) || null;
const towns = (w, k) => w.state.bands.filter((b) => b.settled && b.kingdom === k.id && b.members.length);
const atWar = (w, a, b) => S(w).wars.some((x) => !x.end && ((x.a === a && x.b === b) || (x.a === b && x.b === a)));
export const enemiesOf = (w, k) => S(w).wars.filter((x) => !x.end && (x.a === k || x.b === k)).map((x) => (x.a === k ? x.b : x.a));
const able = (w, p) => p.alive && p.sex === 'M' && ageOf(w, p) >= CONFIG.ARMY_MIN_AGE && ageOf(w, p) <= CONFIG.ARMY_MAX_AGE && healthOf(p) > 50;

// ---------- founding ----------
function found(w, band, bus) {
  const st = S(w);
  // a colony of a nearby settled town of the same culture belongs to that town's kingdom
  let mother = null, best = CONFIG.KINGDOM_JOIN_RADIUS;
  for (const b of w.state.bands) {
    if (b === band || !b.settled || !b.kingdom || b.cultureId !== band.cultureId) continue;
    const d = Math.hypot(b.campX - band.campX, b.campY - band.campY);
    if (d < best) { best = d; mother = b; }
  }
  if (mother) {
    band.kingdom = mother.kingdom;
    // colonists bring their mother town's know-how: the era and most of its knowledge
    band.era = Math.max(band.era || 0, eraOf(mother));
    band.know = Math.max(band.know || 0, (mother.know || 0) * CONFIG.COLONY_KNOW_SHARE);
  } else {
    const k = { id: st.nextKingdomId++, name: band.name, color: KCOLORS[(st.nextKingdomId * 5) % KCOLORS.length], capital: band.id, founded: w.tick, culture: band.cultureId, alive: true };
    st.kingdoms.push(k); band.kingdom = k.id;
    if (bus) bus.emit('kingdomFounded', { kingdom: k.id, x: band.campX, y: band.campY });
  }
  band.color = kingdomById(w, band.kingdom).color; // roofs and flags in the kingdom's colour
}

// ---------- territory (runtime only: rebuilt from the towns, never saved) ----------
export const townClaim = (w, band) => CONFIG.TERR_BASE + stageOf(w, band) * CONFIG.TERR_PER_STAGE + Math.sqrt(band.members.length) * CONFIG.TERR_PER_SQRT_POP;
export function territory(w) {
  const n = w.size * w.size;
  if (!w.terr || w.terr.owner.length !== n) w.terr = { owner: new Uint16Array(n), best: new Float32Array(n), version: 0, borders: new Map() };
  const { owner, best } = w.terr;
  owner.fill(0); best.fill(1e9);
  for (const band of w.state.bands) {
    if (!band.settled || !band.kingdom || !band.members.length) continue;
    const r = townClaim(w, band), cx = band.campX, cy = band.campY;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(w.size - 1, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w.size - 1, Math.ceil(cx + r)); x++) {
        const i = y * w.size + x;
        if (w.tiles.height[i] < CONFIG.SEA_LEVEL || w.tiles.waterType[i]) continue; // land only, as in WorldBox
        const d = Math.hypot(x - cx, y - cy) / r; // nearest town by share of its reach: a big town pushes the border out
        if (d <= 1 && d < best[i]) { best[i] = d; owner[i] = band.kingdom; }
      }
    }
  }
  // where two kingdoms' lands touch
  const borders = new Map();
  for (let y = 0; y < w.size - 1; y++) for (let x = 0; x < w.size - 1; x++) {
    const i = y * w.size + x, a = owner[i];
    for (const j of [i + 1, i + w.size]) { const b = owner[j]; if (a && b && a !== b) { const key = a < b ? `${a}:${b}` : `${b}:${a}`; borders.set(key, (borders.get(key) || 0) + 1); } }
  }
  w.terr.borders = borders; w.terr.version++;
}

// ---------- war and peace ----------
function diplomacyDay(w, rng, bus) {
  const st = S(w);
  for (const k of st.kingdoms) if (k.alive && !towns(w, k).length) { k.alive = false; if (bus) bus.emit('kingdomFell', { kingdom: k.id }); }
  for (const war of st.wars) {
    if (war.end) continue;
    const A = kingdomById(w, war.a), B = kingdomById(w, war.b);
    const over = !A.alive || !B.alive || (w.tick - war.start > CONFIG.WAR_MIN_DAYS * TICKS_PER_DAY && rng.chance(CONFIG.PEACE_CHANCE_PER_DAY));
    if (over) { war.end = w.tick; if (bus) bus.emit('peace', { a: war.a, b: war.b }); }
  }
  for (const [key, len] of w.terr.borders) {
    const [a, b] = key.split(':').map(Number);
    if (atWar(w, a, b)) continue;
    const last = st.wars.filter((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a)).reduce((m, x) => Math.max(m, x.end || 0), -1e12);
    if (w.tick - last < CONFIG.TRUCE_DAYS * TICKS_PER_DAY) continue;
    const A = kingdomById(w, a), B = kingdomById(w, b);
    const pop = (k) => towns(w, k).reduce((s, t) => s + t.members.length, 0);
    if (pop(A) < CONFIG.WAR_MIN_PEOPLE || pop(B) < CONFIG.WAR_MIN_PEOPLE) continue;
    // the longer the shared border, the likelier a quarrel; kin of one culture fight less
    const kin = A.culture === B.culture ? CONFIG.WAR_KIN_MUL : 1;
    if (!rng.chance(CONFIG.WAR_CHANCE_PER_DAY * Math.min(1, len / CONFIG.WAR_BORDER_FULL) * kin)) continue;
    const [att, def] = pop(A) >= pop(B) ? [A, B] : [B, A];
    st.wars.push({ a: att.id, b: def.id, start: w.tick, end: 0 });
    const cap = w.state.bands.find((t) => t.id === def.capital) || towns(w, def)[0];
    if (bus) bus.emit('warDeclared', { a: att.id, b: def.id, x: cap?.campX, y: cap?.campY });
  }
}

// ---------- armies ----------
function armyDay(w, rng) {
  for (const band of w.state.bands) {
    const members = band.members.map((id) => alive(w, id)).filter(Boolean);
    const foes = band.settled && band.kingdom ? enemiesOf(w, band.kingdom) : [];
    if (!foes.length) { for (const p of members) if (p.soldier) p.soldier = null; continue; }
    const enemyTowns = w.state.bands.filter((t) => t.settled && foes.includes(t.kingdom) && t.members.length);
    const target = enemyTowns.reduce((m, t) => (!m || Math.hypot(t.campX - band.campX, t.campY - band.campY) < Math.hypot(m.campX - band.campX, m.campY - band.campY) ? t : m), null);
    const men = members.filter((p) => able(w, p)).sort((a, b) => ageOf(w, a) - ageOf(w, b));
    const n = Math.min(men.length, Math.ceil(members.length * CONFIG.ARMY_SHARE));
    men.forEach((p, k) => {
      if (k >= n) { p.soldier = null; return; }
      // the side that declared the war sends most of its men; the other mostly guards its towns
      const attacker = S(w).wars.some((x) => !x.end && x.a === band.kingdom);
      const march = target && (attacker ? k % 3 !== 2 : k % 3 === 0) && Math.hypot(target.campX - band.campX, target.campY - band.campY) < CONFIG.ARMY_REACH;
      const was = p.soldier;
      p.soldier = { k: band.kingdom, target: march ? target.id : null };
      if (!was) { addLog(w, p, 'drafted', {}); p.ai.task = null; p.ai.path = null; }
      // a marching soldier takes rations from the town store for the road
      if (march) { const want = Math.max(0, tdee(p) * CONFIG.ARMY_RATION_DAYS - p.inventory.food), take = Math.min(want, Math.max(0, band.store * 0.5)); p.inventory.food += take; band.store -= take; }
    });
    for (const p of members) if (p.soldier && !men.slice(0, n).includes(p)) p.soldier = null;
    handOut(w, band, members); // the armoury opens for them
  }
}

// Called from think() each AI step: a soldier marches or guards instead of his daily work.
// Returns false to let the normal life go on (no war duty right now, or he must eat first).
export function soldierThink(w, p, rng, band) {
  const s = p.soldier;
  if (!s || !band || band.kingdom !== s.k || healthOf(p) < CONFIG.DOWNED_HEALTH) return false;
  if (p.body.hunger < 40 && p.inventory.food > 100) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * 0.5)); // rations on the road
  if (p.body.hunger < 20 || p.body.thirst < 20) return false; // out of food or water: off to find some
  const ai = p.ai, foes = enemiesOf(w, s.k);
  if (!foes.length) { p.soldier = null; return false; }
  // the nearest enemy soldier or armed man in reach: close in on him
  let foe = null, fd = CONFIG.ARMY_SIGHT;
  near(w, p.x, p.y, CONFIG.ARMY_SIGHT, (o) => {
    if (!o.alive || o === p || !isFoe(w, p, o)) return;
    const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < fd) { fd = d; foe = o; }
  });
  let goal = null;
  if (foe) goal = [foe.x | 0, foe.y | 0];
  else if (s.target) { const t = w.state.bands.find((b) => b.id === s.target); if (t && foes.includes(t.kingdom)) goal = [t.campX + rng.int(-2, 2), t.campY + rng.int(-2, 2)]; else s.target = null; }
  if (!goal) return false; // a guard goes about his life until enemies come near
  ai.task = null; p.body.asleep = false; ai.act = 3;
  // a new way only when he has none or the foe has moved off it; after a search that failed he waits a while
  if (foe && fd <= Math.max(1.2, reachOf(p) * 0.8)) { ai.path = null; return true; } // close enough to strike or to shoot
  const left = Math.hypot(goal[0] - p.x, goal[1] - p.y), to = ai.path?.length ? ai.path[ai.path.length - 1] : -1;
  if (left > 1.2 && ai.pause <= w.tick && (to < 0 || (foe && Math.hypot(to % w.size - goal[0], ((to / w.size) | 0) - goal[1]) > Math.max(1.5, left * 0.3)))) {
    ai.path = findPath(w, p.x, p.y, goal[0], goal[1], CONFIG.PATH_NODE_CAP * (left > 35 ? 2 : 1)); ai.pathGoal = -1; // not the way to the well they were on
    if (!ai.path) ai.pause = w.tick + CONFIG.NO_WAY_PAUSE;
  }
  return true;
}
// enemies are the soldiers of a kingdom at war with his, and the able men of their towns
function isFoe(w, p, o) {
  const ob = w.state.bands.find((b) => b.id === o.bandId);
  if (!ob?.kingdom || !atWar(w, p.soldier.k, ob.kingdom)) return false;
  return !!o.soldier || able(w, o);
}

// Every game hour: blows are traded, the wounded fall, and empty towns are taken.
function battleHour(w, rng, bus) {
  for (const p of w.people) {
    if (!p.alive || !p.soldier || healthOf(p) < CONFIG.DOWNED_HEALTH) continue;
    const arms = armsOf(p), far = !!arms.shot;
    let foe = null, fd = Infinity;
    near(w, p.x, p.y, reachOf(p), (o) => { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < fd && o.alive && o !== p && isFoe(w, p, o) && healthOf(o) >= CONFIG.DOWNED_HEALTH * 0.5) { foe = o; fd = d; } });
    if (!foe) continue;
    p.soldier.fight = w.tick; p.dir = foe.x >= p.x ? 1 : -1; // shown striking at him
    if (far) p.shot = [w.tick, foe.x, foe.y, arms.shot];
    // the blow: the weapon's power against shield and armour, skill against skill
    const hit = CONFIG.BATTLE_HIT * hitOf(p) * (0.6 + healthOf(p) / 250) * (1 + (skill(p, far ? 'archery' : 'melee') - (far ? 0 : skill(foe, 'melee'))) / 40);
    gainXp(p, far ? 'archery' : 'melee', 0.5); useItem(p, 'weapon');
    if (!rng.chance(Math.min(0.95, hit))) continue;
    const blow = blowOf(p) / CONFIG.BLOW_NORM * (1 - guardOf(foe, arms.pierce || 0));
    for (const slot of ['shield', 'helmet', 'armor']) useItem(foe, slot);
    foe.hurt = w.tick;
    injure(w, foe, rng.pick(['head', 'torso', 'armL', 'armR', 'legL', 'legR']), blow < 0.6 ? 'bruise' : 'cut', Math.min(95, rng.range(20, 55) * blow), rng, bus);
    if (foe.alive && (healthOf(foe) < CONFIG.DOWNED_HEALTH || rng.chance(Math.min(0.7, CONFIG.BATTLE_KILL * blow)))) kill(w, foe, 'battle', p.id, bus);
  }
  // sieges: attackers at an enemy plaza with nobody left to defend it take the town
  for (const town of w.state.bands) {
    if (!town.settled || !town.kingdom) continue;
    const foes = enemiesOf(w, town.kingdom);
    if (!foes.length || w.tick - (town.taken ?? -1e9) < CONFIG.SIEGE_REST_DAYS * TICKS_PER_DAY) { town.siege = 0; continue; }
    let att = 0, def = 0, by = null;
    near(w, town.campX, town.campY, CONFIG.SIEGE_RADIUS, (o) => {
      if (!o.alive || healthOf(o) < CONFIG.DOWNED_HEALTH) return;
      if (o.soldier && foes.includes(o.soldier.k)) { att++; by = o.soldier.k; } else if (o.bandId === town.id && able(w, o)) def++;
    });
    town.siege = att >= CONFIG.SIEGE_MIN_SOLDIERS && att >= def * CONFIG.SIEGE_ODDS ? (town.siege || 0) + 1 : 0; // the plaza held by many more attackers than defenders
    if (town.siege >= CONFIG.SIEGE_HOURS) capture(w, town, by, bus);
  }
}

function capture(w, town, by, bus) {
  const old = kingdomById(w, town.kingdom), k = kingdomById(w, by);
  town.kingdom = by; town.color = k.color; town.siege = 0; town.taken = w.tick;
  for (const b of buildingsOf(w, town)) b.color = k.color; // its roofs and flags change with its rulers
  for (const id of town.members) { const p = alive(w, id); if (p) { p.soldier = null; addLog(w, p, 'conquered', { kingdom: k.name }); } }
  if (old && old.capital === town.id) { const next = towns(w, old)[0]; old.capital = next ? next.id : null; }
  for (const p of w.people) if (p.soldier?.target === town.id) p.soldier.target = null;
  if (w.terr) territory(w);
  if (bus) bus.emit('townCaptured', { town: town.id, from: old?.id, to: by, x: town.campX, y: town.campY });
}

export function kingdomSystems() {
  let bus = null;
  const day = {
    name: 'kingdoms', every: TICKS_PER_DAY, init(w, b) { bus = b; S(w); },
    tick(w) {
      for (const band of w.state.bands) if (band.settled && !band.kingdom) found(w, band, bus);
      territory(w);
      diplomacyDay(w, w.rng, bus);
      armyDay(w, w.rng);
    },
    serialize: () => null, deserialize() {},
  };
  const hour = { name: 'battles', every: TICKS_PER_HOUR, init() {}, tick: (w) => { if (S(w).wars.some((x) => !x.end)) battleHour(w, w.rng, bus); }, serialize: () => null, deserialize() {} };
  return [day, hour];
}
