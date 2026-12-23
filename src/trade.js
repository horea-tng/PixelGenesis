// Trade (sections 13 and 17 to 19; Decision 2026-12-23 Ships and trade). Every town has a price for everything: dear
// is what it is short of, cheap what lies about. Its ships and carts take what it has too much of to whoever lacks it
// and bring home what it lacks itself, one load for another and the rest for gold. Nothing is made out of nothing:
// what one town gains has left another, and a ship that goes down takes its load along. Money is gold, the very units
// its miners bring home (band.ores.gold; Decision 2026-12-23 Gold is money): it goes to other towns for goods, to the
// builders as wages (band.purse, what the people have in their pockets) and comes back at the market and as taxes. A
// rich town buys its timber, stone and metal instead of waiting for them, buys fine things, pays more than others, so
// that merchants come from far away, pays its builders and draws people. Countries that trade think
// better of each other; at war, under an embargo or out of plain hatred nobody sails. The boats of a dock fish.
import { CONFIG } from './config.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER, dateOf } from './world.js';
import { hash01 } from './rng.js';
import { search, wayTo, walkable } from './path.js';
import { GOODS, canPay, pay, refund, target } from './materials.js';
import { buildingsOf, eraOf, townById, poorSoil } from './town.js';
import { cultureOf, placeName } from './culture.js';
import { kingdomById, townsIn } from './kingdoms.js';
import { tie, tieOf, nudge, warOf, warsOf, opinion } from './diplomacy.js';

const KCAL = CONFIG.BAND_KCAL_PER_HEAD_DAY;
// What is traded: what a unit is worth in coin where there is just enough of it, and the room it takes. Food goes by the day's food of one person.
export const TRADED = { food: [1, 0.2], wood: [1, 1], stone: [1, 1], metal: [4, 1], iron: [2, 1], copper: [2, 1], tin: [2, 1], coal: [1.5, 1], silver: [4, 0.5], gems: [12, 0.2], mythril: [14, 0.5], adamantine: [14, 0.5], wares: [3, 0.5] };
const LIST = Object.keys(TRADED), ORE = new Set(['iron', 'copper', 'tin', 'coal', 'silver', 'gems', 'mythril', 'adamantine', 'gold']);
// What sails and what rolls in each age: tiles a tick, room, how far from home it goes, and its bill in wood, stone and metal.
export const SHIPS = [
  { id: 'raft', speed: 0.07, room: 14, reach: 60, cost: [12, 0, 0] }, { id: 'boat', speed: 0.09, room: 22, reach: 100, cost: [18, 0, 0] }, { id: 'galley', speed: 0.12, room: 34, reach: 160, cost: [30, 0, 2] },
  { id: 'merchantman', speed: 0.12, room: 48, reach: 220, cost: [40, 0, 3] }, { id: 'cog', speed: 0.13, room: 64, reach: 320, cost: [50, 0, 4] }, { id: 'galleon', speed: 0.16, room: 95, reach: 1e4, cost: [75, 0, 8] },
  { id: 'steamer', speed: 0.2, room: 150, reach: 1e4, cost: [45, 0, 45] }, { id: 'freighter', speed: 0.22, room: 210, reach: 1e4, cost: [5, 0, 100] }, { id: 'container', speed: 0.25, room: 320, reach: 1e4, cost: [0, 0, 150] },
];
export const CARTS = [
  { id: 'porter', speed: 0.07, room: 6, reach: 40, cost: [0, 0, 0] }, { id: 'donkey', speed: 0.08, room: 12, reach: 60, cost: [4, 0, 0] }, { id: 'oxcart', speed: 0.08, room: 20, reach: 75, cost: [10, 0, 1] },
  { id: 'oxcart', speed: 0.09, room: 24, reach: 90, cost: [10, 0, 1] }, { id: 'wagon', speed: 0.1, room: 30, reach: 100, cost: [14, 0, 2] }, { id: 'wagon', speed: 0.11, room: 36, reach: 110, cost: [14, 0, 2] },
  { id: 'wagon', speed: 0.12, room: 44, reach: 120, cost: [14, 0, 4] }, { id: 'lorry', speed: 0.2, room: 70, reach: 160, cost: [0, 0, 25] }, { id: 'semi', speed: 0.23, room: 110, reach: 200, cost: [0, 0, 40] },
];
export const kindOf = (s) => (s.sea ? SHIPS : CARTS)[s.kind];
export const fleet = (w) => (w.state.ships ||= []);
export const fleetOf = (w, town) => fleet(w).filter((s) => s.home === town.id);
export const lanes = (w) => (w.state.lanes ||= {});

// ---------- what a town has, wants and pays ----------
export const stock = (b, g) => (g === 'food' ? b.store / KCAL : ORE.has(g) ? b.ores?.[g] || 0 : b[g] || 0);
export function put(b, g, n) {
  if (g === 'food') b.store += n * KCAL; else if (ORE.has(g)) (b.ores ||= {})[g] = (b.ores[g] || 0) + n; else b[g] = (b[g] || 0) + n;
}
export const goldOf = (b) => b.ores?.gold || 0; // the treasury of a town: all the gold in its store
export const addGold = (b, n) => put(b, 'gold', n);
const count = (b, book, goods) => GOODS.forEach((g, k) => { if (goods[g]) (b[book] ||= [0, 0, 0])[k] += goods[g]; }); // what was bought and sold of what one builds with
export function wanted(b, g) {
  const n = b.members.length, era = eraOf(b), k = GOODS.indexOf(g), fine = 1 + CONFIG.RICH_TASTE * rich(b); // the rich want more of what is fine
  if (k >= 0) return target(b, k);
  if (g === 'food') return n * (b.keep || CONFIG.FOOD_KEEP_DAYS);
  if (g === 'wares') return n * CONFIG.WARES_PER_PERSON * fine;
  if (g === 'gems' || g === 'silver') return n * CONFIG.GEMS_PER_PERSON * fine;
  if (g === 'mythril' || g === 'adamantine') return era >= 2 && era <= 5 ? n * CONFIG.GEMS_PER_PERSON * fine : 0; // for the arms of the great
  return n * CONFIG.ORE_PER_PERSON * (g === 'coal' ? (era >= 6 ? 1 : 0.1) : g === 'tin' ? (era === 1 ? 0.5 : 0) : era >= (g === 'copper' ? 1 : 2) ? 1 : 0);
}
export const priceOf = (b, g) => TRADED[g][0] * (1 + CONFIG.RICH_PAYS * rich(b)) * Math.max(CONFIG.PRICE_LOW, Math.min(CONFIG.PRICE_HIGH, ((wanted(b, g) + 4) / (stock(b, g) + 4)) ** CONFIG.PRICE_SWING));
const spare = (b, g, own) => Math.max(0, stock(b, g) - wanted(b, g) * (g === 'food' ? 1 : own ? CONFIG.TRADE_KEEP_OWN : CONFIG.TRADE_KEEP)); // nobody gives away the bread they will need
const short = (b, g) => Math.max(0, wanted(b, g) - stock(b, g));
// What a takes to b and brings back, at b's prices: from where it is cheap to where it is dear, the best bargain first,
// as long as there is room and the other can pay. Towns of one country just help each other out: no money changes hands.
// load, purse: what is on board when they really meet.
export function bargain(a, b, room, load = null, purse = goldOf(a)) {
  const own = a.kingdom === b.kingdom;
  const fill = (from, to, has, not = {}) => {
    const o = { goods: {}, sum: 0, win: 0 }; let left = room;
    for (const [g, more] of LIST.map((g) => [g, priceOf(to, g) / priceOf(from, g)]).filter(([g, r]) => !not[g] && r > (load && from === a ? 0 : CONFIG.TRADE_MARGIN)).sort((p, q) => q[1] - p[1])) {
      const n = Math.min(short(to, g), has(g), left / TRADED[g][1]); if (n < 1) continue;
      o.goods[g] = n; left -= n * TRADED[g][1]; o.sum += n * priceOf(b, g); o.win += n * priceOf(to, g) * (1 - 1 / more);
    }
    return o;
  };
  const out = fill(a, b, (g) => (load ? load[g] || 0 : spare(a, g, own))), back = fill(b, a, (g) => spare(b, g, own), load || out.goods); // nothing goes there and back again
  if (!own) {
    const cut = (o, most) => { if (o.sum <= most) return; const f = most / o.sum; for (const g of Object.keys(o.goods)) o.goods[g] *= f; o.sum = most; o.win *= f; };
    cut(out, back.sum + Math.min(goldOf(b), CONFIG.DEAL_GOLD + goldOf(b) * CONFIG.DEAL_SHARE)); cut(back, out.sum + purse); // nobody spends a treasure in a day
  }
  return { out: out.goods, back: back.goods, sold: out.sum, bought: back.sum, win: out.win + back.win };
}
export const worth = (cargo) => Object.entries(cargo).reduce((s, [g, n]) => s + n * TRADED[g][0], 0);

// ---------- money ----------
export const wealthOf = (w, k) => townsIn(w, k).reduce((s, b) => s + goldOf(b), 0);
export const rich = (b) => Math.min(1, goldOf(b) / (b.members.length * CONFIG.RICH_GOLD + 1)); // 0 poor, 1 as rich as makes a difference
// A merchant's shift: the townspeople buy what craftsmen and ships have brought, with the gold they have earned, and it goes back into the treasury.
export function market(b) {
  const n = Math.min((b.wares || 0) * CONFIG.MARKET_SHARE, CONFIG.MARKET_WARES); if (n) b.wares -= n; // never the whole stall
  const paid = Math.min(b.purse || 0, n * priceOf(b, 'wares')); if (paid) { b.purse -= paid; addGold(b, paid); }
}
// Craftsmen and factory hands make wares: of timber or metal that lies idle, else fewer, of clay, wool and hides.
export function craft(b, n) {
  const k = [0, 2].find((q) => b[GOODS[q]] > target(b, q) + 1);
  if (k !== undefined) pay(b, k ? [0, 0, 1] : [1, 0, 0]);
  b.wares = Math.min((b.wares || 0) + (k === undefined ? n / 2 : n), b.members.length * CONFIG.WARES_MAX + 10);
}
// Builders who are paid work better: how much faster this many hours go.
export function wages(b, hours) {
  const n = hours * CONFIG.WAGE; if (goldOf(b) < b.members.length * CONFIG.WAGE_FROM + n) return 1;
  addGold(b, -n); b.purse = (b.purse || 0) + n; return CONFIG.WAGE_WORK;
}

// ---------- who trades with whom ----------
let known = { t: -1, w: null, m: new Map() };
// Why two countries do not trade: null when they do.
export function refusal(w, a, b) {
  if (a === b) return null;
  if (warOf(w, a, b)) return 'war';
  const T = tieOf(w, a, b); if (T?.embargo) return 'embargo'; if (T?.pact) return null; // a word given is kept, whatever they think of each other
  if (known.t !== w.tick || known.w !== w) known = { t: w.tick, w, m: new Map() };
  const key = a < b ? a * 1e5 + b : b * 1e5 + a; let r = known.m.get(key);
  if (r === undefined) { const A = kingdomById(w, a), B = kingdomById(w, b); known.m.set(key, r = !A?.alive || !B?.alive ? 'gone' : Math.min(opinion(w, A, B).total, opinion(w, B, A).total) < CONFIG.TRADE_REFUSED ? 'hatred' : null); }
  return r;
}
export function embargo(w, a, b, bus) { const T = tie(w, a, b); T.embargo = true; delete T.pact; nudge(w, a, b, -CONFIG.EMBARGO_MOOD); if (bus) bus.emit('embargo', { a, b }); }
export function tradePact(w, a, b, bus) { const T = tie(w, a, b); delete T.embargo; T.pact = true; nudge(w, a, b, CONFIG.EMBARGO_MOOD); if (bus) bus.emit('tradePact', { a, b }); }

// ---------- the ways ----------
// Water a ship can sail: the sea and lakes, not rivers. Ways are sought over the water as it lies in summer; a ship
// looks for itself whether there is ice: steamers go through what stops a sail, later ships through more.
export const sails = (w, i) => { const t = w.tiles; return t.building[i] === -1 && !t.road[i] && (t.waterType[i] === WATER.SALT || (t.waterType[i] === WATER.FRESH && !t.waterFlow[i])); };
const iced = (w, i, s) => w.tiles.ice[i] > CONFIG.ICE_STOPS + Math.max(0, s.kind - 5) * CONFIG.ICE_BREAKS;
const open = (w, way, s) => way.every((i, k) => !iced(w, i, s) && (!k || clear(w, way[k - 1], i, (j) => !iced(w, j, s))));
export const docksOf = (w, b) => buildingsOf(w, b).filter((d) => d.type === 'dock' && d.built);
const xy = (w, i) => [i % w.size + 0.5, ((i / w.size) | 0) + 0.5];
// Where ships lie at a dock: the open water round it, the farthest from its door first.
export function berths(w, d) {
  const s = w.size, door = d.door ?? (d.y + 3) * s + d.x + 1, out = [], far = (i) => Math.hypot(i % s - door % s, ((i / s) | 0) - ((door / s) | 0));
  for (let y = d.y - 1; y <= d.y + 3; y++) for (let x = d.x - 1; x <= d.x + 3; x++) if (x >= 0 && y >= 0 && x < s && y < s && sails(w, y * s + x)) out.push(y * s + x);
  return out.sort((a, b) => far(b) - far(a) || a - b);
}
function clear(w, a, b, ok) {
  const s = w.size, ax = a % s, ay = (a / s) | 0, dx = b % s - ax, dy = ((b / s) | 0) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
  for (let k = 1; k < n; k++) if (!ok(Math.round(ay + dy * k / n) * s + Math.round(ax + dx * k / n))) return false;
  return true;
}
// Over the sea from tile a to tile b, well off the shore where there is room: the corners of the way.
function seaWay(w, a, b) {
  const s = w.size, wet = (i) => sails(w, i), gx = b % s, gy = (b / s) | 0;
  const cold = (i) => (w.tiles.temperature[i] < CONFIG.LANE_COLD ? 2 : 0), cost = (i) => (!wet(i) ? Infinity : cold(i) + (!wet(i - 1) || !wet(i + 1) || !wet(i - s) || !wet(i + s) ? 3 : !wet(i - 2) || !wet(i + 2) || !wet(i - 2 * s) || !wet(i + 2 * s) ? 1.7 : 1)); // rather round than where the sea freezes
  const path = search(w, a, (i) => i === b, cost, CONFIG.LANE_NODES, (i) => { const dx = Math.abs(i % s - gx), dy = Math.abs(((i / s) | 0) - gy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); });
  if (!path) return null;
  const out = [a];
  for (let k = 0, at = a; k < path.length;) { let far = k; for (let q = k + 1; q < path.length && q < k + 60; q++) { const top = Math.max(cost(at), cost(path[q])); if (clear(w, at, path[q], (i) => cost(i) <= top)) far = q; } out.push(at = path[far]); k = far + 1; }
  return out;
}
// Which water a dock lies on: the sea and big lakes are one (0), a pond is known by its first tile, null without open water.
const POND = 300;
function waterOf(w, d) {
  const s = w.size, a = berths(w, d)[0]; if (a === undefined) return null;
  const pond = [a], seen = new Set(pond); let low = a;
  for (let k = 0; k < pond.length; k++) { if (pond.length >= POND) return 0; low = Math.min(low, pond[k]); for (const j of [pond[k] - 1, pond[k] + 1, pond[k] - s, pond[k] + s]) if (!seen.has(j) && sails(w, j)) { seen.add(j); pond.push(j); } }
  return low;
}
const lengthOf = (w, way) => way.reduce((s, i, k) => (k ? s + Math.hypot(i % w.size - way[k - 1] % w.size, ((i / w.size) | 0) - ((way[k - 1] / w.size) | 0)) : 0), 0);
let looked = 0; // ways searched for this hour
// The way from one dock to another, or from plaza to plaza, found once and kept: null when there is none, undefined while they are still looking.
function laneOf(w, sea, a, b) {
  const L = lanes(w), key = `${sea ? 's' : 'r'}${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`, from = a.id < b.id ? a : b, to = from === a ? b : a; let l = L[key];
  const ends = sea ? [berths(w, from)[0], berths(w, to)[0]] : [from, to].map((o) => o.campY * w.size + o.campX);
  if (l && (l.way ? l.way[0] !== ends[0] || l.way[l.way.length - 1] !== ends[1] : w.tick - l.t > CONFIG.LANE_AGAIN_DAYS * TICKS_PER_DAY)) l = null;
  if (!l) {
    if (looked >= CONFIG.LANES_AN_HOUR) return undefined;
    looked++;
    const way = ends.includes(undefined) || (sea && waterOf(w, from) !== waterOf(w, to)) ? null : sea ? seaWay(w, ...ends) : wayTo(w, from.campX, from.campY, to.campX, to.campY, CONFIG.LANE_NODES);
    l = L[key] = { way, len: way ? Math.round(lengthOf(w, way)) : 0, t: w.tick };
  }
  return l.way && { way: from === a ? l.way.slice() : l.way.slice().reverse(), len: l.len, l };
}

// ---------- a ship and its voyage ----------
// States: port (at home), load, out, deal (in the other port), back, fish, held (nothing goes on), sink.
function launch(w, home, sea, bus, dock = null, trade = true) {
  const kind = eraOf(home), row = (sea ? SHIPS : CARTS)[kind], [x, y] = dock ? xy(w, berths(w, dock)[0]) : [home.campX + 0.5, home.campY + 0.5];
  if (trade) pay(home, row.cost);
  const s = { id: (w.state.nextShip = (w.state.nextShip || 0) + 1), sea, kind, home: home.id, k: home.kingdom, dock: dock?.id, trade, x, y, left: false, state: 'port', until: w.tick + CONFIG.PORT_TICKS, cargo: {}, purse: 0, trips: 0, earned: 0, name: trade && sea ? placeName(cultureOf(w, home.cultureId) || w.state.cultures[0], w.rng) : null, built: w.tick };
  fleet(w).push(s); if (trade) firstOf(w, s, bus);
  return s;
}
function firstOf(w, s, bus) { // the first of its kind in a country is news
  const k = kingdomById(w, s.k), id = kindOf(s).id; if (!k || (k.fleet ||= []).includes(id)) return;
  k.fleet.push(id); if (bus && s.sea) bus.emit('firstShip', { kingdom: k.id, kind: id, x: s.x, y: s.y });
}
// A new age, a new ship: the old one is broken up when it lies at home and the new one can be paid.
function renew(w, s, home, bus) {
  const era = eraOf(home), row = (s.sea ? SHIPS : CARTS)[era], old = kindOf(s); if (s.kind >= era) return;
  if (s.trade && row.id !== old.id) { if (!canPay(home, row.cost)) return; refund(home, old.cost, CONFIG.SHIP_SALVAGE); pay(home, row.cost); }
  s.kind = era; if (s.trade) firstOf(w, s, bus);
}
// To the best bargain within reach.
function setOut(w, s, home) {
  const kind = kindOf(s), dock = s.sea && buildingsOf(w, home).find((d) => d.id === s.dock), deals = [], ports = s.sea ? null : new Set(docksOf(w, home).map((d) => d.id)), L = lanes(w);
  const byShip = (b) => docksOf(w, b).some((d) => [...ports].some((id) => L[`s${Math.min(id, d.id)}:${Math.max(id, d.id)}`]?.way)); // what can go by sea is left to the ships, which carry more
  for (const b of w.state.bands) {
    if (b === home || !b.settled || !b.members.length || b.alarm || b.refuge || !b.kingdom || refusal(w, home.kingdom, b.kingdom)) continue;
    const far = Math.hypot(b.campX - home.campX, b.campY - home.campY), T = tieOf(w, home.kingdom, b.kingdom);
    if (far > kind.reach * (T?.pact ? 1.5 : 1) * (1 + CONFIG.RICH_REACH * rich(b)) || (s.sea && !docksOf(w, b).length)) continue;
    const d = bargain(home, b, kind.room); if (d.win < CONFIG.TRADE_WORTH) continue;
    deals.push({ b, d, score: d.win * (b.kingdom === home.kingdom ? CONFIG.TRADE_AT_HOME : T?.pact ? 1.5 : 1) * (ports && byShip(b) ? 0.3 : 1) / (far / kind.speed / TICKS_PER_DAY * 2 + 0.5) });
  }
  deals.sort((p, q) => q.score - p.score || p.b.id - q.b.id);
  for (const { b, d } of deals.slice(0, 4)) for (const to of s.sea ? docksOf(w, b).sort((p, q) => Math.hypot(p.x - dock.x, p.y - dock.y) - Math.hypot(q.x - dock.x, q.y - dock.y) || p.id - q.id) : [b]) {
    const lane = laneOf(w, s.sea, s.sea ? dock : home, to);
    if (lane === undefined) return false; // tomorrow they know more
    if (!lane || (s.sea && !open(w, lane.way, s))) continue; // nobody sets out into the ice
    for (const [g, n] of Object.entries(d.out)) { put(home, g, -n); s.cargo[g] = n; }
    if (b.kingdom !== home.kingdom) { s.purse = Math.min(goldOf(home), CONFIG.DEAL_GOLD + goldOf(home) * CONFIG.DEAL_SHARE, Math.max(0, d.bought - d.sold) * 1.25); addGold(home, -s.purse); }
    Object.assign(lane.l, { used: w.tick, k: home.kingdom, sum: (lane.l.sum || 0) * CONFIG.TRADE_FADES + d.sold + d.bought }); // for the map of the trade routes
    const spot = s.sea ? berths(w, to) : []; // whoever comes lies beside those who are there already
    Object.assign(s, { to: b.id, way: spot.length > 2 ? [...lane.way, spot[1 + s.id % Math.min(3, spot.length - 1)]] : lane.way, n: 0, state: 'load', idle: 0, until: w.tick + CONFIG.LOAD_TICKS });
    return true;
  }
  return false;
}
// In the other port: what one lacks for what the other lacks, the rest in gold.
function deal(w, s, home, b, bus) {
  const d = bargain(home, b, kindOf(s).room, s.cargo, s.purse), net = home.kingdom !== b.kingdom ? d.sold - d.bought : 0, sum = d.sold + d.bought;
  for (const [g, n] of Object.entries(d.out)) { put(b, g, n); s.cargo[g] -= n; if (s.cargo[g] < 0.01) delete s.cargo[g]; }
  for (const [g, n] of Object.entries(d.back)) { put(b, g, -n); s.cargo[g] = (s.cargo[g] || 0) + n; }
  s.purse += net; addGold(b, -net);
  count(home, 'sold', d.out); count(b, 'bought', d.out); count(b, 'sold', d.back); count(home, 'bought', d.back);
  if (sum < 1) return;
  const note = (o, other, out, back, m) => { (o.deals ||= []).unshift({ t: w.tick, with: other.id, out, back, coins: Math.round(m), sea: s.sea }); o.deals.length = Math.min(o.deals.length, CONFIG.DEALS_KEPT); o.traded = (o.traded || 0) + sum; };
  note(home, b, d.out, d.back, net); note(b, home, d.back, d.out, -net); s.earned += Math.max(0, d.win);
  if (home.kingdom === b.kingdom) return;
  const T = tie(w, home.kingdom, b.kingdom), A = kingdomById(w, home.kingdom), B = kingdomById(w, b.kingdom);
  if (!T.trade && bus) bus.emit('tradeOpened', { a: A.id, b: B.id, x: b.campX, y: b.campY });
  T.trade = (T.trade || 0) + sum; T.sum = (T.sum || 0) + sum;
  const back = (A.era || 0) - (B.era || 0), slow = back < 0 ? A : B; if (back) slow.know += CONFIG.ERA_KNOW[slow.era || 0] * CONFIG.TRADE_TEACHES * CONFIG.ERA_PACE; // sailors bring home what they have seen
}
// Its place at the dock of its town, or in the plaza; false when the town has no dock left. A ship whose port was lost, moved or built over is towed there.
function moor(w, s, home) {
  if (!s.sea) { if (Math.hypot(s.x - home.campX, s.y - home.campY) > 4) { s.x = home.campX + 0.5; s.y = home.campY + 0.5; } return true; }
  const all = docksOf(w, home), d = all.find((q) => q.id === s.dock) || all.find((q) => berths(w, q).length); if (!d) return false;
  s.dock = d.id; const q = berths(w, d)[0]; if (q === undefined) return true;
  const [x, y] = xy(w, q); if (Math.hypot(s.x - x, s.y - y) > 4 || !w.tiles.waterType[(s.y | 0) * w.size + (s.x | 0)] || w.tiles.building[(s.y | 0) * w.size + (s.x | 0)] !== -1) { s.x = x; s.y = y; }
  return true;
}
function ashore(w, s, home) { // home again: unloaded, paid out, and a rest
  for (const [g, n] of Object.entries(s.cargo)) put(home, g, n);
  addGold(home, s.purse);
  if (s.catch) { home.store += s.catch; s.catch = 0; } else s.trips++;
  Object.assign(s, { cargo: {}, purse: 0, to: null, way: null, state: 'port', until: w.tick + CONFIG.PORT_TICKS + ((s.id * 37) % 60) });
}
const turnBack = (s) => { if (s.state === 'back') return; s.way = s.way.slice(0, Math.max(1, s.n)).reverse(); s.n = 0; s.state = 'back'; };
// Out to where the fish are, in sight of the dock.
function fishing(w, s) {
  const x0 = s.x, y0 = s.y, S = w.size, here = (y0 | 0) * S + (x0 | 0);
  for (let q = 0; q < 12; q++) {
    const a = hash01(s.id, w.tick, q) * 6.283, d = 3 + hash01(s.id, w.tick, q + 40) * CONFIG.FISH_REACH, x = Math.round(x0 - 0.5 + Math.cos(a) * d), y = Math.round(y0 - 0.5 + Math.sin(a) * d);
    if (x < 1 || y < 1 || x >= S - 1 || y >= S - 1 || !clear(w, here, y * S + x, (i) => sails(w, i) && !iced(w, i, s)) || !sails(w, y * S + x) || iced(w, y * S + x, s)) continue;
    Object.assign(s, { way: [here, y * S + x], n: 0, state: 'out' }); return true;
  }
  return false;
}
// One tick on the way: true once there. Now and then somebody looks ahead: ice, new land, a broken bridge.
function sail(w, s) {
  let go = kindOf(s).speed * (s.sea || w.tiles.road[(s.y | 0) * w.size + (s.x | 0)] ? 1 : 0.7);
  if ((w.tick + s.id) % 10 === 0 && !(s.sea && w.tiles.building[(s.y | 0) * w.size + (s.x | 0)] > 0)) { const i = s.way[s.n]; if (i !== undefined) { const [x, y] = xy(w, i), l = Math.hypot(x - s.x, y - s.y) || 1, j = ((s.y + (y - s.y) / l * Math.min(l, 1.2)) | 0) * w.size + ((s.x + (x - s.x) / l * Math.min(l, 1.2)) | 0); if (!(s.sea ? sails(w, j) && !iced(w, j, s) : walkable(w, j))) { Object.assign(s, { was: s.state, state: 'held', until: w.tick + CONFIG.HELD_TICKS }); return false; } } }
  while (go > 0) {
    const i = s.way[s.n]; if (i === undefined) return true;
    const [x, y] = xy(w, i), d = Math.hypot(x - s.x, y - s.y);
    if (d > 0.05) { if (Math.abs(x - s.x) > Math.abs(y - s.y) * 0.25) s.left = x < s.x; s.a = Math.round(Math.atan2(y - s.y, x - s.x) * 100) / 100; }
    if (d <= go) { s.x = x; s.y = y; s.n++; go -= d; } else { s.x += (x - s.x) / d * go; s.y += (y - s.y) / d * go; go = 0; }
  }
  return s.way[s.n] === undefined;
}
// Something is in the way. Ice: back while the way back is open, else they wait for the thaw, and whoever waits too
// long is crushed. A new dock, new land, a broken bridge: another way there, else home.
function around(w, s, home, bus) {
  const S = w.size, x = s.x | 0, y = s.y | 0, goal = s.way[s.way.length - 1], wait = () => { s.held = (s.held || 0) + 1; s.until = w.tick + CONFIG.HELD_TICKS; if (s.held > CONFIG.HELD_MAX) lose(w, s, s.sea ? 'ice' : 'lost', bus); };
  let here = y * S + x;
  if (s.sea && (iced(w, here, s) || iced(w, s.way[s.n], s) || !clear(w, here, s.way[s.n], (i) => !iced(w, i, s)))) {
    if (s.was === 'out' && s.trade && s.n && open(w, s.way.slice(0, s.n), s)) { s.state = s.was; s.held = 0; return turnBack(s); }
    if (iced(w, here, s) || iced(w, s.way[s.n], s) || s.held === undefined || s.held % 4) return wait();
  }
  if (s.sea && !sails(w, here)) { // a dock was built, or the land came up, right where it is
    here = undefined; for (let r = 1; r <= 3 && here === undefined; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (here === undefined && Math.max(Math.abs(a), Math.abs(b)) === r && sails(w, (y + b) * S + x + a)) here = (y + b) * S + x + a;
    if (here === undefined && !w.tiles.waterType[y * S + x]) return lose(w, s, 'aground', bus);
  }
  const way = (to) => (s.sea ? here !== undefined && seaWay(w, here, to) : wayTo(w, s.x, s.y, to % S, (to / S) | 0, CONFIG.LANE_NODES)), hq = s.sea ? s.way[0] : home.campY * S + home.campX, go = way(goal);
  for (const k of Object.keys(lanes(w))) if (lanes(w)[k].way?.includes(goal)) delete lanes(w)[k]; // others need not try it
  const back = !go && s.was === 'out' && way(hq);
  if (go || back) Object.assign(s, { way: go || back, n: 0, state: go ? s.was : 'back', held: 0 }); else wait();
}
export function lose(w, s, cause, bus, by = null) {
  if (s.state === 'sink') return;
  Object.assign(s, { state: 'sink', sunk: w.tick, cause, cargo: {}, purse: 0 });
  if (bus && s.trade) bus.emit('shipLost', { ship: s.name, kind: kindOf(s).id, sea: s.sea, cause, k: s.k, by, home: s.home, x: s.x, y: s.y });
}
// A bomb, a wave or a whirlwind comes down on whoever sails there (disasters.js).
export function hitShips(w, x, y, r, cause, bus, chance = 1) { for (const s of fleet(w)) { const d = Math.hypot(s.x - x - 0.5, s.y - y - 0.5); if (d <= r && w.rng.float() < chance * (1.3 - d / (r + 0.5))) lose(w, s, cause, bus); } }
const robbed = (w, s, town, bus, how) => { if (town) { for (const g of Object.keys(s.cargo)) { s.cargo[g] /= 2; put(town, g, s.cargo[g]); } count(town, 'bought', s.cargo); addGold(town, s.purse); } lose(w, s, how, bus, town?.kingdom); };

function tickShip(w, s, bus) {
  if (s.state === 'out' || s.state === 'back') { if (!sail(w, s)) return; Object.assign(s, s.state === 'back' ? { state: 'home' } : { state: s.trade ? 'deal' : 'fish', until: w.tick + (s.trade ? CONFIG.DEAL_TICKS : CONFIG.FISH_TICKS) }); }
  if (s.state === 'home') { const home = townById(w, s.home); if (home) ashore(w, s, home); return; }
  if (w.tick < s.until) return;
  if (s.state === 'load') s.state = 'out';
  else if (s.state === 'fish') { s.catch = CONFIG.CATCH_KCAL; s.state = 'out'; turnBack(s); }
  else if (s.state === 'deal') { const home = townById(w, s.home), b = townById(w, s.to); if (home && b?.members.length && !refusal(w, home.kingdom, b.kingdom)) deal(w, s, home, b, bus); s.state = 'out'; turnBack(s); }
  else if (s.state === 'held') { const home = townById(w, s.home); if (home) around(w, s, home, bus); }
}

// ---------- by the hour and by the day ----------
function hour(w, bus) {
  const all = fleet(w), warring = w.state.wars?.some((x) => !x.end), storms = (w.state.clouds || []).filter((c) => c.type === 'storm' || c.type === 'dry_storm' || c.type === 'hail');
  for (const s of all) {
    if (s.state === 'sink') continue;
    const home = townById(w, s.home);
    if (!home?.settled || !home.members.length) { // nobody waits for it any more: another port of its country takes it in
      const k = kingdomById(w, s.k), o = k?.alive && townsIn(w, k).find((b) => !s.sea || docksOf(w, b).length); if (!o || !s.trade) { lose(w, s, 'lost', null); continue; }
      s.home = o.id; continue;
    }
    s.k = home.kingdom;
    if (s.state === 'port' && w.tick >= s.until && !home.alarm && !home.refuge) {
      if (!moor(w, s, home)) { lose(w, s, 'lost', null); continue; }
      renew(w, s, home, bus);
      if (s.trade ? !setOut(w, s, home) : !fishing(w, s)) { s.idle = (s.idle || 0) + 1; if (!s.trade) home.store += CONFIG.CATCH_KCAL * CONFIG.PIER_CATCH; s.until = w.tick + CONFIG.PORT_TICKS * 2; } // no bargain today; iced in, they fish from the pier
    }
    const at = s.to && s.state !== 'port' && s.state !== 'back' && townById(w, s.to);
    if (s.state === 'deal' && at && at.kingdom !== s.k && warOf(w, s.k, at.kingdom)) { robbed(w, s, at, bus, 'seized'); continue; } // war broke out while they lay in the enemy's port
    if ((s.state === 'out' || s.state === 'load') && s.trade && (!at || !at.members.length || at.alarm || refusal(w, s.k, at.kingdom))) { if (s.state === 'load') { s.way = [s.way[0]]; s.n = 0; } turnBack(s); }
    if (s.sea && (s.state === 'out' || s.state === 'back')) for (const c of storms) if (Math.hypot(c.x - s.x, c.y - s.y) < c.r && w.rng.float() < CONFIG.STORM_SINKS / (1 + s.kind)) { lose(w, s, 'storm', bus); break; }
    if (!warring || !s.trade || s.state === 'port' || s.state === 'sink') continue;
    const foes = warsOf(w, s.k).map((x) => (x.a === s.k ? x.b : x.a)); if (!foes.length) continue;
    // enemies who meet at sea: the better ship takes the other's load; on land soldiers do
    const o = s.sea ? all.find((q) => q.sea && q.state !== 'sink' && q.state !== 'port' && foes.includes(q.k) && Math.hypot(q.x - s.x, q.y - s.y) < CONFIG.PRIZE_RANGE) : null;
    if (o) { const mine = s.kind + hash01(s.id, o.id, w.tick), [won, sunk] = mine > o.kind + 0.5 ? [s, o] : [o, s]; robbed(w, sunk, townById(w, won.home), bus, 'prize'); } else if (!s.sea) { const p = w.people.find((q) => q.soldier && foes.includes(q.soldier.k) && Math.hypot(q.x - s.x, q.y - s.y) < CONFIG.PRIZE_RANGE); if (p) robbed(w, s, townById(w, p.bandId), bus, 'robbed'); }
  }
  w.state.ships = all.filter((s) => s.state !== 'sink' || w.tick - s.sunk < CONFIG.SINK_TICKS);
}
function day(w, bus) {
  const season = dateOf(w.tick).season;
  for (const T of Object.values(w.state.ties || {})) if (T.trade) T.trade *= CONFIG.TRADE_FADES;
  const ports = w.state.bands.filter((b) => b.settled && b.members.length && b.kingdom).flatMap((b) => docksOf(w, b).map((d) => [b, d.id, d])), water = new Map(ports.map(([, id, d]) => [id, waterOf(w, d)]));
  for (const b of w.state.bands) {
    if (b.coins !== undefined) { addGold(b, b.coins); delete b.coins; } // worlds saved before gold was money
    if (!b.settled || !b.members.length || b.alarm || b.refuge) continue;
    b.keep = CONFIG.FOOD_KEEP_DAYS * poorSoil(b) * (season === 3 || season === 0 ? CONFIG.FOOD_KEEP_WINTER : 1);
    const tax = (b.purse || 0) * CONFIG.TAX; if (tax) { b.purse -= tax; addGold(b, tax); }
    const mine = fleetOf(w, b).filter((s) => s.state !== 'sink'), era = eraOf(b);
    for (const d of docksOf(w, b)) { // every dock has its fishing boat, and a merchantman or two if there is another port on the same water
      if (water.get(d.id) === null) continue;
      const at = mine.filter((s) => s.sea && s.dock === d.id), trade = at.filter((s) => s.trade), few = trade.length < 1 + ((b.stage || 0) >= CONFIG.TWO_SHIPS_STAGE) && !trade.some((s) => s.idle > 3) && canPay(b, SHIPS[era].cost), old = trade.find((s) => s.state === 'port' && s.idle > CONFIG.IDLE_SOLD);
      if (!at.some((s) => !s.trade)) { launch(w, b, true, bus, d, false); continue; }
      if (!few && !old) continue;
      const ways = ports.filter(([o, id]) => o !== b && water.get(id) === water.get(d.id)).sort((p, q) => Math.hypot(p[2].x - d.x, p[2].y - d.y) - Math.hypot(q[2].x - d.x, q[2].y - d.y) || p[1] - q[1]).slice(0, 5).map((p) => laneOf(w, true, d, p[2])); // is there anybody to sail to?
      if (few && ways.some(Boolean)) { launch(w, b, true, bus, d); break; }
      if (old && ways.every((l) => l === null)) { refund(b, kindOf(old).cost, CONFIG.SHIP_SALVAGE); w.state.ships = fleet(w).filter((s) => s !== old); } // ponytail: the crew is not taken from the town's people, make them real once somebody can live away from home for days
    }
    const carts = mine.filter((s) => !s.sea).length, may = (b.stage || 0) >= 1 ? 1 + buildingsOf(w, b).filter((q) => q.type === 'market' && q.built).length : 0;
    if (carts < Math.min(may, CONFIG.CARTS_MAX) && canPay(b, CARTS[era].cost)) launch(w, b, false, bus);
  }
}
export function tradeSystems() {
  let bus = null;
  const quiet = { serialize: () => null, deserialize() {} };
  return [
    { name: 'trade', every: TICKS_PER_HOUR, init(w, b) { bus = b; }, tick(w) { looked = 0; if (w.tick % TICKS_PER_DAY === 0) day(w, bus); hour(w, bus); }, ...quiet },
    { name: 'ships', every: 1, init() {}, tick(w) { for (const s of fleet(w)) tickShip(w, s, bus); }, ...quiet },
  ];
}
