// Pixel icons for the interface (section 22): every tool, tab and top-bar button gets an authored
// 14x14 sprite drawn from fills on a pixel grid; a dark outline is added around every shape so the
// whole set shares one stroke. Sprites are rendered once to data URLs and scaled by whole pixels.
import { SPECIES } from './data_animals.js';
import { POWER_ART } from './icons_power.js';

const C = {
  k: '#1a1430', w: '#f4f1e6', l: '#dfe8ff', g: '#5ccf4f', G: '#2e8a3a', b: '#4a8fe0', B: '#2a4fa8', D: '#18306e', c: '#9fe6ff',
  y: '#ffd25a', Y: '#d99a1e', o: '#f08a2a', r: '#e84a3a', R: '#9a2020', n: '#9a6232', N: '#5e3a1c', s: '#e2c98a', S: '#b0935a',
  e: '#a8a8b8', E: '#62627a', p: '#b878ec', P: '#6a3aa0', m: '#f2c9a0', M: '#c58a5c', h: '#4a2e1e', i: '#ff9ec8', v: '#c6f06a',
};
const N = 14;

class Pix {
  constructor() { this.a = Array.from({ length: N }, () => Array(N).fill('.')); }
  p(x, y, c) { if (x >= 0 && y >= 0 && x < N && y < N) this.a[y][x] = c; return this; }
  rect(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.p(i, j, c); return this; }
  disc(cx, cy, r, c) { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if ((i - cx) ** 2 + (j - cy) ** 2 <= r * r) this.p(i, j, c); return this; }
  rows(x, y, lines) { lines.forEach((s, j) => [...s].forEach((ch, i) => ch !== '.' && this.p(x + i, y + j, ch))); return this; }
  outline() {
    const a = this.a, o = a.map((r) => r.slice());
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (a[y][x] !== '.') continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => a[y + dy]?.[x + dx] && a[y + dy][x + dx] !== '.' && a[y + dy][x + dx] !== 'k')) o[y][x] = 'k';
    }
    this.a = o;
    return this;
  }
}
export const px = () => new Pix();

// ---- shared pieces ----
const ground = (q, top = 10) => q.rect(1, top, 12, 1, 'g').rect(1, top + 1, 12, N - top - 2, 'n');
const water = (q, deep, light, x = 1, y = 1, w = 12, h = 12) => {
  q.rect(x, y, w, h, deep);
  for (let j = y + 1; j < y + h; j += 3) for (let i = x + ((j / 3) % 2 ? 1 : 3); i < x + w - 1; i += 5) q.p(i, j, light).p(i + 1, j, light);
  return q;
};
const cloud = (q, c = 'l', shade = 'e') => q.disc(5, 5, 2.6, c).disc(8.5, 4.5, 3, c).rect(3, 5, 9, 3, c).rect(3, 7, 9, 1, shade);
const drops = (q, c) => { for (const [x, y] of [[3, 10], [6, 11], [9, 10], [4, 12], [10, 12]]) q.p(x, y, c); return q; };
const person = (q, x, y, cloth, hair = 'h', small = false) => {
  if (small) return q.rect(x, y, 2, 2, 'm').p(x, y, hair).p(x + 1, y, hair).rect(x - 1, y + 2, 4, 3, cloth).rect(x, y + 5, 1, 2, 'N').rect(x + 1, y + 5, 1, 2, 'N');
  return q.rect(x, y, 3, 3, 'm').rect(x, y, 3, 1, hair).p(x, y + 1, hair).rect(x - 1, y + 3, 5, 4, cloth).p(x - 1, y + 6, 'm').p(x + 3, y + 6, 'm').rect(x, y + 7, 1, 3, 'N').rect(x + 2, y + 7, 1, 3, 'N');
};
const island = (q, r) => { water(q, 'b', 'c'); q.disc(6.5, 6.5, r + 1, 's').disc(6.5, 6.5, r, 'g'); if (r > 2) q.disc(6.5, 6, r - 2, 'G'); return q; };

const DRAW = {
  // terrain
  raise: () => ground(px().rows(4, 1, ['..y..', '.yyy.', 'yyyyy', '.yyy.', '.yyy.', '.yyy.']), 9),
  lower: () => ground(px().rows(4, 1, ['.yyy.', '.yyy.', '.yyy.', 'yyyyy', '.yyy.', '..y..']), 9),
  flatten: () => ground(px().rect(2, 3, 10, 2, 'e').rect(6, 5, 2, 3, 'E'), 9),
  smooth: () => px().disc(4, 9, 3, 'g').disc(9, 9.5, 3, 'g').rect(1, 9, 12, 4, 'g').rect(1, 11, 12, 2, 'n'),
  deep_sea: () => water(px(), 'D', 'B'),
  sea: () => water(px(), 'B', 'b'),
  shallows: () => water(px(), 'b', 'c'),
  island_small: () => island(px(), 1.5),
  island_medium: () => island(px(), 3),
  island_large: () => island(px(), 4.6),
  mountain: () => px().rows(1, 2, ['.....ee.....', '....eell....', '...eeelle...', '..eeeeeeEe..', '.eeEeeeeEEe.', 'eeEEeeeeeEEe', 'eEEEeeeeEEEe', 'EEEEEeeEEEEE', 'gggggggggggg', 'nnnnnnnnnnnn']),
  volcano: () => px().rows(1, 1, ['....y.o.....', '...o..y.....', '....rrrr....', '...EorrrE...', '..EEEoEEEE..', '.EEEEEoEEEE.', 'EEEEEEoooEEE', 'EEEEEEEEoEEE', 'EEEEEEEEEEEE', 'NNNNNNNNNNNN', 'NNNNNNNNNNNN']),
  river: () => px().rect(1, 1, 12, 12, 'g').rows(1, 1, ['....bb......', '....bbb.....', '.....bb.....', '.....bbb....', '......bb....', '.....bbb....', '....bbb.....', '....bb......', '....bbb.....', '.....bbb....', '......bbb...', '.......bb...']),
  lake: () => px().rect(1, 1, 12, 12, 'g').disc(6.5, 6.5, 4.2, 'b').p(5, 5, 'c').p(6, 5, 'c').p(8, 8, 'c'),
  sand: () => px().disc(6.5, 11, 5.5, 's').rect(1, 11, 12, 2, 's').p(4, 8, 'S').p(8, 9, 'S').p(6, 11, 'S').p(10, 11, 'S'),
  dirt: () => px().disc(6.5, 10, 5, 'n').rect(1, 10, 12, 3, 'n').p(4, 8, 'N').p(8, 9, 'N').p(5, 11, 'N').p(10, 11, 'N').p(7, 7, 'N'),
  eraser: () => px().rows(1, 3, ['......iiiiii', '.....iiiiiii', '....iiiiiiii', '...wwiiiiiii', '..wwwwiiiii.', '.wwwwwwiii..', 'wwwwwwww....', '.wwwwww.....']),
  // nature
  plant_trees: () => px().disc(6.5, 5, 4.3, 'g').p(5, 3, 'v').p(4, 4, 'v').p(8, 6, 'G').p(7, 7, 'G').rect(6, 9, 2, 4, 'n'),
  plant_bushes: () => px().disc(4.5, 9, 3, 'g').disc(9, 9, 3, 'G').disc(6.5, 7.5, 3, 'g').rect(1, 10, 12, 3, 'G').p(5, 6, 'r').p(9, 8, 'r').p(3, 9, 'r'),
  plant_crops: () => px().rows(1, 1, ['..y...y...y.', '.yYy.yYy.yYy', '..y...y...y.', '.yYy.yYy.yYy', '..g...g...g.', '..g...g...g.', '..g...g...g.', '.gg..gg..gg.', '..g...g...g.', 'nnnnnnnnnnnn', 'NNNNNNNNNNNN']),
  plant_flowers: () => px().rows(2, 1, ['..i...y...', '.iyi.yoy..', '..i...y...', '..g...g...', '..gg.gg...', '...ggg....']).rect(1, 9, 12, 1, 'g').rect(1, 10, 12, 3, 'n').p(9, 7, 'p').p(10, 8, 'g'),
  fertilize: () => ground(px().rows(2, 1, ['....y.....', '...yyy....', '.yyyyyyy..', '...yyy....', '....y..y..', '......yyy.', '.......y..']), 10),
  corruption_seed: () => px().disc(6.5, 6, 4, 'p').rect(4, 5, 2, 2, 'k').rect(8, 5, 2, 2, 'k').rect(5, 9, 4, 1, 'P').p(5, 10, 'P').p(7, 10, 'P').rect(3, 11, 1, 2, 'P').rect(10, 11, 1, 2, 'P'),
  cloud_rain: () => drops(cloud(px()), 'b'),
  cloud_snow: () => drops(cloud(px()), 'w'),
  cloud_storm: () => cloud(px(), 'e', 'E').rows(5, 8, ['..y', '.yy', '.y.', 'yyy', '.y.', 'y..']),
  life_rain: () => drops(cloud(px()), 'g'),
  acid_rain: () => drops(cloud(px(), 'v', 'G'), 'v'),
  blood_rain: () => drops(cloud(px(), 'i', 'R'), 'r'),
  weather_clear: () => { const q = px().disc(6.5, 6.5, 3.2, 'y').p(5, 5, 'w'); for (const [x, y] of [[6, 0], [7, 0], [6, 13], [7, 13], [0, 6], [0, 7], [13, 6], [13, 7], [2, 2], [11, 2], [2, 11], [11, 11]]) q.p(x, y, 'o'); return q; },
  weather_rain: () => px().rows(1, 1, ['.....r......', '...rrrrr....', '..rrrrrrr...', '.rrrrrrrrr..', 'rwrrwrrwrrw.', '.....n......', '.....n......', '.....n......', '.....n..b...', '..n..n......', '..nnnn..b...']).p(10, 4, 'b').p(11, 7, 'b'),
  weather_storm: () => px().rows(3, 1, ['....yyy.', '...yyy..', '..yyy...', '.yyyyyy.', '....yy..', '...yy...', '..yy....', '.yy.....', '.y......']).p(10, 11, 'b').p(2, 12, 'b'),
  weather_snow: () => px().rows(1, 1, ['.....c......', '...c.c.c....', '....ccc.....', '.c...c...c..', '..c..c..c...', 'cccccwccccc.', '..c..c..c...', '.c...c...c..', '....ccc.....', '...c.c.c....', '.....c......']),
  skip_day: () => px().disc(6.5, 9, 4, 'y').rect(1, 9, 12, 4, 'o').rect(1, 11, 12, 2, 'r').p(1, 5, 'o').p(12, 5, 'o').p(6, 2, 'o').p(7, 2, 'o').p(3, 3, 'o').p(10, 3, 'o'),
  skip_night: () => { const q = px().disc(6, 6.5, 4.6, 'y'); q.disc(8.5, 5, 3.8, '.'); return q.p(11, 10, 'w').p(10, 2, 'w').p(2, 12, 'w'); },
  // info
  inspect: () => px().disc(5, 5, 3.6, 'c').p(4, 4, 'w').p(3, 5, 'w').rect(8, 8, 2, 2, 'N').rect(10, 10, 2, 2, 'N').p(12, 12, 'N'),
  // life
  spawn_person: () => person(px(), 5, 2, 'b'),
  spawn_man: () => person(px(), 5, 2, 'B').rect(5, 4, 3, 1, 'h'),
  spawn_woman: () => person(px(), 5, 2, 'r', 'Y').p(4, 3, 'Y').p(8, 3, 'Y').p(4, 4, 'Y').p(8, 4, 'Y'),
  spawn_couple: () => person(person(px(), 2, 2, 'B'), 8, 2, 'r', 'Y').p(6, 3, 'i').p(7, 3, 'i').p(6, 4, 'i'),
  spawn_family: () => person(person(person(px(), 1, 1, 'B'), 9, 1, 'r', 'Y'), 5, 6, 'g', 'h', true),
  spawn_tribe: () => px().rows(1, 1, ['.....oo.....', '....oyyo....', '.....rr.....', '....nNNn....', '...nnNNnn...', '..nnnNNnnn..', '.nnnnkknnnn.', 'nnnnnkknnnnn', 'nnnnnkknnnnn', 'gggggggggggg']).p(2, 11, 'g').p(11, 12, 'g'),
  // interface
  save: () => px().rect(1, 1, 12, 12, 'B').rect(3, 1, 8, 4, 'e').rect(8, 2, 2, 2, 'B').rect(3, 7, 8, 5, 'w').rect(4, 9, 6, 1, 'e'),
  menu: () => px().rect(2, 3, 10, 2, 'w').rect(2, 6, 10, 2, 'w').rect(2, 9, 10, 2, 'w'),
  round: () => px().disc(6.5, 6.5, 4.5, 'w'),
  square: () => px().rect(2, 2, 10, 10, 'w'),
  undo: () => px().rows(1, 2, ['...y........', '..yy........', '.yyyyyyyy...', 'yyyyyyyyyy..', '.yy......yy.', '..y.......y.', '..........y.', '.........yy.', '......yyyy..']),
  // the pointing hand of the RPG menu cursor (signature move)
  hand: () => px().rows(0, 3, ['.wwwwwwww...', 'wwwwwwwwww..', '.....wwwwww.', '....wwwwwww.', '.....wwwwww.', '....wwwwww..', '.....wwww...']).p(0, 4, 'w'),
  chev: () => px().rows(3, 5, ['wwwwwwww', '.wwwwww.', '..wwww..', '...ww...']),
  check: () => px().rows(1, 2, ['.........yy', '........yyy', '.......yyy.', 'yy....yyy..', 'yyy..yyy...', '.yyyyyy....', '..yyyy.....', '...yy......']),
  tab_terrain: () => DRAW.mountain(),
  tab_nature: () => DRAW.plant_trees(),
  tab_life: () => DRAW.spawn_person(),
  // animals (phase 3): a deer, a herd of three, the tree of life
  spawn_animal: () => px().rows(1, 2, ['.........s.s', '.........ss.', '........nnn.', '.........nnk', '.nnnnnnnnn..', 'snnnnnnnnn..', '.nnnnnnnnn..', '.N..N...N.N.', '.N..N...N.N.', '.N..N...N.N.']).rect(1, 12, 12, 1, 'g'),
  spawn_group: () => px().rows(0, 3, ['...........ss.', '..........nnn.', '.nnnnnnn...nk.', 'nnnnnnnnnnnn..', '.nnnnnnnnnnn..', '.N.N..N.N.N...']).rows(0, 9, ['....ee....ee..', '...eeee..eeee.', '..eeeeekeeeeek', '...E.E...E.E..']).rect(0, 13, 14, 1, 'g'),
  phylogeny: () => px().rect(6, 6, 2, 7, 'N').rect(2, 6, 10, 1, 'N').rect(2, 3, 1, 3, 'N').rect(11, 3, 1, 3, 'N').rect(6, 3, 2, 3, 'N')
    .disc(2.5, 2.5, 1.6, 'g').disc(11.5, 2.5, 1.6, 'G').disc(7, 2, 1.6, 'v').rect(4, 12, 6, 1, 'n'),
  tab_info: () => DRAW.inspect(),
};

// moon phases 0-7 (new, waxing crescent ... waning crescent)
for (let k = 0; k < 8; k++) {
  DRAW[`moon${k}`] = () => {
    const q = px().disc(6.5, 6.5, 5, k === 0 ? 'E' : 'y');
    if (k === 4 || k === 0) return k === 0 ? q.disc(6.5, 6.5, 4, 'D') : q.p(5, 5, 'w');
    const off = k < 4 ? -(4 - k) * 2.6 : (k - 4) * 2.6; // shadow slides across
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if ((i - 6.5) ** 2 + (j - 6.5) ** 2 <= 25 && (i - 6.5 - off) ** 2 + (j - 6.5) ** 2 <= 25) q.p(i, j, 'D');
    return q;
  };
}

// Power tabs (WorldBox layout) and one icon per race and wild species. Species icons are drawn from
// a body-shape template in the species' own colours (1 coat, 2 dark, 3 light).
// Tab icons: white silhouettes drawn for the tab bar (WorldBox style), with gaps that keep the
// shapes readable: two mountains, a walking person, a sheep, a cloud with lightning, a lit bomb,
// three dots. The outline pass adds the dark edge.
const W = (rows, y = 1) => px().rows(0, y, rows);
DRAW.tab_drawing = () => W(['..............', '....w.........', '...www........', '..wwwww...w...', '..ww.www.www..', '.ww...wwwwwww.', '.w...wwwwwwwww', 'wwwwwwwwwwwwww'], 3);
DRAW.tab_civ = () => W(['......ww......', '.....wwww.....', '......ww......', '....wwwwww....', '...w.wwww.w...', '..w..wwww..w..', '.....wwww.....', '.....w..w.....', '....w....w....', '...w......w...', '..ww......ww..'], 1);
DRAW.tab_creatures = () => W(['...ww.ww......', '..wwwwwwwww...', '.wwwwwwwwwww..', '.wwwwwwwwwww.w', '.wwwwwwwwwwwww', '..wwwwwwwww.w.', '...w.w..w.w...', '...w.w..w.w...', '..ww.w.ww.w...'], 2);
DRAW.tab_nature = () => W(['....wwww......', '..wwwwwwww....', '.wwwwwwwwwwww.', 'wwwwwwwwwwwwww', '.wwwwwwwwwwww.', '......ww......', '.....ww.......', '....wwwww.....', '.......ww.....', '......ww......', '.....w........'], 1);
DRAW.tab_destruction = () => W(['.........w.w..', '..........w...', '........ww.w..', '.......w......', '.....wwww.....', '...wwwwwwww...', '..wwwwwwwwww..', '..ww..wwwwww..', '..w..wwwwwww..', '..wwwwwwwwww..', '...wwwwwwww...', '.....wwww.....'], 1);
DRAW.tab_other = () => W(['ww...ww...ww..', 'ww...ww...ww..'].map((r) => `.${r.slice(0, 13)}`), 6);
DRAW.spawn_human = () => DRAW.spawn_person();
const SHAPES = {
  small: ['......2.2...', '......1.1...', '.....1111...', '..1111112...', '.311111111..', '.11111111...', '..2....2....'],
  deer: ['.......2.2..', '.......121..', '........11..', '........111.', '.111111111..', '1111111111..', '.11111111...', '.1.1...1.1..', '.2.2...2.2..'],
  sheep: ['............', '..33333333..', '.3333333332.', '.333333333222', '.33333333..2.', '..2.2..2.2..', '..2.2..2.2..'],
  big: ['.........11.', '........1112', '.11111111111', '111111111...', '111111111...', '.1111111....', '.1.1..1.1...', '.2.2..2.2...'],
  boar: ['..........2.', '.22222222111', '2111111111131', '111111111111', '.1111111111.', '.2.2...2.2..'],
  dog: ['.........2.2', '.........111', '2.......1113', '.2111111111.', '.1111111....', '.1111111....', '.1.1...1.1..', '.2.2...2.2..'],
  bear: ['.......2..2.', '...111111111', '.11111111113', '111111111111', '111111111111', '.1111111111.', '.22.22.22.22'],
  cat: ['........222.', '.......22122', '........2213', '.111111112..', '1111111111..', '.11111111...', '.1.1...1.1..', '.2.2...2.2..'],
};
for (const sp of SPECIES) {
  DRAW[`spawn_${sp.id}`] = () => {
    const rows = SHAPES[sp.shape] || SHAPES.small, q = px().rows(1, 13 - rows.length, rows);
    if (sp.antlers) q.p(7, 2, '2').p(9, 2, '2').p(6, 1, '2').p(10, 1, '2');
    if (sp.horns) q.p(9, 13 - rows.length - 1, 's').p(11, 13 - rows.length - 1, 's');
    q.pal = { 1: sp.look[0], 2: sp.look[1], 3: sp.look[2] };
    return q;
  };
}


// WorldBox-style bar buttons: back arrow, pause, play, hourglass, world log, cancel cross
// countries (the Civilizations tab): two flags and what happens between them
const pennant = (q, x, y, c, C2) => q.rect(x, y, 1, 11, 'N').rect(x + 1, y, 4, 4, c).rect(x + 1, y + 3, 4, 1, C2);
DRAW.dip_war = () => W(['l...........l.', 'ee.........ee.', '.ee.......ee..', '..ee.....ee...', '...ee...ee....', '....ee.ee.....', '.....eee......', '....ee.ee.....', '.y.ee...ee.y..', '..ye.....ey...', '..ny.....yn...', '.n.........n..'], 1);
DRAW.dip_peace = () => px().rows(0, 2, ['.......ww.....', '......www.....', '.....wwww..ww.', '....wwww..www.', '.wwwwwwwwwwwo.', '..wwwwwwwwww..', '...llwwwwww...', '.....lllw.....', '......l.......']).rows(8, 10, ['.gG', 'gG.', 'G..']);
DRAW.dip_ally = () => px().rows(0, 4, ['bbb........rrr', 'bbbmm....mmrrr', 'bbbmmmm.mmmrrr', '...mmmmmmmm...', '...mMmmmmMm...', '....mMmmMm....', '.....mMMm.....']).rows(5, 0, ['.y.y', 'yyyy', '.yy.']);
DRAW.dip_break = () => px().rows(0, 4, ['bbb........rrr', 'bbbmm....mmrrr', 'bbbmmm..mmmrrr', '...mm....mm...', '...m......m...']).rows(5, 0, ['..y', '.yy', 'yy.', '.yy', '.y.', '.y.']).rows(4, 9, ['r....r', '.r..r.', 'r....r']);
DRAW.dip_trade = () => px().rows(0, 0, ['.....n........', '.....nwww.....', '..wwwnwwww....', '..wwwnggww....', '..wggnggww....', '..wwwnwwww....', '.....n........', 'nn...n....nn..', '.nnnnnnnnnn...', '..NNNNNNNN....']).rows(8, 7, ['.yyyy.', 'yYyyYy', 'yyYYyy', 'yyYYyy', 'yYyyYy', '.yyyy.']).rect(0, 11, 7, 1, 'c').rect(1, 13, 7, 1, 'b');
DRAW.trade_routes = () => px().rect(0, 0, 14, 14, 'b').rows(0, 0, ['ggg...........', 'gggg..........', 'gGg...........', '..............', '..............', '..............', '..............', '..............', '..............', '.........ggg..', '........ggggg.', '........gGggg.', '.........gGg..']).rows(2, 2, ['yy........', '..y.......', '...y......', '...y......', '....yy....', '......y...', '.......y..', '.......y..']).rows(6, 2, ['..w...', '.www..', 'wwww..', '..n...', 'nnnnn.', '.nnn..']);
DRAW.dip_embargo = () => px().rows(1, 2, ['....n........', '....nwww.....', '.wwwnwwww....', '.wwwnwwww....', '.wwwnwwww....', '....n........', 'n...n....nn..', '.nnnnnnnnn...', '..NNNNNNN....']).rows(0, 0, ['..........rrr.', '.........rrr..', '........rrr...', '.......rrr....', '......rrr.....', '.....rrr......', '....rrr.......', '...rrr........', '..rrr.........', '.rrr..........', 'rrr...........']).rect(1, 12, 12, 1, 'c');
DRAW.dip_unite = () => { const q = px().rows(2, 0, ['y...y...y', 'yy.yyy.yy', 'yyyyyyyyy', 'yryyryyry', 'YYYYYYYYY']); return q.rows(0, 7, ['bbb........rrr', 'bbbb......rrrr', '..bbbw..wrrr..', '....ww..ww....', '..bbbw..wrrr..', 'bbbb......rrrr']); };
DRAW.dip_rebel = () => px().rows(1, 0, ['....r.......', '...ror......', '...oyo......', '..royor.....', '...yyo......', '....n...mmm.', '....n..mmmmm', '....n..mMmMm', '....n..mmmmm', '........mmmm', '........ppp.', '........ppp.', '........PPP.']);
DRAW.land_expand = () => { const q = px().rect(4, 4, 6, 6, 'g').rect(4, 8, 6, 2, 'G').rect(6, 5, 1, 4, 'N').rect(7, 5, 2, 2, 'r'); return q.rows(5, 0, ['.yy.', 'yyyy']).rows(5, 12, ['yyyy', '.yy.']).rows(0, 5, ['.y', 'yy', 'yy', '.y']).rows(12, 5, ['y.', 'yy', 'yy', 'y.']); };
DRAW.land_give = () => pennant(px().rect(0, 11, 14, 3, 'g').rect(0, 13, 14, 1, 'G'), 3, 1, 'r', 'R').rows(7, 6, ['yyyy..', '..yyy.', 'yyyyyy', '..yyy.', 'yyyy..']);
DRAW.land_cut = () => px().rect(0, 9, 14, 5, 'g').rect(0, 13, 14, 1, 'G').rect(6, 9, 2, 5, 'n').rows(2, 0, ['l.......l', 'el.....le', '.el...le.', '..el.le..', '...eee...', '..r.e.r..', '.r.r.r.r.', '..r...r..']);
DRAW.land_settlers = () => px().rows(0, 2, ['..wwwwwww.....', '.wwwwwwwww....', '.wllwllwlw....', '.wwwwwwwww.nn.', '.nnnnnnnnnnnnn', '.NNNNNNNN.nnn.', '..n....n..n.n.', '.nyn..nyn.n.n.', '..n....n......']).rect(0, 12, 14, 1, 'g');
DRAW.countries = () => { const q = px().rect(0, 11, 14, 2, 'g'); pennant(q, 1, 1, 'b', 'B'); pennant(q, 8, 3, 'r', 'R').rect(8, 3, 1, 9, 'N'); return q; };
DRAW.wb_back = () => px().rows(1, 2, ['....ww......', '...www......', '..wwwwwwww..', '.wwwwwwwwww.', '..wwwwwwwwww', '...www....ww', '....ww....ww', '..........ww', '.........www', '...wwwwwwww.', '...wwwwwww..']);
DRAW.wb_left = () => W(['.......ww.....', '......www.....', '.....www......', '....www.......', '...www........', '...www........', '....www.......', '.....www......', '......www.....', '.......ww.....'], 2);
DRAW.wb_right = () => W(['.....ww.......', '.....www......', '......www.....', '.......www....', '........www...', '........www...', '.......www....', '......www.....', '.....www......', '.....ww.......'], 2);
DRAW.wb_pause = () => px().rect(3, 2, 3, 10, 'b').rect(8, 2, 3, 10, 'b').rect(3, 2, 1, 10, 'c').rect(8, 2, 1, 10, 'c');
DRAW.wb_play = () => px().rows(4, 2, ['b.....', 'bb....', 'bbb...', 'bbbb..', 'bbbbb.', 'bbbbbb', 'bbbbb.', 'bbbb..', 'bbb...', 'bb....']).p(4, 3, 'c').p(4, 4, 'c');
DRAW.wb_speed = () => px().rect(2, 1, 10, 1, 'n').rect(2, 12, 10, 1, 'n').rows(3, 2, ['llllllll', '.yyyyyy.', '..yyyy..', '...yy...', '...ll...', '..l..l..', '.l.yy.l.', 'lyyyyyyl', 'yyyyyyyy']).rect(2, 2, 1, 10, 'N').rect(11, 2, 1, 10, 'N');
DRAW.wb_log = () => px().rect(1, 2, 12, 10, 'R').rect(2, 3, 4, 8, 's').rect(8, 3, 4, 8, 's').rect(6, 2, 2, 10, 'N').rect(3, 5, 2, 1, 'S').rect(3, 7, 2, 1, 'S').rect(9, 5, 2, 1, 'S').rect(9, 7, 2, 1, 'S');
DRAW.wb_x = () => px().rows(2, 2, ['rr......rr', 'rrr....rrr', '.rrr..rrr.', '..rrrrrr..', '...rrrr...', '...rrrr...', '..rrrrrr..', '.rrr..rrr.', 'rrr....rrr', 'rr......rr']);

for (const [id, [y, rows]] of Object.entries(POWER_ART)) DRAW[id] = () => W(rows, y);

const cache = new Map();
// Data URL of an icon at an integer scale (2 = 28 px).
export function iconURL(id, scale = 2) {
  const key = `${id}@${scale}`;
  if (cache.has(key)) return cache.get(key);
  const make = DRAW[id];
  if (!make) return null;
  const q = make(), url = pixURL(q, scale, q.pal);
  cache.set(key, url);
  return url;
}
export function pixURL(q, scale, pal = {}) {
  const grid = q.outline().a, cv = document.createElement('canvas');
  cv.width = cv.height = N * scale;
  const g = cv.getContext('2d');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const ch = grid[y][x]; if (ch !== '.') { g.fillStyle = pal[ch] || C[ch]; g.fillRect(x * scale, y * scale, scale, scale); } }
  return cv.toDataURL();
}
export function iconImg(id, scale = 2, className = 'pxi') {
  const url = iconURL(id, scale);
  if (!url) return null;
  const im = document.createElement('img');
  im.src = url; im.alt = ''; im.className = className; im.width = im.height = N * scale; im.draggable = false;
  return im;
}
export const ICON_IDS = Object.keys(DRAW);

// The window frame as a 12x12 nine-slice sprite: dark edge, light frame, blue inner rule, stepped
// corners; the centre is left clear so the window gradient shows through.
export function frameURL(scale = 2) {
  const F = ['..kkkkkkkk..', '.kwwwwwwwwk.', 'kwwbbbbbbwwk', 'kwb......bwk', 'kwb......bwk', 'kwb......bwk', 'kwb......bwk', 'kwb......bwk', 'kwb......bwk', 'kwwbbbbbbwwk', '.kwwwwwwwwk.', '..kkkkkkkk..'];
  const col = { k: '#0b0f3a', w: '#eef0ff', b: '#6573d4' };
  const cv = document.createElement('canvas');
  cv.width = cv.height = 12 * scale;
  const g = cv.getContext('2d');
  F.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { g.fillStyle = col[ch]; g.fillRect(x * scale, y * scale, scale, scale); } }));
  return cv.toDataURL();
}
