// Fronts (section 19.1): how a war is fought. Every town of a country at war calls up the same share of its men, so
// whoever has twice as many brings twice as many. The side whose turn it is picks an enemy town; its army gathers outside
// one of its own, marches on it along the road and draws up its line across from that of the defenders, who meet it in
// the open when they are strong enough, else where the houses begin or on the town wall. Then they shoot at each other,
// go over, are thrown back, rest and try again, for days. The line is no fixed place: hour by hour every stretch of it
// (line.js) yields a little where the enemy is stronger there, first across the fields, then from the last houses street
// by street towards the plaza. Courage falls with every man lost; single men lose heart first, and an army that has lost
// it falls back step by step before it goes home. Then it is the other's turn. What one man does is in soldier.js.
import { CONFIG } from './config.js';
import { ENGINES, TACTICS } from './data.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from './world.js';
import { alive, ageOf, addLog } from './entities.js';
import { tdee } from './body.js';
import { wayTo, stepNear } from './path.js';
import { eraOf, townById, rampart } from './town.js';
import { canPay, pay } from './materials.js';
import { skill } from './skills.js';
import { armsOf, blowOf, hitOf, guardOf, handOut, equip } from './items.js';
import { kingdomById, townsIn, enemiesOf, able } from './kingdoms.js';
import { kingdomAt } from './land.js';
import { towersShoot } from './battle.js';
import { airForce } from './air.js';
import { STRETCHES, stretch, tactics, ageOfSide, place, fromPlaza, lineOf, alongOf, onWall, wallRadius, drawUp } from './line.js';

const HOUR = TICKS_PER_HOUR, SIDES = ['a', 'd'], none = () => Array(STRETCHES).fill(0);
export const fronts = (w) => (w.state.fronts ||= []);
export const frontOf = (w, id) => (id ? fronts(w).find((f) => f.id === id) || null : null);
// the states in which a side stands in its line and its guns may speak
const FIGHTING = new Set(['barrage', 'charge', 'regroup', 'counter', 'withdraw']);
export const inLine = (f, side) => FIGHTING.has(f.state) || (side === 'd' && f.state === 'march');

// ---------- who serves where ----------
// Every soldier by front and by country, in the order of the register. Dropped (w.roll = null) whenever somebody is
// called up or posted, so it is always what a world just loaded would make of it.
function roll(w) {
  if (w.roll) return w.roll;
  const r = (w.roll = { at: new Map(), of: new Map(), foes: new Map(), t: -1 }), put = (m, k, p) => { const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); };
  for (const p of w.people) if (p.soldier) { put(r.at, p.soldier.f || 0, p); put(r.of, p.soldier.k, p); }
  return r;
}
const serving = (w, f, side) => (roll(w).at.get(f.id) || []).filter((p) => p.alive && p.soldier?.f === f.id && p.soldier.side === side);
export const men = (w, f, side) => serving(w, f, side).filter((p) => !p.soldier.o); // those at the front, without the ones on the road there or home
// Every soldier of the enemies of a country, found once a tick, and the square they are all in (box): whoever goes
// through them asks whether they still live.
export function foesOf(w, k) {
  const r = roll(w); if (r.t !== w.tick) { r.t = w.tick; r.foes.clear(); }
  let out = r.foes.get(k); if (!out) { out = []; for (const e of enemiesOf(w, k)) for (const p of r.of.get(e) || []) if (p.alive && p.soldier?.k === e) out.push(p); r.foes.set(k, out); out.box = out.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [1e9, 1e9, -1e9, -1e9]); }
  return out;
}
export function post(w, p, f, side, o) { Object.assign(p.soldier, { f: f?.id || 0, side: f ? side : null, o: o || 0, gun: null, m: null, cover: 0, still: 0, x: undefined, go: null, leap: 0, from: 0 }); p.ai.path = null; w.roll = null; }
export function discharge(w, p) { p.soldier = null; w.roll = null; }
const might = (list) => list.reduce((s, p) => s + Math.sqrt(blowOf(p) * hitOf(p)) * (1 + guardOf(p)) * (0.5 + p.health / 200) * (1 + skill(p, armsOf(p).shot ? 'archery' : 'melee') / 40) + (p.soldier?.gun ? ENGINES[p.soldier.gun.e].blow / 14 : 0), 0);
// What an army is worth in the eyes of the generals, with what they know of the age of its arms.
const strength = (w, f, side, list = men(w, f, side)) => might(list) * (1 + ageOfSide(w, f, side) * CONFIG.AGE_EDGE);

// Once a day, and when a war breaks out: every town at war calls up its share of the men who can fight, by what the
// ruler is after, arms them and sends them where they are needed. A town the enemy is marching on calls up nearly all.
const ready = (w, p) => !p.soldier?.f && p.health > CONFIG.HURT_HEALTH + 12 && !(p.soldier?.shy > w.tick); // fit to go, and not one who has just made off
export const levyOf = (k) => CONFIG.LEVY[k?.policy] || CONFIG.LEVY.balanced;
export function armyDay(w, only = null) {
  for (const band of w.state.bands) {
    if (only && !only.includes(band.kingdom)) continue;
    const members = band.members.map((id) => alive(w, id)).filter(Boolean), foes = band.settled && band.kingdom ? enemiesOf(w, band.kingdom) : [];
    if (!foes.length) { for (const p of members) if (p.soldier && !frontOf(w, p.soldier.f)) discharge(w, p); continue; }
    const besieged = fronts(w).some((f) => f.to === band.id && f.state !== 'home');
    const list = members.filter((p) => able(w, p) && !p.host && !p.trek).sort((a, b) => !!b.soldier - !!a.soldier || ageOf(w, a) - ageOf(w, b) || a.id - b.id); // who serves goes on serving
    const n = Math.round(list.length * (besieged ? CONFIG.LEVY_HOME : levyOf(kingdomById(w, band.kingdom))));
    for (let k = 0; k < list.length; k++) {
      const p = list[k];
      if (k >= n) { if (p.soldier && !p.soldier.f) discharge(w, p); continue; }
      if (!p.soldier) { p.soldier = { k: band.kingdom, f: 0, side: null, o: 0 }; w.roll = null; addLog(w, p, 'drafted', {}); p.ai.task = null; p.ai.path = null; }
    }
    handOut(w, band, members); // the armoury opens for them
    const called = list.slice(0, n).filter((p) => p.soldier); equip(w, band, called.filter((p) => !p.soldier.o));
    send(w, band, called.filter((p) => ready(w, p)));
    // the wagons: rations for those of them who are at a front
    for (const p of list) if (p.soldier?.f && band.store > 0) { const want = Math.max(0, tdee(p) * CONFIG.ARMY_RATION_DAYS - p.inventory.food), take = Math.min(want, band.store * 0.1); p.inventory.food += take; band.store -= take; }
  }
}
// To their own town if it is the one under attack, else to the front that needs them most, from wherever in the country.
export function send(w, band, free) {
  const list = fronts(w).filter((f) => (f.a === band.kingdom || f.d === band.kingdom) && f.state !== 'home' && f.state !== 'take' && f.state !== 'withdraw'), own = list.find((f) => f.to === band.id);
  for (const p of free) {
    if (own) { post(w, p, own, 'd', 0); continue; }
    let best = null, bv = Infinity;
    for (const f of list) {
      const side = f.a === band.kingdom ? 'a' : 'd', at = townById(w, side === 'a' ? f.from : f.to), d = at ? Math.hypot(at.campX - band.campX, at.campY - band.campY) : Infinity, n = serving(w, f, side).length;
      if (d > CONFIG.HELP_REACH || n >= CONFIG.FRONT_MAX || f.roads[band.id] === null) continue;
      const v = d + n * 0.8 - (side === 'd' ? 25 : 0); if (v < bv) { bv = v; best = [f, side, at]; }
    }
    if (!best) continue;
    const [f, side, at] = best;
    if (at.id !== band.id && f.roads[band.id] === undefined) f.roads[band.id] = wayTo(w, band.campX, band.campY, at.campX, at.campY, CONFIG.WAY_CAP); // one road for all who come from there
    if (at.id !== band.id && !f.roads[band.id]) continue;
    post(w, p, f, side, at.id === band.id ? 0 : 'come');
  }
}

// ---------- a front is opened, and closed ----------
// Which town to go for: a near one, a weak one, one that was theirs, the capital.
function openFront(w, x, a, bus, least = CONFIG.ATTACK_MIN) {
  const d = a === x.a ? x.b : x.a, A = kingdomById(w, a), D = kingdomById(w, d), taken = new Set(fronts(w).filter((f) => f.state !== 'home').flatMap((f) => [f.from, f.to]));
  const list = (b, away) => b.members.map((id) => alive(w, id)).filter((p) => p && !p.host && !p.trek && able(w, p) && (away ? p.soldier?.f : ready(w, p))), pairs = [], // whoever stands at another front already cannot come: an army of one man must not empty a capital
    strong = new Map([...townsIn(w, A), ...townsIn(w, D)].map((b) => { const l = list(b); return [b.id, { n: l.length, v: (might(l) + (b.kingdom === d ? might(list(b, true)) * CONFIG.AWAY_COUNTS : 0)) * (1 + eraOf(b) * CONFIG.AGE_EDGE) }]; })); // an enemy whose army is away will be back
  const men0 = (b) => strong.get(b.id).n, near = (o, b, R = CONFIG.HELP_REACH) => Math.hypot(o.campX - b.campX, o.campY - b.campY) <= R, come = (b) => townsIn(w, A).reduce((s, o) => s + (near(o, b, CONFIG.ARMY_REACH) ? men0(o) * levyOf(A) : 0), 0), join = (K, b, home) => townsIn(w, K).reduce((s, o) => s + (near(o, b) ? strong.get(o.id).v * (o === b ? home : levyOf(K)) : 0), 0); // a town and those near enough to send it men
  for (const from of townsIn(w, A)) for (const to of townsIn(w, D)) {
    const far = Math.hypot(from.campX - to.campX, from.campY - to.campY);
    if (far > CONFIG.ARMY_REACH || taken.has(to.id) || taken.has(from.id) || w.tick - (to.taken ?? -1e9) < CONFIG.SIEGE_REST_DAYS * TICKS_PER_DAY) continue;
    if (join(A, from, levyOf(A)) < join(D, to, CONFIG.LEVY_HOME) * CONFIG.ATTACK_ODDS || men0(from) < 2 || come(from) < least) continue; // against such odds they rather wait at home
    pairs.push([far + men0(to) * 0.5 - men0(from) * 0.4 - (to.lostBy === a ? 16 : 0) - (D.capital === to.id ? 4 : 0), from, to]);
  }
  pairs.sort((p, q) => p[0] - q[0] || p[1].id - q[1].id || p[2].id - q[2].id);
  for (const [, from, to] of pairs.slice(0, 4)) {
    const way = wayTo(w, from.campX, from.campY, to.campX, to.campY, CONFIG.WAY_CAP);
    if (!way || way.length < 9) continue;
    const f = {
      id: (w.state.nextFrontId = (w.state.nextFrontId || 0) + 1), war: x.id, a, d, from: from.id, to: to.id, way, roads: {}, at: 0, stop: 0, state: 'muster', since: w.tick, start: w.tick,
      k: way.length - 1, k0: 0, edge: 0, last: 0, step: 1, gap: 0, far: 0, bow: none(), hit: { a: none(), d: none() }, wa: 0, wd: 0, gain: 0, tries: 0, air: {},
      plan: null, guard: null, wing: 1, ma: CONFIG.MORALE_START, md: CONFIG.MORALE_START, na: 0, nd: 0, la: 0, ld: 0, ga: 0, gd: 0,
    };
    let l = 0; for (let k = 1; k < way.length; k++) { const [p, q] = [place(w, f, k - 1), place(w, f, k)]; l += Math.hypot(p[0] - q[0], p[1] - q[1]); } f.step = l / (way.length - 1); // tiles to a step
    let k = 1; while (k < way.length * 0.35 && Math.hypot(...place(w, f, k).map((v, n) => v - [from.campX, from.campY][n])) < (from.reach || 8) + 2.5) k++;
    f.at = k;
    fronts(w).push(f);
    armyDay(w, [a, d]);
    if (serving(w, f, 'a').length < least) { for (const s of SIDES) for (const p of serving(w, f, s)) post(w, p, null); fronts(w).pop(); continue; } // the men of the other towns have no way there
    takeStand(w, f);
    f.at = Math.max(1, Math.min(k, f.k - Math.round(f.gap / f.step) - 9)); // out of reach of the enemy's line, if need be on their own plaza
    for (const s of SIDES) { drawUp(w, f, s); f[`n${s}`] = men(w, f, s).length; } pitch(w, f);
    relief(w, f);
    if (bus) bus.emit('frontOpened', { front: f.id, a, d, from: from.id, to: to.id, x: from.campX, y: from.campY });
    return f;
  }
  return null;
}
// Too few to hold the town, with the army off attacking somebody else: its country calls that off, and they come home.
function relief(w, f) {
  if (serving(w, f, 'd').length > serving(w, f, 'a').length * CONFIG.RELIEF_UNDER) return;
  for (const o of fronts(w)) if (o.a === f.d && (o.state === 'muster' || o.state === 'march' || o.state === 'barrage' || o.state === 'regroup')) { o.follow = false; if (o.state === 'muster') over(w, o, false, null); else enter(w, o, 'withdraw'); }
}
// How far apart they stand while they only shoot at each other: as far as the better arms carry, a little further when
// it is the attackers who are outranged, and in the streets nobody sees that far.
function farGap(w, f) {
  const a = tactics(w, f, 'a').gap, d = tactics(w, f, 'd').gap, g = a < d - 2 ? d + 2.5 : Math.max(a, d), out = fromPlaza(w, f, f.k) - (townById(w, f.to).reach || 8);
  return Math.min(g, CONFIG.STREET_GAP + Math.max(0, out + 3) * 2.5);
}
// Where the defenders wait for them: in the open before the town when they are strong enough for it, else where its
// houses begin or on its wall. edge: that step of the way; last: where the plaza begins.
function takeStand(w, f) {
  const T = townById(w, f.to), n = f.way.length - 1, wall = wallRadius(w, T), R = wall || Math.ceil(T.reach || 8) + 2.5, inside = (r) => { let k = n; while (k > 1 && fromPlaza(w, f, k - 1) <= r) k--; return k; }; // from here on the way stays within r of the plaza
  const strange = (k) => { const o = kingdomAt(w, f.way[Math.max(0, Math.min(n, Math.round(k)))]); return o && o !== f.a && o !== f.d; }, border = f.way.findIndex((i) => kingdomAt(w, i) === f.d);
  f.edge = Math.max(inside(R), Math.ceil(n * 0.4)); f.last = Math.max(f.edge + 1, inside(CONFIG.PLAZA_RADIUS + 2.4)); f.bow = none(); f.hit = { a: none(), d: none() };
  let k = f.edge; if (strength(w, f, 'd') > strength(w, f, 'a') * CONFIG.FIELD_ODDS) k = Math.max(border < 0 ? f.edge : border + 2, f.edge - CONFIG.FIELD_DEEP / f.step);
  while (k < f.edge && (strange(k) || strange(k - 8))) k++; // not in the streets of a third country the way leads through
  f.k = Math.min(f.last, Math.max(1, k)); while (f.k < f.last && (f.k - (f.k0 ? f.at : 3)) * f.step < farGap(w, f) + 5) f.k++; // not on top of the army that gathers
  f.k0 = f.k; f.gap = f.far = farGap(w, f);
}
function stopAt(w, f) { const L = lineOf(w, f, 'a'); return Math.max(1, Math.min(Math.floor(f.k) - 1, stepNear(w, f.way, L.x, L.y))); }
// The fighting here is over: whoever is far from home walks back the way he came.
function over(w, f, won, bus) {
  const x = w.state.wars.find((o) => o.id === f.war);
  if (x && !x.end) { x.turn = won ? f.a : f.d; x.rest = w.tick + CONFIG.FRONT_REST_HOURS * HOUR; } // the winner goes on, the loser may be struck back
  f.state = 'home'; f.since = w.tick; f.won = won;
  for (const s of SIDES) for (const p of serving(w, f, s)) if (p.soldier.o !== 'home') sendHome(w, p, f);
  const T = townById(w, f.to); if (bus) bus.emit('frontClosed', { front: f.id, a: f.a, d: f.d, to: f.to, won, la: f.la, ld: f.ld, houses: T ? (w.state.wrecks || []).filter((o) => o.tick > f.start && Math.hypot(o.x - T.campX, o.y - T.campY) < (T.reach || 8) + 4).length : 0, x: T?.campX, y: T?.campY });
}
export function sendHome(w, p, f) { const s = p.soldier; s.o = 'home'; s.leg = 0; s.cover = 0; s.go = null; s.leap = 0; if (s.gun && f.state !== 'home') hand(w, f, p); s.gun = f.state === 'home' ? s.gun : null; p.ai.path = null; }
// The gun of a man who falls or leaves goes to the nearest one beside him.
function hand(w, f, p) {
  const s = p.soldier; let best = null, bd = 6;
  for (const o of men(w, f, s.side)) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (o !== p && !o.soldier.gun && !o.soldier.m && d < bd) { bd = d; best = o; } }
  if (best) { best.soldier.gun = { ...s.gun, load: Math.max(s.gun.load, w.tick + HOUR) }; best.soldier.x = undefined; }
  s.gun = null;
}
// A man falls: the army loses heart, more when it was the one who led it.
export function fell(w, p) {
  const s = p.soldier, f = s && frontOf(w, s.f);
  if (!f || f.state === 'home' || !s.side) return;
  f[`l${s.side}`]++; f[`m${s.side}`] -= CONFIG.MORALE_DEAD * 100 / Math.max(7, f[`n${s.side}`]);
  if (f[`g${s.side}`] === p.id) { f[`m${s.side}`] -= 8; f[`g${s.side}`] = 0; }
  if (s.gun) hand(w, f, p);
}
// A wound weighs on the stretch of the line where it was taken (press).
export function bled(w, p, blow) { const s = p.soldier, f = s?.side && frontOf(w, s.f); if (f?.hit && s.x !== undefined) f.hit[s.side === 'a' ? 'd' : 'a'][stretch(s.j)] += blow; }

// ---------- the generals ----------
const lead = (p) => skill(p, 'leadership') * 2 + p.renown * 0.1 + (p.traits.includes('born_leader') ? 10 : 0) + (p.traits.includes('brave') ? 4 : 0) + (p.traits.includes('veteran') ? 4 : 0) - (p.traits.includes('cowardly') ? 6 : 0) - (p.soldier.gun ? 9 : 0) + (p.job === 'leader' ? 8 : 0); // the head of a town leads its men himself
function command(w, f, side) { const l = men(w, f, side); f[`g${side}`] = l.length ? l.reduce((a, b) => (lead(b) > lead(a) ? b : a)).id : 0; }
// How each of them means to fight: after his nature, the odds, what guns he has and what stands before him.
function decide(w, f, rng) {
  const A = men(w, f, 'a'), D = men(w, f, 'd'), a = strength(w, f, 'a', A), d = strength(w, f, 'd', D), odds = a / Math.max(1, d), T = townById(w, f.to), G = w.byId.get(f.ga), H = w.byId.get(f.gd), is = (p, ...l) => l.filter((x) => p?.traits?.includes(x)).length;
  const pick = (o) => Object.entries(o).map(([k, v]) => [v + rng.range(0, 1), k]).sort((x, y) => y[0] - x[0])[0][1], guns = A.filter((p) => p.soldier.gun).length;
  f.plan = pick({ assault: (odds > 1.6 ? 1.3 : 0.6) + is(G, 'wrathful', 'brave', 'bloodthirsty', 'ambitious') * 0.8, flank: A.length < 9 ? -9 : 0.9 + is(G, 'genius', 'schemer', 'wise', 'deceitful', 'creative') * 0.8, siege: !guns ? -9 : 0.3 + Math.min(6, guns) * 0.1 + (T.wall?.length ? 0.9 : 0) + (odds < 1 ? 0.5 : 0) + is(G, 'patient', 'paranoid', 'perfectionist', 'cowardly') * 0.8 });
  f.guard = pick({ hold: 1, sally: d > a * 0.85 ? 0.7 + is(H, 'brave', 'wrathful', 'ambitious', 'bloodthirsty') * 0.8 : -9, elastic: odds > 1.3 ? 0.8 + is(H, 'patient', 'wise', 'kind', 'cowardly') * 0.8 : -1, stand: 0.2 + (kingdomById(w, f.d)?.capital === T.id ? 0.6 : 0) + is(H, 'loyal', 'brave', 'born_leader', 'paranoid') * 0.6 });
  f.wing = rng.chance(0.5) ? 1 : -1;
  for (const [s, p] of [['a', G], ['d', H]]) f[`m${s}`] = Math.min(96, CONFIG.MORALE_START + (p ? Math.min(14, skill(p, 'leadership') * 1.2) + is(p, 'brave', 'born_leader', 'charismatic') * 4 : -6) + Math.max(-12, Math.min(12, (ageOfSide(w, f, 'a') - ageOfSide(w, f, 'd')) * (s === 'a' ? 3 : -3))));
}
// Catapults, cannons or tanks, as many as the army is big and the town can pay for; rams only against a wall. And
// horses, chariots and wings, for the ages that have them.
function outfitArmy(w, f, side) {
  const band = townById(w, side === 'a' ? f.from : f.to), era = eraOf(band), T = TACTICS[era], wall = rampart(townById(w, f.to)).length > 0, L = men(w, f, side);
  const kinds = Object.keys(ENGINES).filter((e) => ENGINES[e].from <= era && ENGINES[e].to >= era && !(side === 'd' && ENGINES[e].salvo) && (!ENGINES[e].ram || (side === 'a' && wall)));
  const crew = L.filter((p) => !p.soldier.gun && !p.soldier.m && p.job !== 'leader' && p.id !== f[`g${side}`]).sort((p, q) => skill(p, 'melee') + skill(p, 'archery') - skill(q, 'melee') - skill(q, 'archery') || p.id - q.id);
  if (kinds.length) for (let k = L.filter((p) => p.soldier.gun).length, n = Math.min(CONFIG.ENGINES_MAX, Math.floor(L.length / (side === 'a' ? CONFIG.ENGINE_PER : CONFIG.ENGINE_GUARD))); k < n && crew.length; k++) {
    const e = kinds[(k + f.id) % kinds.length], E = ENGINES[e], cost = [E.wood || 0, 0, E.metal || 0]; if (!canPay(band, cost)) break;
    pay(band, cost);
    crew.shift().soldier.gun = { e, load: w.tick + Math.round(w.rng.range(1, 1 + E.every) * HOUR), fired: 0 };
  }
  mountUp(w, f, side, T, crew.reverse());
  airForce(w, f, side, band, L.length);
}
function mountUp(w, f, side, T, from) { let n = Math.round(men(w, f, side).length * (T.ride || 0)) - men(w, f, side).filter((p) => p.soldier.m).length; for (const p of from) { if (n <= 0) break; if (p.soldier.gun || p.soldier.m || p.health < 70 || (T.drill === 'block' && armsOf(p).shot)) continue; p.soldier.m = T.mount; p.soldier.x = undefined; n--; } } // the best of them ride

// ---------- the course of a battle ----------
function enter(w, f, state) {
  f.state = state; f.since = w.tick;
  if (state === 'march') { // in a column, the riders and the general before them, the guns behind
    const L = men(w, f, 'a'), at = (p) => (p.soldier.gun ? 3 : p.id === f.ga ? 0 : p.soldier.m ? 1 : 2), wide = (f.wide = Math.min(6, 3 + Math.floor(L.length / 45))); L.sort((p, q) => at(p) - at(q) || p.id - q.id); let q = 0;
    for (const p of L) { if (p.soldier.gun) { q = Math.ceil(q / wide) * wide; p.soldier.q = q + (wide >> 1); q += wide * 2; } else p.soldier.q = q++; }
    f.stop = stopAt(w, f); drawUp(w, f, 'd'); return;
  }
  drawUp(w, f, 'a'); drawUp(w, f, 'd'); if (state === 'barrage') pitch(w, f);
  if (state === 'charge' || state === 'counter') waves(w, f, state === 'charge' ? 'a' : 'd');
}
// The tents of the attackers stand behind their guns, and follow when the front has moved on.
function pitch(w, f) { const L = lineOf(w, f, 'a'), b = f.state === 'muster' ? 8 : Math.max(14, tactics(w, f, 'a').guns + 6), x = L.x + L.ux * b, y = L.y + L.uy * b; if (!f.camp || Math.hypot(f.camp[0] - x, f.camp[1] - y) > 11) f.camp = [Math.round(x), Math.round(y)]; }
// Not everyone goes over at once: out of the trenches in waves, or every second group while the others cover it.
function waves(w, f, side) {
  const T = tactics(w, f, side); if (T.drill !== 'trench' && T.drill !== 'squad') return;
  for (const p of men(w, f, side)) { const s = p.soldier, late = s.gun || s.m ? 0 : T.drill === 'trench' ? s.r * CONFIG.WAVE_HOURS : (s.g + Math.floor(w.tick / HOUR)) % 2; s.from = late ? w.tick + Math.round(late * HOUR) : 0; }
}
// How close an assault has come after so many hours, by the custom of the age: at a run, or in step and with a halt for
// some volleys before the bayonet, or from cover to cover.
function closing(w, f, side, hours) {
  const T = tactics(w, f, side), far = f.far, end = nearest(w, f, side), to = (g, h) => far + (g - far) * Math.min(1, (hours + 1) / h);
  return T.drill === 'wall' ? to(end, 3) : T.drill === 'volley' ? (hours < CONFIG.VOLLEY_HOURS ? Math.min(far, to(4.6, 2)) : end) : T.drill === 'block' ? (hours < 1 ? far : end) : T.drill === 'squad' ? Math.max(Math.min(far, end), far - (hours + 1) * 1.6) : end;
}
// ...and how close at the end: riflemen have no reason to go among swords and spears.
const nearest = (w, f, side) => { const T = tactics(w, f, side).press; return ageOfSide(w, f, side) > 4 && ageOfSide(w, f, side === 'a' ? 'd' : 'a') < 5 ? Math.max(T, CONFIG.KEEP_AWAY) : T; };
// The most courage a side can still find: the thinner its ranks have become, by the dead, the wounded and those who ran.
const heart = (w, f, s) => 96 - CONFIG.MORALE_LOST * 100 * Math.max(0, 1 - men(w, f, s).length / Math.max(1, f[`n${s}`]));
// Once an hour while they are at grips (by: whose assault it is). In every stretch of the line men, courage and the wounds
// dealt there in the last hours are weighed against each other, and the lighter side gives way: a tile or so, never more
// than three, and never far beyond its neighbours. Houses, walls and barricades weigh for the defenders.
function press(w, f, A, D, by) {
  const Q = tactics(w, f, by), fire = f.state === 'barrage'; if (!fire && f.gap > (Q.drill === 'volley' ? 5 : nearest(w, f, by) + 1)) return 0; // not yet at grips
  const a = none(), d = none(), L = lineOf(w, f, 'd'), T = townById(w, f.to), out = L.r - (T.reach || 8), melee = nearest(w, f, by) < 2, holes = onWall(w, f, L) ? openings(w, f, L, T) : null;
  const count = (l, into, m) => { for (const p of l) { const s = p.soldier; if (s.x === undefined || p.health < CONFIG.DOWNED_HEALTH || Math.hypot(p.x - s.x, p.y - s.y) > 5) continue; into[stretch(s.j)] += (0.5 + p.health / 200) * (s.m ? 2 : 1) * (s.gun && ENGINES[s.gun.e].armour ? 5 : 1) * (0.4 + Math.max(0, m) * 0.006); } };
  count(A, a, f.ma); count(D, d, f.md);
  const house = { stand: 1.2, elastic: 0.85 }[f.guard] || 1, strong = by === 'd' ? 1 : out > 5 ? 1.05 : out > -1 ? CONFIG.EDGE_HOLDS : CONFIG.STREET_HOLDS, live = []; let sum = 0, all = 0;
  for (let i = 0; i < STRETCHES; i++) {
    const x = a[i] + f.hit.a[i] * CONFIG.WOUND_PUSH, y = (d[i] + f.hit.d[i] * CONFIG.WOUND_PUSH) * (holes ? (holes.has(i) ? 1.4 : CONFIG.WALL_HOLDS) : strong) * house;
    if (x + y < 0.3) continue;
    const v = (2 * x / (x + y) - 1) * CONFIG.PUSH * (fire ? CONFIG.FIRE_PUSH : 1), step = by === 'a' ? (v > 0 ? v : melee || fire ? v * 0.35 : 0) : v < 0 ? v : melee ? v * 0.35 : 0;
    f.bow[i] += step; live.push(i); sum += f.bow[i] * (a[i] + d[i] + 0.1); all += a[i] + d[i] + 0.1;
  }
  if (!live.length) return 0;
  for (let n = 0; n < 2; n++) for (let q = 1; q < live.length; q++) { const [i, j] = [live[q - 1], live[q]], e = Math.abs(f.bow[i] - f.bow[j]) - CONFIG.BEND * (j - i); if (e > 0) { const s = Math.sign(f.bow[i] - f.bow[j]) * e / 2; f.bow[i] -= s; f.bow[j] += s; } } // whoever is left standing alone is taken in the flank
  const m = sum / all, first = live[0], last = live[live.length - 1];
  for (let i = 0; i < STRETCHES; i++) f.bow[i] = Math.round(((i < first ? f.bow[first] : i > last ? f.bow[last] : f.bow[i]) - m) * 100) / 100;
  f.k = Math.max(1, Math.min(f.way.length - 1, f.k + m / f.step)); f.gain += m; f.md -= m * 0.8; f.ma += m * 0.5;
  return m;
}
// The men go after the line once it has moved a step away from where they stand: those in close ranks at once, those who
// have dug themselves in or found cover only when it is worth leaving it.
function follow(w, f) {
  for (const s of SIDES) {
    const o = f[`o${s}`], drill = tactics(w, f, s).drill, far = !o ? 9 : Math.max(...f.bow.map((b, i) => Math.abs((f.k - o.k) * f.step + b - o.bow[i] - (s === 'a' ? f.gap - o.gap : 0))));
    if (far >= (drill === 'trench' || drill === 'squad' ? 1.5 : 0.4)) drawUp(w, f, s);
  }
}
// The stretches of a town wall with a hole in it, a gate or a ladder against it.
function openings(w, f, L, T) {
  const s = w.size, out = new Set(), mark = (x, y) => out.add(stretch(alongOf(L, x, y)));
  for (const i of rampart(T)) if (w.tiles.road[i] !== 3) mark(i % s + 0.5, ((i / s) | 0) + 0.5);
  for (const q of w.state.works || []) if (q.k === 'ladder' && q.q === f.a) mark(q.x + 0.5, q.y + 0.5);
  return out;
}
// One by one, not all together, whoever has seen enough makes off: the less courage is left, the more of them, and
// faster once the enemy stands on the plaza. For some days nothing gets him back into a line.
function waver(w, f, side, list) {
  const m = f[`m${side}`]; if (m >= CONFIG.MORALE_BREAK) return;
  for (const p of list) if (!p.soldier.gun && p.id !== f[`g${side}`] && w.rng.chance((1 - Math.max(0, m) / CONFIG.MORALE_BREAK) * CONFIG.DESERT * (p.traits.includes('cowardly') ? 2.5 : p.traits.includes('brave') || p.traits.includes('loyal') ? 0.3 : 1) * (side === 'a' ? 1 : (f.guard === 'stand' ? 0.5 : 1) * (f.state === 'take' ? 4 : 1)))) { sendHome(w, p, f); p.soldier.shy = w.tick + CONFIG.SHY_DAYS * TICKS_PER_DAY; }
}
// Once an hour: what each side does next.
function frontHour(w, f, rng, bus) {
  const x = w.state.wars.find((o) => o.id === f.war), T = townById(w, f.to), B = townById(w, f.from), hours = (w.tick - f.since) / HOUR;
  if (f.state === 'home') { if (hours > 60 || !serving(w, f, 'a').length && !serving(w, f, 'd').length) { for (const s of SIDES) for (const p of serving(w, f, s)) post(w, p, null); fronts(w).splice(fronts(w).indexOf(f), 1); } return; }
  if (!T || T.kingdom === f.a) return over(w, f, true, bus);
  if (!x || x.end || !B || B.kingdom !== f.a || T.kingdom !== f.d) return over(w, f, false, x?.end ? null : bus);
  const A = men(w, f, 'a'), D = men(w, f, 'd'), n = { a: A.length, d: D.length }, quiet = f.state === 'barrage' || f.state === 'regroup' || f.state === 'muster' || f.state === 'march';
  for (const s of SIDES) {
    const list = s === 'a' ? A : D; f[`n${s}`] = Math.max(f[`n${s}`], n[s] + f[`l${s}`]);
    if (!f[`g${s}`] || !w.byId.get(f[`g${s}`])?.alive || w.byId.get(f[`g${s}`]).soldier?.f !== f.id) command(w, f, s);
    if (list.some((p) => p.soldier.x === undefined) || (quiet && w.tick - f[`d${s}`] > CONFIG.LINE_REFORM_HOURS * HOUR && f.state !== 'muster')) { if (!(s === 'a' && f.state === 'march')) { if (f.state !== 'muster') mountUp(w, f, s, tactics(w, f, s), list); drawUp(w, f, s); } }
    f[`m${s}`] = Math.min(heart(w, f, s), f[`m${s}`] + (quiet || (s === 'a' && f.state === 'take') ? CONFIG.MORALE_REST : 0) - (list.length && list.filter((p) => p.body.hunger < 25).length > list.length / 3 ? 2 : 0) - (s === 'd' && f.plan === 'siege' && f.state === 'barrage' ? CONFIG.MORALE_REST * 1.1 : 0));
    if (f.fought) f[`m${s}`] -= Math.max(0, (w.tick - f.fought) / HOUR - CONFIG.WEARY_DAYS * 24) * CONFIG.WEARY * (s === 'a' ? 1 : 0.5); // a battle that drags on wears everybody down
    if (f.state !== 'muster') waver(w, f, s, list); f.hit[s] = f.hit[s].map((v) => Math.round(v * 60) / 100); // old wounds count for less and less
  }
  const lost = f.ma < CONFIG.MORALE_ROUT || n.a < Math.min(CONFIG.ATTACK_MIN, f.na * 0.3), end = { front: f.id, a: f.a, d: f.d, to: f.to, x: A[0] ? A[0].x | 0 : T.campX, y: A[0] ? A[0].y | 0 : T.campY };
  const back = () => { if (bus) bus.emit('armyBroken', end); if (n.a) { f.follow = f.md > CONFIG.MORALE_BREAK && n.d > n.a * 0.5; enter(w, f, 'withdraw'); } else over(w, f, false, bus); };
  const rest = () => { f.far = tactics(w, f, 'a').drill === 'squad' ? Math.min(farGap(w, f), nearest(w, f, 'a') + 4) : farGap(w, f); f.give = f.gain > 1 ? Math.min(0.4, f.gain / 14) : 0; enter(w, f, 'regroup'); };
  // the line has moved: everybody after it, and a word when it has come to the town, into its streets, to its heart
  const move = (by) => {
    const was = f.k, m = press(w, f, A, D, by); follow(w, f);
    const at = [...place(w, f, f.k).map((v) => v | 0)], told = (k, e, left) => { if (was < k && f.k >= k && (f.told || 0) < k && n.d) { f.told = k; if (bus) bus.emit(e, { front: f.id, a: f.a, d: f.d, to: f.to, left, x: at[0], y: at[1] }); } };
    if (f.k0 < f.edge - 3 / f.step) told(f.edge - 1 / f.step, 'atTown', 2); told(f.edge + 3 / f.step, 'lineBroken', 1);
    if (f.k >= f.last - 0.4 && by === 'a') { f.k = f.last; f.bow = none(); told(f.last, 'lineBroken', 0); enter(w, f, 'take'); return null; } // nothing left to fall back to: they fight on around the plaza
    return m;
  };
  switch (f.state) {
    case 'muster': {
      const here = A.filter((p) => p.soldier.x !== undefined && Math.hypot(p.x - p.soldier.x, p.y - p.soldier.y) < 3.5).length, coming = serving(w, f, 'a').length - n.a;
      if (hours < CONFIG.MUSTER_HOURS || (hours < CONFIG.MUSTER_MAX && (here < n.a * 0.7 || coming > n.a * 0.25 || n.a < CONFIG.ATTACK_MIN))) return;
      if (n.a < CONFIG.ATTACK_MIN || strength(w, f, 'a', A) < strength(w, f, 'd', D) * CONFIG.ATTACK_ODDS) { over(w, f, false, null); x.rest = w.tick + HOUR * 4; return; } // nobody to march with, or against such odds: let them come
      command(w, f, 'a'); command(w, f, 'd'); outfitArmy(w, f, 'a'); outfitArmy(w, f, 'd'); takeStand(w, f); decide(w, f, rng);
      if (bus) bus.emit('armyMarches', { front: f.id, a: f.a, d: f.d, to: f.to, n: n.a, plan: f.plan, x: B.campX, y: B.campY });
      return enter(w, f, 'march');
    }
    case 'march': if (lost || hours > 90) back(); return;
    case 'barrage': {
      if (lost) return back();
      const late = A.filter((p) => p.soldier.x !== undefined && Math.hypot(p.x - p.soldier.x, p.y - p.soldier.y) > 4).length; if (late > n.a * 0.4 && w.tick - f.since < HOUR * 30) f.wait = (f.wait || 0) + 1; // the line is still moving up
      const [Ta, Td] = [tactics(w, f, 'a'), tactics(w, f, 'd')], long = !n.d ? 0 : Ta.gap < Td.gap - 2 ? 3 : CONFIG.BARRAGE_HOURS[f.plan]; // whoever cannot shoot back does not stand about
      if (hours - (f.wait || 0) >= long) { f.wait = 0; f.tries++; f.gain = 0; f.stuck = 0; f.gap = closing(w, f, 'a', 0); enter(w, f, 'charge'); if (bus) bus.emit('assault', { front: f.id, a: f.a, d: f.d, to: f.to, first: f.tries === 1, x: T.campX, y: T.campY }); return; }
      if (hours > 2 && Td.gap < Ta.gap - 2 && f.md > CONFIG.MORALE_BREAK + 8 && f.k < f.edge && !f.sallied) return strikeBack(w, f, T, bus); // shot at from beyond their reach they come out
      if (Ta.gap > 8 && late < n.a * 0.4) move('a'); // under modern fire a line already gives way before anybody goes over
      return;
    }
    case 'charge': {
      if (lost) return back();
      const Ta = tactics(w, f, 'a'); f.gap = Math.min(f.gap, closing(w, f, 'a', hours));
      const m = move('a'); if (m === null) return;
      if (Ta.drill === 'squad') waves(w, f, 'a');
      f.stuck = f.gap <= nearest(w, f, 'a') + 0.5 && m < 0.12 ? f.stuck + 1 : 0;
      if (f.ma < CONFIG.MORALE_BREAK || hours > CONFIG.CHARGE_HOURS || f.stuck > CONFIG.STUCK_HOURS) rest();
      return;
    }
    case 'regroup': { // they part again: the attackers step back out of reach, and where they were getting on the defenders do too
      if (lost) return back();
      if (f.gap < f.far) { const g = Math.min(f.far - f.gap, Math.max(1.2, f.far / 4)); f.gap += g; f.k = Math.min(f.last - 1, f.k + g * f.give / f.step); follow(w, f); return; }
      if (hours > 4 && hours < 6 && (f.guard === 'sally' || f.guard === 'stand') && f.md > 55 && strength(w, f, 'd', D) > strength(w, f, 'a', A) * 1.05) return strikeBack(w, f, T, bus);
      if (hours > CONFIG.REGROUP_HOURS) { f.sallied = 0; enter(w, f, 'barrage'); }
      return;
    }
    case 'counter': { // the defenders have left their line and are at the attackers' throats
      if (lost) return back();
      f.gap = Math.min(f.gap, closing(w, f, 'd', hours)); const m = move('d'); if (m === null) return;
      f.stuck = f.gap <= nearest(w, f, 'd') + 0.5 && m > -0.12 ? f.stuck + 1 : 0;
      if (f.k < f.k0 - CONFIG.THROWN_BACK / f.step) return back(); // driven off the field
      if (f.md < CONFIG.MORALE_BREAK + 4 || hours > CONFIG.CHARGE_HOURS * 0.7 || f.stuck > CONFIG.STUCK_HOURS) rest();
      return;
    }
    case 'withdraw': // step by step, the enemy at their heels, until they are out of his reach
      if (hours > CONFIG.WITHDRAW_HOURS || !n.a || n.a < 3) return over(w, f, false, bus);
      f.gap += f.follow && hours < CONFIG.WITHDRAW_HOURS * 0.6 ? 1 : 1.8; if (f.follow && f.k > 8) f.k -= 0.9 / f.step; drawUp(w, f, 'a'); if (f.follow) drawUp(w, f, 'd');
      return;
    case 'take': // the last of them around the plaza; who is too weak to hold it has to step back
      if (lost) return back();
      if (hours > 3 && strength(w, f, 'd', D) > strength(w, f, 'a', A) * 0.8 || hours > CONFIG.TAKE_HOURS) { f.k = Math.max(f.edge, f.last - 3 / f.step); f.gain = 0; f.gap = 2; f.told = f.last - 0.5; rest(); }
      return;
    default:
  }
}
function strikeBack(w, f, T, bus) { f.sallied = 1; f.stuck = 0; f.gain = 0; f.gap = closing(w, f, 'd', 0); enter(w, f, 'counter'); if (bus) bus.emit('counter', { front: f.id, a: f.a, d: f.d, to: f.to, x: T.campX, y: T.campY }); }
// Every few ticks: an army on the march goes on as fast as those behind can follow.
export function frontTick(w) {
  if (!w.state.fronts?.length) return;
  for (const f of fronts(w)) {
    if (f.state !== 'march') continue;
    const A = men(w, f, 'a'), wide = f.wide || 3, late = A.filter((p) => { // behind his place in the column, or not in it yet
      const own = Math.max(0, f.at - Math.floor((p.soldier.q || 0) / wide)), [x, y] = place(w, f, own); if (Math.hypot(p.x - x, p.y - y) <= 6) return false;
      const k = stepNear(w, f.way, p.x, p.y), [a, b] = place(w, f, k); return k < own || Math.hypot(p.x - a, p.y - b) > 4;
    }).length;
    if (late <= A.length * 0.4) f.at = Math.min(f.stop, f.at + CONFIG.MARCH_PACE * CONFIG.THINK_EVERY * (A.some((p) => p.soldier.gun) ? CONFIG.ENGINE_PACE : 1));
    if (f.at >= f.stop && late <= A.length * 0.4) { const first = !f.met; f.met = true; f.fought ||= w.tick; enter(w, f, 'barrage'); if (first && men(w, f, 'd').length) { const L = lineOf(w, f, 'd'); w.bus?.emit('battle', { front: f.id, a: f.a, d: f.d, to: f.to, na: A.length, nd: men(w, f, 'd').length, x: L.x | 0, y: L.y | 0 }); } }
  }
  towersShoot(w);
}
export function frontsHour(w, rng, bus) {
  for (const x of w.state.wars || []) {
    if (x.end) continue;
    const mine = fronts(w).filter((f) => f.war === x.id && f.state !== 'home'), A = kingdomById(w, x.a), B = kingdomById(w, x.b), most = Math.min(townsIn(w, A).length, townsIn(w, B).length) >= 3 ? CONFIG.FRONTS_PER_WAR : 1;
    if (mine.length >= most || (x.rest || 0) > w.tick) continue;
    const first = mine.length ? (mine[0].a === x.a ? x.b : x.a) : x.turn || x.a; // a second front is the other side's answer
    if (!openFront(w, x, first, bus, mine.length ? CONFIG.SECOND_ARMY : undefined) && (mine.length || !openFront(w, x, first === x.a ? x.b : x.a, bus))) x.rest = w.tick + TICKS_PER_DAY; // no way there by land: they look again tomorrow
  }
  for (const f of fronts(w).slice()) frontHour(w, f, rng, bus);
}
// A battle saved by an older version of the game, with other lines: everyone goes home from it, and the war goes on.
export function oldFronts(w) { for (const f of fronts(w)) if (!f.bow) Object.assign(f, { k: Math.min(f.way.length - 1, f.posts?.[f.post] ?? f.way.length - 1), bow: none(), hit: { a: none(), d: none() }, gap: f.gap || 6, far: 6, step: 1, air: {}, state: 'home', since: w.tick }); }
