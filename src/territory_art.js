// Kingdom territory on the map, WorldBox style: each kingdom's land washed in its colour, strongly
// zoomed out and barely close up, with a line where it ends.
import { CONFIG } from './config.js';
import { kingdomById } from './kingdoms.js';
import { lands, territory } from './land.js';

let cache = null; // { version, size, fill: canvas, edge: canvas }
const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

const LAND = CONFIG.SEA_LEVEL, SUB = 8; // border canvas pixels per tile: the border is a thin line on the tile's edge, not a whole tile
function bake(w) {
  const s = w.size, o = w.terr.owner, ends = (k, j) => o[j] !== k && w.tiles.height[j] >= LAND && !w.tiles.waterType[j]; // no line along a shore or a river
  const fill = document.createElement('canvas'), edge = document.createElement('canvas');
  fill.width = fill.height = s; edge.width = edge.height = s * SUB;
  const fd = fill.getContext('2d').createImageData(s, s), ectx = edge.getContext('2d');
  const col = new Map();
  for (let i = 0; i < s * s; i++) {
    const k = o[i]; if (!k) continue;
    if (!col.has(k)) { const c = rgb(kingdomById(w, k)?.color || '#ffffff'); col.set(k, [c, `rgb(${c[0]},${c[1]},${c[2]})`]); }
    const [[r, g, b], css] = col.get(k), x = i % s, y = (i / s) | 0;
    ectx.fillStyle = css;
    let rim = false;
    const line = (on, dx, dy, lw, lh) => { if (on) { rim = true; ectx.fillRect(x * SUB + dx, y * SUB + dy, lw, lh); } };
    line(x === 0 || ends(k, i - 1), 0, 0, 1, SUB); line(x === s - 1 || ends(k, i + 1), SUB - 1, 0, 1, SUB);
    line(y === 0 || ends(k, i - s), 0, 0, SUB, 1); line(y === s - 1 || ends(k, i + s), 0, SUB - 1, SUB, 1);
    fd.data.set([r, g, b, rim ? 255 : 140], i * 4); // zoomed out the last tile stands for the line
  }
  fill.getContext('2d').putImageData(fd, 0, 0);
  cache = { version: w.terr.version, size: s, world: w, fill, edge, at: performance.now() };
}

export function drawTerritory(ctx, w, camera) {
  if (!w.state.kingdoms?.length) return;
  if (w.terr?.made !== lands(w).version) territory(w); // a world just loaded, or land that changed while the game stands still
  if (!cache || cache.world !== w || cache.size !== w.size || (cache.version !== w.terr.version && performance.now() - cache.at > CONFIG.TERRITORY_REDRAW_MS)) bake(w); // borders move by the hour: not on every frame at high speed
  const [x0, y0] = camera.tileToScreen(0, 0), [x1, y1] = camera.tileToScreen(w.size, w.size);
  ctx.save(); ctx.imageSmoothingEnabled = false;
  const near = Math.min(1, Math.max(0, (camera.scale() - 5) / 16));
  ctx.globalAlpha = CONFIG.TERRITORY_FILL_ALPHA + (CONFIG.TERRITORY_NEAR_ALPHA - CONFIG.TERRITORY_FILL_ALPHA) * near; ctx.drawImage(cache.fill, x0, y0, x1 - x0, y1 - y0);
  ctx.imageSmoothingEnabled = (x1 - x0) / w.size < SUB; // zoomed out the thin line is blended in, not dropped
  ctx.globalAlpha = CONFIG.TERRITORY_EDGE_ALPHA; ctx.drawImage(cache.edge, x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}
