// Procedural pixel-art renderer (section 21). The map is cached in 64x64-tile chunk canvases
// (8x8 px per tile); only dirty chunks redraw and the cache drops least recently used chunks.
// Per-tile hashed noise picks palette shades, slopes get light from the north-west, biome edges
// and shorelines are dithered (autotiling), forests get canopies, and water shimmers. Phase 2 bakes
// the living state into the chunks too (season colours, dry grass, snow, ice, floods, fire, ash,
// lava, young trees) and redraws a chunk when a system marks it; towns paint their roads into them
// (sprites_town.js). What stands on the map (buildings, animals, people, volcanoes and the disasters under way,
// disaster_art.js) is drawn over it sorted from back to front; sky.js draws clouds, lightning, comets and the
// animated fire and lava on top, fx.js the explosions.
import { drawTerritory } from './territory_art.js';
import { oreSprite } from './ore_art.js';
import { rockStage } from './mining.js';
import { CONFIG } from './config.js';
import { BIOMES, BIOME, MINERALS, MINERAL } from './data.js';
import { hash2 } from './rng.js';
import { noise2 } from './noise.js';
import { WATER, DECAL, DIRS, elevKm, dateOf } from './world.js';
import { latitude } from './worldgen.js';
import { Sky } from './sky.js';
import { addPeople } from './sprites.js';
import { addTowns, drawNameplates, paintGround } from './sprites_town.js';
import { reckon, addWar, drawArmies } from './war_art.js';
import { addShips, drawRoutes } from './ship_art.js';
import { addAnimals } from './sprites_animals.js';
import { treeLook, treeSprite, treeTones, plantSprite, charredTree, stamp, spriteCanvas } from './flora_art.js';
import { drawSeeds } from './seeds.js';
import { addDisasters } from './disaster_art.js';
import { drawFx, shaken, clearFx } from './fx.js';

const SEA = CONFIG.SEA_LEVEL, TPX = CONFIG.TILE_PX, CT = CONFIG.CHUNK_TILES, CPX = CT * TPX;
const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
// WorldBox-like colours: one bright base colour per biome, a short ramp around it (each tile is one
// flat colour, like a pixel of the world), water in vivid blues.
const WB_BASE = {
  deep_ocean: '#1f5cc0', ocean: '#2a6ed2', kelp_forest: '#2f7ccc', coral_reef: '#3a98dc', pack_ice: '#d8e8f2', beach: '#ead48e',
  grassland: '#5aa83a', flower_meadow: '#64b044', heath: '#7c8e48', savanna: '#b9a944', steppe: '#9ea64e',
  temperate_forest: '#3f8f2e', birch_forest: '#5c9e38', maple_forest: '#4a8e30', blossom_grove: '#6aac4a', bamboo_forest: '#4c9c34',
  jungle: '#2f8028', swamp: '#4c6e3c', mangrove: '#3c6e36', desert: '#e2c272', salt_flats: '#ece6d4', badlands: '#c47c4a',
  taiga: '#3c7444', tundra: '#8ea68c', glacier: '#eaf3f8', mountain: '#7c7c84', volcanic: '#5c4c48', ash_wasteland: '#6c6662',
  mushroom_forest: '#6c5c8c', crystal_fields: '#8ccad8', enchanted_forest: '#3a8c7c', corrupted: '#5c3c5c', bare_dirt: '#8c6c4a',
};
const tileRamp = (c) => [0.8, 0.9, 1, 1.07, 1.14].map((f) => c.map((v) => Math.min(255, v * f)));
const PAL = BIOMES.map((b) => (WB_BASE[b.id] ? tileRamp(rgb(WB_BASE[b.id])) : b.palette.map(rgb)));
export const groundTones = (biome) => PAL[biome]; // for the buttons (land_icons.js)
const SPECKS = BIOMES.map((b) => (b.specks || []).map(rgb));
const FRESH = ['#2a6ed2', '#3078d8', '#3884de', '#4492e4', '#52a0ea'].map(rgb);
const SNOW = ['#c8d3dc', '#d6dfe6', '#e3eaef', '#eef3f6', '#fafcfd'].map(rgb);
const FOAM = rgb('#dcecf2'), LAVA = rgb('#ff6a1a');
const MIN_RGB = MINERALS.map((m) => rgb(m.color));
const DRY = ['#7f6f36', '#8f7c3e', '#9f8946', '#ad9550', '#b9a05b'].map(rgb); // sun-burned grass
const AUTUMN = ['#7a2e14', '#a8441a', '#cc6a22', '#e09a34', '#e8bf4a'].map(rgb);
const BARE = ['#3f352c', '#4d4136', '#5c4e40', '#6b5b4b', '#7a6857'].map(rgb); // leafless branches
const ICE = ['#b8d0de', '#c6dae6', '#d4e4ed', '#e1edf3', '#eef5f9'].map(rgb);
const CHAR = rgb('#211915'), EMBER = rgb('#ff7a1c'), ASH = rgb('#4a4643'), ACID = ['#7f9e2c', '#a9cf3e', '#d3f06a'].map(rgb), GLOW = ['#5f8f2a', '#9ade3c'].map(rgb), BLOOD = rgb('#7e1c1c'), GAP = ['#0d0807', '#2c1c14'].map(rgb), MUD = rgb('#5f86a8');
const LAVA_PAL = ['#3a160c', '#c2300f', '#e8501a', '#ff7f24', '#ffc04a'].map(rgb);
const DECIDUOUS = new Set(['temperate_forest', 'maple_forest', 'birch_forest', 'blossom_grove'].map((id) => BIOME[id]));
const GRASSY = new Set(['grassland', 'flower_meadow', 'steppe', 'savanna', 'heath'].map((id) => BIOME[id]));
const SPRING_ONLY_SPECKS = new Set(['flower_meadow', 'blossom_grove'].map((id) => BIOME[id]));
// Patterns of burnt ground, lava, radiation and puddles: worked out once on 128x128 pixels and laid out mirrored, so
// a chunk full of them is drawn as fast as any other.
const pattern = (fn) => { const a = new Float32Array(128 * 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) a[y * 128 + x] = fn(x, y); return (X, Y) => { X &= 255; Y &= 255; return a[(Y > 127 ? 255 - Y : Y) * 128 + (X > 127 ? 255 - X : X)]; }; };
const SOOT = pattern((x, y) => noise2(x / 13, y / 13, 4243) * 0.8 + noise2(x / 3.7, y / 3.7, 4246) * 0.35), VEIN = pattern((x, y) => Math.abs(noise2(x / 7, y / 7, 4244))), PATCH = pattern((x, y) => noise2(x / 9, y / 9, 4245));
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Map mode colour ramps (section 21): value 0..1 -> rgb.
function ramp(stops, v) {
  v = clamp(v, 0, 1) * (stops.length - 1);
  const k = Math.min(stops.length - 2, Math.floor(v));
  return lerp3(stops[k], stops[k + 1], v - k);
}
const RAMPS = {
  height: [rgb('#0b1f3a'), rgb('#2a64a3'), rgb('#3f7f3a'), rgb('#9a8a4a'), rgb('#7a6a5a'), rgb('#f4f4f4')],
  temperature: [rgb('#2b3a8c'), rgb('#6aa6e0'), rgb('#f1f1e6'), rgb('#f2b04a'), rgb('#c0301f')],
  moisture: [rgb('#a8763e'), rgb('#d9c47a'), rgb('#6fae4b'), rgb('#2f7f5a'), rgb('#2a5aa8')],
  fertility: [rgb('#4a3b2a'), rgb('#7d7a3a'), rgb('#6fae3b'), rgb('#2fd04b')],
};

export class Renderer {
  constructor(canvas, minimapCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.mini = minimapCanvas;
    this.miniCtx = minimapCanvas.getContext('2d');
    this.world = null;
    this.mode = this.shown = 'normal';
    this.chunks = new Map(); // key -> { canvas, dirty, used }: close up, with tree sprites
    this.chunksFar = new Map(); // zoomed out: flat tiles, forests as darker tiles (WorldBox)
    this.stats = { built: 0, cached: 0 };
    this.hover = null; // { x, y, radius, shape } brush preview
    this.season = -1; // season the cached chunks were drawn for
    this.sky = new Sky(this);
    this.clock = { now: 0, last: 0, tick: 0, rate: 1, frame: 0 }; // the pace of what moves on the map
  }

  setWorld(world) {
    this.world = world;
    this.chunks.clear(); this.chunksFar.clear();
    this.season = dateOf(world.tick).season;
    this.sky.reset(); clearFx();
    this.miniImage = new ImageData(world.size, world.size);
    this.miniBuf = document.createElement('canvas');
    this.miniBuf.width = this.miniBuf.height = world.size;
    this.updateMinimap(0, 0, world.size - 1, world.size - 1);
  }

  setMode(mode) {
    this.shown = mode; this.mode = mode === 'trade' ? 'normal' : mode; // the trade routes lie over the map as it is
    this.chunks.clear(); this.chunksFar.clear();
    this.updateMinimap(0, 0, this.world.size - 1, this.world.size - 1);
  }

  // Tiles in the box changed: their chunks redraw, the minimap updates in place.
  markDirty(x0, y0, x1, y1) {
    const s = this.world.size;
    x0 = clamp(x0 - 1, 0, s - 1); y0 = clamp(y0 - 5, 0, s - 1); // crowns reach up to 4 tiles above
    x1 = clamp(x1 + 1, 0, s - 1); y1 = clamp(y1 + 1, 0, s - 1);
    for (let cy = Math.floor(y0 / CT); cy <= Math.floor(y1 / CT); cy++) {
      for (let cx = Math.floor(x0 / CT); cx <= Math.floor(x1 / CT); cx++) {
        for (const m of [this.chunks, this.chunksFar]) { const c = m.get(cy * 1024 + cx); if (c) c.dirty = true; }
      }
    }
    this.updateMinimap(x0, y0, x1, y1);
  }

  // ---------- frame ----------
  // part: how much of the next tick has passed already, for what flies between two of them
  frame(camera, now, part = 0) {
    const ctx = this.ctx, w = this.world, dpr = camera.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#081627';
    ctx.fillRect(0, 0, camera.viewW, camera.viewH);
    if (!w) return;
    this.syncDirty();
    const shake = shaken(camera, now);
    if (shake) ctx.translate(shake[0], shake[1]);
    const scale = camera.scale(); // css px per tile
    const [tx0, ty0] = camera.screenToTile(0, 0), [tx1, ty1] = camera.screenToTile(camera.viewW, camera.viewH);
    const cx0 = clamp(Math.floor(tx0 / CT), 0, w.size / CT - 1), cy0 = clamp(Math.floor(ty0 / CT), 0, w.size / CT - 1);
    const cx1 = clamp(Math.floor(tx1 / CT), 0, w.size / CT - 1), cy1 = clamp(Math.floor(ty1 / CT), 0, w.size / CT - 1);
    const t0 = performance.now(), far = scale < CONFIG.FLORA_MIN_SCALE, map = far ? this.chunksFar : this.chunks;
    this.stats.built = 0;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const key = cy * 1024 + cx;
        let c = map.get(key);
        const needBuild = !c || (c.dirty && now - c.made > CONFIG.CHUNK_REDRAW_MS);
        // build chunks within a time budget; until built, the minimap stands in at low resolution
        if (needBuild && (performance.now() - t0 < CONFIG.FRAME_SIM_BUDGET_MS || this.stats.built < 1)) {
          c = this.buildChunk(cx, cy, c, far);
          this.stats.built++;
        }
        // snap chunk edges to device pixels and overlap by one, so no seam shows between chunks at
        // any zoom or display scaling (125%, 150% ...)
        const [sx, sy] = camera.tileToScreen(cx * CT, cy * CT), [ex, ey] = camera.tileToScreen((cx + 1) * CT, (cy + 1) * CT);
        const snap = (v) => Math.floor(v * dpr) / dpr, dx = snap(sx), dy = snap(sy), dw = snap(ex) - dx + 1 / dpr, dh = snap(ey) - dy + 1 / dpr;
        if (c) {
          c.used = now;
          ctx.drawImage(c.canvas, dx, dy, dw, dh);
        } else {
          ctx.drawImage(this.miniBuf, cx * CT, cy * CT, CT, CT, dx, dy, dw, dh);
        }
      }
    }
    this.evict();
    this.stats.cached = this.chunks.size;
    if (scale >= TPX * CONFIG.SHIMMER_MIN_ZOOM && this.mode === 'normal') this.shimmer(camera, now, tx0, ty0, tx1, ty1);
    if (this.mode === 'normal') drawTerritory(ctx, w, camera); // kingdom lands, WorldBox style
    drawSeeds(ctx, camera, now);
    const v = this.view(camera, now, tx0, ty0, tx1, ty1);
    v.tick = w.tick + clamp(part, 0, 1);
    if (this.shown === 'trade') drawRoutes(v);
    this.drawScene(v);
    drawArmies(v, drawNameplates(v));
    if (this.mode === 'normal') this.sky.draw(ctx, camera, now, tx0, ty0, tx1, ty1);
    drawFx(ctx, camera, now);
    this.drawHover(camera);
  }

  // What the drawing of towns, animals and people needs to know about this frame. at: a tile position on
  // the screen; blit and box: draw in world pixels (8 per tile) on the very grid the chunks are drawn on, so
  // houses never slide against the ground. now: a clock that runs with the game, up to three times
  // faster, and stands still in a pause; ease: how far people catch up with their place this frame; part: how much
  // of the running tick has gone by, for what moves fast.
  view(camera, now, x0, y0, x1, y1) {
    const w = this.world, ctx = this.ctx, scale = camera.scale(), dpr = camera.dpr, c = this.clock, dt = Math.min(100, Math.max(1, now - c.last));
    if (w.tick !== c.tick) c.at = now;
    c.rate += ((w.tick - c.tick) * 1000 / CONFIG.TICKS_PER_SECOND / dt - c.rate) * 0.15;
    c.now += dt * Math.min(3, Math.max(0, c.rate)); c.last = now; c.tick = w.tick; c.frame++;
    const snap = (v) => Math.floor(v * dpr) / dpr, round = (v) => Math.round(v * dpr) / dpr;
    const axis = (screen) => { const grid = new Map(); return (p) => { const k = Math.floor(p / CPX); let g = grid.get(k); if (!g) { const a = snap(screen(k * CT)); grid.set(k, (g = [a, (snap(screen((k + 1) * CT)) - a + 1 / dpr) / CPX])); } return round(g[0] + (p - k * CPX) * g[1]); }; };
    const X = axis((t) => camera.tileToScreen(t, 0)[0]), Y = axis((t) => camera.tileToScreen(0, t)[1]);
    return {
      w, ctx, scale, px: scale / TPX, now: c.now, part: Math.min(1, (now - (c.at || 0)) * CONFIG.TICKS_PER_SECOND / 1000 * Math.max(1, c.rate)), frame: c.frame, ease: 1 - Math.exp(-dt / 1000 * 16 * Math.max(1, c.rate)), x0, y0, x1, y1, far: scale < CONFIG.PERSON_DOT_SCALE, over: [],
      person: this.selectedId, animal: this.selectedAnimalId, ship: this.selectedShip, bands: new Map((w.state.bands || []).map((b) => [b.id, b])), eras: new Map((w.state.bands || []).map((b) => [b.id, b.era || 0])), capitals: new Set((w.state.kingdoms || []).map((k) => k.capital)),
      at: (tx, ty) => camera.tileToScreen(tx, ty),
      blit: (cv, wx, wy, sx, sy, sw, sh) => { const x = X(wx), y = Y(wy); ctx.drawImage(cv, sx, sy, sw, sh, x, y, X(wx + sw) - x, Y(wy + sh) - y); },
      box: (wx, wy, bw, bh, color) => { const x = X(wx), y = Y(wy); ctx.fillStyle = color; ctx.fillRect(x, y, Math.max(1 / dpr, X(wx + bw) - x), Math.max(1 / dpr, Y(wy + bh) - y)); },
    };
  }

  // Everything that stands on the ground, the nearest last, so houses hide who walks behind them and
  // trees stand before the houses at their back. Trees are baked into the chunks: the part of a tree in
  // front of something is drawn again over it, and only that part, so nothing changes around it.
  drawScene(v) {
    const items = [];
    reckon(v); addTowns(items, v); addWar(items, v); addShips(items, v); addAnimals(items, v); addPeople(items, v); if (this.mode === 'normal') addDisasters(items, v);
    if (v.scale >= CONFIG.FLORA_MIN_SCALE && this.mode === 'normal') for (let k = items.length - 1; k >= 0; k--) if (items[k].x0 !== undefined && (v.scale >= CONFIG.GRAVE_MIN_SCALE || !items[k].a)) this.treesOver(items, items[k], v); // far out only houses
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    for (const draw of v.over) draw();
  }
  treesOver(items, it, v) {
    const ax = Math.floor(it.x0 * TPX), ay = Math.floor(it.y0 * TPX), bx = Math.ceil(it.x1 * TPX), by = Math.ceil(it.y1 * TPX);
    for (let y = Math.floor(it.y); y <= it.y1 + 4; y++) for (let x = Math.floor(it.x0 - 2); x <= it.x1 + 2; x++) {
      const f = this.treeAt(x, y);
      if (!f || y + f.by / TPX <= it.y) continue;
      const X = x * TPX + Math.round(f.bx - f.sp.baseX), Y = y * TPX + Math.round(f.by - f.sp.h + 1);
      const l = Math.max(ax, X), t = Math.max(ay, Y), r = Math.min(bx, X + f.sp.w), b = Math.min(by, Y + f.sp.h);
      if (r <= l || b <= t) continue;
      items.push({ y: y + f.by / TPX, draw: () => { v.ctx.globalAlpha = it.a || 1; v.blit(spriteCanvas(f.sp, f.tint), l, t, l - X, t - Y, r - l, b - t); v.ctx.globalAlpha = 1; } });
    }
  }
  // The tree on a tile as it was drawn into its chunk.
  treeAt(x, y) {
    if (x < 0 || y < 0) return null;
    const c = this.chunks.get(Math.floor(y / CT) * 1024 + Math.floor(x / CT));
    return c?.trees[(y % CT) * CT + (x % CT)] || null;
  }

  // Chunks the simulation marked (and every chunk when the season turns) redraw; the stale image
  // stays on screen until the new one is built.
  syncDirty() {
    const w = this.world, per = w.size / CT;
    const season = dateOf(w.tick).season;
    if (season !== this.season) {
      this.season = season;
      for (const m of [this.chunks, this.chunksFar]) for (const c of m.values()) c.dirty = true;
      w.dirtyChunks.fill(1);
    }
    for (let k = 0; k < w.dirtyChunks.length; k++) {
      if (!w.dirtyChunks[k]) continue;
      w.dirtyChunks[k] = 0;
      const cx = k % per, cy = (k / per) | 0;
      for (const yy of [cy, cy - 1]) for (const m of [this.chunks, this.chunksFar]) { const c = m.get(yy * 1024 + cx); if (c) c.dirty = true; } // tall crowns reach the chunk above
      this.updateMinimap(cx * CT, cy * CT, cx * CT + CT - 1, cy * CT + CT - 1);
    }
  }

  evict() {
    for (const m of [this.chunks, this.chunksFar]) {
      if (m.size <= CONFIG.CHUNK_CACHE_MAX) continue;
      const byAge = [...m.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let k = 0; k < byAge.length - CONFIG.CHUNK_CACHE_MAX; k++) m.delete(byAge[k][0]);
    }
  }

  // Water shimmer and shore waves, drawn over the cached chunks (they stay static).
  shimmer(camera, now, tx0, ty0, tx1, ty1) {
    const w = this.world, t = w.tiles, size = w.size, ctx = this.ctx, scale = camera.scale(), px = scale / TPX;
    const step = Math.floor(now / CONFIG.SHIMMER_STEP_MS);
    const x0 = clamp(Math.floor(tx0), 0, size - 1), y0 = clamp(Math.floor(ty0), 0, size - 1);
    const x1 = clamp(Math.ceil(tx1), 0, size - 1), y1 = clamp(Math.ceil(ty1), 0, size - 1);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * size + x;
        if (!t.waterType[i] || t.biome[i] === BIOME.pack_ice) continue;
        const shore = t.waterType[i] === WATER.SALT && ((x > 0 && t.height[i - 1] >= SEA) || (x < size - 1 && t.height[i + 1] >= SEA)
          || (y > 0 && t.height[i - size] >= SEA) || (y < size - 1 && t.height[i + size] >= SEA));
        const hsh = hash2(x, y, step);
        if ((hsh & 0xffff) / 65536 > (shore ? 0.35 : CONFIG.SHIMMER_SHARE)) continue;
        const [sx, sy] = camera.tileToScreen(x, y);
        const ox = (hsh >>> 16) % 6, oy = (hsh >>> 20) % 7;
        ctx.fillRect(Math.floor(sx + ox * px), Math.floor(sy + oy * px), Math.ceil(px * 2), Math.ceil(px));
      }
    }
  }

  drawHover(camera) {
    const h = this.hover;
    if (!h) return;
    const ctx = this.ctx, scale = camera.scale();
    const [sx, sy] = camera.tileToScreen(h.x + 0.5, h.y + 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const r = Math.max(0.5, h.radius) * scale + scale * 0.5;
    if (h.shape === 'square') ctx.rect(sx - r, sy - r, r * 2, r * 2);
    else ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.stroke();
    if (h.from) { // from the country picked first to the pointer: who does what to whom
      const [fx, fy] = camera.tileToScreen(h.from.x, h.from.y), a = Math.atan2(sy - fy, sx - fx), w = Math.max(3, Math.min(7, scale * 0.35));
      for (const [c, lw] of [['rgba(20,14,10,0.8)', w + 3], [h.from.color, w]]) {
        ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(sx - Math.cos(a) * w * 2, sy - Math.sin(a) * w * 2); ctx.stroke();
        const k = w * 2.4 + (lw > w ? 2.5 : 0); ctx.beginPath(); ctx.moveTo(sx + Math.cos(a) * k * 0.4, sy + Math.sin(a) * k * 0.4); ctx.lineTo(sx + Math.cos(a + 2.5) * k, sy + Math.sin(a + 2.5) * k); ctx.lineTo(sx + Math.cos(a - 2.5) * k, sy + Math.sin(a - 2.5) * k); ctx.fill();
      }
    }
    if (h.line) {
      const [lx, ly] = camera.tileToScreen(h.line[0] + 0.5, h.line[1] + 0.5);
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(sx, sy); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // ---------- chunk drawing ----------
  buildChunk(cx, cy, old, far = false) {
    const canvas = old && old.canvas ? old.canvas : document.createElement('canvas');
    canvas.width = canvas.height = CPX;
    const img = new ImageData(CPX, CPX);
    const d = img.data;
    const x0 = cx * CT, y0 = cy * CT;
    for (let ty = 0; ty < CT; ty++) for (let tx = 0; tx < CT; tx++) this.drawTile(d, x0 + tx, y0 + ty, tx * TPX, ty * TPX);
    const c = { canvas, dirty: false, used: performance.now(), made: performance.now(), trees: [] };
    if (this.mode === 'normal') { paintGround(d, CPX, this.world, x0, y0, far); if (far) this.drawForestTint(d, x0, y0); else this.drawFlora(d, x0, y0, c.trees); }
    canvas.getContext('2d').putImageData(img, 0, 0);
    (far ? this.chunksFar : this.chunks).set(cy * 1024 + cx, c);
    return c;
  }

  // Trees and small plants (flora_art.js): one sprite per tile, rows top to bottom so nearer
  // sprites overlap the ones behind; tiles just below and beside the chunk are included because
  // their crowns reach into it.
  // Zoomed out (WorldBox): every tile with a tree shows one small square in the tree's colours,
  // lighter on top, a little off centre; the bigger the tree, the bigger the square.
  drawForestTint(d, x0, y0) {
    const t = this.world.tiles, size = this.world.size;
    for (let ty = 0; ty < CT; ty++) {
      const y = y0 + ty, season = latitude(y, size) >= 0 ? this.season : (this.season + 2) % 4;
      for (let tx = 0; tx < CT; tx++) {
        const x = x0 + tx, i = y * size + x, age = t.treeAge[i];
        if (!age || t.height[i] < SEA || t.waterType[i] || t.fire[i] || t.lava[i]) continue;
        const hs = hash2(x, y, 9241), tones = treeTones(treeLook(t.biome[i], season), t.snow[i] >= 20);
        const n = age < 3 ? 2 : age < CONFIG.TREE_MATURE_YEARS ? 3 : 4 + ((hs >>> 3) & 1);
        const ox = tx * TPX + ((hs >>> 8) % (TPX - n + 1)), oy = ty * TPX + ((hs >>> 12) % (TPX - n + 1));
        const tint = 0.9 + ((hs >>> 16) & 31) / 155;
        for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
          const c = py === 0 || px === 0 ? tones[2] : py === n - 1 || px === n - 1 ? tones[0] : tones[1];
          const k = ((oy + py) * CPX + ox + px) * 4;
          d[k] = c[0] * tint; d[k + 1] = c[1] * tint; d[k + 2] = c[2] * tint;
        }
      }
    }
  }

  // The tree or small plant standing on tile (x, y), if any: its sprite, where its base sits inside
  // the tile (in tile pixels) and its brightness tint. Chunks and the overlay in front of the
  // living both use it, so they always agree.
  floraAt(x, y) {
    const w = this.world, t = w.tiles, size = w.size;
    if (x < 0 || y < 0 || x >= size || y >= size) return null;
    const i = y * size + x;
    if (t.height[i] < SEA || t.waterType[i] || t.fire[i] || t.lava[i] || t.road[i] || t.building[i] !== -1) return null;
    const chosen = (xx, yy) => {
      const j = yy * size + xx;
      if (xx < 0 || yy < 0 || xx >= size || yy >= size || !t.treeAge[j] || t.height[j] < SEA || t.waterType[j]) return false;
      return (hash2(xx, yy, 4441) & 1023) / 1024 < CONFIG.TREE_SHOW_SHARE; // not by vegetation: foraging would make trees jump from tile to tile
    };
    // one tree per chosen tile, and not always one right next to another, so grass shows between them
    const tree = chosen(x, y) && !(chosen(x - 1, y) && (hash2(x, y, 77) & 1)) && !(chosen(x, y - 1) && (hash2(x, y, 78) & 1));
    const season = latitude(y, size) >= 0 ? this.season : (this.season + 2) % 4;
    const hs = hash2(x, y, 9241), snow = t.snow[i] >= 20, v = (hs >>> 4) & 255, tint = 0.9 + Math.round(((hs >>> 12) & 31) / 3) * 3 / 155;
    const age = t.treeAge[i];
    let sp = null;
    if (age && tree) sp = treeSprite(treeLook(t.biome[i], season), age < 3 ? 0 : age < CONFIG.TREE_MATURE_YEARS ? 1 : 2, v, snow);
    else if (!age && (t.decals[i] & DECAL.STUMP) && !t.resource[i] && (hs & 3)) sp = charredTree(v); // what a forest fire leaves standing
    else if (!age && t.resource[i] && t.resourceAmount[i] > 0) sp = oreSprite(t.resource[i] - 1, v, rockStage(t.resourceAmount[i])); // a deposit: rock with its ore, smaller as people break it up
    else if (!age && t.vegSpecies[i] !== 255 && t.vegDensity[i] >= 45 && (hs & 255) < 70) sp = plantSprite(t.vegSpecies[i], season, v, snow);
    return sp ? { sp, bx: 2 + ((hs >>> 20) % 5), by: 5 + ((hs >>> 24) % 3), tint, tree: !!(age && tree) } : null;
  }

  drawFlora(d, x0, y0, trees) {
    const size = this.world.size;
    for (let y = Math.max(0, y0); y <= Math.min(size - 1, y0 + CT + 4); y++) {
      for (let x = Math.max(0, x0 - 2); x <= Math.min(size - 1, x0 + CT + 1); x++) {
        const f = this.floraAt(x, y);
        if (!f) continue;
        stamp(d, CPX, f.sp, (x - x0) * TPX + f.bx, (y - y0) * TPX + f.by, f.tint);
        if (f.tree && x >= x0 && x < x0 + CT && y < y0 + CT) trees[(y - y0) * CT + x - x0] = f;
      }
    }
  }

  drawTile(d, x, y, ox, oy) {
    const w = this.world, t = w.tiles, size = w.size, i = y * size + x;
    const put = (px, py, c) => { const k = ((oy + py) * CPX + ox + px) * 4; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; };
    if (this.mode !== 'normal') {
      const c = this.modeColor(i);
      const shade = 1 + this.slope(x, y) * 0.04;
      const cc = [c[0] * shade, c[1] * shade, c[2] * shade];
      for (let py = 0; py < TPX; py++) for (let px = 0; px < TPX; px++) put(px, py, cc);
      return;
    }
    const b = t.biome[i], h = t.height[i], land = h >= SEA;
    // rivers (flowing fresh water) are drawn as channels over the land; lakes fill the whole tile
    const fresh = this.fullFresh(i), river = t.waterType[i] === WATER.FRESH && !fresh;
    const snowy = land && !fresh && t.temperature[i] <= -3 && elevKm(h) > 1.2;
    let pal = fresh ? FRESH : snowy ? SNOW : PAL[b];
    // season of this tile's hemisphere: 0 winter, 1 spring, 2 summer, 3 autumn
    const season = latitude(y, size) >= 0 ? this.season : (this.season + 2) % 4;
    if (land && !fresh && GRASSY.has(b)) { // dry soil browns the grass; winter dulls it
      const dry = t.soilWater[i] < 18 ? 0.8 : t.soilWater[i] < 32 ? 0.45 : season === 0 ? 0.25 : 0;
      if (dry) pal = pal.map((c, k) => lerp3(c, DRY[k], dry));
    } else if (land && !fresh && season === 1 && BIOMES[b].trees) pal = pal.map((c) => [c[0] * 0.9, Math.min(255, c[1] * 1.12), c[2] * 0.9]); // spring green
    const snow = t.snow[i] === 0 ? 0 : t.snow[i] < 20 ? 0.3 : t.snow[i] < 60 ? 0.65 : 1;
    const iced = t.ice[i] > 40 && (!land || fresh);
    if (iced) pal = ICE;
    const flood = !t.waterType[i] && t.flood[i] ? (t.flood[i] < 20 ? 0.4 : 0.9) : 0;
    const burning = t.fire[i] > 0, marks = t.decals[i], ashy = (marks & DECAL.ASH) !== 0, acid = (marks & DECAL.ACID) !== 0, bloody = (marks & DECAL.BLOOD) !== 0, crack = (marks & DECAL.CRACK) !== 0, hot = t.radiation[i] > CONFIG.RADIATION_SHOWS, lava = t.lava[i] > 0;
    const slope = land && !fresh ? clamp(this.slope(x, y) * 0.18, -1.6, 1.6) : 0;
    let base = 2 + slope;
    if (!land) base = clamp(4 - (SEA - h) / 12, 0.5, 4); // shallow sea is lighter
    if (fresh) base = clamp(4 - t.waterDepth[i] * 0.6, 0.5, 4);
    // neighbours for edge dithering: [dx, dy, biome, isWater, isFresh]
    const nb = [];
    if (CONFIG.TILE_DITHER) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
      const j = yy * size + xx;
      nb.push([dx, dy, t.biome[j], t.height[j] < SEA, this.fullFresh(j)]);
    }
    const th = hash2(x, y, 9173), tileNoise = (th & 7) < 2 ? -0.6 : (th & 7) > 5 ? 0.6 : 0;
    const flat = pal[clamp(Math.round(base + tileNoise * 0.8), 0, 4)]; // one flat colour per tile (WorldBox look)
    if (!nb.length && !lava && !burning && !ashy && !flood && !snow && !acid && !bloody && !hot) for (let py = 0; py < TPX; py++) for (let px = 0; px < TPX; px++) put(px, py, flat);
    else for (let py = 0; py < TPX; py++) {
      for (let px = 0; px < TPX; px++) {
        const hs = hash2(x * TPX + px, y * TPX + py, 9173), noise = tileNoise;
        let c = flat;
        for (const [dx, dy, nbBiome, nbSea, nbFresh] of nb) {
          const dist = dx === 1 ? TPX - 1 - px : dx === -1 ? px : dy === 1 ? TPX - 1 - py : py;
          if (dist > 1) continue;
          const r = ((hs >>> 8) & 255) / 255;
          const water = !land || fresh, nbWater = nbSea || nbFresh;
          if (water && !nbWater) { // water pixel touching land: foam or bank
            if (dist === 0 && r < 0.6) c = !land ? FOAM : lerp3(c, PAL[nbBiome][3], 0.5);
          } else if (!water && nbWater) { // land pixel touching water: wet sand or mud line
            if (dist === 0 && r < 0.7) c = lerp3(c, nbSea ? PAL[5][3] : PAL[nbBiome][1], 0.55);
          } else if (nbBiome !== b && !snowy) { // two biomes meet: dithered blend
            if ((dist === 0 && r < 0.5) || (dist === 1 && r < 0.18)) c = PAL[nbBiome][clamp(Math.round(2 + noise), 0, 4)];
          }
        }
        // living state on top: lava, fire, ash, flood water, snow
        const r2 = ((hs >>> 16) & 255) / 255;
        const soot = lava || burning || ashy ? SOOT(x * TPX + px, y * TPX + py) : 0; // burnt ground lies in patches, not in single pixels
        if (lava) { const vein = VEIN(x * TPX + px, y * TPX + py); c = LAVA_PAL[vein < 0.05 ? 4 : vein < 0.12 ? 3 : vein < 0.2 ? 2 : soot > 0.1 ? 0 : 1]; } // a dark crust with bright cracks
        else if (burning) c = r2 < 0.07 ? EMBER : lerp3(c, CHAR, soot > -0.1 ? 0.82 : 0.5);
        else {
          if (ashy) c = soot > 0.02 ? lerp3(c, ASH, 0.78) : soot > -0.18 ? lerp3(c, ASH, 0.42) : c;
          if (hot) c = r2 > 0.975 ? GLOW[1] : lerp3(c, GLOW[0], PATCH(x * TPX + px, y * TPX + py) > 0.1 ? 0.38 : 0.16); // it glows faintly where the bomb fell
          if (acid && r2 > 0.42) c = ACID[r2 > 0.92 ? 2 : r2 > 0.7 ? 1 : 0];
          if (bloody && r2 < 0.3) c = lerp3(c, BLOOD, 0.8);
          if (flood) { const pool = PATCH(x * TPX + px, y * TPX + py) * 0.6 + 0.5; if (flood > 0.5 || pool < 0.55) c = lerp3(MUD, FRESH[3], pool > 0.62 ? 0.9 : 0.45); } // puddles, then a sheet of muddy water
          if (snow) { // a dusting lightens everything; deeper snow settles in clumps of 2x2 pixels
            const clump = clamp(0.5 + noise2((x * TPX + px) / 11, (y * TPX + py) / 11, 4242) * 1.3 + (noise - 0.5) * 0.08, 0, 1); // drifts about a tile wide
            c = snow >= 1 || clump < snow ? SNOW[clamp(Math.round(2.5 + noise), 0, 4)] : lerp3(c, SNOW[3], snow * 0.35);
          }
        }
        put(px, py, c);
      }
    }
    if (iced && !land) { // cracks in the pack ice
      const hk = hash2(x, y, 919);
      for (let k = 0; k < 3; k++) put((hk >>> (k * 3)) % TPX, (hk >>> (k * 3 + 9)) % TPX, ICE[0]);
    }
    if (lava || burning) return;
    if (crack && land) { this.drawCrack(put, x, y); return; }
    if (river && !(t.ice[i] > 40)) this.drawChannel(put, x, y, i);
    const sp = SPECKS[b];
    const inBloom = !SPRING_ONLY_SPECKS.has(b) || season === 1 || (season === 2 && b === BIOME.flower_meadow);
    if (sp.length && !fresh && !snowy && snow < 1 && !iced && inBloom) { // decoration pixels: flowers, coral, crystals, lava cracks
      const hs1 = hash2(x, y, 7717);
      if (BIOMES[b].water) { // coral and kelp: a small clump on some tiles, not confetti
        if (hs1 % 3 === 0) { const hk = hash2(x, y, 7800), cx = 1 + (hk % (TPX - 3)), cy = 1 + ((hk >>> 8) % (TPX - 3)), c = sp[(hk >>> 16) % sp.length], d = lerp3(c, [20, 60, 80], 0.45);
          put(cx, cy, c); put(cx + 1, cy, d); put(cx, cy + 1, d); put(cx + 1, cy + 1, lerp3(c, [20, 60, 80], 0.25)); }
      } else {
        const count = 1 + (hs1 % 4);
        for (let k = 0; k < count; k++) { const hk = hash2(x, y, 7800 + k); put(hk % TPX, (hk >>> 8) % TPX, sp[(hk >>> 16) % sp.length]); }
      }
    }
    if (!land || fresh) return;
    if (t.resource[i] && t.treeAge[i]) { // a deposit under a tree: specks (on open ground it is drawn as a rock, see floraAt)
      const mc = MIN_RGB[t.resource[i] - 1], hm = hash2(x, y, 6007), mx = 1 + (hm % 5), my = 1 + ((hm >>> 8) % 5);
      put(mx, my, mc); put(mx + 1, my, mc); put(mx, my + 1, lerp3(mc, [0, 0, 0], 0.3));
    }
  }

  // The ground has opened here: a dark gap toward every neighbour that cracked too, with crumbling edges.
  drawCrack(put, x, y) {
    const w = this.world, t = w.tiles, size = w.size, dirs = [], c = TPX / 2 - 0.5;
    for (let d = 1; d <= 8; d++) { const xx = x + DIRS[d][0], yy = y + DIRS[d][1]; if (xx >= 0 && yy >= 0 && xx < size && yy < size && t.decals[yy * size + xx] & DECAL.CRACK) dirs.push(DIRS[d]); }
    for (let py = 0; py < TPX; py++) for (let px = 0; px < TPX; px++) {
      let off = Math.hypot(px - c, py - c);
      for (const [ex, ey] of dirs) { const L = (ex * ex + ey * ey) * (TPX / 2 + 0.5), u = Math.max(0, Math.min(TPX / 2 + 0.5, ((px - c) * ex + (py - c) * ey) * (TPX / 2 + 0.5) / L)); off = Math.min(off, Math.hypot(px - c - u * ex, py - c - u * ey)); }
      off += ((hash2(x * TPX + px, y * TPX + py, 613) & 7) - 3) * 0.18;
      if (off < 2.6) put(px, py, off < 1.7 ? GAP[0] : GAP[1]);
    }
  }

  // Fresh water that fills its whole tile: lakes, and river tiles with fresh water on two or more
  // sides (wide rivers). Other river tiles are drawn as channels over the land.
  fullFresh(i) {
    const t = this.world.tiles, size = this.world.size, n = this.world.n;
    if (t.waterType[i] !== WATER.FRESH) return false;
    if (!t.waterFlow[i]) return true;
    let sides = 0;
    const x = i % size;
    if (x > 0 && t.waterType[i - 1] === WATER.FRESH) sides++;
    if (x < size - 1 && t.waterType[i + 1] === WATER.FRESH) sides++;
    if (i >= size && t.waterType[i - size] === WATER.FRESH) sides++;
    if (i + size < n && t.waterType[i + size] === WATER.FRESH) sides++;
    return sides >= 2;
  }

  // River channel: a band from the tile center toward where the water goes, toward every upstream
  // tile that drains into this one (diagonal rivers stay connected), and toward fresh water beside it.
  drawChannel(put, x, y, i) {
    const w = this.world, t = w.tiles, size = w.size;
    const dirs = [t.waterFlow[i]];
    for (let d = 1; d <= 8; d++) {
      const xx = x + DIRS[d][0], yy = y + DIRS[d][1];
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
      const j = yy * size + xx, f = t.waterFlow[j];
      if (t.waterType[j] !== WATER.FRESH) continue;
      const upstream = f && xx + DIRS[f][0] === x && yy + DIRS[f][1] === y;
      if (upstream || (d % 2 === 1)) dirs.push(d); // upstream tiles, and fresh water straight beside
    }
    const hw = t.waterDepth[i] >= 3 ? 1.6 : 1.1, c = TPX / 2 - 0.5;
    for (let py = 0; py < TPX; py++) {
      for (let px = 0; px < TPX; px++) {
        let near = Math.hypot(px - c, py - c) <= hw + 0.3;
        for (let k = 0; k < dirs.length && !near; k++) {
          const ex = DIRS[dirs[k]][0] * (TPX / 2 + 0.5), ey = DIRS[dirs[k]][1] * (TPX / 2 + 0.5);
          const L = ex * ex + ey * ey, u = Math.max(0, Math.min(1, ((px - c) * ex + (py - c) * ey) / L));
          near = Math.hypot(px - c - u * ex, py - c - u * ey) <= hw;
        }
        if (near) put(px, py, FRESH[2 + (hash2(x * TPX + px, y * TPX + py, 31) & 1)]);
      }
    }
  }

  // Light from the north-west: positive when the tile faces the light.
  slope(x, y) {
    const w = this.world, s = w.size, h = w.tiles.height;
    const a = h[Math.max(0, y - 1) * s + Math.max(0, x - 1)], b = h[Math.min(s - 1, y + 1) * s + Math.min(s - 1, x + 1)];
    return b - a;
  }

  modeColor(i) {
    const t = this.world.tiles, land = t.height[i] >= SEA;
    switch (this.mode) {
      case 'height': return ramp(RAMPS.height, t.height[i] / 255);
      case 'temperature': return ramp(RAMPS.temperature, (t.temperature[i] + 30) / 65);
      case 'moisture': return land ? ramp(RAMPS.moisture, t.moisture[i] / 100) : [40, 60, 90];
      case 'fertility': return land ? ramp(RAMPS.fertility, t.fertility[i] / 100) : [40, 60, 90];
      default: return PAL[t.biome[i]][2];
    }
  }

  // Minimap: 1 px per tile, mid shade of the biome (or the map mode colour).
  updateMinimap(x0, y0, x1, y1) {
    const w = this.world, t = w.tiles, size = w.size, d = this.miniImage.data;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * size + x, k = i * 4;
        let c;
        if (this.mode !== 'normal') c = this.modeColor(i);
        else if (t.lava[i]) c = LAVA_PAL[3];
        else if (t.fire[i]) c = EMBER;
        else if (t.ice[i] > 40 && (t.waterType[i])) c = ICE[2];
        else if (t.snow[i] >= 20) c = SNOW[3];
        else if (t.flood[i] >= 20 || t.waterType[i] === WATER.FRESH) c = FRESH[3];
        else {
          const h = t.height[i];
          c = PAL[t.biome[i]][h < SEA ? clamp(Math.round(4 - (SEA - h) / 12), 0, 4) : 2];
          if (h >= SEA) { const s = 1 + clamp(this.slope(x, y) * 0.03, -0.25, 0.25); c = [c[0] * s, c[1] * s, c[2] * s]; }
        }
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    }
    this.miniBuf.getContext('2d').putImageData(this.miniImage, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }

  drawMinimap(camera) {
    const m = this.mini, ctx = this.miniCtx, w = this.world;
    if (!w) return;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.miniBuf, 0, 0, m.width, m.height);
    const k = m.width / w.size;
    const [ax, ay] = camera.screenToTile(0, 0), [bx, by] = camera.screenToTile(camera.viewW, camera.viewH);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ax * k, ay * k, (bx - ax) * k, (by - ay) * k);
  }

  // Small PNG of the minimap for save slots.
  thumbnail() {
    const c = document.createElement('canvas');
    c.width = c.height = CONFIG.THUMBNAIL_PX;
    const ctx = c.getContext('2d');
    ctx.drawImage(this.miniBuf, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
}
