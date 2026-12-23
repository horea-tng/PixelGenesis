// Battle (section 19.2). Everyone strikes or shoots at the beat of his own weapon, at whoever he can reach; armour,
// skill, distance and cover decide what comes of it. A rank of musketeers fires as one; who has a bayonet uses it when
// the enemy is upon him; a horseman's first blow has the weight of the horse behind it. Engines throw stones, balls and
// shells that fly for a while and come down where they come down: on men, on trenches, on the town wall and on houses,
// which crack, burn and fall; rams beat on the wall. The towers of a town shoot back, and what flies has its own turn
// (air.js). Who stands where, and when an army goes over, is decided in front.js.
import { CONFIG } from './config.js';
import { ENGINES, AIRCRAFT } from './data.js';
import { hash01 } from './rng.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER, touch } from './world.js';
import { near, kill } from './entities.js';
import { injure, healthOf } from './body.js';
import { emote } from './mind.js';
import { BUILDINGS, building, buildingsOf, damage, setAlight, breach, townById, rampart } from './town.js';
import { skill, gainXp } from './skills.js';
import { armsOf, reachOf, blowOf, hitOf, guardOf, useItem } from './items.js';
import { countDead } from './diplomacy.js';
import { fronts, frontOf, foesOf, fell, bled, inLine } from './front.js';
import { place, stretch, tactics, ageOfSide } from './line.js';
import { airTick } from './air.js';

const HOUR = TICKS_PER_HOUR, PARTS = ['head', 'torso', 'torso', 'armL', 'armR', 'legL', 'legR'];
const scar = (w, o) => { const L = (w.state.scars ||= []); L.push({ t: w.tick, ...o }); if (L.length > CONFIG.SCARS_MAX) L.shift(); };
const middle = (b) => { const d = BUILDINGS[b.up || b.type]; return [b.x + d.w / 2, b.y + d.h / 2]; };

// Every tick: shells come down, and whoever's weapon is ready uses it.
export function battleTick(w, bus) {
  const flying = w.state.shells;
  if (flying?.length) for (let k = 0; k < flying.length; k++) if (flying[k].t1 <= w.tick) land(w, flying.splice(k--, 1)[0], w.rng, bus);
  airTick(w, bus);
  for (const p of w.people) {
    const s = p.soldier;
    if (!s || s.next > w.tick || !p.alive) continue;
    if (p.health < CONFIG.DOWNED_HEALTH) { s.next = w.tick + HOUR; continue; }
    if (s.gun) { serve(w, p, s, w.rng); continue; }
    const f = frontOf(w, s.f), own = armsOf(p), late = s.m === 'horse' && !!own.blade; // the horsemen of the later ages leave their muskets on the saddle
    let arms = late ? SABRE : own, beat = arms.beat || 14; const far = !!arms.shot, R = s.o === 'home' ? 1.8 : far ? (f && arms.front) || reachOf(p) * CONFIG.FRONT_REACH : arms.reach || 1.6; // on the way home they only defend themselves
    const volley = far && f && s.x !== undefined && beat > 40 && inLine(f, s.side) && tactics(w, f, s.side).drill === 'volley';
    if (volley) { const ph = (s.r % 3) * 17 + stretch(s.j) * 4; beat = 51; s.next = Math.ceil((w.tick + 6 - ph) / 51) * 51 + ph + p.id % 3; if (Math.abs((w.tick - ph) % 51) > 6) continue; } else s.next = w.tick + Math.round(beat * w.rng.range(0.85, 1.2)); // rank after rank, company after company
    let foe = nearest(w, p, R, far); if (foe && far && own.blade && Math.hypot(foe.x - p.x, foe.y - p.y) < BAYONET.reach) { arms = BAYONET; if (!volley) s.next = w.tick + BAYONET.beat; }
    if (foe) strike(w, p, foe, arms, beat, w.rng, bus, R); else if (s.side === 'a') storm(w, p, arms, w.rng, bus);
  }
}
const SABRE = { beat: 13, reach: 1.9, hit: 1.1, blow: 2.4 }, BAYONET = { beat: 15, reach: 1.9, hit: 1, blow: 1.9 };
// The nearest enemy soldier in reach; those who shoot do not all pick the same one, and only one they can see: arrows
// go over a house, bullets do not.
function nearest(w, p, R, far) {
  const three = [], flat = far && armsOf(p).plain;
  for (const o of foesOf(w, p.soldier.k)) {
    const d2 = (o.x - p.x) ** 2 + (o.y - p.y) ** 2;
    if (d2 > R * R || !o.alive || o.health < CONFIG.DOWNED_HEALTH) continue;
    const d = Math.sqrt(d2), v = d + (far && d > 2.2 ? hash01(p.id, o.id, w.tick >> 5) * 3 : 0); // whoever is at his throat comes first
    if (three.length < 3 || v < three[2][0]) { three.push([v, o]); three.sort((a, b) => a[0] - b[0]); three.length = Math.min(3, three.length); }
  }
  return (three.find(([, o]) => !flat || seenFrom(w, p, o)) || [])[1] || null;
}
function seenFrom(w, p, o) {
  const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy), t = w.tiles.building, s = w.size;
  for (let q = 1.2; q < d - 1.2; q += 0.6) if (t[((p.y + dy * q / d) | 0) * s + ((p.x + dx * q / d) | 0)] > 0) return false; // out of a window or round a corner they do shoot
  return true;
}
// A man in a trench, behind his stakes or up on the wall is hard to hit, but only from before him: the share of shots that still find him.
const cover = (o, x, y) => (o.soldier?.cover && (x - o.x) * o.soldier.fx + (y - o.y) * o.soldier.fy > 0 ? o.soldier.cover : 1);

// What arms of a later age are worth against those of an earlier one: whoever has never met them stands too close
// together and too upright, and his own hardly get through. gap: ages ahead, or behind.
const edge = (gap) => (1 + CONFIG.AGE_HITS * (gap > 0 ? 1 : 0.5)) ** gap;
function strike(w, p, foe, arms, beat, rng, bus, R) {
  const s = p.soldier, far = !!arms.shot, d = Math.hypot(foe.x - p.x, foe.y - p.y), part = beat / HOUR; let blow = arms.blow || blowOf(p);
  s.fight = w.tick; p.dir = foe.x >= p.x ? 1 : -1; // shown striking at him
  if (far) p.shot = [w.tick, foe.x, foe.y, arms.shot];
  // the weapon and the skill of both, then the distance and what the other stands behind
  let hit = CONFIG.BATTLE_HIT * part * (arms.blow ? arms.hit : hitOf(p)) * (0.6 + p.health / 250) * (1 + (skill(p, far ? 'archery' : 'melee') - (far ? 0 : skill(foe, 'melee'))) / 40);
  const f = frontOf(w, s.f); if (f && foe.soldier) hit *= edge(ageOfSide(w, f, s.side) - ageOfSide(w, f, s.side === 'a' ? 'd' : 'a'));
  if (far) hit *= (arms.plain ? CONFIG.SHOT_AIM : CONFIG.BOW_AIM) * (d < 2.2 ? CONFIG.POINT_BLANK : 1.25 - 0.8 * d / R) * cover(foe, p.x, p.y) * (arms.plain && foe.soldier && !foe.soldier.still ? CONFIG.IN_THE_OPEN : 1);
  if (s.m && s.leap === 2 && !s.hit) { // the shock of the charge, unless he rides onto a hedge of spears
    s.hit = 1; const pikes = foe.soldier?.still > HOUR && (armsOf(foe).reach || 0) >= 2.3 && (!armsOf(foe).shot || armsOf(foe).blade); hit = pikes ? hit : 0.8; blow *= pikes ? 1 : s.m === 'horse' ? CONFIG.HORSE_SHOCK : CONFIG.HORSE_SHOCK * 0.8;
    if (pikes && rng.chance(0.35)) wound(w, p, 1.1 * (1 - guardOf(p, 0.2)), 'cut', foe, rng, bus); if (!p.alive) return;
  }
  if (rng.chance(part)) { gainXp(p, far ? 'archery' : 'melee', 0.5); useItem(p, 'weapon'); }
  if (!rng.chance(Math.min(0.9, hit))) return;
  for (const slot of ['shield', 'helmet', 'armor']) useItem(foe, slot);
  wound(w, foe, blow / CONFIG.BLOW_NORM * (1 - guardOf(foe, arms.pierce || 0)), 'cut', p, rng, bus);
}
// by: the soldier whose blow it was, or a stand-in with his country when he is dead by now.
function wound(w, o, blow, type, by, rng, bus) {
  o.hurt = w.tick; bled(w, o, blow);
  injure(w, o, rng.pick(PARTS), blow < 0.6 ? 'bruise' : type, Math.min(95, rng.range(20, 55) * blow), rng, bus);
  o.health = healthOf(o);
  if (o.health >= CONFIG.DOWNED_HEALTH && !rng.chance(Math.min(CONFIG.BATTLE_KILL_MOST, CONFIG.BATTLE_KILL * blow))) return;
  countDead(w, by, o); fell(w, o);
  scar(w, { k: 'body', x: o.x, y: o.y, q: o.soldier?.k ?? 0, d: o.dir, id: o.id });
  kill(w, o, 'battle', by.id || null, bus);
}

// No enemy before him: a soldier in an enemy town turns on its houses, with a torch or through the windows.
function storm(w, p, arms, rng, bus) {
  const f = frontOf(w, p.soldier.f), far = !!arms.shot;
  if (!f || p.id % 5 > 2 || !(f.state === 'take' || f.state === 'charge')) return;
  let best = null, bd = far ? 5.5 : 2.4;
  for (const b of buildingsOf(w, { id: f.to })) {
    if (!b.built || b.fire || b.type === 'field' || BUILDINGS[b.type].plaza) continue;
    const [x, y] = middle(b), d = Math.max(0, Math.hypot(x - p.x, y - p.y) - BUILDINGS[b.type].w * 0.4); if (d < bd) { bd = d; best = b; }
  }
  if (!best) return;
  const [x, y] = middle(best);
  p.soldier.fight = w.tick; p.dir = x >= p.x ? 1 : -1;
  if (far) p.shot = [w.tick, x + rng.range(-0.8, 0.8), y + rng.range(-0.6, 0.6), arms.shot]; else p.soldier.torch = w.tick;
  if (damage(w, best, (0.8 + blowOf(p) * 0.6) * CONFIG.BLOW_HOUSE, 'war', bus)) razed(best, bus); else if (rng.chance(CONFIG.TORCH_CHANCE * (BUILDINGS[best.type].wood ? 1 : 0.4) * (far ? 0.03 : 1))) setAlight(w, best);
}
function razed(b, bus) { if (bus && ['castle', 'cathedral', 'temple', 'town_hall', 'university', 'skyscraper', 'stadium', 'power_plant'].includes(b.type)) bus.emit('razed', { what: b.type, town: b.band, x: b.x, y: b.y }); }

// ---------- engines ----------
// A gun is served by one man, and goes where he goes; it fires from the line, never on the march.
function serve(w, p, s, rng) {
  const E = ENGINES[s.gun.e], f = frontOf(w, s.f);
  s.next = w.tick + 8;
  if (!f || !inLine(f, s.side) || ((p.ai.path?.length || s.go) && !E.armour) || s.gun.load > w.tick) return;
  if (E.ram) { // swung against the stones before it, or at the gate
    const S = w.size; let at = -1, bd = E.reach; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const i = ((p.y | 0) + y) * S + (p.x | 0) + x, d = Math.hypot(i % S + 0.5 - p.x, ((i / S) | 0) + 0.5 - p.y); if (w.tiles.road[i] === 3 && d < bd) { bd = d; at = i; } }
    if (at < 0) { s.next = w.tick + HOUR; return; }
    s.gun.load = w.tick + Math.round(E.every * HOUR); s.gun.fired = w.tick; p.dir = at % S + 0.5 >= p.x ? 1 : -1; breach(w, at, E.blow); return;
  }
  const at = aim(w, p, s, E, f, rng);
  if (!at) { s.next = w.tick + HOUR; return; }
  s.gun.load = w.tick + Math.round(E.every * HOUR * rng.range(0.85, 1.2)); s.gun.fired = w.tick; s.fight = w.tick; p.dir = at[0] >= p.x ? 1 : -1;
  gainXp(p, 'archery', 0.5);
  for (let n = 0; n < (E.salvo || 1); n++) {
    const d = Math.hypot(at[0] - p.x, at[1] - p.y), off = CONFIG.GUN_SPREAD + d * CONFIG.GUN_SPREAD_TILE + (E.salvo ? 1.1 : 0), x1 = at[0] + rng.gauss(0, off), y1 = at[1] + rng.gauss(0, off), t0 = w.tick + n * 4;
    (w.state.shells ||= []).push({ k: E.shell, e: s.gun.e, x0: p.x + p.dir * 0.8, y0: p.y, x1, y1, t0, t1: t0 + Math.max(5, Math.round(d * E.ticks)), by: p.id, q: s.k, f: f.id });
  }
}
// What a gun is laid on: the wall in the way, the houses behind the enemy's line, or the line itself and its guns.
function aim(w, p, s, E, f, rng) {
  const reach = (x, y) => { const d = Math.hypot(x - p.x, y - p.y); return d <= E.reach && d >= E.least; }, r = rng.float();
  if (s.side === 'a') {
    const T = townById(w, f.to), S = w.size;
    const ring = rampart(T);
    if (ring.length && rng.chance(0.5)) { // everyone at the same few stones, so there is a hole in the end
      const [mx, my] = place(w, f, f.edge), far = (i) => Math.hypot(i % S + 0.5 - mx, ((i / S) | 0) + 0.5 - my);
      const near6 = ring.filter((i) => w.tiles.road[i] === 3 && far(i) < 7 && reach(i % S + 0.5, ((i / S) | 0) + 0.5)).sort((a, b) => (w.state.breach?.[b] || 0) - (w.state.breach?.[a] || 0) || far(a) - far(b));
      if (near6.length) { const i = near6[rng.int(0, Math.min(3, near6.length - 1))]; return [i % S + 0.5, ((i / S) | 0) + 0.5]; }
    }
    if (r < CONFIG.AIM_HOUSES) { // what is hit already is hit again until it falls; the towers and the barracks before the homes
      let best = null, bv = -Infinity;
      for (const b of buildingsOf(w, T)) {
        if (!b.built || b.type === 'field' || BUILDINGS[b.type].plaza) continue;
        const [x, y] = middle(b); if (!reach(x, y)) continue;
        const v = (1 - (b.hp ?? 1)) * 5 + (['watchtower', 'castle', 'barracks'].includes(b.type) ? 3 : 0) - Math.hypot(x - p.x, y - p.y) * 0.25 + rng.range(0, 3.5);
        if (v > bv) { bv = v; best = b; }
      }
      if (best) return middle(best);
    }
  }
  const foes = foesOf(w, s.k).filter((o) => o.alive && o.soldier && reach(o.x, o.y));
  if (!foes.length) return null;
  const guns = foes.filter((o) => o.soldier.gun), o = guns.length && rng.chance(0.35) ? rng.pick(guns) : rng.pick(foes);
  return [o.x, o.y];
}
// The watchtowers and the castle of a town under attack, all at their own moment.
export function towersShoot(w) {
  const beat = Math.round(CONFIG.TOWER_TICKS / CONFIG.THINK_EVERY);
  for (const f of fronts(w)) {
    if (!inLine(f, 'd')) continue;
    for (const b of buildingsOf(w, { id: f.to })) {
      if ((b.type !== 'watchtower' && b.type !== 'castle') || !b.built || (w.tick / CONFIG.THINK_EVERY + b.id * 3) % beat) continue;
      const [x, y] = middle(b); let foe = null, fd = CONFIG.TOWER_REACH;
      for (const o of foesOf(w, f.d)) { const d = Math.hypot(o.x - x, o.y - y); if (d < fd && o.alive) { fd = d; foe = o; } }
      if (foe) (w.state.shells ||= []).push({ k: (b.era || 0) >= 5 ? 'bullet' : 'arrow', x0: x, y0: y, z: b.type === 'castle' ? 34 : 38, x1: foe.x + w.rng.gauss(0, 0.4), y1: foe.y + w.rng.gauss(0, 0.4), t0: w.tick, t1: w.tick + Math.max(4, Math.round(fd * 1.1)), q: f.d, f: f.id });
    }
  }
}

// ---------- where it comes down ----------
export function land(w, sh, rng, bus) {
  const E = ENGINES[sh.e] || AIRCRAFT[sh.e], x = sh.x1, y = sh.y1, S = w.size, t = w.tiles, by = w.byId.get(sh.by)?.alive ? w.byId.get(sh.by) : { soldier: { k: sh.q } };
  if (x < 1 || y < 1 || x >= S - 1 || y >= S - 1) return;
  if (!E) { // an arrow from a tower: whoever stands where it lands
    let hit = null; near(w, x, y, 0.9, (o) => { if (o.soldier && o.soldier.k !== sh.q) hit = o; });
    if (hit && rng.chance(0.4)) wound(w, hit, 1.1 * (1 - guardOf(hit, 0.2)), 'cut', by, rng, bus);
    return;
  }
  const i = (y | 0) * S + (x | 0), blasts = (w.state.blasts ||= []);
  blasts.push({ x, y, t: w.tick, k: sh.k, r: E.r }); if (blasts.length > 40) blasts.shift();
  const seen = new Set();
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const j = i + b * S + a, direct = j === i, v = t.building[j];
    if (t.road[j] === 3) breach(w, j, E.blow * (direct ? 1 : 0.5));
    if (v > 0 && !seen.has(v) && (direct || Math.hypot(a, b) <= E.r)) {
      seen.add(v); const h = building(w, v); if (!h) continue;
      if (damage(w, h, E.blow * CONFIG.BLOW_HOUSE * (direct ? 1 : 0.45) * rng.range(0.8, 1.2), 'war', bus)) razed(h, bus); else if (rng.chance(E.fire * CONFIG.SHELL_FIRE * (BUILDINGS[h.type].wood ? 1 : 0.4))) setAlight(w, h);
    }
  }
  const f = frontOf(w, sh.f), more = f ? Math.max(1, edge(ageOfSide(w, f, sh.q === f.a ? 'a' : 'd') - ageOfSide(w, f, sh.q === f.a ? 'd' : 'a'))) : 1;
  const people = []; near(w, x, y, E.r, (o) => { if (!o.ai.carriedBy) people.push(o); });
  for (const o of people) if (o.alive && rng.chance((E.dives ? 0.8 : CONFIG.BLAST_HIT * more) * (o.soldier?.cover ? 0.5 : 1))) {
    if (o.soldier?.gun && Math.hypot(o.x - x, o.y - y) < 0.8 && rng.chance(0.4)) { scar(w, { k: 'gun', x: o.x, y: o.y, e: o.soldier.gun.e, d: o.dir }); o.soldier.gun = null; } // the gun is gone
    wound(w, o, E.hurt / 45 * rng.range(0.6, 1.2) * (1 - guardOf(o, 0.5)), ['shell', 'rocket', 'bomb'].includes(sh.k) ? 'burn' : 'fracture', by, rng, bus);
  } else if (o.alive && !o.soldier) emote(o, 'fear');
  // the ground: a hole, splintered trees, a stretch of trench caved in
  if (!t.road[i] && t.building[i] === -1 && t.waterType[i] === WATER.NONE) scar(w, { k: 'hole', x, y, r: E.r });
  if (w.state.works?.length && rng.chance(0.5)) { const n = w.state.works.length; w.state.works = w.state.works.filter((q) => Math.hypot(q.x + 0.5 - x, q.y + 0.5 - y) > E.r * 0.6); if (w.state.works.length !== n) w.dug = null; }
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const j = i + b * S + a; if (t.treeAge[j] && Math.hypot(a, b) <= E.r && rng.chance(0.6)) { t.treeAge[j] = 0; t.vegDensity[j] = Math.min(t.vegDensity[j], 12); touch(w, j); } }
}

// Once an hour: what has been seen long enough goes.
export function clearField(w) {
  const S = w.state;
  if (S.blasts?.length) S.blasts = S.blasts.filter((b) => w.tick - b.t < HOUR * 3);
  if (S.scars?.length) S.scars = S.scars.filter((c) => w.tick - c.t < (c.k === 'body' ? CONFIG.BODY_HOURS * HOUR : CONFIG.SCAR_DAYS * TICKS_PER_DAY));
  if (S.works?.length) { const n = S.works.length; S.works = S.works.filter((q) => (q.k === 'ladder' ? w.tick - q.t < TICKS_PER_DAY && w.tiles.road[q.y * w.size + q.x] === 3 && !w.rng.chance(CONFIG.LADDER_FALLS) : w.tick - q.t < (q.k === 'barricade' ? 3 : CONFIG.WORK_DAYS) * TICKS_PER_DAY && w.tiles.building[q.y * w.size + q.x] <= 0)); if (S.works.length !== n) w.dug = null; }
}
