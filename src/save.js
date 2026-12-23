// Save and load (section 23). A save is one gzip-compressed binary blob:
//   "PGWD" | u32 header length | header JSON | every tile array in TILE_FIELDS order
// The header holds the format version, settings, tick, RNG state, volcanoes, plates and each
// system's serialize() output, so a loaded world continues exactly as the saved one would have.
// encodeWorld/decodeWorld are pure (also used headless); the IndexedDB part is browser only.
import { CONFIG } from './config.js';
import { TILE_FIELDS, createWorld } from './world.js';
import { BIOMES } from './data.js';
import { Rng } from './rng.js';
import { depositAt } from './worldgen.js';

const MAGIC = [0x50, 0x47, 0x57, 0x44]; // "PGWD"

// Step-by-step migrations: MIGRATIONS[v](header, arrays) upgrades a version v save to v + 1.
const MIGRATIONS = {
  // 1 -> 2 (phase 2): living tile fields and world state. Soil water starts at the climate's
  // moisture, forests get mature trees, the rest starts empty; climate and age start fresh.
  1(header, arrays) {
    const n = header.size * header.size;
    arrays.soilWater = Uint8Array.from(arrays.moisture);
    arrays.treeAge = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (BIOMES[arrays.biome[i]].trees > 0) arrays.treeAge[i] = CONFIG.TREE_MATURE_YEARS + (i * 2654435761 >>> 0) % 90;
    for (const f of ['flood', 'lava', 'dryDays']) arrays[f] = new Uint8Array(n);
    header.fields.push('soilWater', 'treeAge', 'flood', 'lava', 'dryDays');
    header.version = 2;
    return header;
  },
  // 2 -> 3: a deposit used to last for ever; now it is as big as a few days' work, stands free of trees,
  // and boulders and outcrops lie about where nothing has been built.
  2(header, arrays) {
    const { size } = header, w = { size, tiles: arrays, volcanoes: header.volcanoes || [] }, salt = new Rng(`${header.seed}:rocks`).u32() & 0x7fffffff, span = CONFIG.ORE_AMOUNT_MAX - CONFIG.ORE_AMOUNT_MIN;
    for (let i = 0; i < size * size; i++) {
      if (!arrays.resource[i] && arrays.building?.[i] !== undefined && arrays.building[i] === -1 && !arrays.road[i]) arrays.resource[i] = depositAt(w, i % size, (i / size) | 0, salt);
      if (!arrays.resource[i]) { arrays.resourceAmount[i] = 0; continue; }
      arrays.resourceAmount[i] = CONFIG.ORE_AMOUNT_MIN + (i * 2654435761 >>> 0) % (span + 1); arrays.treeAge[i] = 0;
    }
    header.version = 3;
    return header;
  },
};

export async function encodeWorld(world, systemsData = {}) {
  const header = {
    version: CONFIG.SAVE_FORMAT_VERSION,
    name: world.name, seed: world.seed, size: world.size, settings: world.settings,
    tick: world.tick, rng: world.rng.getState(), volcanoes: world.volcanoes, plates: world.plates || [], state: world.state,
    systems: systemsData, fields: TILE_FIELDS.map(([f]) => f),
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const arrays = TILE_FIELDS.map(([f]) => new Uint8Array(world.tiles[f].buffer));
  const total = 8 + json.length + arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(4, json.length, true);
  out.set(json, 8);
  let off = 8 + json.length;
  for (const a of arrays) { out.set(a, off); off += a.length; }
  return gzip(out);
}

// Returns { world, systems }. Throws on anything wrong; the caller never overwrites a slot on failure.
export async function decodeWorld(compressed) {
  const bytes = await gunzip(compressed);
  if (!MAGIC.every((b, i) => bytes[i] === b)) throw new Error('not a Pixel Genesis world');
  const len = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  let header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + len)));
  if (header.version > CONFIG.SAVE_FORMAT_VERSION) throw new Error(`made by a newer version (format ${header.version})`);
  // read arrays by the field list stored in the save, so migrations can rename or add fields
  const arrays = {};
  let off = 8 + len;
  const typeOf = Object.fromEntries(TILE_FIELDS);
  for (const f of header.fields.slice()) {
    const Type = typeOf[f];
    if (!Type) throw new Error(`unknown tile field ${f}`);
    const byteLen = header.size * header.size * Type.BYTES_PER_ELEMENT;
    if (off + byteLen > bytes.length) throw new Error('save is truncated');
    arrays[f] = new Type(bytes.slice(off, off + byteLen).buffer);
    off += byteLen;
  }
  for (let v = header.version; v < CONFIG.SAVE_FORMAT_VERSION; v++) {
    if (!MIGRATIONS[v]) throw new Error(`no migration from format ${v}`);
    header = MIGRATIONS[v](header, arrays);
  }
  const world = createWorld({ size: header.size, seed: header.seed, name: header.name, settings: header.settings });
  for (const [f] of TILE_FIELDS) if (arrays[f]) world.tiles[f] = arrays[f];
  world.tick = header.tick;
  world.rng.setState(header.rng);
  world.volcanoes = header.volcanoes;
  world.plates = header.plates;
  if (header.state) world.state = header.state; // version 1 saves keep createWorld's fresh state
  return { world, systems: header.systems };
}

async function gzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ---------- IndexedDB save slots (browser) ----------
const DB_NAME = 'pixel-genesis', STORE = 'saves';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'slot' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const result = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(result.result ?? result); };
    t.onerror = () => { db.close(); reject(t.error); };
  }));
}

// meta: { name, year, size, savedAt, thumbnail } shown in the load list.
export const putSlot = (slot, meta, data) => tx('readwrite', (s) => s.put({ slot, meta, data }));
export const getSlot = (slot) => tx('readonly', (s) => s.get(slot));
export async function listSlots() {
  const all = await tx('readonly', (s) => s.getAll());
  return all.map(({ slot, meta }) => ({ slot, meta })).sort((a, b) => b.meta.savedAt - a.meta.savedAt);
}
