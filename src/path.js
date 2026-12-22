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
  const gx = goal % s, gy = (goal / s) | 0, from = t.building[start], to = t.building[goal];
  const cost = (i) => {
    const dry = walkable(w, i);
    if (!dry && !(swim && swimmable(w, i))) return Infinity;
    const b = t.building[i];
    return (t.road[i] === 3 ? CONFIG.WALL_COST : t.road[i] ? CONFIG.ROAD_COST : t.waterType[i] !== WATER.NONE ? (dry ? 3 : 6) : b > 0 && b !== from && b !== to ? CONFIG.HOUSE_COST : 1) + (t.fire[i] ? 20 : 0);
  };
  const h = (i) => { const dx = Math.abs(i % s - gx), dy = Math.abs(((i / s) | 0) - gy); return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * CONFIG.PATH_GUESS; };
  const path = search(w, start, (i) => i === goal, cost, cap, h);
  return path && straighten(w, path, start);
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
