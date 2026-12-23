// Icons of the biomes and minerals in the Nature tab (section 22): a piece of the land itself. Woods stand on the
// ground colour of the map with the very trees that grow there; every other biome is a square of its ground with
// what marks it (tufts, dunes, peaks, ice, coral), and a mineral is a heap or a cluster in the colours of its ore.
// 28x28 pixels, drawn once.
import { BIOMES, BIOME, MINERALS } from './data.js';
import { groundTones } from './render.js';
import { treeLook, treeSprite, spriteCanvas } from './flora_art.js';
import { oreColors } from './ore_art.js';
import { hash2 } from './rng.js';

const S = 28, INK = '#1a1430', cache = new Map();
const css = (c, k = 1) => `rgb(${c.map((v) => Math.min(255, v * k) | 0).join(',')})`, hex = (h, k) => css([1, 3, 5].map((q) => parseInt(h.slice(q, q + 2), 16)), k);
// letter -> colour, then 12 letters a row, each two pixels wide and high
const LAND = {
  grassland: [{ g: '#8fd45a', G: '#3f8a2c' }, ['............', '..g......g..', '.gGg....gGg.', '..G......G..', '......g.....', '.....gGg....', '..g...G...g.', '.gGg.....gGg', '..G..g....G.', '....gGg.....', '.....G......']],
  flower_meadow: [{ r: '#ff7ab0', y: '#ffe066', p: '#b48af0', w: '#ffffff', G: '#3f8a2c' }, ['..r.....y...', '.rwr...ywy..', '..r..p..y...', '..G.pwp.G...', '.....p....r.', '.y...G...rwr', 'ywy...r...r.', '.y...rwr..G.', '.G....r..p..', '......G.pwp.', '.........p..']],
  heath: [{ p: '#cf86cf', P: '#8a4a90', G: '#4e6030' }, ['..pp....pp..', '.pPPp..pPPp.', '.PpPP..PPpP.', '..GG.pp.GG..', '....pPPp....', '.pp.PpPP.pp.', 'pPPp.GG.pPPp', 'PpPP....PPpP', '.GG..pp..GG.', '....pPPp....', '.....GG.....']],
  steppe: [{ y: '#f0e08a', Y: '#7d7a30' }, ['.y....y.....', 'yYy..yYy..y.', '.Y....Y..yYy', '....y.....Y.', '...yYy......', '.y..Y...y...', 'yYy....yYy..', '.Y..y...Y..y', '...yYy....yY', '....Y.......', '............']],
  bare_dirt: [{ n: '#5e4229', s: '#b8986e' }, ['............', '..nn....s...', '...n........', '.s....nn....', '......n...s.', '..n.........', '.nn..s...nn.', '..........n.', '.s..nn......', '.....n...s..', '............']],
  beach: [{ o: '#f08a5a', s: '#c8ae66', w: '#ffffff', b: '#3a98dc', B: '#2a6ed2' }, ['............', '..oo........', '.oooo..s....', '..oo........', '.......s..ww', '.s......wwbb', '......wwbbbb', '....wwbbbbBB', '..wwbbbbBBBB', 'wwbbbbBBBBBB', 'bbbbBBBBBBBB']],
  desert: [{ g: '#66b04e', G: '#2f7a34', l: '#f6e4a8', d: '#c29a48' }, ['............', '....G.......', '....gG..G...', '.G..gG..gG..', '.gG.gG.GgG..', '.gGGgGGGG...', '..ggggG.....', '....gG....ll', 'lll.gG..llll', 'ddllgGlllldd', 'ddddddddddll']],
  badlands: [{ r: '#8e3f22', o: '#e89a68', d: '#a8552e' }, ['............', '...rrrrr....', '..rooooor...', '..rddddrr.rr', '..roooor.roo', '.rrdddrrrrdd', '.roooooorroo', 'rrdddddrrrdd', 'rooooooooroo', 'dddddddddddd', '............']],
  salt_flats: [{ s: '#a89c84' }, ['..s....s....', '.s.s..s.ss..', 's...ss....ss', '....s.......', 's..s.....s..', '.ss.s...s.s.', '.....s.s...s', '......s.....', '..s..s.s..s.', '.s.ss...ss.s', 's...........']],
  tundra: [{ w: '#ffffff', g: '#5a7a4a', o: '#c88a4a' }, ['....ww......', '..wwwwww....', '.wwwwwwww.g.', '..........g.', '.o....wwww..', '..g..wwwwww.', '.g...wwwwww.', '.......ww..o', '.wwww.......', 'wwwwww..g.o.', '.wwww..g....']],
  glacier: [{ w: '#ffffff', c: '#a8d4ea', b: '#6ea6cc' }, ['.....w......', '....wwc.....', '...wwwcb..w.', '..wwwccbbwwc', '.wwwwcbbwwcb', 'wwwwccbbwccb', 'wwwccbbbwcbb', 'wwwcccbbbcbb', 'wwccccbbbbbb', 'bbbbbbbbbbbb', 'bbbbbbbbbbbb']],
  mountain: [{ w: '#ffffff', e: '#b0b0ba', E: '#74747e', d: '#45454f' }, ['.....ww.....', '....wwwe....', '....wweE..w.', '...wweEE.wwe', '...eweEEdwwE', '..eeeEEEdeEE', '..eeeEEddeEd', '.eeeeEEdeeEd', 'eeeeEEddeEEd', 'eeeEEEddeEdd', 'dddddddddddd']],
  volcanic: [{ r: '#ff6a1a', y: '#ffd25a', k: '#2a1e1c' }, ['..r.....k...', '..rr...kk...', '...yr.......', '....yrr...r.', '.k...ryr.rr.', 'kk....ryyr..', '.....rryr...', '..rrryr..k..', '.rryr...kk..', 'rr......k...', 'r...........']],
  ash_wasteland: [{ k: '#2e2a28', e: '#a39d98' }, ['............', '.....k......', '..k..k.k....', '...k.kk...e.', '....kk...eee', '.....k......', '.e...k..k...', 'eee.kkk.k.k.', '.........kk.', '..ee.....k..', '.eeee...kkk.']],
  crystal_fields: [{ c: '#e4fdff', b: '#4aa6d8', p: '#c99af6', P: '#7a4ac0' }, ['.....c......', '....ccb.....', '....ccb..p..', '.c..ccb.ppP.', 'ccb.ccb.ppP.', 'ccb.ccb.ppP.', 'ccb.ccbpppP.', 'cccbccbbppPP', '.ccbccbbpPP.', '..ccccbbPP..', '............']],
  deep_ocean: [{ l: '#4a86e0' }, ['............', '..lll.......', '.l...l...ll.', '........l..l', '............', '....lll.....', '...l...l....', '.ll......lll', 'l..l....l...', '.....ll.....', '....l..l....']],
  ocean: [{ l: '#7ab4f6', w: '#ffffff' }, ['............', '..wll.......', '.l...l...wl.', '........l..l', '............', '....wll.....', '...l...l....', '.wl......wll', 'l..l....l...', '.....wl.....', '....l..l....']],
  coral_reef: [{ r: '#ff6a7a', o: '#ffb04a', p: '#d88af0', w: '#ffffff' }, ['............', '..r...r.....', '.rr.r.rr.p..', '..rrrrr.ppp.', '...rrr...pp.', 'o...r..o..p.', 'oo..r.oo.pp.', '.oo.r.o..p..', '..oooo...p.p', '...oo..w.ppp', '..woo.www.p.']],
  kelp_forest: [{ g: '#5ad47a', G: '#1f7a44' }, ['..g.....g...', '..gG...gG.g.', '.gG..g..gGgG', '..gG.gG.gG.g', '.gG.gG.gG.gG', '..gG.gG..gG.', '.gG..gG.gG.g', '..gG.G...gG.', '.gG..gG.gG.g', '..gG.gG..gG.', '..G...G..G..']],
  pack_ice: [{ w: '#ffffff', c: '#a8d0e8', B: '#2a6ed2', '.': '#2a6ed2' }, ['wwwwcB.wwwwc', 'wwwwwcBwwwcB', 'wwwwcB.wwcB.', 'wwccB..wcB..', 'ccBB.wwwcB..', '....wwwwwcB.', 'wwcB.wwwwwcB', 'wwwcB.wwwccB', 'wwwwcBwccBB.', 'wwwcB.cBB.ww', 'wccB.....www']],
};
const PAIR = new Set(['temperate_forest', 'taiga', 'birch_forest', 'maple_forest', 'jungle', 'mushroom_forest', 'enchanted_forest', 'blossom_grove', 'bamboo_forest', 'mangrove'].map((id) => BIOME[id]));
const BRIGHT = { coal: ['#3c3c48', '#1c1c22', '#8a8a9c'], obsidian: ['#54408c', '#2a1e48', '#b79cf4'] }; // the black ones would drown in a dark button
const HEAP = ['..............', '......ss......', '.....smmm.....', '....smmmmd....', '...smmmmmdd...', '...mmmmmmdd...', '...mmmmmddd...', '.ss.mmmddd.ss.', 'smmm.ddd..smmm', 'mmmmd...smmmmd', 'mmmmdd..mmmmmd', 'mmmmdd..mmmmdd', '.mddd...mmmddd', '..........ddd.'];
const CLUSTER = ['......1.......', '.....123......', '.....123...4..', '..7..123..456.', '.789.123..456.', '.789.123.4456.', '.789.12334556.', '.78991233455..', '.7889123.455..', '..788123345...', '..778912345...', '...78812355...', '....7812355...', '......1235....'];

const img = (key, draw) => {
  if (!cache.has(key)) { const cv = Object.assign(document.createElement('canvas'), { width: S, height: S }), g = cv.getContext('2d'); g.imageSmoothingEnabled = false; draw(g); cache.set(key, cv.toDataURL()); }
  return Object.assign(document.createElement('img'), { src: cache.get(key), className: 'pxi', alt: '', draggable: false });
};
const rows = (g, list, pal, x0, y0) => list.forEach((row, j) => [...row].forEach((ch, i) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x0 + i * 2, y0 + j * 2, 2, 2); } }));

export const biomeIcon = (k) => img(`b${k}`, (g) => {
  const b = BIOMES[k], T = groundTones(k), art = LAND[b.id], top = art ? 2 : 15;
  g.fillStyle = INK; g.fillRect(1, top, 26, S - top); g.fillRect(0, top + 1, 28, S - top - 2); // the outline
  for (let y = top + 1; y < 27; y += 2) for (let x = 2; x < 26; x += 2) { const h = hash2(x, y, k * 7 + 3) % 9; g.fillStyle = css(T[h < 1 ? 1 : h > 7 ? 3 : 2], !art && y > 22 ? 0.7 : 1); g.fillRect(x, y, 2, Math.min(2, 27 - y)); }
  if (art) return rows(g, art[1], art[0], 2, 4);
  const look = treeLook(k, 2), stand = (stage, v, x, y, tall) => { const cv = spriteCanvas(treeSprite(look, stage, v, false)), f = Math.min(1, tall / cv.height, 22 / cv.width), w = Math.round(cv.width * f), h = Math.round(cv.height * f); g.drawImage(cv, Math.round(x - w / 2), y - h, w, h); };
  if (PAIR.has(k)) stand(1, 2, 21, 22, 15);
  stand(2, 1, PAIR.has(k) ? 10 : 14, 25, 25);
});

export const mineralIcon = (k) => img(`m${k}`, (g) => {
  const id = MINERALS[k].id, [m, d, s] = BRIGHT[id] || oreColors(id), crystal = ['gems', 'mythril', 'adamantine', 'obsidian'].includes(id), three = id === 'gems' ? [m, d, s] : [m, m, d];
  const pal = crystal ? Object.fromEntries(three.flatMap((c, q) => [1.45, 1, 0.62].map((f, r) => [String([4, 1, 7][q] + r), hex(id === 'gems' ? c : q === 2 ? m : c, q === 2 && id !== 'gems' ? f * 0.75 : f)]))) : { m, d: hex(m, 0.62), s: s };
  const art = crystal ? CLUSTER : HEAP;
  g.fillStyle = INK; art.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') g.fillRect(i * 2 - 1, j * 2 - 1, 4, 4); }));
  rows(g, art, pal, 0, 0);
});
