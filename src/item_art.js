// Pictures of items for the inventory window (section 22), original pixel art, 14x14 like the other icons.
// One drawing per type; the letters m, d and l take the colours of the material, so a bronze sword and a
// steel one share the drawing. A dark outline is added around the shape (icons.js).
import { MATERIALS } from './data.js';
import { px, pixURL } from './icons.js';

const PAL = {
  k: '#1a1410', w: '#8a5a30', v: '#5a381c', W: '#bd8a54', t: '#6f4526', T: '#a8764a', g: '#f2c230', G: '#a87a18', y: '#fff2a8', s: '#efe6d0', S: '#b8ab8c', c: '#c8403a', C: '#e86a5c', x: '#8a2620',
  n: '#3c424c', N: '#22252b', e: '#828c98', p: '#f6f3ea', b: '#4a9ae8', B: '#2a5ab0', o: '#6c7c4a', O: '#93a66a', q: '#48552e', r: '#d8443a', f: '#ff8a2a', F: '#ffe07a', j: '#3fd0c9', J: '#c8fff8',
};
const DRAW = {
  club: ['........ddd.', '.......dmlmd', '......dmlmmd', '.....dmlmmd.', '.....dmmmd..', '....dmmdd...', '....dmd.....', '...dmd......', '..dmd.......', '.dmd........', 'dmd.........', '.d..........'],
  battle_axe: ['....ll......', '...lmmm...w.', '..lmmmmm.wW.', '.lmmmmmmwW..', '.mmmmmmwWl..', '..mmmmwWmmm.', '...mmwWmmmmd', '....wW.mmmmd', '...wW..dmmd.', '..wW....dd..', '.wW.........', 'wW..........'],
  spear: ['.........lmm', '........lmmm', '.......lmmmd', '.......mmmd.', '......cwmd..', '.....wWcc...', '....wW......', '...wW.......', '..wW........', '.wW.........', 'wW..........', 'W...........'],
  bow: ['...lmm......', '...S.dmm....', '...S...dm...', '...S....lm..', '...S.....m..', 'c..S.....m..', 'WWWWWWWWWWee', 'c..S.....m..', '...S....dm..', '...S...dm...', '...S.ddm....', '...ddd......'],
  crossbow: ['....lmmmm...', '...m....mwW.', '...S....wWwm', '....S..wWw.m', '.....SwWw..m', '.....wWwS..m', '....wWw..S.m', '...wWw....Sd', '..wWwee...d.', '.wWw..e.....', 'wWw.........', 'ww..........'],
  sword: ['..........ll', '.........lml', '........lmm.', '.......lmd..', '......lmd...', '.....lmd....', '.g..lmd.....', '.Gglmd......', '..Ggd.......', '..wGg.......', '.wW.Gg......', 'yW..........'],
  mace: ['.......l.l..', '......lmmmd.', '.....lllmmmd', '......lmmmd.', '.....lmmmmmd', '......mmmdd.', '.....wWd.d..', '....wW......', '...wW.......', '..wW........', '.wW.........', 'wW..........'],
  halberd: ['.........lm.', '........lmm.', '..lm...lmd..', '.lmmm.lmW...', '.mmmmmmwWm..', '..mmmmwWmmd.', '...mmwW.dmd.', '....wW...d..', '...wW.......', '..wW........', '.wW.........', 'wW..........'],
  musket: ['..........nn', '.........ne.', '........ne..', '.......ne...', '......neW...', '.....neWw...', '....neWw....', '...gnWw.....', '..wWgwg.....', '.wWWw.......', 'wWWw........', '.ww.........'],
  pistol: ['............', '............', '.nnnnnnnnnn.', 'nneeeeeeeeen', 'nnnnnnnnnnn.', '.wWnnng.....', '.wWwn.g.....', '.wWw.gg.....', '.wWw........', 'wWWw........', 'www.........', '............'],
  rifle: ['..........nn', '.........ne.', '......nnne..', '.....neen...', '.....nneWw..', '....nneWw...', '...nnnWw....', '..WWnwwn....', '.WWWwt.n....', 'WWWw........', '.Ww.........', '............'],
  assault_rifle: ['............', '.........ne.', '..n.....ne..', '..nn...ne...', '...nnnne....', '..nnennn....', '.nnnnnn.....', '.nnn.nn.....', 'nnn..een....', 'nn....ee....', 'n......e....', '............'],
  machine_gun: ['............', '..nnnnn.....', '.nn...nn....', 'nneeennnnnnn', 'nnnnnnneeeen', 'wWnnnnnnnnn.', 'wW.nn.gy..n.', 'w..nn.gy.n.n', '...nn.gy....', '......gy....', '............', '............'],
  shield: ['..mmmmmmmm..', '.mllllllmmd.', '.mlccggccmd.', '.mlCcggccmd.', '.mlggggggmd.', '.mlccggccmd.', '.mmccggccmd.', '.mmccggcxmd.', '..mmcggxmd..', '...mmggmd...', '....mmmd....', '.....dd.....'],
  cap: ['............', '............', '....mmmm....', '...mllmmm...', '..mllmmmmd..', '..mlmmmmmd..', '..mmmmmmdd..', '.sSsSsSsSsS.', '.SsSsSsSsSs.', '............', '............', '............'],
  helmet: ['.....ll.....', '....lmmd....', '...lmmmmd...', '..lmmmmmmd..', '..lmmmmmmd..', '..mmmmmmmd..', '.gggggggggG.', '..m..mm..d..', '..mm.mm.dd..', '..mm.mm.dd..', '...m....d...', '............'],
  great_helm: ['.....cc.....', '....cCcc....', '...lmmmmd...', '..lmmmmmmd..', '..lmmggmmd..', '..mggggggG..', '..mNNggNNd..', '..mmmggmmd..', '..lmNggNmd..', '..lmmggmmd..', '..mmNggNmd..', '...mmggmd...'],
  shako: ['......cc....', '......Cc....', '...nnnnnnn..', '...nneynnn..', '...nyggynn..', '...nnggnnn..', '...nnnnnnn..', '..gggggggg..', '.NNNNNNNNN..', 'NNNNNNN.....', '............', '............'],
  steel_helmet: ['............', '............', '....oooo....', '...oOOooo...', '..oOOooooo..', '..oOoooooq..', '.ooooooooqq.', 'oooooooooqqq', '.tt......tt.', '..t......t..', '...tttttt...', '............'],
  leather_armor: ['............', '.mm......mm.', 'mlmm.ss.mmmd', 'mlmmmssmmmmd', '.mmlmmmmmmd.', '..mlmtmmmd..', '..mlmtmmmd..', '..mlmtmmmd..', '..mmmtmmmd..', '..ttttGttt..', '..mmmdmmmd..', '..md..md....'],
  cuirass: ['............', '.mm......mm.', 'mlmmm..mmmmd', 'mllmmmmmmmmd', '.mllmmdmmmd.', '..llmmdmmd..', '..lmmmdmmd..', '..lmmmdmmd..', '..mmmmdmmd..', '..gggggggg..', '..mdmdmdmd..', '..m.m.m.m...'],
  mail: ['............', '.ml......lm.', 'mdmd.mm.dmdm', 'dmlmdmlmdmld', '.dmdmdmdmdm.', '..lmdmlmdm..', '..dmdmdmdm..', '..lmdmlmdm..', '..dmdmdmdm..', '..lmdmlmdm..', '..dmdmdmdm..', '..m.m..m.m..'],
  plate: ['............', '.lmm....mmm.', 'lllmmggmmmmd', 'lmmmmggmmmdd', '.mmllmmmmmd.', '...llmmmmd..', '..mllmmmmd..', '..mlmmmmmd..', '...mmmmmd...', '..gggggggG..', '..lmd..lmd..', '..lmd..lmd..'],
  uniform: ['............', '.cc.gppg.cc.', 'cCcccppccccx', 'cCcccgcccccx', '.cccccccccx.', '..Cccgcccx..', '..Cccccccx..', '..Cccgcccx..', '..NNNgGNNN..', '..Ccccccx...', '..Ccc.ccx...', '............'],
  vest: ['............', '..nn....nn..', '..nnn..nnn..', '..nennnnnn..', '..nepppnnn..', '..nennnnnn..', '.nnnnnnnnnn.', '.neenneennn.', '.nnnnnnnnnn.', '.neenneennn.', '.nnnnnnnnnn.', '............'],
  boots: ['............', '..mmm..mmm..', '..mlm..mlm..', '..mlm..mlm..', '..mlm..mlm..', '..mlm..mlm..', '..mlmd.mlmd.', '..mllmdmllmd', '..mmmmdmmmmd', '..NNNNNNNNNN', '............', '............'],
  ring: ['............', '.....jj.....', '....jJjj....', '....jjjj....', '.....jj.....', '...llmmmm...', '..lmm..mmd..', '..lm....md..', '..mm....md..', '..mmd..mdd..', '...mmmmdd...', '............'],
  amulet: ['.S........S.', '.S........S.', '..S......S..', '..S......S..', '...S....S...', '...S....S...', '....SmmS....', '....mjjm....', '...ljJjjm...', '...mjjjjd...', '....mjjd....', '.....md.....'],
  watch: ['.....SS.....', '....S..S....', '.....mm.....', '....lmmm....', '...lppppm...', '..lpppNppm..', '..lpppNppm..', '..mpppNNpd..', '..mppppppd..', '...mppppd...', '....mmdd....', '............'],
  phone: ['...nnnnnn...', '...nBBBBn...', '...nbbbbn...', '...nbFfbn...', '...nbbbbn...', '...nbJjbn...', '...nbbbbn...', '...nbCcbn...', '...nbbbbn...', '...nnnnnn...', '...nneenn...', '...nnnnnn...'],
  knife: ['.........ll.', '........lmm.', '.......lmm..', '......lmm...', '.....lmmd...', '....lmmd....', '....mmd.....', '...wGg......', '..wW........', '.wW.........', 'wW..........', 'W...........'],
  sickle: ['...llmmm....', '..lm..mmm...', '.lm.....mm..', '.........mm.', '.........mm.', '........mmd.', '.......mmd..', '.....mmmd...', '....wWd.....', '...wW.......', '..wW........', '.wW.........'],
  axe: ['....ll......', '...lmmm..wW.', '..lmmmmmwW..', '.lmmmmmwWm..', '.mmmmmwWmm..', '..mmmwWmd...', '....wW......', '...wW.......', '..wW........', '.wW.........', 'wW..........', 'W...........'],
  pick: ['...llmmmm...', '..lm..mmmWw.', '.......wWmm.', '......wW.mm.', '.....wW...mm', '....wW....mm', '...wW......m', '..wW.......d', '.wW.........', 'wW..........', 'W...........', '............'],
  hoe: ['.......llm..', '.....lmmmwW.', '....mmm.wW..', '....md.wW...', '......wW....', '.....wW.....', '....wW......', '...wW.......', '..wW........', '.wW.........', 'wW..........', 'W...........'],
  hammer: ['.....ll.....', '....lmmm....', '...lmmmmmd..', '...mmmmmmmd.', '....mmmwWmd.', '.....mwWdd..', '.....wW.....', '....wW......', '...wW.......', '..wW........', '.wW.........', 'wW..........'],
  rod: ['.........mS.', '........m.S.', '.......m..S.', '......m...S.', '.....m....S.', '....m.....S.', '...m......r.', '..mt.....p..', '.tT.....e.e.', 'tT.......ee.', 'T...........', '............'],
  satchel: ['....tttt....', '...t....t...', '..t......t..', '..mmmmmmmm..', '.mllllmmmmd.', '.mlmmmmmmmd.', '.dmmmmmmmdd.', '.mdddggdddm.', '.mmmmggmmmd.', '.mmmmmmmmmd.', '..dddddddd..', '............'],
  skull: ['............', '...pppppp...', '..pppppppS..', '..pppppppS..', '..pNNppNNS..', '..pNNppNNS..', '..pppNNppS..', '...pppppS...', '...pNpNpS...', '...ppppSS...', '............', '............'], // the count of kills
  // what is in the bag
  bread: ['............', '............', '....WWWW....', '..WWwwwwWW..', '.WwwWwwWwww.', '.wwWwwWwwwv.', 'wwwwwwwwwwwv', 'wwwwwwwwwwvv', '.vwwwwwwvvv.', '..vvvvvvvv..', '............', '............'],
  meat: ['............', '......xccx..', '....xccccccx', '...xccCCcccx', '..xccCCccccx', '..xcccccccx.', '..xccccccx..', '...xccccx...', '..ssxxxx....', '.sps........', 'pss.........', '.p..........'],
  fish: ['............', '............', '.......eee..', '.e...eeeeee.', '.ee.eeppeeNe', '..eeeppppeee', '..eeeppppeee', '.ee.eeppeee.', '.e...eeeeee.', '.......nn...', '............', '............'],
  berries: ['.....o......', '...oOo.o....', '....ooOoo...', '..rr.oo.rr..', '.rCCrrrrCCr.', '.rCrrrCrCrr.', '..rrrCCrrr..', '...rrCrrr...', '....rrrrr...', '.....rr.....', '............', '............'],
  log: ['............', '............', '............', '.vvvvvvvvv..', 'vwwwwwwwwWWv', 'vwWWwwwwWyyW', 'vwwwwWWwWyWW', 'vwwwwwwwWyyW', '.vvvvvvvvWWv', '............', '............', '............'],
  plank: ['............', '............', '..WWWWWWWWWW', '.wwwwwwwwwwv', 'vvvvvvvvvvv.', '..WWWWWWWWWW', '.wwwwwwwwwwv', 'vvvvvvvvvvv.', '............', '............', '............', '............'],
  toy: ['............', '..ll........', '.lNmm.......', '.mmmmm......', '...mmm...m..', '...mmmmmmm..', '...lcccmmm..', '...mmmmmmm..', '...m.m.m.m..', '..dddddddddd', '...xx....xx.', '...xx....xx.'],
};

const urls = new Map();
// Data URL of an item's picture; it needs only the type and the material. color: the owner's kingdom, on
// shields, crests and uniforms.
export function itemURL(type, mat, color = null, scale = 3) {
  const key = `${type}|${mat}|${color}|${scale}`;
  if (urls.has(key)) return urls.get(key);
  const gem = mat === 'gems', [m, d, l] = MATERIALS[gem ? 'gold' : mat].c, pal = { ...PAL, m, d, l };
  if (type === 'ring' || type === 'amulet') { pal.j = gem ? '#e04a6a' : l; pal.J = gem ? '#ffd0dc' : '#ffffff'; }
  if (color) { pal.c = color; pal.C = color; pal.x = color; }
  const url = pixURL(px().rows(1, 1, DRAW[type]), scale, pal);
  urls.set(key, url);
  return url;
}
