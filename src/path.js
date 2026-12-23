// Path finding on the tile grid (section 1): A* with a node cap over arrays that are reused by every
// search, so a town full of walkers allocates nothing. People keep to roads (cheaper), go round
// buildings and only wade or swim when they must; the towns lay their roads with the same search.
import { CONFIG } from './config.js';
import { WATER } from './world.js';

let size = 0, G = null, CAME = null, SEEN = null, PRICE = null, PRICED = null, stamp = 0;
const hk = [], hv = []; // the heap: keys and tiles

// Cheapest way from tile `start` to the first tile where goal(i) is true. cost(i) is the price of
// stepping on a tile (Infinity: closed), asked once per tile; h(i) a guess of what is left; corner(i): no
// cutting past the corner of this tile, just like past a closed one. Returns the tiles after start.
export function search(w, start, goal, cost, cap, h = () => 0, corner = () => false) {
  if (size !== w.size) { size = w.size; const n = size * size; G = new Float64Array(n); CAME = new Int32Array(n); SEEN = new Uint32Array(n); PRICE = new Float64Array(n); PRICED = new Uint32Array(n); stamp = 0; }
  if (++stamp > 4e9) { SEEN.fill(0); PRICED.fill(0); stamp = 1; }
  const s = size, mark = stamp, price = (i) => { if (PRICED[i] !== mark) { PRICED[i] = mark; PRICE[i] = cost(i); } return PRICE[i]; };
  hk.length = hv.length = 0;
  G[start] = 0; SEEN[start] = stamp; CAME[start] = -1; push(h(start), start);
  for (let n = 0; hk.length && n < cap; n++) {
    const cur = pop();
    if (goal(cur)) {
      const path = [];
      for (let c = cur; c !== start; c = CAME[c]) path.push(c);
      return path.reverse();
    }
    const cx = cur % s, cy = (cur / s) | 0, gc = G[cur];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= s || ny >= s) continue;
      const i = ny * s + nx, c = price(i);
      if (c === Infinity) continue;
      if (dx && dy) { const a = cy * s + nx, b = ny * s + cx; if (price(a) === Infinity || price(b) === Infinity || corner(a) || corner(b)) continue; } // no squeezing past corners
      const g = gc + (dx && dy ? 1.414 : 1) * c;
      if (SEEN[i] === stamp && g >= G[i]) continue;
      SEEN[i] = stamp; G[i] = g; CAME[i] = cur;
      push(g + h(i), i);
    }
  }
  return null;
}
function push(k, v) {
  let i = hk.length; hk.push(k); hv.push(v);
  while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; }
  hk[i] = k; hv[i] = v;
}
function pop() {
  const top = hv[0], k = hk.pop(), v = hv.pop(), n = hk.length;
  if (n) {
    let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; }
    hk[i] = k; hv[i] = v;
  }
  return top;
}

export function walkable(w, i) {
  const t = w.tiles;
  if (t.lava[i] || t.height[i] < CONFIG.SEA_LEVEL - 3) return false;
  if (t.waterType[i] === WATER.NONE) return t.height[i] >= CONFIG.SEA_LEVEL;
  return t.road[i] > 0 || t.ice[i] > 20 || (t.waterType[i] === WATER.FRESH && t.waterDepth[i] <= CONFIG.WADE_DEPTH); // a road over water is a bridge
}
const swimmable = (w, i) => !w.tiles.lava[i] && (w.tiles.waterType[i] === WATER.FRESH || w.tiles.height[i] >= CONFIG.SEA_LEVEL - CONFIG.SWIM_SEA_DEPTH);

// From (sx, sy) to (tx, ty). swim: rivers, lakes and the sea near the shore can be swum (slow, with a
// drowning risk in body.js); used when no dry path exists, so nobody is stranded on an island.
export function findPath(w, sx, sy, tx, ty, cap = CONFIG.PATH_NODE_CAP, swim = false) {
  const s = w.size, t = w.tiles, start = (sy | 0) * s + (sx | 0), goal = (ty | 0) * s + (tx | 0);
  if (start === goal) return [goal]; // step to the tile centre
  if (!walkable(w, goal) && !(swim && swimmable(w, goal))) return null;
  const path = search(w, start, (i) => i === goal, stepCost(w, start, goal, swim), cap, guess(s, goal));
  return path && straighten(w, path, start);
}
// What a step costs on foot, from the house one is in to the one one goes to.
function stepCost(w, start, goal, swim = false) {
  const t = w.tiles, from = t.building[start], to = t.building[goal];
  return (i) => {
    const dry = walkable(w, i);
    if (!dry && !(swim && swimmable(w, i))) return Infinity;
    const b = t.building[i];
    return (t.road[i] === 3 && i !== goal ? CONFIG.WALL_COST : t.road[i] ? CONFIG.ROAD_COST : t.waterType[i] !== WATER.NONE ? (dry ? 3 : 6) : b > 0 && b !== from && b !== to ? CONFIG.HOUSE_COST : 1) + (t.fire[i] ? 20 : 0);
  };
}
const guess = (s, goal) => { const gx = goal % s, gy = (goal / s) | 0; return (i) => { const dx = Math.abs(i % s - gx), dy = Math.abs(((i / s) | 0) - gy); return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * CONFIG.PATH_GUESS; }; };

// ---------- ways many people share: an army on the march, a town that flees ----------
// Every step from one place to another, searched once for all of them. shun: a Map of tiles to keep away from, to how much each costs more.
export function wayTo(w, sx, sy, tx, ty, cap, shun = null) {
  const s = w.size, start = (sy | 0) * s + (sx | 0), goal = (ty | 0) * s + (tx | 0);
  if (start === goal || !walkable(w, goal)) return null;
  const cost = stepCost(w, start, goal), away = shun && ((i) => cost(i) + (shun.get(i) || 0));
  const path = search(w, start, (i) => i === goal, away || cost, cap, guess(s, goal));
  return path && [start, ...path];
}
// The step of a way that is nearest to a place.
export function stepNear(w, way, x, y) {
  const s = w.size; let best = 0, bd = Infinity;
  for (let k = 0; k < way.length; k++) { const d = (way[k] % s + 0.5 - x) ** 2 + (((way[k] / s) | 0) + 0.5 - y) ** 2; if (d < bd) { bd = d; best = k; } }
  return best;
}
// Can one walk straight over open ground from one spot to another?
export function openLine(w, x0, y0, x1, y1) {
  const s = w.size, t = w.tiles, n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2);
  for (let k = 0; k <= n; k++) { const i = ((y0 + (y1 - y0) * k / (n || 1)) | 0) * s + ((x0 + (x1 - x0) * k / (n || 1)) | 0); if (t.building[i] > 0 || t.fire[i] || t.road[i] === 3 || (t.waterType[i] !== WATER.NONE && !t.road[i]) || !walkable(w, i)) return false; }
  return true;
}
// Along such a way to its step `end`: to the nearest step of it first, then on, `off` tiles beside the middle of it
// where the ground is open. on: never back, who is past the end stands and waits. True once there.
export function follow(w, p, way, end, off = 0, on = false) {
  const s = w.size, t = w.tiles, ai = p.ai;
  if (ai.path?.length) return false;
  const k = stepNear(w, way, p.x, p.y), x = way[k] % s, y = (way[k] / s) | 0;
  if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > 3.2) {
    if (ai.pause > w.tick) return false;
    ai.path = openLine(w, p.x, p.y, x + 0.5, y + 0.5) ? [way[k]] : findPath(w, p.x, p.y, x, y); ai.pathGoal = -1;
    if (!ai.path) ai.pause = w.tick + CONFIG.NO_WAY_PAUSE;
    return false;
  }
  if (k === end || (on && k > end)) return true;
  const d = end > k ? 1 : -1, next = [];
  for (let n = k + d, c = 0; c < 8 && walkable(w, way[n]); c++, n += d) { // the land may have changed since the way was found
    const a = way[Math.max(0, n - 2)], b = way[Math.min(way.length - 1, n + 2)], dx = b % s - a % s, dy = ((b / s) | 0) - ((a / s) | 0), l = Math.hypot(dx, dy) || 1;
    const j = off ? Math.round(((way[n] / s) | 0) + dx / l * off) * s + Math.round(way[n] % s - dy / l * off) : way[n];
    next.push(j !== way[n] && j >= 0 && j < w.n && walkable(w, j) && t.building[j] <= 0 && t.road[j] !== 3 && (t.waterType[j] === WATER.NONE || t.road[j]) && !t.fire[j] ? j : way[n]);
    if (n === end) break;
  }
  if (next.length) { ai.path = next; ai.pathGoal = -1; }
  return false;
}

// How long a path is from where somebody stands, in tiles.
export function wayLength(w, x, y, path) {
  let d = 0;
  for (const i of path) { const a = i % w.size + 0.5, b = ((i / w.size) | 0) + 0.5; d += Math.hypot(a - x, b - y); x = a; y = b; }
  return d;
}

// How many steps every tile within `max` of (x, y) is away on foot, round lakes and over bridges: tile -> steps.
export function stepsFrom(w, x, y, max) {
  const t = w.tiles, out = new Map();
  search(w, y * w.size + x, (i) => { if (G[i] > max) return true; out.set(i, G[i]); return false; }, (i) => (!walkable(w, i) ? Infinity : t.road[i] ? CONFIG.ROAD_COST : t.waterType[i] !== WATER.NONE ? 3 : t.building[i] > 0 ? CONFIG.HOUSE_COST : 1), Infinity);
  return out;
}

// Over open ground people walk straight at what they see instead of turning at every tile; on roads,
// through water and round houses they keep to the tiles of the path.
function straighten(w, path, start) {
  const s = w.size, t = w.tiles, open = (i) => !t.road[i] && t.building[i] <= 0 && t.waterType[i] === WATER.NONE && !t.fire[i] && walkable(w, i);
  const out = [];
  let a = start;
  for (let k = 0; k < path.length;) {
    let far = k;
    if (open(a) && open(path[k])) while (far + 1 < path.length && far - k < 12 && open(path[far + 1]) && clear(a, path[far + 1], s, open)) far++;
    out.push(path[far]); a = path[far]; k = far + 1;
  }
  return out;
}
function clear(a, b, s, open) {
  const ax = a % s, ay = (a / s) | 0, dx = b % s - ax, dy = ((b / s) | 0) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
  for (let k = 1; k < n; k++) if (!open(Math.round(ay + dy * k / n) * s + Math.round(ax + dx * k / n))) return false;
  return true;
}
