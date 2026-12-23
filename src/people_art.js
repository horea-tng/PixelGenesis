// Pixel art for people (section 21), original, in the same pixel size as the houses: a grown-up is five
// pixels wide and nine tall. Each look (sex, age, skin, hair, clothes, hat) is baked once into a sheet
// with every pose seen from the side, the front and the back, plain and mirrored; tools, loads,
// weapons and speech bubbles are small sprites of their own, laid over the body.
import { MATERIALS } from './data.js';
import { oreColors } from './ore_art.js';

const hex = (c) => (c.startsWith('#') ? [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)] : c.match(/\d+/g).slice(0, 3).map(Number));
const times = (c, f) => c.map((v) => Math.max(0, Math.min(255, Math.round(v * f + (f > 1 ? 10 : 0)))));

// H hair, h hair in shade, S skin, s skin in shade, E eye, C clothes, c clothes in shade, l clothes in
// light, B belt or trim, L legs, F feet, T hat, t hat in shade, U hat trim, A apron or cloak
const M = { // grown-ups
  side: { head: ['.HHH.', '.HHSS', '.HSES'], body: ['.lCC.', '.CCc.', '.BBB.'], arms: [[1, 4], [3, 4]] },
  front: { head: ['.HHH.', 'HSSSH', 'SESES'], body: ['.lCC.', '.CCc.', '.BBB.'], arms: [[0, 4], [4, 4]] },
  back: { head: ['.HHH.', 'HHHHH', 'hHHHh'], body: ['.lCC.', '.CCc.', '.BBB.'], arms: [[0, 4], [4, 4]] },
};
const LEGS = {
  side: { stand: ['.LL..', '.LL..', '.FF..'], w0: ['.LLL.', 'L...L', 'F...F'], w1: ['.LL..', '.LLL.', '.F.F.'], w2: ['.LLL.', '.L.L.', 'F..F.'], w3: ['..LL.', '.LL..', '.FF..'] },
  front: { stand: ['.LLL.', '.L.L.', '.F.F.'], w0: ['.LLL.', '.L.L.', '.F...'], w1: ['.LLL.', '.L.L.', '...F.'] },
};
const SKIRT = { side: { stand: ['.CCc.', '.CCc.', '.SS..'], w0: ['.CCc.', 'CCCcc', 'S...S'], w1: ['.CCc.', '.CCcc', '.S.S.'], w2: ['.CCc.', 'CCCc.', 'S..S.'], w3: ['.CCc.', '.CCc.', '.SS..'] }, front: { stand: ['.CCc.', 'CCCcc', '.S.S.'], w0: ['.CCc.', 'CCCcc', '.S...'], w1: ['.CCc.', 'CCCcc', '...S.'] } };
// the head of each hair style, by view
const HAIR = {
  short: {},
  long: { side: ['.HHH.', 'HHHSS', 'HhSES'], front: ['.HHH.', 'HSSSH', 'HESEH'], back: ['.HHH.', 'HHHHH', 'HHHHh'], tail: true },
  bun: { side: ['HHHH.', 'HHHSS', '.hSES'], front: ['.HHH.', 'HHSHH', 'SESES'], back: ['.HHH.', 'HHhHH', 'sHHHs'] },
  curly: { side: ['HHHH.', 'HHHSS', 'HHSES'], front: ['HHHHH', 'HHSHH', 'SESES'], back: ['HHHHH', 'HHHHH', 'hHHHh'] },
  bald: { side: ['.SSS.', '.SSSS', '.hSES'], front: ['.SSS.', 'SSSSS', 'SESES'], back: ['.SSS.', 'SSSSS', 'hHHHh'] },
};
// Hats sit on the head: rows from one above the hair down.
export const HATS = {
  straw: ['..T..', '.TTT.', 'TTTTT'], hood: ['.TTT.', 'TTTt.', 'Tt...'], cap: ['.....', '.TTT.', '.TTTT'], tophat: ['.TTT.', '.TTt.', 'TTTTT'], crown: ['U.U.U', '.UUU.', '.....'], band: ['.....', '.....', '.UUU.'],
  helmet: ['..T..', '.TTT.', '.TTTT'], plumed: ['.UUU.', '.TTT.', '.TTTT'], fullhelm: ['..U..', '.TTT.', '.TTt.'], shako: ['.TTT.', '.TUT.', '.TTTT'], steel: ['.....', '.TTT.', 'TTTTT'], hard: ['.....', '.TTT.', '.TTTT'], miner: ['.....', '.TTU.', '.TTTT'], beret: ['.....', 'TTTT.', '.....'], furcap: ['.TTT.', 'TTTTT', 'UUUUU'],
};
const CHILD = { side: ['.HH.', 'HHSS', '.SES', '.CC.', '.Cc.'], front: ['.HH.', 'HSSH', 'ESSE', '.CC.', '.Cc.'], back: ['.HH.', 'HHHH', 'hHHh', '.CC.', '.Cc.'], legs: { stand: ['.LL.'], w0: ['L..L'], w1: ['.LL.'], w2: ['L.L.'], w3: ['.LL.'] } };

// Poses in the sheet, in order. The second element is how far the body is raised (a bounce in the step).
const POSES = ['stand', 'w0', 'w1', 'w2', 'w3', 'up', 'down', 'sit', 'reach', 'f_stand', 'f_w0', 'f_w1', 'b_stand', 'b_w0', 'b_w1', 'bend'];
export const POSE = Object.fromEntries(POSES.map((p, i) => [p, i]));
export const CELL_W = 11, CELL_H = 16; // sheet cell; the feet stand on row CELL_H - 3, the body is centred
const FOOT = CELL_H - 3, OX = 3;

function compose(look, pose) {
  const g = Array.from({ length: CELL_H }, () => Array(CELL_W).fill(null)), put = (x, y, ch) => { if (ch && ch !== '.' && y >= 0 && y < CELL_H && x >= 0 && x < CELL_W) g[y][x] = ch; };
  const rows = (list, x, y) => list.forEach((r, j) => [...r].forEach((ch, i) => put(x + i, y + j, ch)));
  const view = pose.startsWith('f_') ? 'front' : pose.startsWith('b_') ? 'back' : 'side', step = pose.replace(/^[fb]_/, '');
  if (look.child) {
    const lift = step === 'w1' || step === 'w3' ? 1 : 0, y = FOOT - 5 - lift;
    rows(CHILD[view], OX, y); rows(CHILD.legs[CHILD.legs[step] ? step : 'stand'], OX, FOOT); if (view !== 'side') { put(OX, y + 3, 'S'); put(OX + 3, y + 3, 'S'); } else put(OX + (step === 'w0' ? 3 : 0), y + 4, 'S');
    if (step === 'up' || step === 'reach') put(OX + 3, y + 2, 'S');
    return g;
  }
  const B = M[view], hair = HAIR[look.hair] || HAIR.short, head = hair[view] || B.head, legs = (look.skirt ? SKIRT : LEGS)[view === 'side' ? 'side' : 'front'];
  const sit = step === 'sit', bend = step === 'bend' || step === 'down', lift = step === 'w1' || step === 'w3' ? 1 : 0, low = sit ? 2 : 0, y = FOOT - 8 - lift + low, lean = bend && view === 'side' ? 1 : 0;
  if (look.cloak && view !== 'front') rows(['.....', 'AA...', 'AA...', 'AA...', 'A....'], OX - (view === 'back' ? 0 : 1) + lean, y + 2);
  if (sit) rows(look.skirt ? ['.CCcc'] : ['.LLLF'], OX, FOOT); else rows(legs[step] || legs.stand, OX, FOOT - 2);
  rows(B.body, OX + (lean ? 0 : 0), y + 3);
  if (look.apron && view !== 'back') { put(OX + 2, y + 4, 'A'); put(OX + 3, y + 4, 'A'); put(OX + 2, y + 5, 'A'); put(OX + 3, y + 5, 'A'); }
  if (look.robe) rows(['.CCc.', '.CCc.'], OX, y + 5);
  if (hair.tail && view !== 'front') put(OX + (view === 'back' ? 2 : 0), y + 3, 'H');
  rows(head, OX + lean, y + (step === 'bend' ? 1 : 0));
  if (look.beard && view !== 'back') { if (view === 'side') { put(OX + 3 + lean, y + 3, 'H'); put(OX + 4 + lean, y + 3, 'h'); } else rows(['.hHh.'], OX, y + 3); }
  // arms: swinging against the legs, raised with a tool, stretched out
  const a = look.sleeve ? 'c' : 'S', arm = (...ps) => ps.forEach(([x, yy, ch]) => put(OX + x, y + yy, ch || a));
  if (view === 'side') {
    if (step === 'w0') arm([3, 4], [4, 5, 'S'], [0, 4, 'c']); else if (step === 'w2') arm([1, 4], [0, 5, 'S']); else if (step === 'up') arm([3, 3], [4, 2, 'S']); else if (step === 'down') arm([4, 4], [5, 5, 'S']); else if (step === 'reach') arm([4, 4], [5, 4, 'S']); else if (step === 'bend') arm([4, 5], [4, 6, 'S']); else if (sit) arm([3, 4], [4, 4, 'S']); else arm([2, 4], [2, 5, 'S']);
  } else { const sw = step === 'w0' ? 1 : 0, sw2 = step === 'w1' ? 1 : 0; arm([0, 3 + 0], [0, 4 - sw2, a], [0, 5 - sw2, 'S'], [4, 3], [4, 4 - sw, a], [4, 5 - sw, 'S']); }
  if (look.hat) rows(HATS[look.hat], OX + lean, y - 1 + (step === 'bend' ? 1 : 0));
  return g;
}

const sheets = new Map();
// The sheet of one look: right-facing poses on the first row, mirrored on the second.
export function peopleSheet(look) {
  const key = Object.values(look).join('|');
  let cv = sheets.get(key);
  if (cv) return cv;
  const C = { H: hex(look.hairColor), S: hex(look.skin), E: [38, 24, 18], C: hex(look.cloth), B: hex(look.trim), L: hex(look.legs), F: hex(look.feet || '#33241a'), T: hex(look.hatColor || '#c8a050'), U: hex(look.hatTrim || look.trim), A: hex(look.apronColor || '#e8e2d2') };
  C.h = times(C.H, 0.72); C.s = times(C.S, 0.8); C.c = times(C.C, 0.74); C.l = times(C.C, 1.16); C.t = times(C.T, 0.72);
  const W = CELL_W * POSES.length;
  cv = Object.assign(document.createElement('canvas'), { width: W, height: CELL_H * 2 });
  const ctx = cv.getContext('2d'), img = ctx.createImageData(W, CELL_H * 2), D = img.data;
  POSES.forEach((pose, k) => {
    const g = compose(look, pose), at = (x, y) => (x >= 0 && y >= 0 && x < CELL_W && y < CELL_H ? g[y][x] : null);
    for (let flip = 0; flip < 2; flip++) for (let y = 0; y < CELL_H; y++) for (let x = 0; x < CELL_W; x++) {
      const put = (c, a) => { const q = ((y + flip * CELL_H) * W + k * CELL_W + (flip ? CELL_W - 1 - x : x)) * 4; D[q] = c[0]; D[q + 1] = c[1]; D[q + 2] = c[2]; D[q + 3] = a; };
      const ch = at(x, y);
      if (ch) { put(C[ch], 255); continue; }
      const n = at(x, y + 1) || at(x + 1, y) || at(x - 1, y) || at(x, y - 1);
      if (n && y <= FOOT) { put(C[n].map((v) => v * 0.32), 225); continue; }
      const half = look.child ? 2.2 : 3.2; // a small shadow under the feet, a little to the right
      if ((y === FOOT + 1 || y === FOOT) && Math.abs(x - OX - (look.child ? 2 : 2.8)) <= half - (y === FOOT ? 0.4 : 0)) put([20, 16, 10], 80);
    }
  });
  ctx.putImageData(img, 0, 0);
  sheets.set(key, cv);
  if (sheets.size > 900) sheets.delete(sheets.keys().next().value); // ponytail: FIFO cap, an LRU if looks churn
  return cv;
}
// Draw one pose with the feet at (sx, sy); px: screen pixels per sprite pixel; lift: pixels off the ground.
export function drawBody(ctx, sheet, pose, left, sx, sy, px, lift = 0) {
  ctx.drawImage(sheet, pose * CELL_W, left ? CELL_H : 0, CELL_W, CELL_H, Math.round(sx - (left ? CELL_W - OX - 2.5 : OX + 2.5) * px), Math.round(sy - (FOOT + 1 + lift) * px), Math.round(CELL_W * px), Math.round(CELL_H * px));
}

// ---------- things in hand, on the back and over the head ----------
const COL = { w: '#7a4e2a', W: '#a5743f', k: '#4a2e1a', i: '#c4ccd4', I: '#8b959f', n: '#5b646e', g: '#f0c040', G: '#b8841e', y: '#d9b765', Y: '#f0d890', r: '#d8443a', b: '#8a6238', s: '#d6c39c', S: '#ab9670', v: '#4f9a38', V: '#7cc452', p: '#f2ece0', P: '#c8beac', a: '#8fd0f0', x: '#241c18', o: '#e8862e', z: '#9a9aa0', Z: '#c4c4c0', f: '#e8a0a8', h: '#8a5a34',
  u: '#5f6b45', U: '#7f8c5c', j: '#414a31', c: '#3d4249', C: '#6d747c', t: '#a89468', E: '#c9a545', e: '#8d6f22' }; // the last row: olive, dark steel, canvas, gun bronze
// rows, then where the top left corner sits from the feet's centre (x right, y up)
const THING = {
  axe_up: [['.ii', '.iI', 'w..', 'w..', 'w..'], 1, 11], axe_down: [['...i.', 'wwwiI', '....I'], 2, 6], pick_up: [['iii.', '.w.I', '.w..', '.w..'], 0, 11], pick_down: [['...i', 'wwwi', '...I'], 2, 6],
  hammer_up: [['II', 'II', '.w', '.w'], 1, 10], hammer_down: [['..II', 'wwII'], 2, 5], hoe_up: [['.iI', '.w.', '.w.', 'w..', 'w..'], 1, 11], hoe_down: [['w...', '.w..', '..wi', '...i'], 2, 6],
  rod: [['.....w', '....w.', '...w..', '..w...', 'ww....'], 2, 9], basket: [['VrV', 'bWb', 'bbb'], -5, 7], sack: [['.S.', 'sss', 'ssS', 'ssS'], -5, 8], ore: [['.lm.', 'mdml', 'bWWb', 'bbbb'], -5, 8], banner: [['wqqqq', 'wqqqq', 'wqqq.', 'w....', 'w....', 'w....', 'w....', 'w....', 'w....'], 2, 12], log: [['WwwwwwY', 'kwwwwwY'], -4, 7], plank: [['WWWWWWWW', 'wwwwwwww'], -4, 7], block: [['ZZZ', 'Zzz'], 2, 6], bow: [['w..', '.w.', '.wp', '.w.', 'w..'], 2, 8], bowl: [['pPp'], 2, 4],
  cart: [['..........hhh', 'yyyyyy...hhhh', 'WWWWWWWwhhhh.', 'wwwwww.hhhhh.', '.kk.kk..h..h.', '.kk.kk..h..h.'], -6, 6], handcart: [['.syys...', 'WWWWWWww', 'wwwwww..', '..kk....', '..kk....'], -5, 5], cartload: [['...sS..rr..', '.ssSSrrrpP.', 'WWWWWWWWWww', 'wwwwwwwww..', '..kwwk.....', '..wkkw.....', '..kwwk.....'], -14, 7],
  torch: [['.o.', 'ogo', 'ogo', '.p.', '.w.', '.w.', '.w.'], 2, 11], cane: [['.w', '.w', '.w', '.w', '.w'], 2, 5], book: [['rr', 'pp'], 2, 5],
  // the machines of the later ages: a drill for the pick, a chain saw for the axe, trucks for loads on the back, a tractor for the hoe
  drill_up: [['gig', '.n.', '.n.', '.I.'], 2, 6], drill_down: [['gig', '.n.', '.n.', '.I.'], 2, 5], saw_up: [['oo....', 'ooiIiI'], 2, 7], saw_down: [['oo....', 'ooiIiI'], 2, 4],
  truck: [['.........ooo.', '........oaao.', 'n.....n.oaaoo', 'nIIIIIn.ooooo', 'nnnnnnnnnooog', '.xx.xx...xx..'], -6, 6], truck_log: [['.........ooo.', '.WwYWwY.oaao.', 'nYWwYWwnoaaoo', 'nIIIIIn.ooooo', 'nnnnnnnnnooog', '.xx.xx...xx..'], -6, 6],
  truck_ore: [['.........ooo.', '..lmdm..oaao.', 'nmdmlmdnoaaoo', 'nIIIIIn.ooooo', 'nnnnnnnnnooog', '.xx.xx...xx..'], -6, 6],
  tractor: [['..rrrr....', '..raar.n..', '..raar.n..', '.rrrrrrrr.', 'xxxrrrrrrg', 'xzxx..xx..', 'xxx...xx..'], -5, 7],
};
const CAR = ['#d8443a', '#3a7ad8', '#ecebe4', '#34383f', '#e0b030', '#4aa35a']; // car0 .. car5
CAR.forEach((c, k) => { COL[k] = c; THING[`car${k}`] = [[`..${k}${k}${k}${k}...`, `.${k}aa${k}aa${k}..`, `${k}`.repeat(9) + 'g', `${k}`.repeat(10), '.xx....xx.'], -5, 5]; });
// Weapons (section 13), held upright, then in the middle of a blow or a shot; m, d and l take the colours
// of the material, q the kingdom's.
Object.assign(THING, {
  club: [['.ml', '.mm', '.d.', '.d.', '.d.'], 2, 9], club_hit: [['...ml', 'dddmm'], 3, 6],
  battle_axe: [['wml', 'wmm', 'wmm', 'w..', 'w..', 'w..', 'w..'], 2, 10], battle_axe_hit: [['...mm', 'wwwml', '...mm'], 3, 7],
  spear: [['.l..', '.m..', '.wqq', '.wqq', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..'], 2, 13], spear_hit: [['wwwwwwwwml'], 0, 6],
  sword: [['.l.', '.m.', '.m.', '.m.', 'ggg', '.w.'], 2, 9], sword_hit: [['.g....', 'wgmmml', '.g....'], 3, 7],
  mace: [['mlm', 'mmd', '.w.', '.w.', '.w.', '.w.'], 2, 9], mace_hit: [['...ml', 'wwwmm', '...md'], 3, 7],
  halberd: [['.l..', '.m..', 'mmml', '.mm.', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..', '.w..'], 2, 13], halberd_hit: [['.....mm..', 'wwwwwwmml', '.....m...'], 1, 7],
  bow: [['m..', 'sm.', 's.m', 's.m', 's.m', 'sm.', 'm..'], 2, 9], bow_hit: [['..m..', '.s.m.', 'swwwi', '.s.m.', '..m..'], 2, 8],
  crossbow: [['...m.', 'wwwwm', '...m.'], 1, 6], crossbow_hit: [['...m..', 'wwwwmi', '...m..'], 1, 7],
  musket: [['..n', '..n', '.n.', '.n.', '.w.', 'w..', 'w..'], 2, 11], musket_hit: [['..nnnnnn', 'www.....'], 0, 7],
  pistol: [['nnn', 'w..'], 2, 5], pistol_hit: [['nnn', 'w..'], 4, 7],
  rifle: [['..n', '..n', '.in', '.n.', '.nw', 'w..', 'w..'], 2, 11], rifle_hit: [['...i....', '..nnnnnn', 'www.....'], 0, 8],
  assault_rifle: [['.n.', '.n.', '.nn', 'xn.', '.nx', 'nn.', 'n..'], 2, 11], assault_rifle_hit: [['...n....', 'nnnnnnnn', '.n.x....'], 0, 8],
  machine_gun: [['nnnnnn', 'wwnyn.'], 0, 6], machine_gun_hit: [['..nnnnnn', 'wwnyn...'], 0, 7], mg_nest: [['.....nnnnnnC', '..nnnnnnn...', '..n.nyn.....', '....n.n.....', '...n...n....'], 1, 5],
  musket_b: [['..l', '..l', '..n', '..n', '.n.', '.n.', '.w.', 'w..', 'w..'], 2, 13], musket_stab: [['..nnnnnnnll', 'wwww.......'], 0, 7], rifle_b: [['..l', '..l', '..n', '..n', '.in', '.n.', '.nw', 'w..', 'w..'], 2, 13], rifle_stab: [['..nnnnnnnll', 'wwww.......'], 0, 7],
  shield: [['mlmm', 'mqqm', 'mqqd', 'mqqd', '.md.'], -6, 7], anvil: [['.oo...', 'nnnnnn', '.kkk..', '.kkkk.'], 3, 4], toy: [['m...', 'mmmm', 'm..m'], 2, 3],
});
// Engines of war (section 19), beside the man who serves them; _fired: just after the shot. Their muzzles, from the
// feet of the gunner: x forward, y up.
export const MUZZLE = { bombard: [14, 6], field_gun: [18, 8], howitzer: [17, 11], landship: [11, 8], tank: [13, 8], rockets: [9, 13] };
// Horses under a rider and before a chariot, standing and in two moments of the gallop; m, d and l take the colour of
// the coat, q that of the country.
const COATS = { bay: ['#7d4b29', '#4d2c17', '#9c6538'], black: ['#3a322e', '#1f1a18', '#5a4f48'], chestnut: ['#a05a2c', '#6e3a1a', '#c47c44'], grey: ['#b4b0a6', '#7f7b73', '#d6d2c8'], dun: ['#b08a52', '#6b4a28', '#ceaa70'] };
export const COAT = Object.keys(COATS);
const HORSE = ['.............d...', '............ddm..', '...........dmmmm.', '..........dmmmxmm', '.........dmmm..mm', 'dd.qqqqmmmmmm....', 'dmmqqqqmmmmmm....', 'd.mqqqqmmmmm.....'], CART = ['........................d...', '.......................ddm..', '......................dmmmm.', '.....................dmmmxmm', '.WW.................dmmm..mm', '.WqqqW.....dd.mmmmmmmmmm....', '.WqqqW.....dmmmmmmmmmmmm....', '.WqqqWwwwwwwwwmmmmmmmmm.....'];
Object.assign(THING, {
  horse: [[...HORSE, 'd..mmmmmmmm......', '...md....dm......', '...md....dm......', '...x.x...x.x.....'], -5, 12],
  horse_a: [[...HORSE, 'd.mmmmmmmmmmm....', '.dmm......dmm....', 'dm..........dm...', 'x............x...'], -5, 12],
  horse_b: [[...HORSE, 'd..mmmmmmmm......', '...dmm..mmd......', '....md..dm.......', '.....x..x........'], -5, 13],
  chariot: [[...CART, '.WWWWW.....d..mmmmmmmm......', '..kwwk........md....dm......', '.kw.kwk.......md....dm......', '..kwwk........x.x...x.x.....'], -4, 12],
  chariot_a: [[...CART, '.WWWWW.......mmmmmmmmmmm....', '..kkkk......dmm......dmm....', '.kwkkwk....dm..........dm...', '..kkkk.....x............x...'], -4, 12],
  chariot_b: [[...CART, '.WWWWW.....d..mmmmmmmm......', '..kwwk........dmm..mmd......', '.kwkkwk........md..dm.......', '..kwwk..........x..x........'], -4, 12],
  ram: [['....WWWWWWWWWWW.......', '..WWwWWwWWwWWwWWWW....', '.WwWWwWWwWWwWWwWWwW...', '.kkkkkkkkkkkkkkkkkk...', '..k...............k...', '..kwYwwwwYwwwwwYwwwnII', '..kwwwwwwwwwwwwwwwwnnI', '..k...............k...', '.kkkkkkkkkkkkkkkkkk...', '..kwk..........kwk....', '..wkw..........wkw....', '..kwk..........kwk....'], -9, 12],
  ram_fired: [['....WWWWWWWWWWW..........', '..WWwWWwWWwWWwWWWW.......', '.WwWWwWWwWWwWWwWWwW......', '.kkkkkkkkkkkkkkkkkk......', '..k...............k......', '..k..wYwwwwYwwwwwYwwwwnII', '..k..wwwwwwwwwwwwwwwwwnnI', '..k...............k......', '.kkkkkkkkkkkkkkkkkk......', '..kwk..........kwk.......', '..wkw..........wkw.......', '..kwk..........kwk.......'], -9, 12],
  landship: [['........uuuuu.......', '.......uUUUUuccccccC', '.......uUqqUuccccccc', '..uuuuuuuuuuuuuuuu..', '.uUUUUUUUUUUUUUUUUu.', 'uUUxxxUUUUUUUUxxxUUu', 'uUUUUUUUUUUUUUUUUUUu', 'xxxxxxxxxxxxxxxxxxxx', 'xCcxCcxCcxCcxCcxCcxx', '.xcCxcCxcCxcCxcCxxx.', '..xxxxxxxxxxxxxxxx..'], -9, 11],
  ballista: [['.......ww.....', '........ww....', '..........w...', 'kwWWWWWWWWiiiI', '..........w...', '........ww....', '.......ww.....', '.....kwk......', '....w.k.w.....', '...w..k..w....'], 1, 10],
  ballista_fired: [['.........ww...', '..........ww..', '..........sw..', 'kwWWWWWWWWs...', '..........sw..', '..........ww..', '.........ww...', '.....kwk......', '....w.k.w.....', '...w..k..w....'], 1, 10],
  catapult: [['..........WW....', '.........WkkW...', '.........W..W...', '........Wk..kW..', '.zz.....W....W..', '.zZWWWWWWWs..W..', '..zkwwwwwwwwwww.', '.wwwwwwwwwwwwwwW', '.kkkkkkkkkkkkkk.', '..kwk......kwk..', '..wkw......wkw..', '..kwk......kwk..'], 1, 12],
  catapult_fired: [['.......zz.......', '.......wWW......', '........wWWW....', '.........WWkW...', '.........WW.W...', '........WkWWkW..', '........W..W.W..', '.......ss..W.W..', '..kkwwwwwwwwwww.', '.wwwwwwwwwwwwwwW', '.kkkkkkkkkkkkkk.', '..kwk......kwk..', '..wkw......wkw..', '..kwk......kwk..'], 1, 14],
  trebuchet: [['..............ccc.', '.............ccCcc', '............Wcccc.', '...........WW.ccc.', '..........WWk.....', '.........WWk......', '........WWWk......', '.......WWkWk......', '......WW.WkkW.....', '.....WW..W.kW.....', '....WW..Wk..kW....', '...WW...W...kW....', '..WW...Wk....kW...', '.zz....W......W...', '.zZs..Wk......kW..', '..kwwwwwwwwwwwwww.', '.wwwwwwwwwwwwwwwwW', '.kkkkkkkkkkkkkkkk.', '..kwk........kwk..', '..wkw........wkw..', '..kwk........kwk..'], 1, 21],
  trebuchet_fired: [['....ss............', '.....sW...........', '......WW..........', '.......WW.........', '........WW........', '.........WW.......', '..........WW......', '..........WWk.....', '.........WkWWW....', '.........W.kWWc...', '........Wk..kccc..', '........W...ccCcc.', '.......Wk...kcccc.', '.......W......cc..', '......Wk......kW..', '..kwwwwwwwwwwwwww.', '.wwwwwwwwwwwwwwwwW', '.kkkkkkkkkkkkkkkk.', '..kwk........kwk..', '..wkw........wkw..', '..kwk........kwk..'], 1, 21],
  bombard: [['...eE.........ee', '..eEYYEEEEEEEEEe', '.eEYEEEEEEEEEEEe', '.eEEEEEEEEEEEEee', '..eeeeeeeeeeee..', '.wwwwkxxxxk.....', 'wwwwkxwkwwxk....', 'ww..xkwxxwkx....', '....xwxCCxwx....', '....xkwxxwkx....', '....kxwwkwxk....', '.....kxxxxk.....'], 2, 11],
  field_gun: [['........C...........', '.......CcC..........', '..cc..CccccccccccccC', '.cCCCCCCCCCCCCCCCCCc', '.ccccccccccccccccccc', '......CcC...........', '.....kwwwwk.........', '....kwx.kxwk........', '...wwx.kkk.xw.......', '..ww.wkkxkkkw.......', '.ww..wx.kkkxw.......', 'ww...kwx.k.xk.......', 'w.....kwwwwk........'], 2, 13],
  howitzer: [['................cc.', '..............cCCc.', '............cCCcc..', '..........cCCcc....', '......uU.cCCcc.....', '.....uUUUCCcc......', '.....uUUUUuc.......', '....uuuUUuu........', '...juuuuuuuj.......', '..jjxxxxxxjj.......', '.jj.xcCCCcx........', 'jj..xCxxxCx........', 'j...xcCCCcx........', '.....xxxxx.........'], 1, 14],
  tank: [['......uUUUUu...........', '.....uUUUUUUuu.........', '....uUUqqUUUUuccccccccC', '....uUUqqUUUUuccccccccc', '....juuuuuuuuj.........', '..uUUUUUUUUUUUUUUu.....', '.uUUUUUUUUUUUUUUUUu....', 'uuuuuuuuuuuuuuuuuuuu...', 'xxxxxxxxxxxxxxxxxxxx...', 'xCcxCcxCcxCcxCcxCcxx...', 'xcCxcCxcCxcCxcCxcCxx...', '.xxxxxxxxxxxxxxxxxx....'], -10, 12],
  rockets: [['.........ccCcC.......', '.......ccCcCxcC......', '.....ccCcCxcCxc......', '...ccCcCxcCxcc.......', '...cCxcCxccuu........', '...ccxccuuuu...UUUu..', '....uuuuuuj...UaaaU..', '.jjjjjjjjjjjjjUaaaUu.', 'uUUUUUUUUUUUUUUUUUUUu', 'uuuuuuuuuuuuuuuuuuuuu', 'jxxxjjjjxxxjjjjxxxjj.', '.xCx....xCx....xCx...', '.xxx....xxx....xxx...'], -10, 13],
});
const small = new Map();
function thing(name, mat, color) {
  const key = mat || color ? `${name}|${mat}|${color}` : name;
  let t = small.get(key);
  if (t) return t;
  const [rows, dx, dy] = THING[name], w = Math.max(...rows.map((r) => r.length)), h = rows.length, cv = Object.assign(document.createElement('canvas'), { width: w + 2, height: (h + 2) * 2 }), g = cv.getContext('2d');
  const c3 = mat ? MATERIALS[mat]?.c || COATS[mat] || oreColors(mat.slice(4)) : [COL.i, COL.I, '#ffffff'], P = { ...COL, m: c3[0], d: c3[1], l: c3[2], q: color || '#b8a888', ...(mat && { i: c3[0], I: c3[1] }) };
  const on = (x, y) => y >= 0 && y < h && x >= 0 && x < rows[y].length && rows[y][x] !== '.' && (rows[y][x] !== 'q' || color);
  for (let flip = 0; flip < 2; flip++) for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    const c = on(x, y) ? P[rows[y][x]] : on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1) ? 'rgba(30,20,14,0.75)' : null;
    if (c) { g.fillStyle = c; g.fillRect(flip ? w - x : x + 1, y + 1 + flip * (h + 2), 1, 1); }
  }
  small.set(key, (t = { cv, w: w + 2, h: h + 2, dx, dy }));
  return t;
}
export function drawThing(ctx, name, left, sx, sy, px, lift = 0, mat = null, color = null) {
  const t = thing(name, mat, color), x = left ? -t.dx - t.w + 1 : t.dx - 1;
  ctx.drawImage(t.cv, 0, left ? t.h : 0, t.w, t.h, Math.round(sx + x * px), Math.round(sy - (t.dy + 1 + lift) * px), Math.round(t.w * px), Math.round(t.h * px));
}

// What someone holds: their own weapon, raised or in the middle of a blow while they fight, and their shield. way: b,
// with the bayonet on; stab, with it in the enemy; wall, the shield held before him.
export function drawArms(ctx, gear, color, left, sx, sy, px, blow, lift, way = '') {
  const { weapon: a, shield: s } = gear, name = a && (way && way !== 'wall' && THING[`${a.type}_${way}`] ? `${a.type}_${way}` : blow === 2 ? `${a.type}_hit` : a.type);
  if (s && way !== 'wall') drawThing(ctx, 'shield', left, sx, sy, px, lift, s.mat, color);
  if (a) drawThing(ctx, name, left, sx, sy, px, lift + (blow === 1 ? 3 : 0), a.mat, a.type === 'spear' ? color : null);
  if (s && way === 'wall') drawThing(ctx, 'shield', left, sx + (left ? -7 : 7) * px, sy, px, lift, s.mat, color);
}
// Flat on the ground behind his rifle, feet away from the enemy.
export function drawProne(ctx, look, gear, left, sx, sy, px, shot) {
  const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(sx + (left ? -x - w : x) * px), Math.round(sy - y * px), Math.ceil(w * px), Math.ceil(h * px)); };
  R(-8, 3, 13, 4, 'rgba(24,16,12,0.62)'); R(-8, 2, 2, 2, look.feet || '#33241a'); R(-6, 3, 4, 2, look.legs); R(-6, 1, 4, 1, 'rgba(24,16,12,0.35)'); R(-2, 4, 4, 3, look.cloth); R(-2, 4, 4, 1, look.trim); R(2, 5, 3, 3, look.skin); R(2, 6, 3, 2, look.hat ? look.hatColor || '#5c6844' : look.hairColor); R(4, 5, 1, 1, look.skin);
  const n = gear.weapon?.type === 'machine_gun' ? 9 : 7; R(3, 3, n, 1, '#23262b'); R(2, 3, 2, 1, gear.weapon?.type === 'assault_rifle' ? '#23262b' : '#7a4e2a'); if (n > 7) { R(6, 2, 1, 2, '#3c424c'); R(8, 2, 1, 2, '#3c424c'); } if (shot) R(3 + n, 3, 1, 1, '#ffe27a');
}
// An arrow, a bolt or a bullet on its way: f, how far it has come.
export function drawShot(ctx, kind, x0, y0, x1, y1, f, px) {
  const slow = kind === 'arrow' || kind === 'bolt', d = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / d, uy = (y1 - y0) / d, n = kind === 'burst' ? 3 : 1;
  for (let k = 0; k < n; k++) {
    const g = f - k * 0.22; if (g < 0 || g > 1) continue;
    const x = x0 + (x1 - x0) * g, y = y0 + (y1 - y0) * g - (slow ? Math.sin(g * Math.PI) * d * 0.12 : 0);
    for (let q = 0; q < (slow ? 5 : 3); q++) { ctx.fillStyle = slow ? (q ? '#8a5a30' : '#d8dee4') : q ? '#ffd060' : '#fff6d0'; ctx.fillRect(Math.round(x - ux * q * px), Math.round(y - uy * q * px), Math.ceil(px), Math.ceil(px)); }
  }
}

// ---------- speech bubbles ----------
const ICON = {
  chat: ['.....', 'x.x.x', '.....'], heart: ['r.r', 'rrr', '.r.'], smile: ['.yyy.', 'yxyxy', 'yyyyy', 'yxxxy', '.yyy.'], gift: ['r.r', 'grg', 'grg'], star: ['.g.', 'ggg', 'g.g'], book: ['rr.rr', 'pp.pp'], zap: ['.o.', 'oo.', '.oo', '.o.'], anger: ['r.r', '.r.', 'r.r'], tear: ['.a.', 'aaa', '.a.'], bang: ['r', 'r', '.', 'r'], food: ['.o.', 'ooo', 'PPP'], note: ['.xx', '.x.', 'xx.'], think: ['..x', '.x.', 'x..'],
};
const FACE = { '👋': 'smile', '💬': 'chat', '😄': 'smile', '💭': 'think', '🍲': 'food', '🎁': 'gift', '🌟': 'star', '❤': 'heart', '🤗': 'heart', '📖': 'book', '🗨': 'chat', '💪': 'star', '⚡': 'zap', '💢': 'anger', '🙏': 'heart', '☝': 'bang', '👊': 'anger', '🙂': 'smile', '😒': 'tear', joy: 'smile', love: 'heart', grief: 'tear', fear: 'bang', anger: 'anger', loneliness: 'chat', pride: 'star', awe: 'bang', gratitude: 'heart' };
const bubbles = new Map();
export function drawBubble(ctx, what, sx, sy, px) {
  const name = FACE[what]; if (!name) return;
  let cv = bubbles.get(name);
  if (!cv) {
    const I = ICON[name], w = Math.max(...I.map((r) => r.length)), W = w + 4, H = I.length + 4;
    cv = Object.assign(document.createElement('canvas'), { width: W, height: H + 2 }); const g = cv.getContext('2d'), R = (x, y, ww, hh, c) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); };
    R(1, 0, W - 2, H, 'rgba(30,22,16,0.8)'); R(0, 1, W, H - 2, 'rgba(30,22,16,0.8)'); R(1, 1, W - 2, H - 2, '#fbf8ef'); R(2, H - 1, 2, 1, '#fbf8ef'); R(2, H, 1, 1, 'rgba(30,22,16,0.8)');
    I.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') R(x + 2, y + 2, 1, 1, COL[ch] || '#241c18'); }));
    bubbles.set(name, cv);
  }
  ctx.drawImage(cv, Math.round(sx + px), Math.round(sy - cv.height * px), Math.round(cv.width * px), Math.round(cv.height * px));
}
