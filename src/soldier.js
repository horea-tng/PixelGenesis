// One soldier (section 19.1): what a man called up does from one moment to the next. He walks to the front with his
// column, takes his place in the line and keeps it, digs himself in, goes over when his wave goes, and steps back with
// his face to the enemy when the line gives way. Horsemen and chariots wait on the wings, gallop into whoever stands
// nearest or shoots, and ride back to gather for the next charge. Who is badly hurt, or has lost heart, goes home.
import { CONFIG } from './config.js';
import { ENGINES } from './data.js';
import { TICKS_PER_HOUR, WATER } from './world.js';
import { healthOf, eat, drink, tdee } from './body.js';
import { walkable, findPath, stepNear, openLine, follow } from './path.js';
import { townById, rampart } from './town.js';
import { enemiesOf } from './kingdoms.js';
import { armsOf, reachOf } from './items.js';
import { frontOf, foesOf, inLine, post, discharge, sendHome, send } from './front.js';
import { tactics, ageOfSide, lineOf, spotAt, alongOf, onWall } from './line.js';

const HOUR = TICKS_PER_HOUR;
export const PACE = { horse: 2.3, chariot: 2 }; // next to a man on foot

// To a place near by straight over open ground, or round what is in the way; to one far off along the way of the army.
// v: how fast, next to walking. True when there.
function step(w, p, f, x, y, v = 1) {
  const ai = p.ai, s = p.soldier, d = Math.hypot(x - p.x, y - p.y), goal = (y | 0) * w.size + (x | 0);
  s.v = v;
  if (d < (s.up ? 0.3 : 0.12)) { ai.path = null; s.go = null; return true; }
  if (d > 18 && f && !s.m) { s.go = null; if (!follow(w, p, f.way, Math.min(stepNear(w, f.way, x, y), s.side === 'a' ? f.stop : 1e9), (p.id % 3) - 1)) return false; }
  if (!s.up && openLine(w, p.x, p.y, x, y)) { ai.path = null; s.go = [x, y]; return d < 0.7; }
  s.go = null;
  if (ai.pathGoal === goal && (ai.path?.length || ai.pause > w.tick)) return d < 0.9;
  ai.path = findPath(w, p.x, p.y, x | 0, y | 0, 2500); ai.pathGoal = goal;
  if (!ai.path) ai.pause = w.tick + CONFIG.NO_WAY_PAUSE;
  return d < 0.9;
}
// Every tick: straight to his place, stepping back if need be; he only turns round when it is a long way.
export function stride(w, p, v) {
  const s = p.soldier, [x, y] = s.go, dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
  if (d <= v) { p.x = x; p.y = y; s.go = null; } else { p.x += dx / d * v; p.y += dy / d * v; }
  if (d > 4 && Math.abs(dx) > 0.5) p.dir = dx > 0 ? 1 : -1;
}
const standing = (o) => o.alive && o.health >= CONFIG.DOWNED_HEALTH;
function nearestFoe(w, p, R, want = null) { let best = null, bd = R; for (const o of foesOf(w, p.soldier.k)) { const d = Math.hypot(o.x - p.x, o.y - p.y) - (want && want(o) ? 4 : 0); if (d < bd && standing(o)) { bd = d; best = o; } } return best && [best, Math.hypot(best.x - p.x, best.y - p.y)]; }
// Up to an enemy as close as the weapon needs it.
function closeIn(w, p, [foe, d], v) { p.soldier.still = 0; p.soldier.cover = 0; const arms = armsOf(p); if (d <= (arms.shot && !arms.blade ? 3 : Math.max(1, reachOf(p) * (arms.shot ? 0.18 : 0.7)))) { p.ai.path = null; p.soldier.go = null; return; } step(w, p, null, foe.x, foe.y, v); }
// In his place in the line: he faces the enemy and digs himself in.
function hold(w, p, f, s, v) {
  if (s.x === undefined) return;
  const there = step(w, p, f, s.x, s.y, v);
  if (Math.abs(s.fx) > 0.25 && Math.hypot(s.x - p.x, s.y - p.y) < 4) p.dir = s.fx > 0 ? 1 : -1;
  if (!there) { s.still = 0; s.cover = 0; return; }
  s.still = (s.still || 0) + CONFIG.THINK_EVERY;
  if (s.up) s.cover = CONFIG.COVER.wall; else if (!s.cover && !s.gun && !s.m && f.state !== 'muster') { if (s.hid) s.cover = CONFIG.COVER.hid; if (s.still > CONFIG.DIG_HOURS * HOUR * (0.5 + (p.id % 7) * 0.12)) s.cover = digIn(w, p, f, s) || s.cover; }
}
// What he builds before him, by his age: stakes, wicker baskets of earth, a trench, a few sandbags; in the streets of a
// town a barricade of whatever the houses give. The first rank builds it, the others stand behind. How much of what is
// shot at him still hits him then, or 0 where there is nothing.
function digIn(w, p, f, s) {
  const T = tactics(w, f, s.side), i = (s.y | 0) * w.size + (s.x | 0), t = w.tiles, L = (w.state.works ||= []), town = townById(w, f.to), streets = Math.hypot(s.x - town.campX, s.y - town.campY) < (town.reach || 8) + 0.5, k = streets ? 'barricade' : T.def && s.side === 'a' ? null : T.dig;
  if (!k) return 0;
  if (!w.dug) { w.dug = new Map(L.filter((q) => q.k !== 'ladder').map((q) => [q.y * w.size + q.x, q.k])); }
  if (w.dug.has(i)) return CONFIG.COVER[w.dug.get(i)];
  if (t.building[i] > 0 || t.waterType[i] !== WATER.NONE || (t.road[i] && !streets) || t.road[i] === 3) return 0;
  if (s.r > 0 && T.drill !== 'trench' && T.drill !== 'squad') return 0;
  L.push({ x: s.x | 0, y: s.y | 0, k, a: Math.round(Math.atan2(s.fy, s.fx) * 100) / 100, t: w.tick, q: s.k }); w.dug.set(i, k);
  if (L.length > CONFIG.WORKS_MAX) { L.shift(); w.dug = null; }
  return CONFIG.COVER[k];
}
// The wagons behind an army: water, and bread out of the store of the town it set out from.
function feed(w, p, f, band) {
  const b = p.body, home = townById(w, p.soldier.side === 'a' ? f.from : f.to) || band;
  if (b.thirst < 45) drink(p);
  if (b.hunger < 45) { if (p.inventory.food > 100) p.inventory.food -= eat(p, Math.min(p.inventory.food, tdee(p) * 0.5)); else { const from = band.store > home.store ? band : home; if (from.store > 0) from.store -= eat(p, Math.min(from.store, tdee(p) * 0.5)); } }
  b.rest = Math.max(b.rest, 35); // they sleep in turns
}
// Horsemen: once the lines are at grips they ride at the enemy's wing, or at whoever shoots from behind it, strike, and
// after a while ride back to their place. leap: 0 waiting, 1 on their way, 2 among them, 3 on the way back.
function ride(w, p, f, s) {
  const mine = f.state === 'charge' || f.state === 'counter' || (f.state === 'withdraw' && f.follow && s.side === 'd'), v = PACE[s.m];
  if (!s.leap) {
    if (!mine || s.rest > w.tick || healthOf(p) < 60 || (w.tick - f.since) < HOUR * (0.4 + (p.id % 4) * 0.12) || f[`m${s.side}`] < CONFIG.MORALE_BREAK) return false;
    s.leap = 1; s.hit = 0; s.back = w.tick + HOUR * 5;
  }
  if (s.leap === 1 || s.leap === 2) {
    if (w.tick > s.back || !mine) { s.leap = 3; return true; }
    const foe = nearestFoe(w, p, s.leap === 1 ? 26 : 9, (o) => armsOf(o).shot || o.soldier?.gun); if (!foe) { s.leap = 3; return true; }
    if (s.leap === 1 && foe[1] < 2) { s.leap = 2; s.back = Math.min(s.back, w.tick + Math.round(HOUR * CONFIG.RIDERS_STAY * (0.7 + (p.id % 5) * 0.15))); }
    s.cover = 0; s.still = 0; if (foe[1] < 1.1) { p.ai.path = null; s.go = null; } else step(w, p, null, foe[0].x, foe[0].y, v);
    return true;
  }
  if (s.x === undefined || step(w, p, null, s.x, s.y, v * 0.8)) { s.leap = 0; s.rest = w.tick + HOUR * CONFIG.RIDERS_REST; }
  return true;
}
// Against a town wall every fourth man of the first ranks brings a ladder; once it stands, that stretch of the wall is open.
function climb(w, p, f, s) {
  if (s.side !== 'a' || s.r > 1 || p.id % 4 || s.gun || s.m || ageOfSide(w, f, 'a') > 5 || !onWall(w, f)) return false;
  const S = w.size; let at = -1, bd = 7; for (const i of rampart(townById(w, f.to))) { const d = Math.hypot(i % S + 0.5 - p.x, ((i / S) | 0) + 0.5 - p.y); if (w.tiles.road[i] === 3 && d < bd) { bd = d; at = i; } }
  if (at < 0) return false;
  const x = at % S, y = (at / S) | 0, L = lineOf(w, f, 'd'), works = (w.state.works ||= []); s.ladder = true;
  if (bd > 1.7) { step(w, p, null, x + 0.5 + (x + 0.5 - L.cx) / L.R * 1.3, y + 0.5 + (y + 0.5 - L.cy) / L.R * 1.3, 1.2); return true; }
  if (!works.some((q) => q.k === 'ladder' && q.q === s.k && Math.hypot(q.x - x, q.y - y) < 2)) works.push({ x, y, k: 'ladder', a: Math.round(Math.atan2(-L.uy, -L.ux) * 100) / 100, t: w.tick, q: s.k });
  return false;
}
// To a place on the wing he walks along behind his own line, not across that of the enemy.
function aside(w, p, f, s) {
  const L = lineOf(w, f, s.side), j = alongOf(L, p.x, p.y), t = w.tiles; if (Math.abs(s.j - j) < 11) return false;
  for (const b of [4, 7, 11, 1.5]) { const [x, y] = spotAt(f, L, j + Math.sign(s.j - j) * 9, b), i = (y | 0) * w.size + (x | 0); if (x > 2 && y > 2 && x < w.size - 2 && y < w.size - 2 && t.building[i] <= 0 && t.road[i] !== 3 && walkable(w, i) && t.waterType[i] === WATER.NONE) { step(w, p, null, x, y, s.m ? PACE[s.m] : CONFIG.RUN); return true; } }
  return false;
}
// Called from think(): true while the war decides what he does, false to let him live his day.
export function soldierThink(w, p, rng, band) {
  const s = p.soldier;
  if (!s) return false;
  if (!band || band.kingdom !== s.k) { discharge(w, p); return false; }
  const f = frontOf(w, s.f), ai = p.ai, b = p.body;
  if (!f) { // a guard at home goes about his day until an enemy comes near
    if (s.f) post(w, p, null);
    const foe = b.hunger > 20 && b.thirst > 20 && !(s.shy > w.tick) && nearestFoe(w, p, CONFIG.ARMY_SIGHT);
    if (!foe) { s.go = null; s.v = 1; return false; }
    ai.task = null; b.asleep = false; closeIn(w, p, foe, CONFIG.RUN); return true;
  }
  feed(w, p, f, band);
  if (b.hunger < 10 || b.thirst < 10) { s.go = null; return false; } // the wagons are empty: everyone for himself
  ai.task = null; b.asleep = false; ai.act = 2.6;
  if (s.o === 'home') return homeward(w, p, f, s, band);
  if (healthOf(p) < CONFIG.HURT_HEALTH) { f[`m${s.side}`] -= CONFIG.MORALE_DEAD * 45 / Math.max(7, f[`n${s.side}`]); for (const q of b.injuries) q.bandaged = true; sendHome(w, p, f); return true; } // out of the line, to the surgeon, and home on his own feet
  if (s.o === 'come') { const road = f.roads[band.id]; s.v = 1; if (!road || follow(w, p, road, road.length - 1, (p.id % 3) - 1, true)) { s.o = 0; ai.path = null; } return true; }
  const a = s.side === 'a', T = tactics(w, f, s.side), arms = armsOf(p), blade = !arms.shot || arms.blade, near = (R) => nearestFoe(w, p, R);
  if (a && f.state === 'march') { s.v = 1; s.go = null; const wide = f.wide || 3, q = s.q ?? p.id % 30; if (follow(w, p, f.way, Math.max(0, Math.round(f.at) - Math.floor(q / wide)), (q % wide - (wide - 1) / 2) * 0.9, true)) ai.path = null; return true; }
  if (s.x === undefined) return true; // the general has not placed him yet
  if (s.m && ride(w, p, f, s)) return true;
  if (f.state === 'take') { // around the plaza, or after whoever is still there
    const C = townById(w, f.to), foe = near(8), k = p.id * 2.399, r = a ? CONFIG.PLAZA_RADIUS - 0.4 + (p.id % 6) * 0.8 : 1.4 + (p.id % 4) * 0.7; if (foe && (foe[1] < 4 || !arms.shot)) closeIn(w, p, foe, 1.1); else step(w, p, f, C.campX + 0.5 + Math.cos(k) * r, C.campY + 0.5 + Math.sin(k) * r, 1);
    return true;
  }
  const goes = a ? f.state === 'charge' : f.state === 'counter', gun = s.gun && !ENGINES[s.gun.e].armour;
  if (s.from > w.tick) { s.go = null; if (s.still !== undefined) s.still += CONFIG.THINK_EVERY; return true; } // the wave or the group whose turn has not come yet
  if (goes && climb(w, p, f, s)) return true;
  // whoever gets this close is met man to man, but nobody runs out of the line after him
  const foe = !gun && !s.up && (goes || blade || f.state === 'charge' || f.state === 'counter') ? near(blade ? 2.6 : 1.8) : null;
  if (foe && T.drill !== 'squad' && Math.hypot(foe[0].x - s.x, foe[0].y - s.y) < 3.4) { closeIn(w, p, foe, goes ? 1.1 : 0.9); return true; }
  const far = Math.hypot(s.x - p.x, s.y - p.y); if (far > 13 && aside(w, p, f, s)) return true;
  const ahead = (s.x - p.x) * s.fx + (s.y - p.y) * s.fy;
  hold(w, p, f, s, goes && !gun ? (far > 2.5 || T.pace > 0.85 ? CONFIG.RUN * T.pace : T.pace) : ahead < -0.3 && far < 6 ? CONFIG.BACKWARDS : far > 9 && inLine(f, s.side) ? CONFIG.RUN : 1);
  return true;
}
// Home again: back along the way of the army, then along the road from his own town.
function homeward(w, p, f, s, band) {
  s.v = s.m ? 1.5 : nearestFoe(w, p, 9) ? CONFIG.RUN : 1;
  const road = f.roads[band.id], own = (s.side === 'a' ? f.from : f.to) === band.id, off = (p.id % 5 - 2) * 0.8;
  if (!s.leg) { if (s.side !== 'a' || follow(w, p, f.way, 0, off)) s.leg = 1; if (!own || s.side === 'a') return true; }
  if (own || !road || follow(w, p, road, 0, off)) { if (enemiesOf(w, s.k).length && healthOf(p) > CONFIG.HURT_HEALTH + 12) { post(w, p, null); if (!(s.shy > w.tick)) send(w, band, [p]); } else discharge(w, p); } // as long as the war lasts he stays under arms: on to where he is needed, or on guard in his town
  return true;
}
