// Countries and each other (sections 18 and 19). Every country has an opinion of every other one it knows, from
// -100 to 100, made of plain reasons: a common tongue, a long border, old wars, lost towns, common enemies, the
// tempers of the two rulers, gifts and insults. Bad blood ends in war, for a reason that is written down; friends
// become allies, who come when they are called; tired or beaten countries make peace. A ruler leads the country
// after his own nature, unless the player has told it what to do. Everything the player can do to countries is
// here too: war, peace, alliances, whispers, expansion, settlers, rebellion, union, land.
import { CONFIG } from './config.js';
import { TICKS_PER_DAY } from './world.js';
import { MINERALS } from './data.js';
import { hash01 } from './rng.js';
import { alive, addLog, ageOf } from './entities.js';
import { cultureOf, placeName } from './culture.js';
import { buildingsOf, eraOf } from './town.js';
import { kingdomById, townsIn, newKingdom } from './kingdoms.js';
import { takeTown } from './ages.js';
import { lands, cellAt, give, claimable, grow } from './land.js';

const DAY = TICKS_PER_DAY, st = (w) => { w.state.wars ||= []; w.state.alliances ||= []; w.state.ties ||= {}; return w.state; };
const key = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
export const tie = (w, a, b) => (st(w).ties[key(a, b)] ||= { mood: 0, met: w.tick });
export const tieOf = (w, a, b) => st(w).ties[key(a, b)]; // what there is between them, if anything yet
const pair = (x, a, b) => (x.a === a && x.b === b) || (x.a === b && x.b === a);
export const POLICIES = ['balanced', 'expand', 'build', 'peace', 'conquer'];
export const warOf = (w, a, b) => st(w).wars.find((x) => !x.end && pair(x, a, b)) || null;
export const warsOf = (w, k) => st(w).wars.filter((x) => !x.end && (x.a === k || x.b === k));
export const allianceOf = (w, k) => st(w).alliances.find((a) => a.members.includes(k)) || null;
export const allied = (w, a, b) => { const l = allianceOf(w, a); return !!l && a !== b && l.members.includes(b); };
export const rulerOf = (w, k) => alive(w, w.state.bands.find((b) => b.id === k.capital)?.chiefId);
export const peopleOf = (w, k) => townsIn(w, k).reduce((s, b) => s + b.members.length, 0);
export const powerOf = (w, k) => Math.round(townsIn(w, k).reduce((s, b) => s + b.members.length * (1 + eraOf(b) * CONFIG.POWER_PER_ERA), 0));
export const truceDays = (w, a, b) => { const last = st(w).wars.filter((x) => x.end && pair(x, a, b)).reduce((m, x) => Math.max(m, x.end), -1e12); return Math.max(0, Math.ceil(CONFIG.TRUCE_DAYS - (w.tick - last) / DAY)); };
// Do two countries know each other: a common border, or towns within a few days' walk.
export const inTouch = (w, a, b) => !!w.terr?.borders.get(key(a.id, b.id)) || townsIn(w, a).some((x) => townsIn(w, b).some((y) => Math.hypot(x.campX - y.campX, x.campY - y.campY) < CONFIG.CONTACT_RANGE));

// ---------- what one country thinks of another ----------
const TEMPER = { kind: 6, pacifist: 14, generous: 6, trusting: 6, patient: 4, just: 4, wrathful: -8, bloodthirsty: -16, cruel: -8, paranoid: -10, greedy: -5, ambitious: -7 };
export function opinion(w, a, b) {
  const parts = [], add = (id, v) => { v = Math.round(v); if (v) parts.push({ id, v }); }, T = st(w).ties[key(a.id, b.id)], days = (t) => (w.tick - t) / DAY;
  add(a.culture === b.culture ? 'kin' : 'strangers', a.culture === b.culture ? 10 : -10);
  if (allied(w, a.id, b.id)) add('allies', 40);
  const fa = warsOf(w, a.id).map((x) => (x.a === a.id ? x.b : x.a)), fb = warsOf(w, b.id).map((x) => (x.a === b.id ? x.b : x.a));
  if (fa.some((f) => fb.includes(f))) add('common_enemy', 24);
  if (fa.some((f) => allied(w, f, b.id))) add('foes_friend', -22);
  add('border', -Math.min(24, (w.terr?.borders.get(key(a.id, b.id)) || 0) / CONFIG.WAR_BORDER_FULL * 7));
  const past = st(w).wars.filter((x) => pair(x, a.id, b.id)), last = past.reduce((m, x) => Math.max(m, x.end || w.tick), 0);
  if (past.some((x) => !x.end)) add('at_war', -40); else if (past.length) add('old_war', -30 * Math.max(0, 1 - days(last) / CONFIG.GRUDGE_DAYS)); else if (T) add('long_peace', Math.min(14, days(T.met) / 4));
  add('lost_towns', -18 * w.state.bands.filter((t) => t.kingdom === b.id && t.lostBy === a.id).length);
  const ra = rulerOf(w, a), rb = rulerOf(w, b);
  if (ra) add('ruler', ra.traits.reduce((s, t) => s + (TEMPER[t] || 0), 0) + (a.culture === b.culture ? 0 : ra.traits.includes('xenophobe') ? -14 : ra.traits.includes('xenophile') ? 12 : 0));
  if (ra && rb) add(hash01(ra.id, rb.id, 91) < 0.5 ? 'rulers_dislike' : 'rulers_like', (hash01(ra.id, rb.id, 91) - 0.5) * 26);
  const pa = powerOf(w, a), pb = powerOf(w, b);
  if (pb > pa * 2) add('fear', -8); else if (pa > pb * 2.5) add('contempt', -6);
  if (a.policy === 'conquer') add('greed', -24); else if (a.policy === 'peace') add('peaceful', 12);
  if (T) { add(T.mood < 0 ? 'insults' : 'gifts', T.mood); add('trade', Math.min(CONFIG.TRADE_FRIENDS, (T.trade || 0) / CONFIG.TRADE_PER_POINT)); if (T.embargo) add('embargo', -CONFIG.EMBARGO_MOOD); }
  return { total: Math.max(-100, Math.min(100, parts.reduce((s, p) => s + p.v, 0))), parts: parts.sort((x, y) => Math.abs(y.v) - Math.abs(x.v)) };
}
export function nudge(w, a, b, by) { const t = tie(w, a, b); t.mood = Math.max(-80, Math.min(80, t.mood + by)); } // a gift or an insult; it fades with time

// ---------- war and peace ----------
// Why one would go to war with the other: what there is to win or to avenge.
export function reasonFor(w, a, b) {
  const mine = townsIn(w, a), theirs = townsIn(w, b);
  if (w.state.bands.some((t) => t.kingdom === b.id && t.lostBy === a.id)) return 'revenge';
  const has = new Set(), want = new Set(), t = w.tiles, s = w.size;
  for (const town of theirs) for (const c of town.land || []) { const x = (c % Math.ceil(s / CONFIG.LAND_CELL)) * CONFIG.LAND_CELL, y = ((c / Math.ceil(s / CONFIG.LAND_CELL)) | 0) * CONFIG.LAND_CELL; for (let q = 0; q < 16; q++) { const r = t.resource[Math.min(s - 1, y + (q >> 2)) * s + Math.min(s - 1, x + (q & 3))]; if (r) has.add(MINERALS[r - 1].id); } }
  for (const id of ['iron', 'copper', 'coal', 'gold', 'gems', 'mythril']) if (!mine.some((m) => (m.ores?.[id] || 0) > 0)) want.add(id);
  const ore = [...want].find((id) => has.has(id));
  if (ore && ['iron', 'coal', 'mythril', 'gold'].includes(ore)) return `ore_${ore}`;
  if (a.policy === 'conquer') return 'conquest';
  if ((w.terr?.borders.get(key(a.id, b.id)) || 0) > CONFIG.WAR_BORDER_FULL) return 'land';
  return a.culture !== b.culture ? 'hatred' : 'pride';
}
export function declareWar(w, a, b, why, bus, main = null) {
  const A = kingdomById(w, a), B = kingdomById(w, b), s = st(w);
  if (a === b || !A?.alive || !B?.alive || warOf(w, a, b)) return null;
  if (allied(w, a, b)) { leaveAlliance(w, a, bus); nudge(w, a, b, -40); } // a betrayal is remembered
  const war = { id: (s.nextWarId = (s.nextWarId || 0) + 1), a, b, start: w.tick, end: 0, why: why || reasonFor(w, A, B), main, dead: { [a]: 0, [b]: 0 }, land: { [a]: 0, [b]: 0 }, towns: { [a]: 0, [b]: 0 } };
  s.wars.push(war); nudge(w, a, b, -12);
  const cap = w.state.bands.find((t) => t.id === B.capital) || townsIn(w, B)[0];
  if (bus) bus.emit(main ? 'joinedWar' : 'warDeclared', { a, b, why: war.why, x: cap?.campX, y: cap?.campY });
  if (main) return war;
  // friends are called to arms: whoever is attacked can count on them, whoever attacks less so
  for (const [me, foe, share] of [[b, a, CONFIG.CALL_DEFEND], [a, b, CONFIG.CALL_ATTACK]]) for (const id of (allianceOf(w, me)?.members || []).slice()) {
    const K = kingdomById(w, id); if (id === me || id === foe || !K?.alive || warOf(w, id, foe)) continue;
    if (w.rng.chance(share) && opinion(w, K, kingdomById(w, foe)).total < 45) declareWar(w, id, foe, 'ally', bus, war.id); else nudge(w, id, me, -10);
  }
  return war;
}
export function makePeace(w, a, b, bus) {
  const war = warOf(w, a, b);
  if (!war) return false;
  war.end = w.tick;
  for (const x of st(w).wars) if (!x.end && x.main && x.main === war.id) x.end = w.tick; // whoever came to help goes home too
  if (bus) bus.emit('peace', { a, b });
  return true;
}
const side = (w, p) => p.soldier?.k ?? w.state.bands.find((b) => b.id === p.bandId)?.kingdom;
export function countDead(w, killer, dead) { const x = warOf(w, side(w, killer), side(w, dead)); if (x?.dead) x.dead[side(w, dead)]++; }
export function countLand(w, by, from) { const x = warOf(w, by, from); if (x?.land) x.land[by]++; }
export function countTown(w, by, from) { const x = warOf(w, by, from); if (x?.towns) x.towns[by]++; }

// ---------- alliances ----------
export function ally(w, a, b, bus) {
  const s = st(w), la = allianceOf(w, a), lb = allianceOf(w, b), A = kingdomById(w, a), B = kingdomById(w, b);
  if (a === b || !A?.alive || !B?.alive || (la && la === lb)) return null;
  makePeace(w, a, b, bus);
  for (const id of [...(la?.members || [a])]) for (const o of [...(lb?.members || [b])]) makePeace(w, id, o, bus);
  let l = la || lb;
  if (la && lb) { la.members.push(...lb.members); s.alliances.splice(s.alliances.indexOf(lb), 1); } // two pacts become one
  else if (l) l.members.push(la ? b : a);
  else { l = { id: (s.nextPactId = (s.nextPactId || 0) + 1), name: placeName(cultureOf(w, A.culture) || w.state.cultures[0], w.rng), members: [a, b], since: w.tick }; s.alliances.push(l); }
  if (tie(w, a, b).mood < 10) tie(w, a, b).mood = 10;
  if (bus) bus.emit('allied', { a, b, name: l.name });
  return l;
}
export function leaveAlliance(w, k, bus) {
  const l = allianceOf(w, k);
  if (!l) return false;
  l.members = l.members.filter((m) => m !== k);
  if (l.members.length < 2) st(w).alliances.splice(st(w).alliances.indexOf(l), 1);
  for (const m of l.members) nudge(w, k, m, -12);
  if (bus) bus.emit('leftAlliance', { a: k, name: l.name });
  return true;
}

// ---------- what the player can do to a country ----------
export function setPolicy(w, k, policy, byPlayer = true) { k.policy = policy; k.policyBy = byPlayer ? 'player' : 'ruler'; k.policyDay = Math.floor(w.tick / DAY); }
// Expand: every town takes a step outward at once, holds more land and sends its explorers out for some days.
export function expand(w, k) {
  let n = 0;
  for (const b of townsIn(w, k)) {
    b.expand = w.tick + CONFIG.EXPAND_DAYS * DAY;
    n += grow(w, b, CONFIG.EXPAND_PUSH, -99, true);
    for (const id of b.members) { const p = alive(w, id); if (p?.job === 'explorer') p.ai.rested = 0; }
  }
  return n;
}
// Land drawn by hand: every square under the brush goes to the nearest town of the country, or to nobody.
export function paintLand(w, k, x, y, r) {
  const L = lands(w), towns = k ? townsIn(w, k).filter((b) => b.land) : [], done = new Set(); let n = 0;
  if (k && !towns.length) return 0;
  for (let b = Math.max(0, y - r); b <= Math.min(w.size - 1, y + r); b++) for (let a = Math.max(0, x - r); a <= Math.min(w.size - 1, x + r); a++) {
    const c = cellAt(w, a, b); if (done.has(c) || Math.hypot(a - x, b - y) > r + 0.5) continue; done.add(c);
    const old = w.state.bands.find((t) => t.id === L.town[c]);
    if (old && (old.kingdom === k?.id || cellAt(w, old.campX, old.campY) === c)) continue; // never the square under another town's plaza
    if (!k) { if (old) { give(w, c, null); n++; } continue; }
    if (!claimable(w, c)) continue;
    const to = towns.reduce((m, t) => (Math.hypot(t.campX - a, t.campY - b) < Math.hypot(m.campX - a, m.campY - b) ? t : m));
    give(w, c, to); (to.kept ||= []).push(c); n++;
  }
  return n;
}
function changeCountry(w, town, k) {
  town.kingdom = k.id; town.color = k.color; town.siege = 0;
  for (const b of buildingsOf(w, town)) b.color = k.color;
  for (const id of town.members) { const p = alive(w, id); if (p) p.soldier = null; }
  takeTown(w, k, town);
  if (w.terr) w.terr.made = -1;
}
const seat = (w, k) => { if (!townsIn(w, k).some((t) => t.id === k.capital)) k.capital = townsIn(w, k).sort((a, b) => b.members.length - a.members.length)[0]?.id ?? null; };
// A town rises against its rulers and becomes a country of its own.
export function rebel(w, town, bus) {
  const old = kingdomById(w, town.kingdom);
  if (!old || townsIn(w, old).length < 2) return null;
  const k = newKingdom(w, town, bus, old); changeCountry(w, town, k); seat(w, old);
  const heads = town.members.map((id) => alive(w, id)).filter((p) => p && ageOf(w, p) >= 16);
  for (const p of heads) addLog(w, p, 'rebelled', { kingdom: old.name });
  if (bus) bus.emit('rebellion', { kingdom: k.id, from: old.id, town: town.id, x: town.campX, y: town.campY });
  declareWar(w, old.id, k.id, 'freedom', bus);
  return k;
}
// b becomes part of a, without a blow.
export function unite(w, a, b, bus) {
  const A = kingdomById(w, a), B = kingdomById(w, b);
  if (a === b || !A?.alive || !B?.alive) return false;
  leaveAlliance(w, b, null);
  for (const x of st(w).wars) if (!x.end && (x.a === b || x.b === b)) x.end = w.tick;
  for (const t of townsIn(w, B)) changeCountry(w, t, A);
  B.alive = false;
  if (bus) bus.emit('united', { a, b });
  return true;
}
export function moveCapital(w, town) { const k = kingdomById(w, town.kingdom); if (k) k.capital = town.id; }

// ---------- the rulers' day ----------
const LEAN = { conquer: ['ambitious', 'bloodthirsty', 'wrathful', 'cruel', 'greedy'], peace: ['pacifist', 'kind', 'patient', 'trusting', 'content'], expand: ['curious', 'brave', 'nature_lover', 'athletic', 'xenophile'], build: ['diligent', 'perfectionist', 'wise', 'creative', 'workaholic', 'just'] };
function choosePolicy(w, k, rng) {
  const day = Math.floor(w.tick / DAY), r = rulerOf(w, k), id = r?.id ?? null; // not undefined, which a save leaves out
  if (k.policyBy === 'player' || (k.policy && k.ruler === id && day - k.policyDay < CONFIG.POLICY_DAYS)) return;
  k.ruler = id;
  const score = (p) => rng.range(0, 1.6) + (p === 'balanced' ? 0.8 : (LEAN[p] || []).filter((t) => r?.traits.includes(t)).length * 1.2 - (p === 'conquer' ? 0.5 : 0));
  setPolicy(w, k, POLICIES.map((p) => [score(p), p]).sort((a, b) => b[0] - a[0])[0][1], false);
}
export function diplomacyDay(w, rng, bus) {
  const s = st(w), live = s.kingdoms.filter((k) => k.alive);
  for (const k of live) if (!townsIn(w, k).length) { k.alive = false; leaveAlliance(w, k.id, null); if (bus) bus.emit('kingdomFell', { kingdom: k.id }); }
  for (const x of s.wars) { // wars end when a side is gone, worn out, beaten or simply tired of it
    if (x.end) continue;
    const A = kingdomById(w, x.a), B = kingdomById(w, x.b), days = (w.tick - x.start) / DAY;
    if (!A.alive || !B.alive) { x.end = w.tick; if (bus) bus.emit('peace', { a: x.a, b: x.b }); continue; }
    if (x.main && !s.wars.some((m) => m.id === x.main && !m.end)) { x.end = w.tick; continue; }
    if (days < CONFIG.WAR_MIN_DAYS || x.main) continue;
    const loss = (k) => (x.dead?.[k.id] || 0) / Math.max(12, peopleOf(w, k)), worn = Math.max(loss(A), loss(B)), calm = (A.policy === 'peace') + (B.policy === 'peace') - (A.policy === 'conquer') * 0.5;
    const fighting = (w.state.fronts || []).some((f) => f.war === x.id && f.state !== 'home' && f.state !== 'muster'); // nobody stops in the middle of a battle, unless he has had more than enough
    if (rng.chance((fighting && worn < 0.25 ? 0.2 : 1) * Math.min(0.6, CONFIG.PEACE_CHANCE_PER_DAY * (1 + worn * 8 + Math.max(0, days - 20) / 15 + calm)))) makePeace(w, x.a, x.b, bus);
  }
  const now = s.kingdoms.filter((k) => k.alive);
  for (const k of now) choosePolicy(w, k, rng);
  for (let i = 0; i < now.length; i++) for (let j = i + 1; j < now.length; j++) {
    const A = now[i], B = now[j];
    if (!inTouch(w, A, B)) continue;
    const t = tie(w, A.id, B.id); t.mood *= CONFIG.MOOD_FADES;
    if (warOf(w, A.id, B.id)) continue;
    const oa = opinion(w, A, B).total, ob = opinion(w, B, A).total, low = Math.min(oa, ob);
    if (allied(w, A.id, B.id)) { if (low < CONFIG.ALLY_ENDS && rng.chance(0.15)) leaveAlliance(w, oa < ob ? A.id : B.id, bus); continue; }
    if (low > CONFIG.ALLY_AT && peopleOf(w, A) >= 14 && peopleOf(w, B) >= 14 && rng.chance(CONFIG.ALLY_CHANCE * (1 + (A.policy === 'peace') + (B.policy === 'peace')))) { ally(w, A.id, B.id, bus); continue; }
    if (truceDays(w, A.id, B.id)) continue;
    // the one that hates more, or is stronger and greedier, strikes first
    const urge = (k, o, op) => { const P = powerOf(w, k) / Math.max(1, powerOf(w, o)); return peopleOf(w, k) < CONFIG.WAR_MIN_PEOPLE || peopleOf(w, o) < CONFIG.WAR_MIN_PEOPLE / 2 || warsOf(w, k.id).length > 1 ? 0 : Math.max(0, (CONFIG.WAR_AT - op) / 60) * Math.min(1.6, P) * ({ conquer: 2, peace: 0.15, build: 0.5 }[k.policy] || 1); };
    const ua = urge(A, B, oa), ub = urge(B, A, ob);
    if (rng.chance(Math.min(0.35, CONFIG.WAR_CHANCE_PER_DAY * Math.max(ua, ub)))) declareWar(w, ...(ua >= ub ? [A.id, B.id] : [B.id, A.id]), null, bus);
  }
  // far towns of big countries sometimes want to rule themselves
  for (const k of now) {
    const towns = townsIn(w, k), cap = towns.find((t) => t.id === k.capital); if (towns.length < CONFIG.REBEL_TOWNS || !cap) continue;
    const far = towns.filter((t) => t !== cap && t.members.length >= CONFIG.WAR_MIN_PEOPLE).map((t) => [Math.hypot(t.campX - cap.campX, t.campY - cap.campY), t]).sort((x, y) => y[0] - x[0])[0], r = rulerOf(w, k);
    if (far && rng.chance(CONFIG.REBEL_CHANCE * (far[0] / 50) * (r?.traits.includes('cruel') ? 2.5 : r?.traits.includes('charismatic') ? 0.4 : 1))) rebel(w, far[1], bus);
  }
}
