// God powers (section 20). Phase 1: the Terrain tab; phase 2: the Nature tab's brushes (paint any
// biome, plant trees, bushes, crops and flowers, fertilize, place minerals, seed corruption). Brush
// sizes 1-20, round or square, click or drag, Shift for straight lines, and undo for the last 10
// edits. Every edit re-derives the touched tiles with the world rules (world.js).
// Cloud stamps and the instant actions (weather control, skip to day or night, world ages) are in
// main.js, which owns time and the camera; disasters and bombs are in disaster_tools.js.
import { CONFIG } from './config.js';
import { TERRAIN_TOOLS, NATURE_TOOLS, BIOMES, BIOME, PLANT } from './data.js';
import { TILE_FIELDS, WATER, PAINT, SPECIAL, DIRS, deriveTile, computeGroundwater } from './world.js';
import { addVolcano } from './worldgen.js';
import { noise2, ridged } from './noise.js';
import { hash01 } from './rng.js';

const SEA = CONFIG.SEA_LEVEL;
const TOOL = Object.fromEntries([...TERRAIN_TOOLS, ...NATURE_TOOLS.filter((t) => t.kind === 'brush').map((t) => ({ ...t, brush: true }))].map((t) => [t.id, t]));
export const PAINTING_TOOLS = new Set(Object.keys(TOOL));
const SEA_TARGET = { deep_sea: SEA - 50, sea: SEA - 15, shallows: SEA - 3 }; // depths: about 3 km, 900 m, 180 m
const WATER_TOOLS = new Set(['river', 'lake', 'eraser', 'deep_sea', 'sea', 'shallows', 'lower', 'raise', 'flatten', 'smooth', 'island_small', 'island_medium', 'island_large', 'mountain', 'volcano']);

export class Powers {
  constructor(world, bus) {
    this.world = world;
    this.bus = bus;
    this.undoStack = [];
    this.stroke = null;
  }

  // Start a stroke at tile (x, y). opts: { size, shape: 'round' | 'square', pick: picker index }.
  begin(tool, x, y, opts) {
    const w = this.world;
    this.stroke = {
      tool, size: opts.size, shape: opts.shape, pick: opts.pick ?? 0, changes: new Map(), acc: new Map(),
      startH: w.tiles.height[this.idx(x, y)], volcanoes: w.volcanoes.slice(),
      box: [Infinity, Infinity, -Infinity, -Infinity], last: [x, y], stamped: [],
    };
    this.apply(x, y);
  }

  // Apply the active stroke at (x, y); dragging calls this for every new tile and on a timer.
  apply(x, y) {
    const s = this.stroke;
    if (!s) return;
    const w = this.world, size = w.size;
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const tool = TOOL[s.tool];
    if (!tool.brush) {
      // stamps: place once per spot; dragging places more, spaced so they do not pile up
      const r = this.stampRadius(s.tool);
      if (s.stamped.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < r)) return;
      s.stamped.push([x, y]);
    }
    const touched = [];
    this[`do_${s.tool}`](x, y, s, touched);
    s.last = [x, y];
    if (!touched.length) return;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const i of touched) {
      const tx = i % size, ty = (i / size) | 0;
      if (tx < x0) x0 = tx; if (ty < y0) y0 = ty; if (tx > x1) x1 = tx; if (ty > y1) y1 = ty;
    }
    // neighbours of changed tiles can change biome too (coasts), so re-derive one ring wider
    this.rederive(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
    s.box = [Math.min(s.box[0], x0 - 1), Math.min(s.box[1], y0 - 1), Math.max(s.box[2], x1 + 1), Math.max(s.box[3], y1 + 1)];
    this.bus.emit('terrainEdited', { x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1 });
  }

  // Straight line from (x0, y0) to (x1, y1) for Shift strokes, stepping half a brush at a time.
  line(x0, y0, x1, y1) {
    const s = this.stroke;
    if (!s) return;
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, s.size / 2)));
    for (let k = 0; k <= steps; k++) this.apply(Math.round(x0 + ((x1 - x0) * k) / steps), Math.round(y0 + ((y1 - y0) * k) / steps));
  }

  end() {
    const s = this.stroke;
    this.stroke = null;
    if (!s || !s.changes.size) return;
    // groundwater depends on distance to fresh water, so refresh it around the edit once per stroke
    if (WATER_TOOLS.has(s.tool)) {
      const R = CONFIG.GROUNDWATER_RANGE_TILES;
      const [x0, y0, x1, y1] = s.box;
      computeGroundwater(this.world, x0 - R, y0 - R, x1 + R, y1 + R);
      this.rederive(x0 - R, y0 - R, x1 + R, y1 + R);
      this.bus.emit('terrainEdited', { x0: x0 - R, y0: y0 - R, x1: x1 + R, y1: y1 + R });
    }
    this.undoStack.push({ tool: s.tool, changes: s.changes, volcanoes: s.volcanoes, box: s.box });
    if (this.undoStack.length > CONFIG.UNDO_STEPS) this.undoStack.shift();
  }

  undo() {
    const u = this.undoStack.pop();
    if (!u) return null;
    const t = this.world.tiles;
    for (const [i, vals] of u.changes) TILE_FIELDS.forEach(([f], k) => { if (f !== 'building' && f !== 'road') t[f][i] = vals[k]; }); // towns may have built there since
    this.world.volcanoes = u.volcanoes;
    const R = CONFIG.GROUNDWATER_RANGE_TILES;
    const [x0, y0, x1, y1] = u.box;
    // the ring around the edit got new groundwater and fertility at stroke end: recompute it
    computeGroundwater(this.world, x0 - R, y0 - R, x1 + R, y1 + R);
    this.rederive(x0 - R, y0 - R, x1 + R, y1 + R);
    this.bus.emit('terrainEdited', { x0: x0 - R, y0: y0 - R, x1: x1 + R, y1: y1 + R });
    return u.tool;
  }

  // ---------- helpers ----------
  idx(x, y) { return y * this.world.size + x; }

  remember(i) {
    const s = this.stroke;
    if (!s.changes.has(i)) s.changes.set(i, TILE_FIELDS.map(([f]) => this.world.tiles[f][i]));
  }

  // Calls fn(i, x, y, falloff) for every tile under the brush; falloff is 1 at the center, 0 at the rim.
  brush(cx, cy, radius, shape, fn) {
    const size = this.world.size, r = Math.max(0.5, radius), R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = shape === 'square' ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy);
        if (d > r) continue;
        fn(y * size + x, x, y, r <= 1 ? 1 : 1 - (d / (r + 0.5)) ** 2);
      }
    }
  }

  // Change height by a fractional amount; remainders accumulate so gentle edges still move.
  addHeight(i, delta) {
    const s = this.stroke, t = this.world.tiles;
    const v = (s.acc.get(i) || 0) + delta, whole = Math.trunc(v);
    s.acc.set(i, v - whole);
    if (whole) t.height[i] = Math.max(0, Math.min(255, t.height[i] + whole));
  }

  setHeight(i, h) { this.world.tiles.height[i] = Math.max(0, Math.min(255, Math.round(h))); }

  rederive(x0, y0, x1, y1) {
    const w = this.world, size = w.size;
    for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(size - 1, x1); x++) {
        const i = y * size + x;
        if (this.stroke) this.remember(i); // derived fields change too; undo must restore them
        deriveTile(w, i);
        const t = w.tiles;
        if (t.waterType[i] === WATER.FRESH && t.height[i] < SEA) { t.waterType[i] = WATER.SALT; t.waterFlow[i] = 0; }
      }
    }
  }

  stampRadius(tool) {
    if (tool === 'volcano') return CONFIG.VOLCANO_RADIUS;
    return CONFIG.ISLAND_RADIUS[['island_small', 'island_medium', 'island_large'].indexOf(tool)];
  }

  // ---------- tools ----------
  do_raise(x, y, s, out) { this.brush(x, y, s.size, s.shape, (i, _x, _y, f) => { this.remember(i); this.addHeight(i, CONFIG.RAISE_STEP * f); out.push(i); }); }
  do_lower(x, y, s, out) { this.brush(x, y, s.size, s.shape, (i, _x, _y, f) => { this.remember(i); this.addHeight(i, -CONFIG.RAISE_STEP * f); out.push(i); }); }

  do_flatten(x, y, s, out) {
    const h = this.world.tiles.height;
    this.brush(x, y, s.size, s.shape, (i, _x, _y, f) => { this.remember(i); this.addHeight(i, (s.startH - h[i]) * 0.5 * f); out.push(i); });
  }

  do_smooth(x, y, s, out) {
    const w = this.world, h = w.tiles.height, size = w.size, next = [];
    this.brush(x, y, s.size, s.shape, (i, tx, ty, f) => {
      let sum = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = tx + dx, yy = ty + dy;
        if (xx >= 0 && yy >= 0 && xx < size && yy < size) { sum += h[yy * size + xx]; cnt++; }
      }
      next.push([i, (sum / cnt - h[i]) * f]);
    });
    for (const [i, d] of next) { this.remember(i); this.addHeight(i, d); out.push(i); }
  }

  seaTool(x, y, s, out) {
    const h = this.world.tiles.height, target = SEA_TARGET[s.tool];
    this.brush(x, y, s.size, s.shape, (i, tx, ty, f) => {
      this.remember(i);
      const goal = target + noise2(tx / 6, ty / 6, 77) * 3;
      this.addHeight(i, (goal - h[i]) * Math.min(1, f * 1.5));
      out.push(i);
    });
  }
  do_deep_sea(x, y, s, out) { this.seaTool(x, y, s, out); }
  do_sea(x, y, s, out) { this.seaTool(x, y, s, out); }
  do_shallows(x, y, s, out) { this.seaTool(x, y, s, out); }

  island(x, y, R, out) {
    const h = this.world.tiles.height, seed = x * 31 + y;
    this.brush(x, y, R * 1.3, 'round', (i, tx, ty) => {
      const d = Math.hypot(tx - x, ty - y) / R;
      const blob = 1 - d * d + noise2(tx / (R * 0.5), ty / (R * 0.5), seed) * 0.35;
      if (blob <= 0) return;
      const goal = SEA + 2 + blob * 30 * Math.sqrt(R / 14);
      if (goal <= h[i]) return;
      this.remember(i);
      this.setHeight(i, goal);
      out.push(i);
    });
  }
  do_island_small(x, y, s, out) { this.island(x, y, CONFIG.ISLAND_RADIUS[0], out); }
  do_island_medium(x, y, s, out) { this.island(x, y, CONFIG.ISLAND_RADIUS[1], out); }
  do_island_large(x, y, s, out) { this.island(x, y, CONFIG.ISLAND_RADIUS[2], out); }

  do_mountain(x, y, s, out) {
    const r = Math.max(2, s.size);
    this.brush(x, y, r, s.shape, (i, tx, ty, f) => {
      this.remember(i);
      const rough = 0.6 + 0.4 * ridged(tx / 5, ty / 5, 91, 3, 2, 0.5);
      this.addHeight(i, CONFIG.MOUNTAIN_HEIGHT * 0.15 * f ** 1.5 * rough); // grows while held
      out.push(i);
    });
  }

  do_volcano(x, y, s, out) { // a broad low cone: the mountain itself is drawn standing on it (disaster_art.js), the slope carries its lava away
    const w = this.world, h = w.tiles.height, R = CONFIG.VOLCANO_RADIUS;
    this.brush(x, y, R, 'round', (i, tx, ty) => {
      const goal = SEA + CONFIG.VOLCANO_SLOPE[0] + (1 - Math.hypot(tx - x, ty - y) / (R + 0.5)) * CONFIG.VOLCANO_SLOPE[1];
      this.remember(i);
      if (goal > h[i]) this.setHeight(i, goal);
      out.push(i);
    });
    addVolcano(w, x, y, null, true);
  }

  do_river(x, y, s, out) {
    const t = this.world.tiles, [lx, ly] = s.last;
    const sx = Math.sign(x - lx), sy = Math.sign(y - ly);
    const flow = DIRS.findIndex(([dx, dy], d) => d > 0 && dx === sx && dy === sy); // -1 when not moving
    this.brush(x, y, Math.max(0.5, s.size / 4), s.shape, (i) => {
      if (t.height[i] < SEA) return;
      this.remember(i);
      if (t.waterType[i] !== WATER.FRESH) this.setHeight(i, Math.max(SEA, t.height[i] - CONFIG.RIVER_CARVE));
      t.waterType[i] = WATER.FRESH;
      t.waterDepth[i] = CONFIG.RIVER_DEPTH;
      if (flow > 0) t.waterFlow[i] = flow;
      out.push(i);
    });
  }

  do_lake(x, y, s, out) {
    const t = this.world.tiles;
    this.brush(x, y, s.size, s.shape, (i) => {
      if (t.height[i] < SEA) return;
      this.remember(i);
      t.waterType[i] = WATER.FRESH;
      t.waterDepth[i] = CONFIG.LAKE_DEPTH;
      t.waterFlow[i] = 0;
      out.push(i);
    });
  }

  paint(x, y, s, out, value) {
    const t = this.world.tiles;
    this.brush(x, y, s.size, s.shape, (i) => {
      if (t.height[i] < SEA || t.waterType[i] === WATER.FRESH) return;
      this.remember(i);
      t.paint[i] = value;
      out.push(i);
    });
  }
  do_sand(x, y, s, out) { this.paint(x, y, s, out, PAINT.SAND); }
  do_dirt(x, y, s, out) { this.paint(x, y, s, out, PAINT.DIRT); }

  do_eraser(x, y, s, out) { // a volcano goes when its crater is rubbed out, and so does the rock it left
    const w = this.world, t = w.tiles;
    w.volcanoes = w.volcanoes.filter((v) => Math.hypot(v.x - x, v.y - y) > s.size + 0.5);
    this.brush(x, y, s.size, s.shape, (i) => {
      if (t.height[i] < SEA) return;
      this.remember(i);
      t.paint[i] = PAINT.NONE;
      if (t.special[i] === SPECIAL.VOLCANIC) t.special[i] = SPECIAL.NONE;
      if (t.waterType[i] === WATER.FRESH) { t.waterType[i] = WATER.NONE; t.waterDepth[i] = 0; t.waterFlow[i] = 0; }
      out.push(i);
    });
  }
}

// ---------- Nature tab brushes (phase 2) ----------
const P = Powers.prototype;
const isLand = (t, i) => t.height[i] >= SEA && t.waterType[i] !== WATER.FRESH;

// Paint any biome: land biomes on land, water biomes on the sea. The tile starts fresh in it.
P.do_paint_biome = function (x, y, s, out) {
  const t = this.world.tiles, b = s.pick, water = BIOMES[b].water;
  this.brush(x, y, s.size, s.shape, (i) => {
    if (water ? t.height[i] >= SEA : !isLand(t, i)) return;
    this.remember(i);
    t.paint[i] = PAINT.BIOME + b;
    t.corruption[i] = 0;
    deriveTile(this.world, i, true);
    out.push(i);
  });
};

// The forest that suits the tile's climate (taiga, birch, temperate, jungle or bamboo), or none.
function forestFor(t, i) {
  const temp = t.temperature[i], m = t.moisture[i];
  if (temp < -4) return -1;
  if (temp < 6) return BIOME.taiga;
  if (temp < 11) return BIOME.birch_forest;
  if (temp < 20) return BIOME.temperate_forest;
  if (m >= 50) return BIOME.jungle;
  return m >= 30 ? BIOME.bamboo_forest : -1;
}

P.do_plant_trees = function (x, y, s, out) {
  const w = this.world, t = w.tiles;
  this.brush(x, y, s.size, s.shape, (i) => {
    if (!isLand(t, i)) return;
    // open land (grassland, meadow, steppe...) has too few trees to show; it turns into the forest its climate allows
    const own = BIOMES[t.biome[i]].trees, f = own >= CONFIG.FOREST_TREE_SHARE ? t.biome[i] : forestFor(t, i) >= 0 ? forestFor(t, i) : own ? t.biome[i] : -1;
    if (f < 0) return;
    this.remember(i);
    if (f !== t.biome[i]) { t.paint[i] = PAINT.BIOME + f; deriveTile(w, i, true); }
    t.treeAge[i] = Math.max(t.treeAge[i], CONFIG.TREE_MATURE_YEARS + Math.round(hash01(i, 1, 5) * 20));
    t.vegDensity[i] = Math.max(t.vegDensity[i], 75);
    out.push(i);
  });
};

function plantSpecies(self, x, y, s, out, plant, veg) {
  const t = self.world.tiles;
  self.brush(x, y, s.size, s.shape, (i) => {
    if (!isLand(t, i)) return;
    self.remember(i);
    t.vegSpecies[i] = PLANT[plant];
    t.vegDensity[i] = Math.max(t.vegDensity[i], veg);
    out.push(i);
  });
}
P.do_plant_bushes = function (x, y, s, out) { plantSpecies(this, x, y, s, out, 'berry_bush', 60); };
P.do_plant_crops = function (x, y, s, out) { plantSpecies(this, x, y, s, out, 'wild_grain', 70); };

// Flowers: a flower meadow where the climate allows one, otherwise flowers among what grows there.
P.do_plant_flowers = function (x, y, s, out) {
  const w = this.world, t = w.tiles;
  this.brush(x, y, s.size, s.shape, (i) => {
    if (!isLand(t, i)) return;
    this.remember(i);
    if (t.temperature[i] >= 0 && t.temperature[i] < 25) { t.paint[i] = PAINT.BIOME + BIOME.flower_meadow; deriveTile(w, i, true); }
    else { t.vegSpecies[i] = PLANT.flowers; t.vegDensity[i] = Math.max(t.vegDensity[i], 50); }
    out.push(i);
  });
};

P.do_fertilize = function (x, y, s, out) {
  const t = this.world.tiles;
  this.brush(x, y, s.size, s.shape, (i, _x, _y, f) => {
    if (!isLand(t, i)) return;
    this.remember(i);
    t.fertility[i] = Math.min(100, Math.round(t.fertility[i] + 15 * f));
    t.soilWater[i] = Math.min(100, Math.round(t.soilWater[i] + 10 * f));
    t.vegDensity[i] = Math.min(100, Math.round(t.vegDensity[i] + 10 * f));
    out.push(i);
  });
};

P.do_place_mineral = function (x, y, s, out) {
  const t = this.world.tiles;
  this.brush(x, y, s.size, s.shape, (i) => {
    if (!isLand(t, i)) return;
    this.remember(i);
    t.resource[i] = s.pick + 1;
    t.resourceAmount[i] = CONFIG.ORE_AMOUNT_MAX;
    out.push(i);
  });
};

P.do_corruption_seed = function (x, y, s, out) {
  const t = this.world.tiles;
  this.brush(x, y, s.size, s.shape, (i) => {
    if (!isLand(t, i)) return;
    this.remember(i);
    t.corruption[i] = Math.max(t.corruption[i], 200);
    out.push(i);
  });
};
