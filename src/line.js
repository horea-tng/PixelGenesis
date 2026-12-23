// The line of a front (section 19.1): where it runs, who stands where in it, and how it bends. In the open it is drawn
// across the way of the attackers, near the town it curves round the plaza, and it is made of stretches of a few tiles
// each, every one of which can be further forward or further back than its neighbours: where the enemy is stronger, that
// stretch gives way. Everyone's place in it follows the custom of his age (TACTICS): shields locked with bowmen behind
// them, three ranks of muskets, trenches with machine guns, small groups behind whatever cover there is. When the line
// moves, the places move, and the men step after them with their faces to the enemy.
import { CONFIG } from './config.js';
import { ENGINES, TACTICS } from './data.js';
import { hash01 } from './rng.js';
import { WATER } from './world.js';
import { eraOf, townById, rampart } from './town.js';
import { walkable } from './path.js';
import { armsOf } from './items.js';
import { kingdomAt } from './land.js';
import { men } from './front.js';

export const STRETCHES = 11, MIDDLE = 5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), turned = (a) => (a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a), cut = (v) => Math.round(v * 100) / 100;
export const stretch = (j) => clamp(Math.round(j / CONFIG.STRETCH) + MIDDLE, 0, STRETCHES - 1); // of the line, by how far along it one stands
export const ageOfSide = (w, f, side) => eraOf(townById(w, side === 'a' ? f.from : f.to) || {});
export const tactics = (w, f, side) => TACTICS[ageOfSide(w, f, side)];
export const wallRadius = (w, T) => { const r = rampart(T); return r.length ? Math.hypot(r[0] % w.size - T.campX, ((r[0] / w.size) | 0) - T.campY) : 0; };
export const onWall = (w, f, L = lineOf(w, f, 'd')) => { const R = wallRadius(w, townById(w, f.to)); return R > 0 && Math.abs(L.r - R) < 1.6; };

// ---------- where it runs ----------
// A step of the way, or a point between two of them.
export function place(w, f, k) {
  const n = f.way.length - 1, q = clamp(k, 0, n), a = f.way[Math.floor(q)], b = f.way[Math.min(n, Math.floor(q) + 1)], t = q % 1, s = w.size;
  return [a % s + 0.5 + (b % s - a % s) * t, ((a / s) | 0) + 0.5 + (((b / s) | 0) - ((a / s) | 0)) * t];
}
export const fromPlaza = (w, f, k) => { const T = townById(w, f.to), [x, y] = place(w, f, k); return Math.hypot(x - T.campX - 0.5, y - T.campY - 0.5); };
// x, y: the middle of the line of that side; ux, uy: from the defenders towards the attackers; R, cx, cy: the circle it
// is a piece of, nearly straight far from the town; r: how far from the plaza the defenders stand; m: on which side of
// it one's own rear is; gap: how far before the line of the defenders it runs.
export function lineOf(w, f, side) {
  const T = townById(w, f.to), gather = side === 'a' && f.state === 'muster', k = gather ? f.at : f.k, [x, y] = place(w, f, k), dx = x - T.campX - 0.5, dy = y - T.campY - 0.5, r = Math.hypot(dx, dy) || 1;
  const a = place(w, f, k - 7), b = place(w, f, k + 7), d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, near = gather ? 0 : clamp(((T.reach || 8) + 18 - r) / 12, 0, 1);
  let ux = (a[0] - b[0]) / d * (1 - near) + dx / r * near, uy = (a[1] - b[1]) / d * (1 - near) + dy / r * near; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
  const R = near > 0.03 ? Math.min(400, r / near) : 400, g = side === 'a' && !gather ? f.gap : 0, back = f.bow?.[MIDDLE] || 0;
  return { x: x + ux * (g - back), y: y + uy * (g - back), ux, uy, R, cx: x - ux * R, cy: y - uy * R, turn: Math.atan2(uy, ux), r, m: side === 'a' ? 1 : -1, gap: g };
}
const bowAt = (f, j) => { const q = clamp(j / CONFIG.STRETCH + MIDDLE, 0, STRETCHES - 1), k = Math.min(STRETCHES - 2, Math.floor(q)); return f.bow[k] + (f.bow[k + 1] - f.bow[k]) * (q - k); };
// The spot j tiles along a line and b tiles behind it.
export function spotAt(f, L, j, b) { const a = L.turn + j / L.R, r = Math.max(0.5, L.R + L.gap + L.m * b - bowAt(f, j)); return [L.cx + Math.cos(a) * r, L.cy + Math.sin(a) * r]; }
export const alongOf = (L, x, y) => turned(Math.atan2(y - L.cy, x - L.cx) - L.turn) * L.R;

// ---------- the ground ----------
// Which tiles around a spot can be reached from it without crossing water, walls or houses and without a long way
// round, and belong to one of the two countries (unless the whole battle is fought elsewhere). Good until asked again.
let SEEN = null, STEPS = null, mark = 0; const queue = [];
function ground(w, f, x, y, r, home = true) {
  const s = w.size, t = w.tiles, cx = x | 0, cy = y | 0, far = (i) => Math.hypot(i % s - cx, ((i / s) | 0) - cy) * 1.6 + 7;
  if (SEEN?.length !== w.n) { SEEN = new Int32Array(w.n); STEPS = new Uint16Array(w.n); mark = 0; }
  const me = ++mark, ok = (a, b) => { if (a < 2 || b < 2 || a >= s - 2 || b >= s - 2) return false; const i = b * s + a, o = home && kingdomAt(w, i); return t.building[i] <= 0 && !t.fire[i] && t.road[i] !== 3 && (t.waterType[i] === WATER.NONE || t.road[i] > 0) && walkable(w, i) && (!o || o === f.a || o === f.d); };
  let from = -1, n = 0;
  for (let q = 0; q <= 6 && from < 0; q++) for (let b = -q; b <= q && from < 0; b++) for (let a = -q; a <= q; a++) if (Math.max(Math.abs(a), Math.abs(b)) === q && ok(cx + a, cy + b)) { from = (cy + b) * s + cx + a; break; }
  queue.length = 0; if (from >= 0) { queue.push(from); SEEN[from] = me; STEPS[from] = 0; }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], a = i % s, b = (i / s) | 0; if (STEPS[i] <= far(i)) n++;
    for (let e = 0; e < 4; e++) { const u = a + (e === 0 ? -1 : e === 1 ? 1 : 0), v = b + (e === 2 ? -1 : e === 3 ? 1 : 0), j = v * s + u; if (Math.abs(u - cx) > r || Math.abs(v - cy) > r || SEEN[j] === me) continue; SEEN[j] = me; if (ok(u, v)) { STEPS[j] = STEPS[i] + 1; queue.push(j); } else STEPS[j] = 65535; }
  }
  if (home && n < 40) return ground(w, f, x, y, r, false);
  return (i) => SEEN[i] === me && STEPS[i] <= far(i);
}

// ---------- everyone's place ----------
const SQUAD = [[0, 0], [1.7, 0.7], [-1.6, 0.9], [0.8, 2.3], [-0.9, 2.5]]; // five men who keep together
// Everyone of a side gets his place. The fittest stand in the first rank, and nobody walks further than he must.
export function drawUp(w, f, side) {
  const all = men(w, f, side), L = lineOf(w, f, side), T = tactics(w, f, side), s = w.size, t = w.tiles, town = townById(w, f.to), gather = side === 'a' && f.state === 'muster', wide = (n) => Math.min(CONFIG.LINE_WIDE, n / T.ranks * T.wide);
  f[`d${side}`] = w.tick; f[`o${side}`] = { k: f.k, gap: f.gap, bow: f.bow.slice() }; // when, and where the line was then
  if (!all.length) return;
  const free = ground(w, f, L.x, L.y, Math.ceil(Math.max(12, wide(all.length)) / 2 + 16)), taken = new Set(), cell = (x, y) => Math.round(x * 2) * 4096 + Math.round(y * 2), most = Math.min(CONFIG.LINE_WIDE / 2, L.R * CONFIG.LINE_ROUND);
  const facing = (j) => { const a = L.turn + j / L.R; return [-L.m * Math.cos(a), -L.m * Math.sin(a)]; };
  const claim = (x, y, room) => { for (let v = -room; v <= room; v += 0.5) for (let u = -room; u <= room; u += 0.5) taken.add(cell(x + u, y + v)); };
  const open = (x, y) => x > 2 && y > 2 && x < s - 2 && y < s - 2 && free((y | 0) * s + (x | 0)) && !taken.has(cell(x, y));
  // n places in ranks one behind another, the middle ones first
  const ranks = (n, { gap = T.wide, deep = T.deep, per = n, back = 0, jag = 0, shift = 0, room = 0 }) => {
    const out = [];
    for (let r = 0; out.length < n && r < 26; r++) for (let q = 0, c = 0; c < per && out.length < n; q++) {
      const j = ((q & 1 ? -1 : 1) * ((q + 1) >> 1) + (r & 1 ? 0.5 : 0)) * gap; if (Math.abs(j) > most) break;
      const b = back + r * deep + Math.sin(j * 0.55 + f.id * 1.7) * jag, [x, y] = spotAt(f, L, j + shift, b); if (!open(x, y)) continue;
      claim(x, y, room); c++; out.push({ x, y, j: j + shift, r });
    }
    return out;
  };
  // small groups in depth, every man behind a tree, a rock, a corner or in a hole of his own
  const squads = (n, shift) => {
    const out = [], per = Math.max(2, Math.ceil(n / SQUAD.length / 2)), hides = (i) => (t.building[i] > 0 || t.treeAge[i] > 0 || t.resource[i] > 0 || t.road[i] === 3 ? 1 : 0);
    for (let q = 0; out.length < n && q < per * 7; q++) {
      const e = Math.floor(q / per), k = q % per, j0 = (((k & 1 ? -1 : 1) * ((k + 1) >> 1)) + (e & 1 ? 0.5 : 0)) * 8 + shift, b0 = e * T.deep + (hash01(f.id, q, 3) - 0.5) * 3.4; if (Math.abs(j0 - shift) > most) continue;
      for (const [a, b] of SQUAD) {
        if (out.length >= n) break;
        const [x, y] = spotAt(f, L, j0 + a, b0 + b), [fx, fy] = facing(j0 + a); let best = null, bv = -1;
        for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const X = (x | 0) + u + 0.5, Y = (y | 0) + v + 0.5; if (!open(X, Y)) continue; const c = hides(Math.floor(Y + fy) * s + Math.floor(X + fx)) * 1.6 + 1.4 - Math.hypot(X - x, Y - y) * 0.5; if (c > bv) { bv = c; best = { x: X, y: Y, hid: c > 1.5 || !!hides(Math.floor(Y + fy) * s + Math.floor(X + fx)) }; } }
        if (best) { claim(best.x, best.y, 0.5); out.push({ ...best, j: j0 + a, r: e, g: q }); }
      }
    }
    return out;
  };
  const put = (group, at) => {
    const from = new Map(group.map((p) => [p, alongOf(L, p.x, p.y)])), tired = (p) => (p.health < CONFIG.REST_HEALTH ? 1 : 0);
    group.sort((p, q) => tired(p) - tired(q) || (p.soldier.r ?? 9) - (q.soldier.r ?? 9) || p.id - q.id);
    for (let k = 0, o = 0; k < group.length;) {
      let e = o; while (e < at.length && at[e].r === at[o].r) e++;
      const row = o < at.length ? at.slice(o, e) : (at.length ? at : [{ x: L.x, y: L.y, j: 0, r: 0 }]).slice(-Math.max(1, group.length - k)).map((q) => ({ ...q, x: q.x + 0.4, y: q.y + 0.3, r: q.r + 1 })); // no room left: behind somebody else
      const now = group.slice(k, k + row.length).sort((p, q) => from.get(p) - from.get(q) || p.id - q.id); row.sort((p, q) => p.j - q.j); o = e;
      now.forEach((p, i) => {
        const q = row[Math.floor(i * row.length / now.length)], [fx, fy] = facing(q.j);
        Object.assign(p.soldier, { x: cut(q.x), y: cut(q.y), j: cut(q.j), r: q.r, up: !!q.up, fx: cut(fx), fy: cut(fy), g: q.g ?? 0, hid: !!q.hid, from: p.soldier.from > w.tick ? p.soldier.from : 0 });
      });
      k += now.length;
    }
  };
  const gun = (p) => p.soldier.gun && ENGINES[p.soldier.gun.e], foot = all.filter((p) => !gun(p) && !p.soldier.m), riders = all.filter((p) => !gun(p) && p.soldier.m), guns = all.filter((p) => gun(p) && !gun(p).armour && !gun(p).ram), tanks = all.filter((p) => gun(p)?.armour), rams = all.filter((p) => gun(p)?.ram);
  if (gather) { // blocks of men outside their town, horses beside them, the guns in the rear
    const per = Math.max(6, Math.ceil(Math.sqrt(foot.length * 1.8))); put(foot, ranks(foot.length, { gap: 1.2, deep: 1.25, per }));
    if (riders.length) put(riders, ranks(riders.length, { gap: 1.8, deep: 1.8, per: 5, shift: per * 0.6 + 7 })); if (guns.length + tanks.length + rams.length) put([...guns, ...tanks, ...rams], ranks(guns.length + tanks.length + rams.length, { gap: 4, deep: 3, back: Math.ceil(foot.length / per) * 1.25 + 3 }));
    return;
  }
  const shots = foot.filter((p) => armsOf(p).shot), blades = foot.filter((p) => !armsOf(p).shot), first = T.drill === 'volley' || T.drill === 'trench' || T.drill === 'squad' || !blades.length ? foot : blades;
  // as wide as its men allow, but never much narrower than the enemy: who is outnumbered stands in thinner ranks
  const width = Math.min(most * 2, Math.max(wide(first.length), Math.min(first.length * T.wide, (f[side === 'a' ? 'wd' : 'wa'] || 0) * 0.85))), per = Math.max(1, Math.ceil(width / T.wide)), deep = Math.ceil(first.length / per), shift = side === 'a' && f.plan === 'flank' ? f.wing * width * 0.22 : 0;
  f[`w${side}`] = cut(width);
  if (guns.length) put(guns, ranks(guns.length, { gap: clamp(width / guns.length, 4, 10), deep: 3, back: T.guns, jag: 0.4, room: T.guns < 2 ? 1 : 0.5, shift }));
  if (tanks.length) put(tanks, ranks(tanks.length, { gap: clamp(width / tanks.length, 5, 11), deep: 4, back: side === 'a' ? -1.4 : 2.6, jag: 0.6, room: 1, shift }));
  if (side === 'd' && onWall(w, f, L)) { // whoever shoots goes up on the wall, the rest wait behind it
    const up = rampart(town).filter((i) => t.road[i] === 3).map((i) => ({ x: i % s + 0.5, y: ((i / s) | 0) + 0.5, j: alongOf(L, i % s + 0.5, ((i / s) | 0) + 0.5), r: 0, up: true })).filter((o) => Math.abs(o.j) < Math.max(width, 24) / 2 + 3).sort((p, q) => Math.abs(p.j) - Math.abs(q.j) || p.j - q.j);
    const bows = shots.length ? shots : [], top = bows.splice(0, up.length); put(top, up.slice(0, Math.max(top.length, Math.min(up.length, top.length * 2))).filter((_, k, l) => l.length < top.length * 2 || k % 2 === 0));
    const rest = foot.filter((p) => !top.includes(p)); put(rest, ranks(rest.length, { per: Math.max(6, Math.ceil(width)), gap: 1, deep: 1, back: 1.8 }));
  } else if (T.drill === 'squad') put(foot, squads(foot.length, shift));
  else if (first === foot) { // machine guns evenly along the first rank, the others between and behind them
    const at = ranks(foot.length, { per, jag: T.jag, shift }), front = at.filter((o) => o.r === 0).sort((p, q) => p.j - q.j), heavy = foot.filter((p) => p.gear.weapon?.type === 'machine_gun').slice(0, Math.ceil(front.length / 4)), theirs = heavy.map((_, k) => front[Math.floor((k + 0.5) * front.length / heavy.length)]);
    if (heavy.length) put(heavy, theirs); put(foot.filter((p) => !heavy.includes(p)), at.filter((o) => !theirs.includes(o)));
  } else {
    put(blades, ranks(blades.length, { per, jag: T.jag, shift })); const files = Math.ceil(width / 1.1);
    if (shots.length) put(shots, ranks(shots.length, { gap: 1.1, deep: 1, per: files, back: deep * T.deep + 0.9, shift }));
  }
  for (const p of foot) p.soldier.flag = false; // one man of every company carries its flag
  if (T.gap < 14) { const best = new Map(); for (const p of foot) { const c = stretch(p.soldier.j), d = Math.abs(p.soldier.j - (c - MIDDLE) * CONFIG.STRETCH) + (p.soldier.r === 1 ? 0 : 6) + (armsOf(p).shot && T.drill !== 'volley' && T.drill !== 'trench' ? 9 : 0); if (!best.has(c) || d < best.get(c)[0]) best.set(c, [d, p]); } for (const [, p] of best.values()) p.soldier.flag = true; }
  if (rams.length) { // where the way of the army meets the wall
    const ring = rampart(town).filter((i) => t.road[i] === 3), [x, y] = spotAt(f, L, shift, 0), near = ring.sort((p, q) => Math.hypot(p % s - x, ((p / s) | 0) - y) - Math.hypot(q % s - x, ((q / s) | 0) - y) || p - q);
    rams.forEach((p, k) => { const i = near[Math.min(near.length - 1, k * 5)]; if (i === undefined || L.r > wallRadius(w, town) + 7) { const q = ranks(1, { back: 3 + k * 2, room: 1 }); return put([p], q); } const X = i % s + 0.5, Y = ((i / s) | 0) + 0.5, d = Math.hypot(X - L.cx, Y - L.cy) || 1; put([p], [{ x: X + (X - L.cx) / d * 1.7, y: Y + (Y - L.cy) / d * 1.7, j: alongOf(L, X, Y), r: 0 }]); });
  }
  if (riders.length) { // on the wings, all on one of them when the general means to come round it; behind the middle where there is no room
    const wing = (d, l) => l.map((_, k) => { const j = d * (width / 2 + 3 + (k % 3) * 1.7) + shift, [x, y] = spotAt(f, L, j, 1 + Math.floor(k / 3) * 1.9); return open(x, y) ? (claim(x, y, 0.5), { x, y, j, r: 0 }) : null; }).filter(Boolean), one = side === 'a' && f.plan === 'flank';
    const right = one ? (f.wing > 0 ? riders : []) : riders.filter((_, k) => k % 2 === 0), left = one ? (f.wing < 0 ? riders : []) : riders.filter((_, k) => k % 2);
    for (const [d, l] of [[1, right], [-1, left]]) if (l.length) { const at = wing(d, l); put(l.slice(0, at.length), at); const rest = l.slice(at.length); if (rest.length) put(rest, ranks(rest.length, { gap: 1.7, deep: 1.8, per: 6, back: deep * T.deep + 5, shift })); }
  }
}
