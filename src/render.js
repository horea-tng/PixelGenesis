// Procedural pixel-art renderer (section 21). The map is cached in 64x64-tile chunk canvases
// (8x8 px per tile); only dirty chunks redraw and the cache drops least recently used chunks.
// Per-tile hashed noise picks palette shades, slopes get light from the north-west, biome edges
// and shorelines are dithered (autotiling), forests get canopies, and water shimmers. Phase 2 bakes
// the living state into the chunks too (season colours, dry grass, snow, ice, floods, fire, ash,
// lava, young trees) and redraws a chunk when a system marks it; sky.js draws clouds, lightning,
// night, comets and the animated fire and lava on top.
import { oreSprite } from './ore_art.js';
import { CONFIG } from './config.js';
import { BIOMES, BIOME, MINERALS } from './data.js';
import { hash2 } from './rng.js';
import { noise2 } from './noise.js';
import { WATER, DIRS, elevKm, dateOf } from './world.js';
import { latitude } from './worldgen.js';
import { Sky } from './sky.js';
import { drawPeople, drawNameplates } from './sprites.js';
import { drawAnimals } from './sprites_animals.js';
import { treeLook, treeSprite, treeTones, plantSprite, stamp, spriteCanvas } from './flora_art.js';
import { drawSeeds } from './seeds.js';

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
const SPECKS = BIOMES.map((b) => (b.specks || []).map(rgb));
const FRESH = ['#2a6ed2', '#3078d8', '#3884de', '#4492e4', '#52a0ea'].map(rgb);
const SNOW = ['#c8d3dc', '#d6dfe6', '#e3eaef', '#eef3f6', '#fafcfd'].map(rgb);
const FOAM = rgb('#dcecf2'), LAVA = rgb('#ff6a1a');
const MIN_RGB = MINERALS.map((m) => rgb(m.color));
const DRY = ['#7f6f36', '#8f7c3e', '#9f8946', '#ad9550', '#b9a05b'].map(rgb); // sun-burned grass
const AUTUMN = ['#7a2e14', '#a8441a', '#cc6a22', '#e09a34', '#e8bf4a'].map(rgb);
const BARE = ['#3f352c', '#4d4136', '#5c4e40', '#6b5b4b', '#7a6857'].map(rgb); // leafless branches
const ICE = ['#b8d0de', '#c6dae6', '#d4e4ed', '#e1edf3', '#eef5f9'].map(rgb);
const CHAR = rgb('#211915'), EMBER = rgb('#ff7a1c'), ASH = rgb('#4a4643'), MUD = rgb('#5f86a8');
const LAVA_PAL = ['#3a160c', '#c2300f', '#e8501a', '#ff7f24', '#ffc04a'].map(rgb);
const DECIDUOUS = new Set(['temperate_forest', 'maple_forest', 'birch_forest', 'blossom_grove'].map((id) => BIOME[id]));
const GRASSY = new Set(['grassland', 'flower_meadow', 'steppe', 'savanna', 'heath'].map((id) => BIOME[id]));
const SPRING_ONLY_SPECKS = new Set(['flower_meadow', 'blossom_grove'].map((id) => BIOME[id]));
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
    this.mode = 'normal';
    this.chunks = new Map(); // key -> { canvas, dirty, used }: close up, with tree sprites
    this.chunksFar = new Map(); // zoomed out: flat tiles, forests as darker tiles (WorldBox)
    this.stats = { built: 0, cached: 0 };
    this.hover = null; // { x, y, radius, shape } brush preview
    this.season = -1; // season the cached chunks were drawn for
    this.sky = new Sky(this);
  }

  setWorld(world) {
    this.world = world;
    this.chunks.clear(); this.chunksFar.clear();
    this.season = dateOf(world.tick).season;
    this.sky.reset();
    this.miniImage = new ImageData(world.size, world.size);
    this.miniBuf = document.createElement('canvas');
    this.miniBuf.width = this.miniBuf.height = world.size;
    this.updateMinimap(0, 0, world.size - 1, world.size - 1);
  }

  setMode(mode) {
    this.mode = mode;
    this.chunks.clear(); this.chunksFar.clear();
    this.updateMinimap(0, 0, this.world.size - 1, this.world.size - 1);
  }

  // Tiles in the box changed: their chunks redraw, the minimap updates in place.
  markDirty(x0, y0, x1, y1) {
    const s = this.world.size;
    x0 = clamp(x0 - 1, 0, s - 1); y0 = clamp(y0 - 5, 0, s - 1); // crowns reach up to 4 tiles above x1 = clamp(x1 + 1, 0, s - 1); y1 = clamp(y1 + 1, 0, s - 1);
    for (let cy = Math.floor(y0 / CT); cy <= Math.floor(y1 / CT); cy++) {
      for (let cx = Math.floor(x0 / CT); cx <= Math.floor(x1 / CT); cx++) {
        for (const m of [this.chunks, this.chunksFar]) { const c = m.get(cy * 1024 + cx); if (c) c.dirty = true; }
      }
    }
    this.updateMinimap(x0, y0, x1, y1);
  }

  // ---------- frame ----------
  frame(camera, now) {
    const ctx = this.ctx, w = this.world, dpr = camera.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#081627';
    ctx.fillRect(0, 0, camera.viewW, camera.viewH);
    if (!w) return;
    this.syncDirty();
    const shake = this.sky.shake(now);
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
        const needBuild = !c || c.dirty;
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
    drawSeeds(ctx, camera, now);
    drawAnimals(ctx, w, camera, now, tx0, ty0, tx1, ty1, this.selectedAnimalId);
    drawPeople(ctx, w, camera, now, tx0, ty0, tx1, ty1, this.selectedId);
    if (scale >= CONFIG.FLORA_MIN_SCALE && this.mode === 'normal') this.drawTreesInFront(ctx, camera, tx0, ty0, tx1, ty1);
    drawNameplates(ctx, w, camera);
    if (this.mode === 'normal') this.sky.draw(ctx, camera, now, tx0, ty0, tx1, ty1);
    this.drawHover(camera);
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
    if (this.mode === 'normal') { if (far) this.drawForestTint(d, x0, y0); else this.drawFlora(d, x0, y0); }
    canvas.getContext('2d').putImageData(img, 0, 0);
    const c = { canvas, dirty: false, used: performance.now() };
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
    if (t.height[i] < SEA || t.waterType[i] || t.fire[i] || t.lava[i]) return null;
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
    else if (!age && t.resource[i] && t.resourceAmount[i] > 0) sp = oreSprite(t.resource[i] - 1, v); // a deposit: rock with its ore
    else if (!age && t.vegSpecies[i] !== 255 && t.vegDensity[i] >= 45 && (hs & 255) < 70) sp = plantSprite(t.vegSpecies[i], season, v, snow);
    return sp ? { sp, bx: 2 + ((hs >>> 20) % 5), by: 5 + ((hs >>> 24) % 3), tint, tree: !!(age && tree) } : null;
  }

  drawFlora(d, x0, y0) {
    const size = this.world.size;
    for (let y = Math.max(0, y0); y <= Math.min(size - 1, y0 + CT + 4); y++) {
      for (let x = Math.max(0, x0 - 2); x <= Math.min(size - 1, x0 + CT + 1); x++) {
        const f = this.floraAt(x, y);
        if (f) stamp(d, CPX, f.sp, (x - x0) * TPX + f.bx, (y - y0) * TPX + f.by, f.tint);
      }
    }
  }

  // People and animals walk among the trees: a tree whose base is lower on the screen than a
  // creature's feet stands in front of it, so it is drawn again over the creature.
  drawTreesInFront(ctx, camera, tx0, ty0, tx1, ty1) {
    const w = this.world, done = new Set(), list = [];
    const near = (ex, ey) => {
      const fx = Math.floor(ex), fy = ey;
      for (let y = Math.floor(fy); y <= Math.floor(fy) + 3; y++) for (let x = fx - 2; x <= fx + 2; x++) {
        const key = y * w.size + x;
        if (done.has(key)) continue;
        const f = this.floraAt(x, y);
        if (!f || !f.tree || y + f.by / TPX <= fy) continue;
        if (Math.abs(x + f.bx / TPX - ex) > f.sp.w / TPX / 2 + 0.6) continue; // the crown does not reach the creature
        done.add(key); list.push([x, y, f]);
      }
    };
    for (const p of w.people || []) if (p.x >= tx0 - 1 && p.x <= tx1 + 1 && p.y >= ty0 - 1 && p.y <= ty1 + 1 && !p.ai.carriedBy) near(p.x, p.y);
    for (const a of w.animals || []) if (a.alive && a.st !== 'hide' && a.x >= tx0 - 1 && a.x <= tx1 + 1 && a.y >= ty0 - 1 && a.y <= ty1 + 1) near(a.x, a.y);
    if (!list.length) return;
    list.sort((a, b) => a[1] + a[2].by / TPX - (b[1] + b[2].by / TPX));
    // the copy goes exactly where the chunk drew the tree (same snapped chunk origin and scale, same
    // rounded sprite offset as stamp), so the tree does not jump when someone walks behind it
    const dpr = camera.dpr, snap = (v) => Math.floor(v * dpr) / dpr;
    ctx.imageSmoothingEnabled = false;
    for (const [x, y, f] of list) {
      const cx = Math.floor(x / CT), cy = Math.floor(y / CT);
      const [sx, sy] = camera.tileToScreen(cx * CT, cy * CT), [ex, ey] = camera.tileToScreen((cx + 1) * CT, (cy + 1) * CT);
      const dx = snap(sx), dy = snap(sy), kx = (snap(ex) - dx + 1 / dpr) / CPX, ky = (snap(ey) - dy + 1 / dpr) / CPX;
      const lx = (x - cx * CT) * TPX + Math.round(f.bx - f.sp.baseX), ly = (y - cy * CT) * TPX + Math.round(f.by - f.sp.h + 1);
      ctx.globalAlpha = CONFIG.TREE_FRONT_ALPHA; // see-through, so whoever walks behind stays visible
      ctx.drawImage(spriteCanvas(f.sp, f.tint), dx + lx * kx, dy + ly * ky, f.sp.w * kx, f.sp.h * ky);
    }
    ctx.globalAlpha = 1;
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
    const burning = t.fire[i] > 0, ashy = (t.decals[i] & 2) !== 0, lava = t.lava[i] > 0;
    const slope = land && !fresh ? clamp(this.slope(x, y) * 0.18, -1.6, 1.6) : 0;
    let base = 2 + slope;
    if (!land) base = clamp(4 - (SEA - h) / 12, 0.5, 4); // shallow sea is lighter
    if (fresh) base = clamp(4 - t.waterDepth[i] * 0.6, 0.5, 4);
    // neighbours for edge dithering: [dx, dy, biome, isWater, isFresh]
    const nb = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
      const j = yy * size + xx;
      nb.push([dx, dy, t.biome[j], t.height[j] < SEA, this.fullFresh(j)]);
    }
    const th = hash2(x, y, 9173), tileNoise = (th & 7) < 2 ? -0.6 : (th & 7) > 5 ? 0.6 : 0;
    for (let py = 0; py < TPX; py++) {
      for (let px = 0; px < TPX; px++) {
        const hs = hash2(x * TPX + px, y * TPX + py, 9173);
        const noise = tileNoise; // one flat colour per tile (WorldBox look)
        let c = pal[clamp(Math.round(base + noise * 0.8), 0, 4)];
        if (!CONFIG.TILE_DITHER) nb.length = 0;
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
        if (lava) c = LAVA_PAL[clamp(Math.round(2.5 + noise * 1.2), 0, 4)];
        else if (burning) c = r2 < 0.18 ? EMBER : r2 < 0.75 ? CHAR : c;
        else {
          if (ashy && r2 < 0.45) c = ASH;
          if (flood && r2 < flood) c = lerp3(MUD, FRESH[3], r2);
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
    if (w.volcanoes.some((v) => v.x === x && v.y === y)) {
      for (let py = 2; py < 6; py++) for (let px = 2; px < 6; px++) put(px, py, (px + py) % 3 ? LAVA : lerp3(LAVA, [255, 220, 120], 0.5));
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
