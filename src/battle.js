// Battle (section 19.2). Everyone strikes or shoots at the beat of his own weapon, at whoever he can reach; armour,
// skill and cover decide what comes of it. Engines throw stones, balls and shells that fly for a while and come down
// where they come down: on men, on trenches, on the town wall and on houses, which crack, burn and fall. The towers
// of a town shoot back. Who stands where, and when an army goes over, is decided in front.js.
import { CONFIG } from './config.js';
import { ENGINES } from './data.js';
import { hash01 } from './rng.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER, touch } from './world.js';
import { near, kill } from './entities.js';
import { injure, healthOf } from './body.js';
import { emote } from './mind.js';
import { BUILDINGS, building, buildingsOf, damage, setAlight, breach, townById, rampart } from './town.js';
import { skill, gainXp } from './skills.js';
import { armsOf, reachOf, blowOf, hitOf, guardOf, useItem } from './items.js';
import { countDead } from './diplomacy.js';
import { fronts, frontOf, foesOf, fell, inLine } from './front.js';

const HOUR = TICKS_PER_HOUR, PARTS = ['head', 'torso', 'torso', 'armL', 'armR', 'legL', 'legR'];
const scar = (w, o) => { const L = (w.state.scars ||= []); L.push({ t: w.tick, ...o }); if (L.length > CONFIG.SCARS_MAX) L.shift(); };
const middle = (b) => { const d = BUILDINGS[b.up || b.type]; return [b.x + d.w / 2, b.y + d.h / 2]; };

// Every tick: shells come down, and whoever's weapon is ready uses it.
export function battleTick(w, bus) {
  const flying = w.state.shells;
  if (flying?.length) for (let k = 0; k < flying.length; k++) if (flying[k].t1 <= w.tick) land(w, flying.splice(k--, 1)[0], w.rng, bus);
  for (const p of w.people) {
    const s = p.soldier;
    if (!s || s.next > w.tick || !p.alive) continue;
    if (p.health < CONFIG.DOWNED_HEALTH) { s.next = w.tick + HOUR; continue; }
    if (s.gun) { serve(w, p, s, w.rng); continue; }
    const arms = armsOf(p), beat = arms.beat || 14, far = !!arms.shot;
    s.next = w.tick + Math.round(beat * w.rng.range(0.85, 1.2));
    const foe = nearest(w, p, s.o === 'home' ? 1.8 : reachOf(p) * (far ? CONFIG.FRONT_REACH : 1), far); // on the way home they only defend themselves
    if (foe) strike(w, p, foe, arms, beat, w.rng, bus); else if (s.side === 'a') storm(w, p, arms, w.rng, bus);
  }
}
// The nearest enemy soldier in reach; those who shoot do not all pick the same one.
function nearest(w, p, R, far) {
  let best = null, bv = Infinity;
  for (const o of foesOf(w, p.soldier.k)) {
    const d2 = (o.x - p.x) ** 2 + (o.y - p.y) ** 2;
    if (d2 > R * R || o.health < CONFIG.DOWNED_HEALTH) continue;
    const v = Math.sqrt(d2) + (far ? hash01(p.id, o.id, w.tick >> 5) * 3 : 0);
    if (v < bv) { bv = v; best = o; }
  }
  return best;
}
// A man in a trench, behind his stakes or up on the wall is hard to hit, but only from before him.
const covered = (o, x, y) => !!o.soldier?.cover && (x - o.x) * o.soldier.fx + (y - o.y) * o.soldier.fy > 0;

function strike(w, p, foe, arms, beat, rng, bus) {
  const s = p.soldier, far = !!arms.shot, d = Math.hypot(foe.x - p.x, foe.y - p.y), part = beat / HOUR;
  s.fight = w.tick; p.dir = foe.x >= p.x ? 1 : -1; // shown striking at him
  if (far) p.shot = [w.tick, foe.x, foe.y, arms.shot];
  // the weapon and the skill of both, then the distance and what the other stands behind
  let hit = CONFIG.BATTLE_HIT * part * hitOf(p) * (0.6 + p.health / 250) * (1 + (skill(p, far ? 'archery' : 'melee') - (far ? 0 : skill(foe, 'melee'))) / 40);
  if (far) hit *= CONFIG.SHOT_AIM * (d < 2.2 ? CONFIG.POINT_BLANK : 1.2 - 0.05 * d) * (covered(foe, p.x, p.y) ? CONFIG.COVER : 1);
  if (rng.chance(part)) { gainXp(p, far ? 'archery' : 'melee', 0.5); useItem(p, 'weapon'); }
  if (!rng.chance(Math.min(0.9, hit))) return;
  for (const slot of ['shield', 'helmet', 'armor']) useItem(foe, slot);
  wound(w, foe, blowOf(p) / CONFIG.BLOW_NORM * (1 - guardOf(foe, arms.pierce || 0)), 'cut', p, rng, bus);
}
// by: the soldier whose blow it was, or a stand-in with his country when he is dead by now.
function wound(w, o, blow, type, by, rng, bus) {
  o.hurt = w.tick;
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
  if (damage(w, best, (0.8 + blowOf(p) * 0.6) * CONFIG.BLOW_HOUSE, 'war', bus)) razed(best, bus); else if (rng.chance(CONFIG.TORCH_CHANCE * (BUILDINGS[best.type].wood ? 1 : 0.4) * (far ? 0.3 : 1))) setAlight(w, best);
}
function razed(b, bus) { if (bus && ['castle', 'cathedral', 'temple', 'town_hall', 'university', 'skyscraper', 'stadium', 'power_plant'].includes(b.type)) bus.emit('razed', { what: b.type, town: b.band, x: b.x, y: b.y }); }

// ---------- engines ----------
// A gun is served by one man, and goes where he goes; it fires from the line, never on the march.
function serve(w, p, s, rng) {
  const E = ENGINES[s.gun.e], f = frontOf(w, s.f);
  s.next = w.tick + 8;
  if (!f || !inLine(f, s.side) || (p.ai.path?.length && !E.armour) || s.gun.load > w.tick) return;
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
    if (ring.length && r < 0.5) { // everyone at the same few stones, so there is a hole in the end
      const m = f.way[f.posts[Math.min(f.post, f.posts.length - 1)]], mx = m % S, my = (m / S) | 0, far = (i) => Math.hypot(i % S - mx, ((i / S) | 0) - my);
      const near6 = ring.filter((i) => w.tiles.road[i] === 3 && far(i) < 7 && reach(i % S + 0.5, ((i / S) | 0) + 0.5)).sort((a, b) => (w.state.breach?.[b] || 0) - (w.state.breach?.[a] || 0) || far(a) - far(b));
      if (near6.length) { const i = near6[rng.int(0, Math.min(3, near6.length - 1))]; return [i % S + 0.5, ((i / S) | 0) + 0.5]; }
    }
    if (r < 0.78) { // what is hit already is hit again until it falls; the towers and the barracks before the homes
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
  const foes = foesOf(w, s.k).filter((o) => reach(o.x, o.y));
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
      for (const o of foesOf(w, f.d)) { const d = Math.hypot(o.x - x, o.y - y); if (d < fd) { fd = d; foe = o; } }
      if (foe) (w.state.shells ||= []).push({ k: (b.era || 0) >= 5 ? 'bullet' : 'arrow', x0: x, y0: y, z: b.type === 'castle' ? 34 : 38, x1: foe.x + w.rng.gauss(0, 0.4), y1: foe.y + w.rng.gauss(0, 0.4), t0: w.tick, t1: w.tick + Math.max(4, Math.round(fd * 1.1)), q: f.d, f: f.id });
    }
  }
}

// ---------- where it comes down ----------
function land(w, sh, rng, bus) {
  const E = ENGINES[sh.e], x = sh.x1, y = sh.y1, S = w.size, t = w.tiles, by = w.byId.get(sh.by)?.alive ? w.byId.get(sh.by) : { soldier: { k: sh.q } };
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
      if (damage(w, h, E.blow * CONFIG.BLOW_HOUSE * (direct ? 1 : 0.45) * rng.range(0.8, 1.2), 'war', bus)) razed(h, bus); else if (rng.chance(E.fire * (BUILDINGS[h.type].wood ? 1 : 0.4))) setAlight(w, h);
    }
  }
  const people = []; near(w, x, y, E.r, (o) => { if (!o.ai.carriedBy) people.push(o); });
  for (const o of people) if (o.alive && rng.chance(0.7 * (o.soldier?.cover ? 0.4 : 1))) {
    if (o.soldier?.gun && Math.hypot(o.x - x, o.y - y) < 0.8 && rng.chance(0.4)) { scar(w, { k: 'gun', x: o.x, y: o.y, e: o.soldier.gun.e, d: o.dir }); o.soldier.gun = null; } // the gun is gone
    wound(w, o, E.hurt / 45 * rng.range(0.6, 1.2) * (1 - guardOf(o, 0.5)), sh.k === 'shell' || sh.k === 'rocket' ? 'burn' : 'fracture', by, rng, bus);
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
  if (S.works?.length) { const n = S.works.length; S.works = S.works.filter((q) => w.tick - q.t < (q.k === 'barricade' ? 2 : CONFIG.WORK_DAYS) * TICKS_PER_DAY && w.tiles.building[q.y * w.size + q.x] <= 0); if (S.works.length !== n) w.dug = null; }
}
