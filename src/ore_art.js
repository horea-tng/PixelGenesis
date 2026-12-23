// Mineral deposits on the map (section 2, drawn as in section 21): every deposit tile shows a
// small outlined rock with the ore in its own look, so stone, copper, gold or mythril can be told
// apart at a glance (original art, WorldBox style). Same sprite format as flora_art.js, so the
// map chunks stamp them like plants. People break them up (mining.js): a rock is drawn whole, then broken
// into, then as rubble, and it is gone with the last of its ore.
import { MINERALS } from './data.js';

const OUT = [27, 22, 20];
const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
const ROCK = { R: '#8d8a84', r: '#5f5c57', q: '#b4b0a8' };
// ore colours per mineral (main, dark, shine) and how the ore sits on the rock
const ORE = {
  stone: { rock: true },
  clay: { mound: ['#a8683a', '#7a4a28', '#c88a58'] },
  salt: { c: ['#f4f2ec', '#c8c6c0', '#ffffff'], shape: 'cubes' },
  copper: { c: ['#d8763a', '#9a4a24', '#5ab88a'], shape: 'chunks' },
  tin: { c: ['#d4dade', '#9aa2a8', '#ffffff'], shape: 'streaks' },
  iron: { c: ['#a0523a', '#6a3022', '#c87a5a'], shape: 'chunks' },
  coal: { c: ['#222024', '#0e0c10', '#5a5a64'], shape: 'chunks' },
  silver: { c: ['#e8eef2', '#a8b0b8', '#ffffff'], shape: 'streaks', sparkle: true },
  gold: { c: ['#f4c430', '#b8861a', '#fff0a0'], shape: 'nuggets', sparkle: true },
  gems: { c: ['#e04a6a', '#3a8ae0', '#5ad06a'], shape: 'crystals', multi: true },
  mythril: { c: ['#7ae0e8', '#3a9aa8', '#d8ffff'], shape: 'crystals' },
  adamantine: { c: ['#9a4ae0', '#5a2a90', '#e0b0ff'], shape: 'crystals' },
  obsidian: { c: ['#2a1f3d', '#120c1c', '#8a6ac8'], shape: 'shards' },
};

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// main, dark and shine of a mineral, for chips, loads and rubble
export const oreColors = (id) => { const o = ORE[id] || ORE.stone; return o.mound || o.c || [ROCK.R, ROCK.r, ROCK.q]; };

const cache = new Map();
// The deposit sprite of mineral m (index into MINERALS) in one of four variants; stage: 0 whole, 1 broken into, 2 rubble.
export function oreSprite(m, variant, stage = 0) {
  const key = (m * 8 + (variant & 3)) * 4 + stage;
  let sp = cache.get(key);
  if (sp) return sp;
  const id = MINERALS[m].id, o = ORE[id] || ORE.stone, rand = mulberry(key * 7919 + 13);
  const W = 12, H = 10, g = Array.from({ length: H }, () => Array(W).fill(null));
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) g[y][x] = c; };
  const on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && g[y][x];
  // the rock: one or two boulders, lit from the top left
  const pal = o.mound ? { R: o.mound[0], r: o.mound[1], q: o.mound[2] } : ROCK;
  const boulders = stage === 2 ? [[3, 8.2, 1.9, 1.6], [6.4, 8.7, 1.4, 1.2], [9, 8.2, 1.5, 1.3], [5.4, 7, 1.2, 1]] : stage === 1 ? [[4.4, 6.8, 3.3, 2.7], [8.6, 8.3, 1.8, 1.4]] : o.rock ? [[5, 6, 4.2, 3.2], [8.5, 7, 2.6, 2.2]] : [[5.5, 6.2, 4.4, 3.4]];
  if (variant & 1 && !stage) boulders.push([2.5, 7.5, 2, 1.6]);
  for (const [bx, by, rx, ry] of boulders) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = ((x + 0.5 - bx) / rx) ** 2 + ((y + 0.5 - by) / ry) ** 2;
    if (d > 1) continue;
    const lit = (x + 0.5 - bx) / rx + (y + 0.5 - by) / ry;
    put(x, y, lit < -0.7 ? pal.q : lit > 0.6 ? pal.r : pal.R);
  }
  if (stage === 1) for (const [x, y] of [[6, 5], [5, 6], [6, 7], [5, 8]]) if (on(x, y)) put(x, y, pal.r); // the crack
  if (o.mound) for (let k = 0; k < 4; k++) { const x = 2 + Math.floor(rand() * 7), y = 4 + Math.floor(rand() * 4); if (!stage || on(x, y)) put(x, y, o.mound[1]); }
  // the ore on it
  if (o.c && stage) for (const [x, y] of stage === 2 ? [[3, 8], [6, 8], [9, 7], [5, 6]] : [[3, 6], [4, 8], [6, 6], [8, 8], [2, 7]]) { if (on(x, y)) put(x, y, o.multi ? o.c[(x + y) % 3] : o.c[0]); if (on(x, y + 1)) put(x, y + 1, o.multi ? '#40304a' : o.c[1]); }
  else if (o.c) {
    const [c0, c1, c2] = o.c.map((h) => h), spots = [[3, 5], [6, 4], [7, 7], [4, 7], [8, 5]];
    const n = o.shape === 'streaks' ? 3 : o.shape === 'crystals' || o.shape === 'shards' ? 3 : 4;
    for (let k = 0; k < n; k++) {
      const [sx, sy] = spots[(k + variant) % spots.length], col = o.multi ? o.c[k % 3] : c0, dark = o.multi ? '#40304a' : c1;
      switch (o.shape) {
        case 'cubes': put(sx, sy, c0); put(sx + 1, sy, c0); put(sx, sy + 1, c1); put(sx + 1, sy + 1, c1); put(sx, sy - 1, c2); break;
        case 'streaks': put(sx, sy, c0); put(sx + 1, sy, c2); put(sx + 2, sy + 1, c0); put(sx - 1, sy + 1, c1); break;
        case 'nuggets': put(sx, sy, c0); put(sx + 1, sy, c0); put(sx, sy + 1, c1); put(sx, sy - 1, c2); break;
        case 'crystals': put(sx, sy, col); put(sx, sy - 1, col); put(sx, sy - 2, o.multi ? col : c2); put(sx + 1, sy, dark); put(sx + 1, sy - 1, col); break;
        case 'shards': put(sx, sy, c0); put(sx + 1, sy - 1, c0); put(sx + 1, sy, c1); put(sx, sy - 1, c2); break;
        default: put(sx, sy, c0); put(sx + 1, sy, c0); put(sx, sy + 1, c1); put(sx + 1, sy + 1, c1); if (k === 0) put(sx, sy - 1, c2);
      }
    }
    if (o.sparkle) put(6 + (variant & 1), 2, '#ffffff');
  }
  // bake: outline, then pixels
  const data = new Uint8ClampedArray(W * H * 4), leaf = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = (y * W + x) * 4;
    let c = g[y][x] ? rgb(g[y][x]) : null;
    if (!c && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1))) c = OUT;
    if (!c) continue;
    data[s] = c[0]; data[s + 1] = c[1]; data[s + 2] = c[2]; data[s + 3] = 255;
  }
  sp = { w: W, h: H, baseX: 6, data, leaf };
  cache.set(key, sp);
  return sp;
}
