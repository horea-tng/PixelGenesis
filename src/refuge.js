// Those who do not fight (section 19.2, aftermath). Word that an army is gathering against a town comes before the
// army does. Its people pack what they can carry and leave, household after household, along the roads to another
// town of their country, one far from the fighting; without one, to friends abroad; without friends, into the open
// country, where they pitch a camp by the water. The streets they leave are empty but for the soldiers. As guests they
// eat, sleep and work with their hosts, and when the danger is over they go home. If the town has fallen they stay
// where they are. Only on an island with no room left do people keep indoors. And whoever sees an enemy or hears a
// shell come down close by runs, whatever he was doing.
import { CONFIG } from './config.js';
import { hash01 } from './rng.js';
import { WATER, TICKS_PER_DAY, TICKS_PER_HOUR } from './world.js';
import { alive, addLog } from './entities.js';
import { drink, eat, tdee } from './body.js';
import { emote, addMoodlet } from './mind.js';
import { walkable, findPath, wayTo, openLine, follow } from './path.js';
import { buildingsOf, hearthOf, homeSpot, indoors, townById, townColor, fellTree } from './town.js';
import { joinBand, createBand, findWaterNear } from './settlement.js';
import { nightTemp } from './climate.js';
import { cultureOf } from './culture.js';
import { gain } from './materials.js';
import { unload } from './mining.js';
import { kingdomById, enemiesOf } from './kingdoms.js';
import { allied, opinion } from './diplomacy.js';
import { fronts, frontOf, foesOf } from './front.js';
import { lineOf } from './line.js';

const HOUR = TICKS_PER_HOUR;
export const isAway = (w, p) => !!(p.host || p.trek || alive(w, p.ai.carriedBy)?.trek); // who has fled, or rides on the arm of someone who has
const away = (w, b) => b.members.map((id) => alive(w, id)).filter((p) => p && isAway(w, p));

// ---------- the towns ----------
// Once an hour: which towns the war has come to, who leaves, who may go back.
export function refugeHour(w, bus) {
  for (const f of fronts(w)) {
    if (f.state === 'home' || townById(w, f.to)?.kingdom !== f.d) continue;
    const L = lineOf(w, f, 'd');
    for (const b of w.state.bands) {
      if (!b.settled || (b.kingdom !== f.a && b.kingdom !== f.d)) continue;
      const far = Math.hypot(b.campX - L.x, b.campY - L.y) - (b.reach || 8); if (b.id !== f.to && (f.state === 'muster' || far > CONFIG.DANGER_RADIUS)) continue;
      b.alarm ||= { since: w.tick, own: true }; b.alarm.last = w.tick; b.alarm.f = f.id; if (b.alarm.own && (b.kingdom === f.d || far < 0)) { b.alarm.own = false; b.alarm.since = w.tick; } // own: only their own army before the town, nobody marching on it, and no line through its streets
    }
  }
  for (const b of w.state.bands) {
    if (b.alarm && w.tick - b.alarm.last > CONFIG.ALL_CLEAR_HOURS * HOUR) delete b.alarm;
    if (b.alarm && !b.refuge && !b.alarm.own) {
      const seen = buildingsOf(w, b).some((q) => q.built && q.type === 'watchtower'); // the watch sees them gather
      if (w.tick - b.alarm.since >= CONFIG.WARN_HOURS * HOUR * (seen ? 0.5 : 1)) leave(w, b, bus);
    } else if (b.refuge) keep(w, b, bus);
  }
  const guests = new Map(); for (const p of w.people) if (p.host) guests.set(p.host, (guests.get(p.host) || 0) + 1);
  for (const b of w.state.bands) { const n = guests.get(b.id); if (n) b.guests = n; else if (b.guests) delete b.guests; } // more mouths to feed (ai.js)
}
function leave(w, b, bus) {
  const f = frontOf(w, b.alarm.f), to = shelterFor(w, b, f, b) || openCamp(w, b, f), cart = to ? b.store * CONFIG.REFUGE_FOOD_SHARE : 0;
  b.refuge = { to: to ? to[0].id : 0, way: to ? to[1] : null, since: w.tick, back: 0, cart }; b.store -= cart; // the food goes along on the carts
  if (bus) bus.emit('evacuated', { town: b.id, to: b.refuge.to, camp: !!to?.[0].fled, n: b.members.length, x: b.campX, y: b.campY });
}
// Where nobody who flees wants to be: round the lines, along the roads the enemy comes by, by his towns. Tile to price (wayTo).
function perils(w, k) {
  const s = w.size, foes = enemiesOf(w, k), out = new Map(), mark = (x, y, r) => { for (let b = Math.max(0, Math.ceil(y - r)); b <= Math.min(s - 1, y + r); b++) for (let a = Math.max(0, Math.ceil(x - r)); a <= Math.min(s - 1, x + r); a++) { const v = (r - Math.hypot(a - x, b - y)) * 2, i = b * s + a; if (v > (out.get(i) || 0)) out.set(i, v); } };
  for (const f of fronts(w)) if (f.state !== 'home' && (f.d === k || f.a === k)) { const L = lineOf(w, f, 'd'); mark(L.x, L.y, 16); if (f.d === k) for (let n = 0; n < f.way.length; n += 3) mark(f.way[n] % s, (f.way[n] / s) | 0, CONFIG.REFUGE_ROAD); }
  for (const o of w.state.bands) if (o.settled && foes.includes(o.kingdom)) mark(o.campX, o.campY, (o.reach || 8) + CONFIG.REFUGE_ROAD * 0.7);
  return out;
}
// Does a way lead them into the arms of the enemy, once they are out of the town?
const intoThem = (w, way, peril, from) => way.filter((i) => peril.get(i) > 4 && Math.hypot(i % w.size - from.campX, ((i / w.size) | 0) - from.campY) > (from.reach || 8) + 10).length > 8;
// A place for tents around (x, y): dry and rather open ground a short walk from fresh water, not next to anybody, where
// the nights can be borne in a tent.
function campSpot(w, x, y) {
  const s = w.size, t = w.tiles; let best = null, bv = Infinity;
  for (let k = 0; k < CONFIG.CAMP_CANDIDATES; k++) {
    const a = Math.round(x + w.rng.range(-10, 10)), b = Math.round(y + w.rng.range(-10, 10)), i = b * s + a;
    if (a < 8 || b < 8 || a >= s - 8 || b >= s - 8 || !walkable(w, i) || t.waterType[i] !== WATER.NONE || nightTemp(w, i, w.tick) < CONFIG.CAMP_OUT_COLD || w.state.bands.some((o) => Math.hypot(o.campX - a, o.campY - b) < CONFIG.CAMP_OUT_GAP)) continue;
    const water = findWaterNear(w, a, b, CONFIG.CAMP_OUT_WATER); if (!water) continue;
    let v = Math.hypot(water[0] - a, water[1] - b); for (const d of [-3, 0, 3]) for (const e of [-3, 0, 3]) if (t.treeAge[i + e * s + d] || t.waterType[i + e * s + d]) v += 0.6;
    if (v < bv) { bv = v; best = [a, b]; }
  }
  return best;
}
// No town will have them: a camp of their own by fresh water, on the far side of the town from the enemy. It is a band
// without members, with a fire and a store, whose guests they are; it stands as long as they need it (bandDay).
function openCamp(w, b, f) {
  if (!f) return null;
  const L = lineOf(w, f, 'd'), from = Math.atan2(b.campY - L.y, b.campX - L.x), peril = perils(w, b.kingdom);
  for (const d of CONFIG.CAMP_OUT) for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
    const spot = campSpot(w, b.campX + Math.cos(from + turn) * d, b.campY + Math.sin(from + turn) * d);
    if (!spot || Math.hypot(spot[0] - L.x, spot[1] - L.y) < CONFIG.DANGER_ZONE + 4) continue;
    const way = wayTo(w, b.campX, b.campY, spot[0], spot[1], CONFIG.WAY_CAP / 3, peril); if (!way || intoThem(w, way, peril, b)) continue;
    const camp = createBand(w, w.rng, cultureOf(w, b.cultureId), spot[0], spot[1], true);
    Object.assign(camp, { fled: b.id, store: 0, color: townColor(b), era: b.era || 0, shelter: 2 }); // shelter: the tents they bring along
    return [camp, way];
  }
  return null;
}
// Whoever gets there fells the trees nearest to the fire: room for the tents, and wood for the nights.
function glade(w, camp) {
  const s = w.size, near = [];
  for (let y = camp.campY - 5; y <= camp.campY + 7; y++) for (let x = camp.campX - 6; x <= camp.campX + 6; x++) if (x > 0 && y > 0 && x < s && y < s && w.tiles.treeAge[y * s + x]) near.push(y * s + x);
  const far = (i) => Math.hypot(i % s - camp.campX, ((i / s) | 0) - camp.campY - 1);
  near.sort((a, b) => far(a) - far(b) || a - b).slice(0, CONFIG.CAMP_OUT_TREES).forEach((i, n) => { gain(camp, 0, fellTree(w, i, n ? HOUR * 4 : 0)); camp.fuel += 1; });
}
// Where to: a town of their own country, the further from the fighting the better up to a point; then an ally's;
// then one of any country that does not mind them.
function shelterFor(w, b, f, from) {
  const L = f && lineOf(w, f, 'd'), K = kingdomById(w, b.kingdom), foes = enemiesOf(w, b.kingdom), list = [];
  for (const o of w.state.bands) {
    if (o === b || o === from || !o.settled || !o.kingdom || o.members.length < 4 || o.alarm || foes.includes(o.kingdom)) continue;
    const d = Math.hypot(o.campX - from.campX, o.campY - from.campY), safe = L ? Math.hypot(o.campX - L.x, o.campY - L.y) : 99;
    if (d > CONFIG.REFUGE_RANGE || safe < CONFIG.REFUGE_FAR * 0.5) continue;
    const like = o.kingdom === b.kingdom ? 100 : allied(w, b.kingdom, o.kingdom) ? 55 : opinion(w, kingdomById(w, o.kingdom), K).total;
    if (like < CONFIG.REFUGE_SHY) continue;
    list.push([(o.kingdom === b.kingdom ? 100 : like * 0.4) + Math.min(safe, CONFIG.REFUGE_FAR) - d * 0.3, o]);
  }
  list.sort((p, q) => q[0] - p[0] || p[1].id - q[1].id); const peril = perils(w, b.kingdom);
  for (const [, o] of list.slice(0, 3)) { const way = wayTo(w, from.campX, from.campY, o.campX, o.campY, CONFIG.WAY_CAP, peril); if (way && !intoThem(w, way, peril, from)) return [o, way]; }
  return null;
}
function keep(w, b, bus) {
  const R = b.refuge;
  if (R.back) { if (!away(w, b).length || w.tick - R.back > TICKS_PER_DAY * 4) { for (const p of away(w, b)) p.trek = p.host = 0; delete b.refuge; } return; }
  if (!b.alarm) { // the danger is over: home again, the way they came
    const h = townById(w, R.to), way = h && wayTo(w, b.campX, b.campY, h.campX, h.campY, CONFIG.WAY_CAP); if (way) R.way = way;
    if (h) { const n = away(w, b).length, bag = h.fled ? h.store : Math.min(h.store * 0.4, n * CONFIG.BAND_KCAL_PER_HEAD_DAY * 4); h.store -= bag; R.cart += bag; } // their hosts give them something for the road and the first days
    R.back = w.tick; if (bus && R.to) bus.emit('goingHome', { town: b.id, from: R.to, camp: !!h?.fled, x: b.campX, y: b.campY }); return;
  }
  const host = townById(w, R.to);
  if (!R.to || (host && !host.alarm && !enemiesOf(w, b.kingdom).includes(host.kingdom)) || R.look > w.tick) return;
  R.look = w.tick + HOUR * 12; // the war has followed them: on to the next town, if there is one
  const next = shelterFor(w, b, host?.alarm ? frontOf(w, host.alarm.f) : frontOf(w, b.alarm.f), host || b);
  if (!next) return;
  for (const p of away(w, b)) { if (p.host) { p.host = 0; p.trek = 1; } p.ai.path = null; }
  R.to = next[0].id; R.way = next[1]; if (bus) bus.emit('evacuated', { town: b.id, to: R.to, n: b.members.length, x: host?.campX ?? b.campX, y: host?.campY ?? b.campY });
}
// Off to live in another town for good, along a way that leads there.
export function moveTo(w, p, band, way) { joinBand(w, p, band); p.host = 0; p.trek = 0; p.homeId = null; p.ai.task = null; p.ai.path = null; if (way && p.age >= CONFIG.TODDLER_UNTIL) { p.move = { way, end: way.length - 1 }; p.inventory.food = Math.max(p.inventory.food, CONFIG.TRAVEL_KCAL); } } // with bread for the road
// The town is lost (kingdoms.js): whoever got out stays with those who took them in; those still on the road walk on.
// A village cannot feed a city, though: the households there is no room for go home, to live under the new rulers. A
// camp becomes a band of its own, which settles there: a new town of the same country (found in kingdoms.js).
export function lost(w, b, old) {
  const R = b.refuge, host = R && townById(w, R.to);
  if (host) host.store += R.cart; // what is still on the carts gets there with them
  const list = host ? away(w, b) : [], room = host?.fled ? 1e9 : Math.max(CONFIG.REFUGE_STAY, host?.members.length || 0), back = R?.way?.slice().reverse();
  for (const p of list) if (!back || hash01(headOf(w, p), w.tick, 11) * list.length < room) { moveTo(w, p, host, p.host ? null : R.way); addLog(w, p, 'lost_home', { town: b.name, to: host.name }); } else { moveTo(w, p, b, back); addLog(w, p, 'came_home', { town: b.name }); }
  if (host?.fled) { delete host.fled; if (old) host.sentBy = old.id; host.taken = w.tick; } // and nobody comes after them there for a while (SIEGE_REST_DAYS)
  delete b.refuge; delete b.alarm;
}

// ---------- one of them ----------
// The households leave one after another over some hours, each together.
const headOf = (w, p) => { const q = (p.age < 18 && (alive(w, p.motherId) || alive(w, p.fatherId))) || p; return q.spouseId ? Math.min(q.id, q.spouseId) : q.id; };
const moment = (w, p, since) => since + Math.round(hash01(headOf(w, p), since, 7) * CONFIG.PACK_HOURS * HOUR);
function setOut(w, p, home, way) {
  p.trek = way; p.host = 0; p.ai.task = null; p.ai.path = null; p.body.asleep = false; p.left = w.tick;
  if (way > 0) { unload(p, home); emote(p, 'fear'); }
  if (p.age >= 13) for (const id of home.members) { const k = alive(w, id); if (k && k.age < CONFIG.TODDLER_UNTIL && (k.adoptedBy === p.id || (k.motherId === p.id && !k.adoptedBy))) { k.ai.carriedBy = p.id; k.host = 0; } } // the little ones on the arm
}
// Called from think() for everyone who is not at a front: true while the war decides what they do.
export function civilianThink(w, p, rng, home) {
  if (p.move) { // on the way to a new town
    provision(p, null); if (follow(w, p, p.move.way, p.move.end, (p.id % 3) - 1)) p.move = null;
    return true;
  }
  if (!home || (!home.alarm && !home.refuge)) { if (p.host || p.trek) p.host = p.trek = 0; return false; }
  const R = home.refuge;
  if (p.trek) return walkOn(w, p, rng, home, R);
  if (scared(w, p, rng, home)) return true;
  if (!R) return home.alarm.own ? stayIn(w, p, home) : false;
  if (p.host) { if (R.back && w.tick >= moment(w, p, R.back)) { setOut(w, p, home, -1); return true; } return false; }
  if (R.back) { if (p.age < 13 && R.way && Math.hypot(p.x - home.campX, p.y - home.campY) > (home.reach || 8) + 8) { setOut(w, p, home, -1); return true; } return false; } // a child who got down from its mother's arm on the way
  if (!R.to) return stayIn(w, p, home);
  if (w.tick < moment(w, p, R.since)) return false; // packing
  setOut(w, p, home, 1);
  return true;
}
// They eat from the bag or off the carts, drink from their skins, and sleep by the road. When there is no bread left
// they live on berries and on what people give them, always hungry.
function provision(p, R) {
  const b = p.body, most = tdee(p) * CONFIG.MEAL_SHARE;
  if (b.thirst < 50) drink(p);
  if (b.hunger < 70) { if (p.inventory.food > 100) p.inventory.food -= eat(p, Math.min(p.inventory.food, most)); else if (R?.cart > 0) R.cart -= eat(p, Math.min(R.cart, most)); else if (b.hunger < 20) eat(p, most * 0.25); }
  b.rest = Math.max(b.rest, 25); p.ai.task = null; b.asleep = false; p.ai.act = 2.6;
}
function walkOn(w, p, rng, home, R) {
  if (!R?.way || w.tick - (p.left || 0) > TICKS_PER_DAY * 5) { p.trek = 0; return false; }
  if (p.trek > 0 && R.back) { p.trek = -1; p.ai.path = null; }
  provision(p, R);
  if (scared(w, p, rng, home)) return true;
  const out = p.trek > 0, there = out ? townById(w, R.to) : home, near = there && Math.hypot(p.x - there.campX, p.y - there.campY) < CONFIG.PLAZA_RADIUS + 3;
  if (!follow(w, p, R.way, out ? R.way.length - 1 : 0, (p.id % 4) * 0.7 - 1) && !near) return true;
  p.trek = 0; p.ai.path = null;
  const share = R.cart / (home.members.reduce((n, id) => n + (alive(w, id)?.trek ? 1 : 0), 0) + 1); R.cart -= share; if (there) there.store += share; // what is left on the carts goes into the store
  if (out && there) { p.host = there.id; if (there.fled && p.age >= 13) glade(w, there); addMoodlet(w, p, 'fled'); addLog(w, p, there.fled ? 'fled_out' : 'fled', { town: home.name, to: there.name }); } else if (!out) { addMoodlet(w, p, 'came_home'); addLog(w, p, 'came_home', { town: home.name }); }
  return true; // what to do here they decide next time, as guests
}
// Is what someone means to do too close to where the armies of his country are fighting?
export function inDanger(w, p, { x, y }) {
  const k = townById(w, p.bandId)?.kingdom;
  return fronts(w).some((f) => { if ((f.a !== k && f.d !== k) || f.state === 'home' || f.state === 'muster') return false; const L = lineOf(w, f, 'd'); return Math.hypot(L.x - x, L.y - y) < CONFIG.DANGER_ZONE; });
}
// An enemy in sight, or a shell close by: away from it, unless they are safe behind a door. Hunger and thirst are
// stronger in the end: with a battle going on for days, people go for bread and water between the shells.
function scared(w, p, rng, home) {
  let fx = 0, fy = 0, fd = CONFIG.FLEE_SIGHT; const foes = foesOf(w, home.kingdom), [x0, y0, x1, y1] = foes.box, hosts = p.host ? townById(w, p.host)?.kingdom : 0; // the men of those who took them in do them no harm, even when the two countries fall out
  if (p.x > x0 - fd - 1 && p.x < x1 + fd + 1 && p.y > y0 - fd - 1 && p.y < y1 + fd + 1) for (const o of foes) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < fd && o.alive && o.soldier?.k !== hosts) { fd = d; fx = o.x; fy = o.y; } }
  const need = p.body.thirst < 25 || p.body.hunger < 20; if (need && fd > 3) return false;
  for (const q of w.state.blasts || []) if (w.tick - q.t < HOUR * 2) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < fd && d < 7) { fd = d; fx = q.x; fy = q.y; } }
  if (fd >= CONFIG.FLEE_SIGHT) return false;
  const ai = p.ai, s = w.size;
  p.mind.needs.safety = 0;
  if (!p.trek && indoors(w, p) && fd > 1.5) { // not a sound, and they live on what is in the house
    if (need) { drink(p); if (home.store > 0) home.store -= eat(p, Math.min(home.store, tdee(p) * CONFIG.MEAL_SHARE)); }
    if (ai.task?.id === 'sleep' || ai.task?.id === 'hide') return false; ai.task = null; ai.path = null; return true;
  }
  p.run = w.tick + HOUR; p.body.asleep = false; ai.task = null;
  if (ai.path?.length && p.fled > w.tick) return true;
  if (!p.emote) emote(p, 'fear');
  for (let k = 0; k < 7; k++) {
    const a = Math.atan2(p.y - fy, p.x - fx) + rng.range(-0.35, 0.35) * (k + 1), d = rng.range(6, 10), x = Math.round(p.x + Math.cos(a) * d), y = Math.round(p.y + Math.sin(a) * d), i = y * s + x;
    if (x < 2 || y < 2 || x >= s - 2 || y >= s - 2 || !walkable(w, i) || w.tiles.building[i] > 0) continue;
    ai.path = openLine(w, p.x, p.y, x + 0.5, y + 0.5) ? [i] : findPath(w, p.x, p.y, x, y, 900); ai.pathGoal = -1;
    if (ai.path) { p.fled = w.tick + HOUR * 2; break; }
  }
  return true;
}
// Nowhere to go: they stay in their houses and come out for bread and water only.
function stayIn(w, p, home) {
  const f = frontOf(w, home.alarm?.f), t = p.ai.task, b = p.body;
  if (!f || f.state === 'muster' || b.hunger < 45 || b.thirst < 45 || (t && ['hide', 'eat', 'drink', 'sleep', 'warm', 'care_sick'].includes(t.id))) return false;
  const h = hearthOf(w, home, p); if (!h) return false;
  const [x, y] = homeSpot(h);
  p.ai.task = { id: 'hide', x, y, hours: 3, phase: 'go', inside: true }; p.ai.path = null;
  return false;
}
