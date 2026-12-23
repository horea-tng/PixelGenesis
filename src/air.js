// What flies over the front (section 19.2). Biplanes come over the trenches and drop small bombs, jets are gone before
// one looks up, helicopters hang over their own line and fire rockets, drones dive on a man or a gun. An army brings a
// few of them, by its size and by the metal of its town. The whole way of a flight is known when it starts, and so is
// whether it is shot down on it: where it is at any moment follows from the clock, so nothing has to be steered.
import { CONFIG } from './config.js';
import { AIRCRAFT } from './data.js';
import { TICKS_PER_HOUR } from './world.js';
import { canPay, pay } from './materials.js';
import { BUILDINGS, buildingsOf, eraOf, townById } from './town.js';
import { fronts, foesOf, inLine, men } from './front.js';
import { lineOf, ageOfSide } from './line.js';
import { land } from './battle.js';

const HOUR = TICKS_PER_HOUR, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// What an army of n men brings along. f.air: for each side its machines, [{ k: kind, n: how many, next: when one is ready }].
export function airForce(w, f, side, band, n) {
  const era = eraOf(band), list = (f.air[side] = []);
  for (const [k, A] of Object.entries(AIRCRAFT)) {
    if (era < A.from || era > A.to) continue;
    let have = 0; for (const most = Math.min(CONFIG.AIR_MAX, Math.max(n >= A.per * 0.5 ? 1 : 0, Math.floor(n / A.per))); have < most && canPay(band, [0, 0, A.metal]); have++) pay(band, [0, 0, A.metal]);
    if (have) list.push({ k, n: have, next: 0 });
  }
}
// Where a flight is: [x, y, heading, height from 0 to 1, falling from 0 to 1].
export function flightAt(a, tick) {
  const A = AIRCRAFT[a.k], t = tick - a.t0, dx = a.x1 - a.x0, dy = a.y1 - a.y0, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, head = Math.atan2(uy, ux), v = A.pace;
  const down = a.down && tick > a.down ? (tick - a.down) / CONFIG.FALL_TICKS : 0; if (down) { const [x, y, h, z] = flightAt({ ...a, down: 0 }, a.down); return [x + Math.cos(h) * v * (tick - a.down) * 0.6, y + Math.sin(h) * v * (tick - a.down) * 0.6, h + down * 2.2, z * (1 - down), down]; }
  const up = (d, all) => Math.min(1, d / 7, (all - d) / 7);
  if (A.dives) { const f = Math.min(1, t * v / l); return [a.x0 + dx * f + Math.sin(t / 9 + a.id) * 0.5 * (1 - f), a.y0 + dy * f + Math.cos(t / 7 + a.id) * 0.4 * (1 - f), head, f > 0.9 ? (1 - f) * 10 : Math.min(1, f * 8), 0]; }
  if (A.hover) { const go = l / v, stay = A.hover * HOUR, f = t < go ? t / go : t < go + stay ? 1 : Math.max(0, 1 - (t - go - stay) / go); return [a.x0 + dx * f, a.y0 + dy * f + Math.sin(t / 11) * 0.25 * (f === 1 ? 1 : 0), t < go + stay ? head : head + Math.PI, Math.min(1, f * l / 5), 0]; }
  const out = l + 9, r = 5, d = t * v, all = out * 2 + Math.PI * r, s = a.turn; // straight over it, round in a half circle, and home beside the way it came
  if (d < out) return [a.x0 + ux * d, a.y0 + uy * d, head, up(d, all), 0];
  if (d < out + Math.PI * r) { const q = (d - out) / r; return [a.x0 + ux * (out + Math.sin(q) * r) - uy * s * (1 - Math.cos(q)) * r, a.y0 + uy * (out + Math.sin(q) * r) + ux * s * (1 - Math.cos(q)) * r, head + q * s, 1, 0]; }
  const b = out - (d - out - Math.PI * r); return [a.x0 + ux * b - uy * s * r * 2, a.y0 + uy * b + ux * s * r * 2, head + Math.PI, up(d, all), 0];
}
const lasts = (a) => { const A = AIRCRAFT[a.k], l = Math.hypot(a.x1 - a.x0, a.y1 - a.y0) || 1; return a.down ? a.down - a.t0 + CONFIG.FALL_TICKS : Math.ceil(A.dives ? l / A.pace : A.hover ? l / A.pace * 2 + A.hover * HOUR : ((l + 9) * 2 + Math.PI * 5) / A.pace); };

// Every tick: whoever is ready starts, bombs fall, and what was hit comes down.
export function airTick(w, bus) {
  const S = w.state, rng = w.rng;
  for (const f of fronts(w)) for (const side of ['a', 'd']) for (const m of f.air?.[side] || []) {
    if (!m.n || !inLine(f, side)) continue;
    if (!m.next) { m.next = w.tick + Math.round(rng.range(0.3, AIRCRAFT[m.k].every / m.n) * HOUR); continue; } if (m.next > w.tick) continue;
    m.next = w.tick + Math.round(AIRCRAFT[m.k].every * HOUR / m.n * rng.range(0.8, 1.2)); start(w, f, side, m, rng);
  }
  if (!S.flights?.length) return;
  for (let n = 0; n < S.flights.length; n++) {
    const a = S.flights[n], A = AIRCRAFT[a.k], t = w.tick - a.t0;
    if (t >= lasts(a)) { // home again; or it has struck, or lies in pieces
      S.flights.splice(n--, 1);
      if (!a.down && !A.dives) continue;
      const [x, y] = a.down ? flightAt(a, w.tick) : hunt(w, a, a.x1, a.y1, 3) || [a.x1, a.y1]; (S.scars ||= []).push({ t: w.tick, k: 'gun', e: a.k, x, y, d: 1 });
      land(w, { k: 'shell', e: a.k, x1: x, y1: y, q: a.q, by: 0, f: a.f }, rng, bus); if (A.dives) S.scars = S.scars.filter((c) => c.e !== a.k || c.t !== w.tick); // of a drone nothing is left
      continue;
    }
    if (A.dives || (a.down && w.tick >= a.down)) continue;
    const l = Math.hypot(a.x1 - a.x0, a.y1 - a.y0), drop = (x, y, off, fall) => (S.shells ||= []).push({ k: A.shell, e: a.k, ...from(a, w.tick), x1: x + rng.gauss(0, off), y1: y + rng.gauss(0, off), t0: w.tick, t1: w.tick + fall, by: 0, q: a.q, f: a.f });
    if (A.hover) { const go = l / A.pace, every = Math.round(A.hover * HOUR / A.drops); if (t > go && t < go + A.hover * HOUR && Math.floor(t - go) % every === 0) { const at = hunt(w, a, a.x1, a.y1, 17); if (at) drop(at[0], at[1], 0.9, Math.max(5, Math.round(Math.hypot(at[0] - a.x1, at[1] - a.y1) * A.ticks))); } continue; }
    const d = t * A.pace; for (let b = 0; b < A.drops; b++) { const at = l - 4 + b * 2.4; if (d >= at && d - A.pace < at) { const [x, y, h] = flightAt(a, w.tick); drop(x + Math.cos(h) * 3.2, y + Math.sin(h) * 3.2, 0.7, 12); } } // they fall on in the direction it flies
  }
}
const from = (a, tick) => { const [x, y, , z] = flightAt(a, tick); return { x0: x, y0: y, z: z * CONFIG.FLY_HIGH }; };
function hunt(w, a, x, y, R) { let best = null, bd = R; for (const o of foesOf(w, a.q)) { const d = Math.hypot(o.x - x, o.y - y) - (o.soldier?.gun ? 4 : 0); if (o.alive && d < bd) { bd = d; best = [o.x, o.y]; } } return best; }
function start(w, f, side, m, rng) {
  const A = AIRCRAFT[m.k], L = lineOf(w, f, side), own = side === 'a' ? f.a : f.d, foes = foesOf(w, own).filter((o) => o.alive && o.soldier?.f === f.id && !o.soldier.o), mine = men(w, f, side); if (!foes.length || !mine.length) return;
  const guns = foes.filter((o) => o.soldier.gun), o = guns.length && rng.chance(0.45) ? rng.pick(guns) : rng.pick(foes); let x1 = o.x, y1 = o.y;
  if (side === 'a' && !A.dives && !A.hover && rng.chance(0.3)) { const h = buildingsOf(w, townById(w, f.to)).filter((b) => b.built && b.type !== 'field' && !BUILDINGS[b.type].plaza); if (h.length) { const b = rng.pick(h), d = BUILDINGS[b.up || b.type]; x1 = b.x + d.w / 2; y1 = b.y + d.h / 2; } }
  const s = w.size - 2, back = 34 + rng.range(0, 8); let x0 = clamp(L.x + L.ux * L.m * back + rng.range(-9, 9), 2, s), y0 = clamp(L.y + L.uy * L.m * back + rng.range(-9, 9), 2, s); // a field far behind their own line
  if (A.dives) { const p = rng.pick(mine); x0 = p.x; y0 = p.y; } else if (A.hover) { const j = rng.range(-9, 9); x1 = L.x + L.ux * L.m * 3 - L.uy * j; y1 = L.y + L.uy * L.m * 3 + L.ux * j; }
  const a = { id: (w.state.nextFlight = (w.state.nextFlight || 0) + 1), k: m.k, q: own, f: f.id, x0, y0, x1, y1, t0: w.tick, turn: rng.chance(0.5) ? 1 : -1, down: 0 };
  // who has guns that reach up there may bring it down, somewhere near the front
  const age = ageOfSide(w, f, side === 'a' ? 'd' : 'a'), l = Math.hypot(x1 - x0, y1 - y0) / A.pace; if (rng.chance(A.lost * clamp(foes.length / 45, 0.3, 1.6) * (age >= 7 ? 1 : age >= 5 ? 0.12 : 0.02))) { m.n--; a.down = Math.round(w.tick + (A.dives ? l * rng.range(0.5, 0.95) : A.hover ? l + rng.range(0, A.hover * HOUR) : l * rng.range(0.85, 1.15))); } else if (A.dives) m.n -= rng.chance(0.5) ? 1 : 0; // a new one comes up from the rear for every second one that is spent
  (w.state.flights ||= []).push(a);
}
