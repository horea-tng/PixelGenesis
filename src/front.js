// Fronts (section 19.1): how a war is fought. The side whose turn it is picks an enemy town. Its men gather outside
// their own, march on it along the road and draw up a line across from the one the defenders have dug in: at the
// border first, then where the houses begin or on the town wall, last around the plaza. A general on each side
// decides how it is fought. The attackers go over after a barrage, around a wing, or starve the town out behind their
// guns; the defenders hold, strike back, give way step by step, or stay to the last man. Courage falls with every
// man lost: a line that has lost it is given up, an army that has lost it goes home, and then it is the other's turn.
// Nobody is told where to walk one by one: the line gives everyone his place, and he goes there.
import { CONFIG } from './config.js';
import { ENGINES } from './data.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER } from './world.js';
import { alive, ageOf, addLog } from './entities.js';
import { healthOf, eat, drink, tdee } from './body.js';
import { walkable, findPath, wayTo, stepNear, openLine, follow } from './path.js';
import { eraOf, townById, rampart } from './town.js';
import { canPay, pay } from './materials.js';
import { skill } from './skills.js';
import { armsOf, reachOf, blowOf, hitOf, guardOf, handOut } from './items.js';
import { kingdomById, townsIn, enemiesOf, able } from './kingdoms.js';
import { kingdomAt } from './land.js';
import { towersShoot } from './battle.js';

const HOUR = TICKS_PER_HOUR, SIDES = ['a', 'd'];
const GAP = [5, 5, 5.5, 5.5, 5.5, 7, 7.5, 8.2, 8.2]; // tiles of no man's land between the lines, by age: what bows, muskets and rifles bridge
export const fronts = (w) => (w.state.fronts ||= []);
export const frontOf = (w, id) => (id ? fronts(w).find((f) => f.id === id) || null : null);
// the states in which a side stands in its line and its guns may speak
export const inLine = (f, side) => f.state === 'barrage' || f.state === 'charge' || f.state === 'regroup' || f.state === 'counter' || (side === 'd' && f.state === 'march');
const gapOf = (f) => f.gap + (f.plan === 'siege' && f.post < f.posts.length - 1 ? CONFIG.SIEGE_GAP : 0); // out of bowshot, as long as his guns do the work
const place = (w, f, k) => { const i = f.way[Math.max(0, Math.min(f.way.length - 1, Math.round(k)))]; return [i % w.size + 0.5, ((i / w.size) | 0) + 0.5]; };
const turn = (a) => (a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a);

// ---------- who serves where ----------
// Every soldier by front and by country, in the order of the register. Dropped (w.roll = null) whenever somebody is
// called up or posted, so it is always what a world just loaded would make of it.
function roll(w) {
  if (w.roll) return w.roll;
  const r = (w.roll = { at: new Map(), of: new Map() }), put = (m, k, p) => { const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); };
  for (const p of w.people) if (p.soldier) { put(r.at, p.soldier.f || 0, p); put(r.of, p.soldier.k, p); }
  return r;
}
const serving = (w, f, side) => (roll(w).at.get(f.id) || []).filter((p) => p.alive && p.soldier?.f === f.id && p.soldier.side === side);
export const men = (w, f, side) => serving(w, f, side).filter((p) => !p.soldier.o); // those at the front, without the ones on the road there or home
export function foesOf(w, k) { const out = [], of = roll(w).of; for (const e of enemiesOf(w, k)) for (const p of of.get(e) || []) if (p.alive && p.soldier?.k === e) out.push(p); return out; }
function post(w, p, f, side, o) { Object.assign(p.soldier, { f: f?.id || 0, side: f ? side : null, o: o || 0, gun: null, cover: false, still: 0, x: undefined }); p.ai.path = null; w.roll = null; }
function discharge(w, p) { p.soldier = null; w.roll = null; }
const might = (list) => list.reduce((s, p) => s + blowOf(p) * hitOf(p) * (1 + guardOf(p)) * (0.5 + p.health / 200) * (1 + skill(p, armsOf(p).shot ? 'archery' : 'melee') / 40) + (p.soldier?.gun ? ENGINES[p.soldier.gun.e].blow / 14 : 0), 0);

// Once a day, and when a war breaks out: every town at war calls up its men, arms them and sends them where they
// are needed. A town the enemy is marching on calls up every man it has.
export function armyDay(w, only = null) {
  for (const band of w.state.bands) {
    if (only && !only.includes(band.kingdom)) continue;
    const members = band.members.map((id) => alive(w, id)).filter(Boolean), foes = band.settled && band.kingdom ? enemiesOf(w, band.kingdom) : [];
    if (!foes.length) { for (const p of members) if (p.soldier && !frontOf(w, p.soldier.f)) discharge(w, p); continue; }
    const besieged = fronts(w).some((f) => f.to === band.id && f.state !== 'home'), policy = kingdomById(w, band.kingdom)?.policy;
    const list = members.filter((p) => able(w, p) && !p.host && !p.trek).sort((a, b) => !!b.soldier - !!a.soldier || ageOf(w, a) - ageOf(w, b) || a.id - b.id); // who serves goes on serving
    const n = Math.min(list.length, Math.ceil(members.length * (besieged ? CONFIG.LEVY_SHARE : CONFIG.ARMY_SHARE * ({ conquer: 1.5, peace: 0.6 }[policy] || 1))));
    for (let k = 0; k < list.length; k++) {
      const p = list[k];
      if (k >= n) { if (p.soldier && !p.soldier.f) discharge(w, p); continue; }
      if (!p.soldier) { p.soldier = { k: band.kingdom, f: 0, side: null, o: 0 }; w.roll = null; addLog(w, p, 'drafted', {}); p.ai.task = null; p.ai.path = null; }
    }
    handOut(w, band, members); // the armoury opens for them
    send(w, band, list.slice(0, n).filter((p) => p.soldier && !p.soldier.f && p.health > CONFIG.HURT_HEALTH + 5));
    // the wagons: rations for those of them who are at a front
    for (const p of list) if (p.soldier?.f && band.store > 0) { const want = Math.max(0, tdee(p) * CONFIG.ARMY_RATION_DAYS - p.inventory.food), take = Math.min(want, band.store * 0.1); p.inventory.food += take; band.store -= take; }
  }
}
// To their own town if it is the one under attack, else to the front that needs them most; one in four stays home.
function send(w, band, free) {
  const list = fronts(w).filter((f) => (f.a === band.kingdom || f.d === band.kingdom) && f.state !== 'home' && f.state !== 'take'), own = list.find((f) => f.to === band.id);
  free.forEach((p, k) => {
    if (own) return post(w, p, own, 'd', 0);
    if (k % 4 === 3) return;
    let best = null, bv = Infinity;
    for (const f of list) {
      const side = f.a === band.kingdom ? 'a' : 'd', at = townById(w, side === 'a' ? f.from : f.to), d = at ? Math.hypot(at.campX - band.campX, at.campY - band.campY) : Infinity, n = serving(w, f, side).length;
      if (d > CONFIG.ARMY_REACH || n >= CONFIG.FRONT_MAX || f.roads[band.id] === null) continue;
      const v = d + n * 1.2 - (side === 'd' ? 25 : 0); if (v < bv) { bv = v; best = [f, side, at]; }
    }
    if (!best) return;
    const [f, side, at] = best;
    if (at.id !== band.id && f.roads[band.id] === undefined) f.roads[band.id] = wayTo(w, band.campX, band.campY, at.campX, at.campY, CONFIG.WAY_CAP); // one road for all who come from there
    if (at.id !== band.id && !f.roads[band.id]) return;
    post(w, p, f, side, at.id === band.id ? 0 : 'come');
  });
}

// ---------- a front is opened, and closed ----------
// Which town to go for: a near one, a weak one, one that was theirs, the capital.
function openFront(w, x, a, bus) {
  const d = a === x.a ? x.b : x.a, A = kingdomById(w, a), D = kingdomById(w, d), taken = new Set(fronts(w).filter((f) => f.state !== 'home').flatMap((f) => [f.from, f.to]));
  const list = (b) => b.members.map((id) => alive(w, id)).filter((p) => p && !p.host && !p.trek && able(w, p)), pairs = [], strong = new Map([...townsIn(w, A), ...townsIn(w, D)].map((b) => { const l = list(b); return [b.id, { n: l.length, v: might(l) }]; }));
  const men0 = (b) => strong.get(b.id).n, join = (K, b, share) => townsIn(w, K).reduce((s, o) => s + (Math.hypot(o.campX - b.campX, o.campY - b.campY) > CONFIG.ARMY_REACH ? 0 : strong.get(o.id).v * (o === b ? 1 : share)), 0); // a town and those near enough to send it men
  for (const from of townsIn(w, A)) for (const to of townsIn(w, D)) {
    const far = Math.hypot(from.campX - to.campX, from.campY - to.campY);
    if (far > CONFIG.ARMY_REACH || taken.has(to.id) || taken.has(from.id) || w.tick - (to.taken ?? -1e9) < CONFIG.SIEGE_REST_DAYS * TICKS_PER_DAY) continue;
    if (join(A, from, 0.7) < join(D, to, 0.5) * CONFIG.ATTACK_ODDS || strong.get(from.id).n < 2) continue; // against such odds they rather wait at home
    pairs.push([far + men0(to) * 0.5 - men0(from) * 0.4 - (to.lostBy === a ? 16 : 0) - (D.capital === to.id ? 4 : 0), from, to]);
  }
  pairs.sort((p, q) => p[0] - q[0] || p[1].id - q[1].id || p[2].id - q[2].id);
  for (const [, from, to] of pairs.slice(0, 4)) {
    const way = wayTo(w, from.campX, from.campY, to.campX, to.campY, CONFIG.WAY_CAP);
    if (!way || way.length < 9) continue;
    const f = {
      id: (w.state.nextFrontId = (w.state.nextFrontId || 0) + 1), war: x.id, a, d, from: from.id, to: to.id, way, roads: {}, posts: [], post: 0, wp: -1, at: 0, stop: 0, state: 'muster', since: w.tick, start: w.tick,
      gap: GAP[Math.max(eraOf(from), eraOf(to))], plan: null, guard: null, wing: 1, tries: 0, ma: CONFIG.MORALE_START, md: CONFIG.MORALE_START, na: 0, nd: 0, la: 0, ld: 0, ga: 0, gd: 0,
    };
    let k = 1; while (k < way.length * 0.35 && Math.hypot(...place(w, f, k).map((v, n) => v - [from.campX, from.campY][n])) < (from.reach || 8) + 2.5) k++;
    f.at = k;
    fronts(w).push(f);
    armyDay(w, [a, d]);
    makePosts(w, f);
    f.at = Math.max(1, Math.min(k, f.posts[0] - Math.round(f.gap) - 9)); // out of reach of the enemy's line, if need be on their own plaza
    for (const s of SIDES) { drawUp(w, f, s); f[`n${s}`] = men(w, f, s).length; }
    if (bus) bus.emit('frontOpened', { front: f.id, a, d, from: from.id, to: to.id, x: from.campX, y: from.campY });
    return f;
  }
  return null;
}
// Where the defenders make a stand, the outermost first, as steps of the way.
function makePosts(w, f) {
  const T = townById(w, f.to), n = f.way.length, off = (k) => { const [x, y] = place(w, f, k); return Math.hypot(x - T.campX - 0.5, y - T.campY - 0.5); };
  const ring = rampart(T), wall = ring.length ? Math.round(Math.hypot(ring[0] % w.size - T.campX, ((ring[0] / w.size) | 0) - T.campY)) : 0, R = wall || Math.ceil(T.reach || 8) + 3, inside = (r) => { let k = n - 1; while (k > 0 && off(k - 1) <= r) k--; return k; }; // from here on the way stays within r of the plaza
  const strange = (k) => { const o = kingdomAt(w, f.way[Math.max(0, Math.min(n - 1, Math.round(k)))]); return o && o !== f.a && o !== f.d; }, clear = (k) => { while (k < n - 4 && (strange(k) || strange(k - f.gap))) k++; return k; }; // not in the streets of a third country the way leads through
  const least = Math.min(n - 3, Math.round(f.gap) + 1), edge = clear(Math.max(inside(R), Math.ceil(n * 0.45))), last = Math.max(edge + 4, inside(CONFIG.PLAZA_RADIUS + 2.4)), list = [];
  const odds = might(men(w, f, 'd')) / Math.max(1, might(men(w, f, 'a'))), border = f.way.findIndex((i) => kingdomAt(w, i) === f.d);
  if (odds > 0.45 && border >= 0 && off(border) > R + 10) list.push(clear(border + 2)); // strong enough to meet them at the border
  list.push(edge, last);
  f.posts = []; for (const k of list) if (k <= n - 1 && k >= least && (!f.posts.length || k >= f.posts[f.posts.length - 1] + 4)) f.posts.push(k);
  if (!f.posts.length) f.posts.push(Math.max(1, n - 5));
  f.wp = wall && edge === inside(R) ? f.posts.indexOf(edge) : -1;
}
function stopAt(w, f) { const L = lineOf(w, f, 'a'); return Math.max(1, Math.min(f.posts[Math.min(f.post, f.posts.length - 1)] - 1, stepNear(w, f.way, L.x, L.y))); }
// The fighting here is over: whoever is far from home walks back the way he came.
function over(w, f, won, bus) {
  const x = w.state.wars.find((o) => o.id === f.war);
  if (x && !x.end) { x.turn = won ? f.a : f.d; x.rest = w.tick + CONFIG.FRONT_REST_HOURS * HOUR; } // the winner goes on, the loser may be struck back
  f.state = 'home'; f.since = w.tick; f.won = won;
  for (const p of serving(w, f, 'a')) if (p.soldier.o !== 'home') sendHome(w, p, f);
  for (const p of serving(w, f, 'd')) if (p.soldier.o !== 'home') sendHome(w, p, f);
  const T = townById(w, f.to); if (bus) bus.emit('frontClosed', { front: f.id, a: f.a, d: f.d, to: f.to, won, la: f.la, ld: f.ld, houses: T ? (w.state.wrecks || []).filter((o) => o.tick > f.start && Math.hypot(o.x - T.campX, o.y - T.campY) < (T.reach || 8) + 4).length : 0, x: T?.campX, y: T?.campY });
}
function sendHome(w, p, f) { const s = p.soldier; s.o = 'home'; s.leg = 0; s.cover = false; if (s.gun && f.state !== 'home') hand(w, f, p); s.gun = f.state === 'home' ? s.gun : null; p.ai.path = null; }
// The gun of a man who falls or leaves goes to the nearest one beside him.
function hand(w, f, p) {
  const s = p.soldier; let best = null, bd = 6;
  for (const o of men(w, f, s.side)) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (o !== p && !o.soldier.gun && d < bd) { bd = d; best = o; } }
  if (best) { best.soldier.gun = { ...s.gun, load: Math.max(s.gun.load, w.tick + HOUR) }; best.soldier.x = undefined; }
  s.gun = null;
}
// A man falls: the army loses heart, more when it was the one who led it.
export function fell(w, p) {
  const s = p.soldier, f = s && frontOf(w, s.f);
  if (!f || f.state === 'home' || !s.side) return;
  f[`l${s.side}`]++; f[`m${s.side}`] -= CONFIG.MORALE_DEAD * 100 / Math.max(7, f[`n${s.side}`]);
  if (f[`g${s.side}`] === p.id) { f[`m${s.side}`] -= 10; f[`g${s.side}`] = 0; }
  if (s.gun) hand(w, f, p);
}

// ---------- the line ----------
// Its middle; the axis from the defenders towards the attackers; and, close to a town, the circle around the plaza it
// is bent along (R, C). m: on which side of it one's own rear is.
export function lineOf(w, f, side) {
  const T = townById(w, f.to), gather = side === 'a' && f.state === 'muster', k = gather ? f.at : f.posts[Math.min(f.post, f.posts.length - 1)], [x, y] = place(w, f, k), C = [T.campX + 0.5, T.campY + 0.5], r = Math.hypot(x - C[0], y - C[1]), round = !gather && r > 1 && r < (T.reach || 8) + 9;
  let ux = (x - C[0]) / (r || 1), uy = (y - C[1]) / (r || 1);
  if (!round) { const a = place(w, f, k - 7), b = place(w, f, k + 7), d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > 0.5) { ux = (a[0] - b[0]) / d; uy = (a[1] - b[1]) / d; } }
  const g = side === 'a' && !gather ? gapOf(f) : 0;
  return { x: x + ux * g, y: y + uy * g, ux, uy, m: side === 'a' ? 1 : -1, R: round ? r + g : 0, C, turn: Math.atan2(uy, ux) };
}
// The ground around a spot that can be walked without crossing water or houses, without a long way round, and which
// does not belong to a country that has nothing to do with it (unless the whole battle is fought there).
function openGround(w, f, x, y, r, home = true) {
  const s = w.size, t = w.tiles, cx = x | 0, cy = y | 0, ours = (i) => { const o = kingdomAt(w, i); return !o || o === f.a || o === f.d; };
  const ok = (a, b) => { if (a < 2 || b < 2 || a >= s - 2 || b >= s - 2) return false; const i = b * s + a; return t.building[i] <= 0 && !t.fire[i] && t.road[i] !== 3 && (t.waterType[i] === WATER.NONE || t.road[i] > 0) && walkable(w, i) && (!home || ours(i)); };
  let from = -1;
  for (let q = 0; q <= 6 && from < 0; q++) for (let b = -q; b <= q && from < 0; b++) for (let a = -q; a <= q; a++) if (Math.max(Math.abs(a), Math.abs(b)) === q && ok(cx + a, cy + b)) { from = (cy + b) * s + cx + a; break; }
  const seen = new Map(from < 0 ? [] : [[from, 0]]), out = new Set(); // the steps there
  for (const [i, d] of seen) { const a = i % s, b = (i / s) | 0; if (d <= Math.hypot(a - cx, b - cy) * 1.6 + 7) out.add(i); for (const [u, v] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) if (Math.abs(u - cx) <= r && Math.abs(v - cy) <= r && !seen.has(v * s + u) && ok(u, v)) seen.set(v * s + u, d + 1); }
  return home && out.size < 40 ? openGround(w, f, x, y, r, false) : out;
}
// n places along a line, the middle ones first, in rows one behind another; each a little out of true, so that it
// looks like men and not like a fence.
function places(w, f, L, ground, taken, n, { gap = 1, depth = 1.1, rows = 1, back = 0, wave = 0.25, wide = CONFIG.LINE_WIDE } = {}) {
  const s = w.size, out = [], dug = (w.state.works || []).filter((q) => q.k === 'trench' && q.q === f[L.m > 0 ? 'a' : 'd']), max = L.R ? Math.min(wide / 2, L.R * 2.7) : wide / 2, per = Math.ceil(n / rows);
  for (let r = 0; out.length < n && r < rows + 5; r++) for (let q = 0, c = 0; c < per && out.length < n; q++) {
    const along = ((q & 1 ? -1 : 1) * ((q + 1) >> 1) + (r & 1 ? 0.5 : 0)) * gap; if (Math.abs(along) > max) break;
    const b = (back + r * depth + Math.sin(along * 0.55 + f.id * 1.7) * wave) * L.m, a = L.R ? L.turn + along / L.R : 0;
    let x = L.R ? L.C[0] + Math.cos(a) * (L.R + b) : L.x - L.uy * along + L.ux * b, y = L.R ? L.C[1] + Math.sin(a) * (L.R + b) : L.y + L.ux * along + L.uy * b;
    const old = dug.find((q) => Math.abs(q.x + 0.5 - x) < 1.6 && Math.abs(q.y + 0.5 - y) < 1.6 && !taken.has(q.y * s + q.x)); if (old) { x = old.x; y = old.y; } // a trench that is there already
    const i = (y | 0) * s + (x | 0);
    if (!ground.has(i) || taken.has(i)) continue;
    taken.add(i); c++; out.push({ x: x | 0, y: y | 0, j: along, r });
  }
  return out;
}
// Everyone of a side gets his place: shields and blades before the bows; muskets shoulder to shoulder; rifles further
// apart and dug in; the guns behind, the tanks among them; on a town wall whoever can shoot stands on top of it.
function drawUp(w, f, side) {
  const all = men(w, f, side), L = lineOf(w, f, side), T = townById(w, f.to), s = w.size, era = eraOf(townById(w, side === 'a' ? f.from : f.to) || T);
  f[`d${side}`] = w.tick;
  if (!all.length) return;
  const ground = openGround(w, f, L.x, L.y, 27), taken = new Set(), lateral = (p) => (L.R ? turn(Math.atan2(p.y - L.C[1], p.x - L.C[0]) - L.turn) * L.R : (p.x - L.x) * -L.uy + (p.y - L.y) * L.ux);
  const put = (group, spots) => {
    const from = new Map(group.map((p) => [p, lateral(p)])); group.sort((p, q) => from.get(p) - from.get(q) || p.id - q.id); spots.sort((p, q) => p.j - q.j || p.r - q.r);
    group.forEach((p, k) => {
      const at = spots.length ? spots[Math.min(spots.length - 1, Math.floor(k * spots.length / group.length))] : { x: L.x | 0, y: L.y | 0, j: 0, r: 0 }, a = L.turn + (L.R ? at.j / L.R : 0);
      Object.assign(p.soldier, { x: at.x, y: at.y, j: Math.round(at.j * 10) / 10, r: at.r, up: !!at.up, fx: -L.m * Math.cos(a), fy: -L.m * Math.sin(a) });
    });
  };
  const gun = (p) => p.soldier.gun && ENGINES[p.soldier.gun.e], guns = all.filter((p) => gun(p) && !gun(p).armour), tanks = all.filter((p) => gun(p)?.armour), rest = all.filter((p) => !gun(p)), P = (n, o) => places(w, f, L, ground, taken, n, o);
  let shots = rest.filter((p) => armsOf(p).shot), blades = rest.filter((p) => !armsOf(p).shot), deep = 1;
  if (side === 'a' && f.state === 'muster') { deep = Math.ceil(rest.length / 6); put(rest, P(rest.length, { gap: 1.3, depth: 1.3, rows: deep, wave: 0 })); } else if (side === 'd' && f.post === f.wp) {
    const up = rampart(T).filter((i) => w.tiles.road[i] === 3).map((i) => ({ x: i % s, y: (i / s) | 0, j: turn(Math.atan2(((i / s) | 0) + 0.5 - L.C[1], i % s + 0.5 - L.C[0]) - L.turn) * L.R, r: 0, up: true })).filter((o) => Math.abs(o.j) < CONFIG.LINE_WIDE / 2).sort((p, q) => Math.abs(p.j) - Math.abs(q.j) || p.j - q.j);
    const top = shots.splice(0, up.length); put(top, up.slice(0, Math.max(top.length, Math.min(up.length, top.length * 2))).filter((_, k, l) => l.length < top.length * 2 || k % 2 === 0));
    blades = blades.concat(shots); put(blades, P(blades.length, { back: 1.8, rows: Math.ceil(blades.length / 14) })); deep = 2;
  } else if (era < 5) {
    const rb = Math.ceil(blades.length / 14), rs = Math.ceil(shots.length / 16), siege = side === 'a' && f.plan === 'siege' && L.R ? 1.7 : 1;
    put(blades, P(blades.length, { rows: rb, gap: siege })); put(shots, P(shots.length, { rows: rs, gap: siege, back: rb ? rb * 1.1 + 0.3 : 0 })); deep = rb + rs;
  } else {
    deep = rest.length > (era < 7 ? 15 : 18) ? 2 : 1;
    put(rest, P(rest.length, era < 7 ? { rows: deep, wave: 0.4 } : { rows: deep, gap: 1.5, depth: 2.2, wave: 0.95 })); if (era >= 7) deep *= 2;
  }
  put(guns, P(guns.length, { gap: 4.2, back: deep * 1.1 + 2.2, wave: 0.4 }));
  put(tanks, P(tanks.length, { gap: 5.3, back: side === 'a' ? 0.6 : 2, wave: 0.8 }));
  // those who will go round a wing: the third nearest to it
  if (side === 'a' && f.plan === 'flank' && f.state !== 'muster') { rest.sort((p, q) => (q.soldier.j - p.soldier.j) * f.wing || p.id - q.id).forEach((p, k) => { p.soldier.wing = k < rest.length / 3 ? f.wing : 0; }); }
}

// ---------- the generals ----------
const lead = (p) => skill(p, 'leadership') * 2 + p.renown * 0.1 + (p.traits.includes('born_leader') ? 10 : 0) + (p.traits.includes('brave') ? 4 : 0) + (p.traits.includes('veteran') ? 4 : 0) - (p.traits.includes('cowardly') ? 6 : 0) - (p.soldier.gun ? 9 : 0) + (p.job === 'leader' ? 8 : 0); // the head of a town leads its men himself
function command(w, f, side) { const l = men(w, f, side); f[`g${side}`] = l.length ? l.reduce((a, b) => (lead(b) > lead(a) ? b : a)).id : 0; }
// How each of them means to fight: after his nature, the odds, what guns he has and what stands before him.
function decide(w, f, rng) {
  const A = men(w, f, 'a'), D = men(w, f, 'd'), a = might(A), d = might(D), odds = a / Math.max(1, d), T = townById(w, f.to), G = w.byId.get(f.ga), H = w.byId.get(f.gd), is = (p, ...l) => l.filter((x) => p?.traits?.includes(x)).length;
  const pick = (o) => Object.entries(o).map(([k, v]) => [v + rng.range(0, 1), k]).sort((x, y) => y[0] - x[0])[0][1], guns = A.filter((p) => p.soldier.gun).length;
  f.plan = pick({ assault: (odds > 1.6 ? 1.3 : 0.6) + is(G, 'wrathful', 'brave', 'bloodthirsty', 'ambitious') * 0.8, flank: A.length < 9 ? -9 : 0.9 + is(G, 'genius', 'schemer', 'wise', 'deceitful', 'creative') * 0.8, siege: !guns ? -9 : 0.3 + guns * 0.2 + (T.wall?.length ? 0.9 : 0) + (odds < 1 ? 0.5 : 0) + is(G, 'patient', 'paranoid', 'perfectionist', 'cowardly') * 0.8 });
  f.guard = pick({ hold: 1, sally: d > a * 0.85 ? 0.7 + is(H, 'brave', 'wrathful', 'ambitious', 'bloodthirsty') * 0.8 : -9, elastic: odds > 1.3 ? 0.8 + is(H, 'patient', 'wise', 'kind', 'cowardly') * 0.8 : -1, stand: 0.2 + (kingdomById(w, f.d)?.capital === T.id ? 0.6 : 0) + is(H, 'loyal', 'brave', 'born_leader', 'paranoid') * 0.6 });
  const L = lineOf(w, f, 'a'), ground = openGround(w, f, L.x, L.y, 24); let left = 0; for (const i of ground) left += Math.sign((i % w.size - L.x) * -L.uy + (((i / w.size) | 0) - L.y) * L.ux); f.wing = left >= 0 ? 1 : -1; // round the side with more open ground
  for (const [s, p] of [['a', G], ['d', H]]) f[`m${s}`] = Math.min(96, CONFIG.MORALE_START + (p ? Math.min(14, skill(p, 'leadership') * 1.2) + is(p, 'brave', 'born_leader', 'charismatic') * 4 : -6) + (eraOf(townById(w, f.from)) - eraOf(T)) * (s === 'a' ? 3 : -3));
}
// Catapults, cannons or tanks, as many as the army is big and the town can pay for.
function giveGuns(w, f, side) {
  const band = townById(w, side === 'a' ? f.from : f.to), era = eraOf(band), kinds = Object.keys(ENGINES).filter((e) => ENGINES[e].from <= era && ENGINES[e].to >= era && !(side === 'd' && ENGINES[e].salvo)), L = men(w, f, side);
  if (!kinds.length) return;
  const crew = L.filter((p) => !p.soldier.gun && p.job !== 'leader' && p.id !== f[`g${side}`]).sort((p, q) => skill(p, 'melee') + skill(p, 'archery') - skill(q, 'melee') - skill(q, 'archery') || p.id - q.id);
  for (let k = L.filter((p) => p.soldier.gun).length, n = Math.min(CONFIG.ENGINES_MAX, Math.floor(L.length / (side === 'a' ? CONFIG.ENGINE_PER : CONFIG.ENGINE_GUARD))); k < n && crew.length; k++) {
    const e = kinds[(k + f.id) % kinds.length], E = ENGINES[e];
    const cost = [E.wood || 0, 0, E.metal || 0]; if (!canPay(band, cost)) break;
    pay(band, cost);
    crew.shift().soldier.gun = { e, load: w.tick + Math.round(w.rng.range(1, 1 + E.every) * HOUR), fired: 0 };
  }
}

// ---------- the course of a battle ----------
function enter(w, f, state) {
  f.state = state; f.since = w.tick;
  if (state === 'march') { // in threes, the general before them, the guns behind
    const L = men(w, f, 'a').sort((p, q) => !!p.soldier.gun - !!q.soldier.gun || (q.id === f.ga) - (p.id === f.ga) || p.id - q.id); L.forEach((p, k) => { p.soldier.q = p.soldier.gun ? Math.ceil(L.findIndex((o) => o.soldier.gun) / 3) * 3 + (k - L.findIndex((o) => o.soldier.gun)) * 3 + 1 : k; });
    f.stop = stopAt(w, f); drawUp(w, f, 'd'); return;
  }
  for (const p of men(w, f, 'a')) p.soldier.wp = 0;
  drawUp(w, f, 'a'); drawUp(w, f, 'd');
}
// The most courage a side can still find: the thinner its line has become, by the dead and by the wounded, the less.
const heart = (w, f, s) => 96 - CONFIG.MORALE_LOST * 100 * Math.max(0, 1 - men(w, f, s).length / Math.max(1, f[`n${s}`]));
// The defenders give up a line and go back to the next one.
function giveGround(w, f, bus) {
  const [x, y] = place(w, f, f.posts[Math.min(f.post, f.posts.length - 1)]);
  f.post++; f.tries = 0; f.md = Math.min(heart(w, f, 'd'), Math.max(f.md, 20) + 20); f.ma = Math.min(heart(w, f, 'a'), f.ma + 8);
  if (bus && men(w, f, 'd').length) bus.emit('lineBroken', { front: f.id, a: f.a, d: f.d, to: f.to, left: Math.max(0, f.posts.length - f.post), x: x | 0, y: y | 0 });
  if (f.post >= f.posts.length) { // the town is lost; they fight on around the plaza, or save themselves
    enter(w, f, 'take');
    if (f.guard !== 'stand') for (const p of men(w, f, 'd')) if (townById(w, f.to)?.refuge?.way) discharge(w, p); else if (p.bandId !== f.to) sendHome(w, p, f);
    return;
  }
  const A = men(w, f, 'a'), L = lineOf(w, f, 'a'), far = A.reduce((s, p) => s + Math.hypot(p.x - L.x, p.y - L.y), 0) / (A.length || 1);
  f.stop = stopAt(w, f);
  if (far < CONFIG.FALL_BACK) { enter(w, f, 'barrage'); f.walk = w.tick + 20 * HOUR; return; } // side by side to the next line
  const m = A.reduce((s, p) => [s[0] + p.x / A.length, s[1] + p.y / A.length], [0, 0]); // or in a column again
  f.at = Math.min(f.stop, stepNear(w, f.way, m[0], m[1])); enter(w, f, 'march');
}
// Once an hour: what each side does next.
function frontHour(w, f, rng, bus) {
  const x = w.state.wars.find((o) => o.id === f.war), T = townById(w, f.to), B = townById(w, f.from), hours = (w.tick - f.since) / HOUR;
  if (f.state === 'home') { if (hours > 40 || !serving(w, f, 'a').length && !serving(w, f, 'd').length) { for (const s of SIDES) for (const p of serving(w, f, s)) post(w, p, null); fronts(w).splice(fronts(w).indexOf(f), 1); } return; }
  if (!T || T.kingdom === f.a) return over(w, f, true, bus);
  if (!x || x.end || !B || B.kingdom !== f.a || T.kingdom !== f.d) return over(w, f, false, x?.end ? null : bus);
  const A = men(w, f, 'a'), D = men(w, f, 'd'), n = { a: A.length, d: D.length }, quiet = f.state === 'barrage' || f.state === 'regroup' || f.state === 'muster' || f.state === 'march';
  for (const s of SIDES) {
    f[`n${s}`] = Math.max(f[`n${s}`], n[s] + f[`l${s}`]);
    if (!f[`g${s}`] || !w.byId.get(f[`g${s}`])?.alive || w.byId.get(f[`g${s}`]).soldier?.f !== f.id) command(w, f, s);
    const list = s === 'a' ? A : D;
    if (list.some((p) => p.soldier.x === undefined) || (quiet && w.tick - f[`d${s}`] > CONFIG.LINE_REFORM_HOURS * HOUR && f.state !== 'muster')) { if (!(s === 'a' && f.state === 'march')) drawUp(w, f, s); }
    f[`m${s}`] = Math.min(heart(w, f, s), f[`m${s}`] + (quiet ? CONFIG.MORALE_REST : 0) - (list.length && list.filter((p) => p.body.hunger < 25).length > list.length / 3 ? 2 : 0) - (s === 'd' && f.plan === 'siege' && f.state === 'barrage' ? CONFIG.MORALE_REST * 1.3 : 0));
  }
  const lost = f.ma < CONFIG.MORALE_ROUT || n.a < Math.min(CONFIG.ATTACK_MIN, f.na * 0.3), back = () => { if (bus) bus.emit('armyBroken', { front: f.id, a: f.a, d: f.d, to: f.to, x: A[0] ? A[0].x | 0 : T.campX, y: A[0] ? A[0].y | 0 : T.campY }); over(w, f, false, bus); };
  const last = f.post >= f.posts.length - 1, breaks = last && f.guard === 'stand' ? 8 : CONFIG.MORALE_BREAK + (f.guard === 'elastic' ? 14 : 0) - (last ? 14 : 0), gone = !n.d || f.md < breaks || (n.d < f.nd * 0.22 && n.d * 2 < n.a);
  switch (f.state) {
    case 'muster': {
      const here = A.filter((p) => Math.hypot(p.x - p.soldier.x, p.y - p.soldier.y) < 3.5).length, coming = serving(w, f, 'a').length - n.a;
      if (hours < CONFIG.MUSTER_HOURS || (hours < CONFIG.MUSTER_MAX && (here < n.a * 0.7 || coming > n.a * 0.5 || n.a < CONFIG.ATTACK_MIN))) return;
      if (n.a < CONFIG.ATTACK_MIN || might(A) < might(D) * CONFIG.ATTACK_ODDS) { over(w, f, false, null); x.rest = w.tick + HOUR * 4; return; } // nobody to march with, or against such odds: let them come
      command(w, f, 'a'); command(w, f, 'd'); giveGuns(w, f, 'a'); giveGuns(w, f, 'd'); makePosts(w, f); decide(w, f, rng);
      if (bus) bus.emit('armyMarches', { front: f.id, a: f.a, d: f.d, to: f.to, n: n.a, plan: f.plan, x: B.campX, y: B.campY });
      return enter(w, f, 'march');
    }
    case 'march': if (lost || hours > 70) return back(); if (gone && f.at >= f.stop - 2) giveGround(w, f, bus); return;
    case 'barrage':
      if (lost) return back();
      if (gone) return giveGround(w, f, bus);
      if (f.walk > w.tick) { if (A.filter((p) => Math.hypot(p.x - p.soldier.x, p.y - p.soldier.y) < 3).length < n.a * 0.6) f.since = w.tick; else f.walk = 0; } // the line is still moving up
      if (hours >= (A.some((p) => p.soldier.gun || armsOf(p).shot) ? CONFIG.BARRAGE_HOURS[f.plan] : 4)) { f.tries++; enter(w, f, 'charge'); if (bus) bus.emit('assault', { front: f.id, a: f.a, d: f.d, to: f.to, first: f.tries === 1, x: T.campX, y: T.campY }); }
      return;
    case 'charge':
      if (gone) return giveGround(w, f, bus);
      if (lost) return back();
      if (f.ma < CONFIG.MORALE_BREAK || hours > CONFIG.CHARGE_HOURS) enter(w, f, 'regroup');
      return;
    case 'regroup':
      if (lost || (f.tries >= CONFIG.CHARGES && hours > 3)) return back();
      if (gone) return giveGround(w, f, bus);
      if (hours > 2 && hours < 4 && (f.guard === 'sally' || f.guard === 'stand') && f.md > 58 && might(D) > might(A) * 1.1) { enter(w, f, 'counter'); if (bus) bus.emit('counter', { front: f.id, a: f.a, d: f.d, to: f.to, x: T.campX, y: T.campY }); return; }
      if (hours > CONFIG.REGROUP_HOURS) enter(w, f, 'barrage');
      return;
    case 'counter': // the defenders have left their trench and are at the attackers' throats
      if (lost || f.ma < CONFIG.MORALE_BREAK - 8) return back();
      if (f.md < CONFIG.MORALE_BREAK + 4 || hours > 7) enter(w, f, 'regroup');
      return;
    case 'take': if (lost || hours > CONFIG.TAKE_HOURS) back(); return;
    default:
  }
}
// Every few ticks: an army on the march goes on as fast as those behind can follow.
export function frontTick(w) {
  if (!w.state.fronts?.length) return;
  for (const f of fronts(w)) {
    if (f.state !== 'march') continue;
    const A = men(w, f, 'a'), late = A.filter((p) => { // behind his place in the column, or not in it yet
      const own = Math.max(0, f.at - Math.floor((p.soldier.q || 0) / 3)), [x, y] = place(w, f, own); if (Math.hypot(p.x - x, p.y - y) <= 6) return false;
      const k = stepNear(w, f.way, p.x, p.y), [a, b] = place(w, f, k); return k < own || Math.hypot(p.x - a, p.y - b) > 4;
    }).length;
    if (late <= A.length * 0.4) f.at = Math.min(f.stop, f.at + CONFIG.MARCH_PACE * CONFIG.THINK_EVERY * (A.some((p) => p.soldier.gun) ? CONFIG.ENGINE_PACE : 1));
    if (f.at >= f.stop && late <= A.length * 0.4 && men(w, f, 'd').length) { const first = !f.met; f.met = true; enter(w, f, 'barrage'); if (first) { const L = lineOf(w, f, 'd'); w.bus?.emit('battle', { front: f.id, a: f.a, d: f.d, to: f.to, na: A.length, nd: men(w, f, 'd').length, x: L.x | 0, y: L.y | 0 }); } }
  }
  towersShoot(w);
}
export function frontsHour(w, rng, bus) {
  for (const x of w.state.wars || []) {
    if (x.end) continue;
    const mine = fronts(w).filter((f) => f.war === x.id && f.state !== 'home'), A = kingdomById(w, x.a), B = kingdomById(w, x.b), most = Math.min(townsIn(w, A).length, townsIn(w, B).length) >= 3 ? CONFIG.FRONTS_PER_WAR : 1;
    if (mine.length >= most || (x.rest || 0) > w.tick) continue;
    const first = mine.length ? (mine[0].a === x.a ? x.b : x.a) : x.turn || x.a; // a second front is the other side's answer
    if (!openFront(w, x, first, bus) && (mine.length || !openFront(w, x, first === x.a ? x.b : x.a, bus))) x.rest = w.tick + TICKS_PER_DAY; // no way there by land: they look again tomorrow
  }
  for (const f of fronts(w).slice()) frontHour(w, f, rng, bus);
}

// ---------- one soldier ----------
// To a place near by over open ground or round what is in the way; to one far off along the way of the army. True when there.
function step(w, p, f, x, y, run) {
  const ai = p.ai, d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y), goal = y * w.size + x;
  if (run) p.run = w.tick + CONFIG.THINK_EVERY * 2;
  if (d < (f && p.soldier.up ? 0.3 : 0.8)) { ai.path = null; return true; } // on the wall, not beside it
  if (d > 16 && f) { follow(w, p, f.way, stepNear(w, f.way, x, y), (p.id % 3) - 1); return false; }
  if (ai.pathGoal === goal && (ai.path?.length || ai.pause > w.tick)) return false;
  ai.path = openLine(w, p.x, p.y, x + 0.5, y + 0.5) ? [goal] : findPath(w, p.x, p.y, x, y, 2500); ai.pathGoal = goal;
  if (!ai.path) ai.pause = w.tick + CONFIG.NO_WAY_PAUSE;
  return false;
}
function nearestFoe(w, p, R) { let best = null, bd = R; for (const o of foesOf(w, p.soldier.k)) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < bd && o.health >= CONFIG.DOWNED_HEALTH) { bd = d; best = o; } } return best && [best, bd]; }
// Up to an enemy as close as the weapon needs it.
function closeIn(w, p, [foe, d]) { p.soldier.still = 0; p.soldier.cover = false; if (d <= (armsOf(p).shot ? 3 : Math.max(1.1, reachOf(p) * 0.75))) { p.ai.path = null; return; } step(w, p, null, foe.x | 0, foe.y | 0, true); }
// In his place in the line: he faces the enemy and digs himself in.
function hold(w, p, f, s, run) {
  if (s.x === undefined) return;
  if (!step(w, p, f, s.x, s.y, run)) { s.still = 0; s.cover = false; return; }
  s.still = (s.still || 0) + CONFIG.THINK_EVERY;
  if (Math.abs(s.fx) > 0.25) p.dir = s.fx > 0 ? 1 : -1;
  if (s.up) s.cover = true; else if (!s.cover && !s.gun && f.state !== 'muster' && s.still > CONFIG.DIG_HOURS * HOUR * (0.6 + (p.id % 7) * 0.12)) s.cover = digIn(w, p, f, s);
}
// Stakes, wicker baskets of earth, a trench with sandbags; a barricade in the streets of a town.
function digIn(w, p, f, s) {
  const i = s.y * w.size + s.x, t = w.tiles, L = (w.state.works ||= []);
  if (!w.dug) { w.dug = new Set(L.map((q) => q.y * w.size + q.x)); }
  if (w.dug.has(i)) return true;
  if (t.building[i] > 0 || t.waterType[i] !== WATER.NONE) return true;
  const era = eraOf(townById(w, p.bandId) || {}), streets = f.post >= f.posts.length - 1;
  if (t.road[i] && !streets) return true;
  if (s.r > 0 && (streets || era < 6)) return true; // the first row builds it, the others stand behind it
  L.push({ x: s.x, y: s.y, k: streets ? 'barricade' : era < 5 ? 'stakes' : era < 6 ? 'gabion' : 'trench', a: Math.round(Math.atan2(s.fy, s.fx) * 100) / 100, t: w.tick, q: s.k }); w.dug.add(i);
  if (L.length > CONFIG.WORKS_MAX) { L.shift(); w.dug = null; }
  return true;
}
// The wagons behind an army: water, and bread out of the store of the town it set out from.
function feed(w, p, f, band) {
  const b = p.body, home = townById(w, p.soldier.side === 'a' ? f.from : f.to) || band;
  if (b.thirst < 45) drink(p);
  if (b.hunger < 45) { if (p.inventory.food > 100) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * 0.5)); else if (home.store > 0) home.store -= eat(p, Math.min(home.store, tdee(p) * 0.5)); }
  b.rest = Math.max(b.rest, 35); // they sleep in turns
}
// Called from think(): true while the war decides what he does, false to let him live his day.
export function soldierThink(w, p, rng, band) {
  const s = p.soldier;
  if (!s) return false;
  if (!band || band.kingdom !== s.k) { discharge(w, p); return false; }
  const f = frontOf(w, s.f), ai = p.ai, b = p.body;
  if (!f) { // a guard at home goes about his day until an enemy comes near
    if (s.f) post(w, p, null);
    const foe = b.hunger > 20 && b.thirst > 20 && nearestFoe(w, p, CONFIG.ARMY_SIGHT);
    if (!foe) return false;
    ai.task = null; b.asleep = false; closeIn(w, p, foe); return true;
  }
  feed(w, p, f, band);
  if (b.hunger < 10 || b.thirst < 10) return false; // the wagons are empty: everyone for himself
  ai.task = null; b.asleep = false; ai.act = 2.6;
  if (s.o === 'home') return homeward(w, p, f, s, band);
  if (healthOf(p) < CONFIG.HURT_HEALTH) { f[`m${s.side}`] -= CONFIG.MORALE_DEAD * 45 / Math.max(7, f[`n${s.side}`]); for (const q of b.injuries) q.bandaged = true; sendHome(w, p, f); return true; } // out of the line, to the surgeon, and home on his own feet
  if (s.o === 'come') { const road = f.roads[band.id]; if (!road || follow(w, p, road, road.length - 1, (p.id % 3) - 1, true)) { s.o = 0; ai.path = null; } return true; }
  const a = s.side === 'a', near = (R) => nearestFoe(w, p, R), blade = !armsOf(p).shot;
  if (a && f.state === 'march') { if (follow(w, p, f.way, Math.max(0, Math.round(f.at) - Math.floor((s.q ?? p.id % 30) / 3)), ((s.q ?? p.id) % 3 - 1) * 0.95, true)) ai.path = null; return true; }
  if (s.x === undefined) return true; // the general has not placed him yet
  const goes = a ? f.state === 'charge' : f.state === 'counter';
  if (f.state === 'take') { // around the plaza, or after whoever is still there
    const T = townById(w, f.to), foe = near(9), k = p.id * 2.399, r = CONFIG.PLAZA_RADIUS - 0.6 + (p.id % 5) * 0.8; if (foe) closeIn(w, p, foe); else step(w, p, f, Math.round(T.campX + Math.cos(k) * r), Math.round(T.campY + Math.sin(k) * r), a);
    return true;
  }
  if (goes && !(s.gun && !ENGINES[s.gun.e].armour)) {
    if (s.wing && s.wp < 2) { // round the wing first, then into their side
      const L = lineOf(w, f, 'd'), along = s.wing * (Math.min(CONFIG.LINE_WIDE, f.nd * 0.9) / 2 + 6), back = s.wp ? -3 : gapOf(f) * 0.6, t = L.R ? L.turn + along / L.R : 0, r = L.R + back;
      const x = L.R ? L.C[0] + Math.cos(t) * r : L.x - L.uy * along + L.ux * back, y = L.R ? L.C[1] + Math.sin(t) * r : L.y + L.ux * along + L.uy * back;
      if (step(w, p, null, x | 0, y | 0, true) || Math.hypot(x - p.x, y - p.y) < 3 || ai.pause > w.tick) { s.wp++; if (s.wp === 2 && f.turned !== f.since) { f.turned = f.since; f.md -= 9; } } // seeing them at one's back costs heart
      return true;
    }
    const foe = near(s.wing ? 13 : 6.5);
    if (foe) closeIn(w, p, foe); else step(w, p, null, Math.round(s.x + s.fx * gapOf(f)), Math.round(s.y + s.fy * gapOf(f)), true);
    s.cover = false; return true;
  }
  const foe = blade || f.state === 'charge' || f.state === 'counter' ? near(blade ? 4 : 1.8) : null; // whoever gets this close is met before the line
  if (foe && !s.up && !s.gun) closeIn(w, p, foe); else hold(w, p, f, s, inLine(f, s.side));
  return true;
}
// Home again: back along the way of the army, then along the road from his own town.
function homeward(w, p, f, s, band) {
  if (w.tick - f.since < HOUR * 5) p.run = w.tick + CONFIG.THINK_EVERY * 2;
  const road = f.roads[band.id], own = (s.side === 'a' ? f.from : f.to) === band.id, off = (p.id % 5 - 2) * 0.8;
  if (!s.leg) { if (s.side !== 'a' || follow(w, p, f.way, 0, off)) s.leg = 1; if (!own || s.side === 'a') return true; }
  if (own || !road || follow(w, p, road, 0, off)) discharge(w, p);
  return true;
}
