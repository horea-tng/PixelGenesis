// Authored pixel sprites for people and animals (section 21). Each sprite is a small grid of
// letters facing right; letters map to colours (body, dark, light, eye...). A sprite is baked once
// per colour set into a small canvas: a dark outline around every shape, a light rim on top edges,
// then drawn scaled with smoothing off. Two walking frames: the legs rows swap.

const OUTLINE = '#1b1410';
const cache = new Map();

const hex = (c) => (c.startsWith('#') ? [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)] : c.match(/\d+/g).slice(0, 3).map(Number));
const lift = (c, f) => `rgb(${hex(c).map((v) => Math.max(0, Math.min(255, Math.round(v * f + (f > 1 ? 12 : 0))))).join(',')})`;

// rows: array of strings; pal: letter -> colour ('' or missing: transparent). Rim letters get a
// lighter top edge. Returns a canvas (w+2) x (h+2) with the outline.
export function bake(key, rows, pal, rim = 'bClH') {
  let cv = cache.get(key);
  if (cv) return cv;
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  cv = typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w + 2, height: h + 2 }) : new OffscreenCanvas(w + 2, h + 2);
  const g = cv.getContext('2d'), at = (x, y) => (y >= 0 && y < h && x >= 0 && x < rows[y].length ? rows[y][x] : '.');
  const on = (x, y) => { const ch = at(x, y); return ch !== '.' && !!pal[ch]; };
  g.fillStyle = OUTLINE;
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    if (on(x, y)) continue;
    if (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1)) g.fillRect(x + 1, y + 1, 1, 1);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = at(x, y);
    if (!on(x, y)) continue;
    g.fillStyle = rim.includes(ch) && !on(x, y - 1) ? lift(pal[ch], 1.18) : pal[ch];
    g.fillRect(x + 1, y + 1, 1, 1);
  }
  cache.set(key, cv);
  if (cache.size > 6000) cache.delete(cache.keys().next().value); // ponytail: FIFO cap, an LRU if colours churn
  return cv;
}

// Draw a baked sprite with its feet (bottom centre) at (sx, sy), k screen pixels per sprite pixel,
// mirrored when facing left; lying = rotated onto its side.
export function blit(ctx, cv, sx, sy, k, left = false, lying = false) {
  const w = cv.width * k, h = cv.height * k;
  ctx.imageSmoothingEnabled = false;
  if (!left && !lying) { ctx.drawImage(cv, Math.round(sx - w / 2), Math.round(sy - h), Math.round(w), Math.round(h)); return; }
  ctx.save();
  ctx.translate(Math.round(sx), Math.round(sy));
  if (lying) { ctx.rotate(left ? Math.PI / 2 : -Math.PI / 2); ctx.drawImage(cv, Math.round(-w / 2 - h / 2), Math.round(-h + w / 2), Math.round(w), Math.round(h)); }
  else { ctx.scale(-1, 1); ctx.drawImage(cv, Math.round(-w / 2), Math.round(-h), Math.round(w), Math.round(h)); }
  ctx.restore();
}

// ---------- people ----------
// H hair, S skin, E eye, C clothes, c clothes in shade, L trousers or legs, F feet, B beard
const HEAD = {
  short: ['..HHH..', '.HHHHH.', '.HSSSE.', '.SSSSS.', '..SSS..'],
  long: ['..HHH..', '.HHHHH.', 'HHSSSE.', 'HHSSSS.', 'HHSSS..'],
  curly: ['.HHHHH.', 'HHHHHHH', '.HSSSE.', '.SSSSS.', '..SSS..'],
  bald: ['..SSS..', '.SSSSS.', '.SSSSE.', '.SSSSS.', '..SSS..'],
  beard: ['..HHH..', '.HHHHH.', '.HSSSE.', '.SBSSB.', '..BBB..'],
};
const BODY = ['.CCCCC.', 'SCCCCCS', 'SCCCCCS', '.cCCCc.'];
const LEGS = [['.LL.LL.', '.LL.LL.', '.FF.FF.'], ['..LLL..', '..LLL..', '..FFF..']];
const LONG_BACK = ['HCCCCC.', 'HCCCCCS', 'SCCCCCS', '.cCCCc.']; // long hair over the back

export function personSprite(p, pal, frame) {
  const style = p.sex === 'M' && p.looks.bald && p.age > 35 ? 'bald'
    : p.sex === 'M' && p.age >= 18 && p.looks.beard > 0.45 ? 'beard'
      : p.sex === 'F' ? 'long' : p.looks.hairType === 'curly' ? 'curly' : 'short';
  const key = `p|${style}|${frame}|${pal.skin}|${pal.hair}|${pal.cloth}`;
  if (cache.has(key)) return cache.get(key);
  const rows = [...HEAD[style], ...(style === 'long' ? LONG_BACK : BODY), ...LEGS[frame]];
  return bake(key, rows, { H: pal.hair, B: pal.hair, S: pal.skin, E: '#2a1a10', C: pal.cloth, c: lift(pal.cloth, 0.72), L: pal.legs, F: '#2e2218' });
}

// ---------- animals ----------
// b body, d dark, l light, e eye, n nose or hooves, a antlers or horns (shown on adults: antlers on
// males only), m mane (body colour unless a grown male lion). legs: two walking frames.
const DEER_BODY = ['..........bb.', '.........bbeb', '.........bbbn', '..ldbbbbbbb..', '.lbbbbbbbbb..', '..bbbbbbbbb..', '..blllllbb...'];
const DEER_LEGS = [['..d.d...d.d..', '..d.d...d.d..', '..n.n...n.n..'], ['...dd....dd..', '..d..d..d..d.', '..n..n..n..n.']];
const DOG_BODY = ['..........d.d.', '..........bbb.', '.........bbbeb', 'd........bbbbn', '.d.bbbbbbbbl..', '..bbbbbbbbbl..', '..bbbbbbbbb...', '...llllll.....'];
const DOG_LEGS = [['...d.d..d.d...', '...n.n..n.n...'], ['..d...dd...d..', '..n...nn...n..']];
export const ANIMAL_ART = {
  rabbit: { top: [], body: ['.....d.d.', '.....b.b.', '.....bbb.', '....bbbeb', '.lbbbbbbn', 'lbbbbbbb.', '.bbbbbbb.'], legs: [['..d...d..'], ['.d.....d.']] },
  hare: { top: [], body: ['.....d.d.', '.....b.b.', '.....b.b.', '.....bbb.', '....bbbeb', '.lbbbbbbn', 'lbbbbbbb.', '.bbbbbbb.'], legs: [['..dd..d..'], ['.d....dd.']] },
  rat: { top: [], body: ['......dd..', '.....bbbe.', '..bbbbbbbn', 'dbbbbbbbb.', 'd..llllb..'], legs: [['..d...d...'], ['.d.....d..']] },
  deer: { top: ['..........a.a', '.........a.a.'], body: DEER_BODY, legs: DEER_LEGS },
  elk: { top: ['........aaa.aa', '.........aaaa.', '..........a...'], body: DEER_BODY.map((r) => `${r}.`), legs: DEER_LEGS.map((f) => f.map((r) => `${r}.`)) },
  reindeer: { top: ['.........a.a.a', '..........aaa.', '..........a...'], body: ['..........bb..', '.........bbeb.', '.........lbbn.', '..ldbbbbbll...', '.lbbbbbbbbb...', '..bbbbbbbbb...', '..blllllbb....'], legs: DEER_LEGS.map((f) => f.map((r) => `${r}.`)) },
  sheep: { top: [], body: ['..lllll.....', '.llllllldd..', 'llllllllded.', 'lllllllldddn', '.llllllll...', '..llllll....'], legs: [['..d.d..d.d..', '..n.n..n.n..'], ['.d..d.d..d..', '.n..n.n..n..']] },
  goat: { top: ['.........aa.', '........a.a.'], body: ['........bb..', '.......bbeb.', '.......bbbbn', '.bbbbbbbbl..', 'bbbbbbbbbl..', '.bbbbbbbb...'], legs: [['.d.d...d.d..', '.n.n...n.n..'], ['d...d.d...d.', 'n...n.n...n.']] },
  aurochs: { top: ['...........a..a', '...........aaa.'], body: ['..........bbbb.', '.dbbbbbbbbbbeb.', 'dbbbbbbbbbbbbbn', 'dbbbbbbbbbbbbb.', '.bbbbbbbbbbbb..', '.bbdddddddbbb..'], legs: [['.dd.dd...dd.dd.', '.nn.nn...nn.nn.'], ['..dd.dd.dd.dd..', '..nn.nn.nn.nn..']] },
  horse: { top: [], body: ['..........mbb..', '.........mbbeb.', '.........mbbbbn', '........mbbb...', '.dbbbbbbbbbb...', 'ddbbbbbbbbbb...', 'd.bbbbbbbbbb...', '..bbbbbbbbb....'], legs: [['..d.d....d.d...', '..d.d....d.d...', '..n.n....n.n...'], ['...dd...d..d...', '..d..d...dd....', '..n..n...nn....']] },
  boar: { top: [], body: ['...ddddd.....', '..dbbbbbbd...', '.dbbbbbbbbbe.', 'dbbbbbbbbbbbn', '.bbbbbbbbbbl.', '..bbbbbbbb...'], legs: [['..d.d..d.d...'], ['.d...dd...d..']] },
  wolf: { top: [], body: DOG_BODY, legs: DOG_LEGS },
  dog: { top: [], body: ['..........dd..', '..........bbb.', '.........bbbeb', '.d.......bbbbn', '.d.bbbbbbbbl..', '..bbbbbbbbbl..', '..bbbbbbbbb...'], legs: DOG_LEGS },
  fox: { top: [], body: ['..........d.d.', '..........bbb.', '.........bbbeb', 'bb.......lbbbn', 'lbbbbbbbbbll..', '.lbbbbbbbbb...', '..bbbbbbbbb...', '...llllll.....'], legs: [['...d.d..d.d...'], ['..d...dd...d..']] },
  bear: { top: [], body: ['..........d.d.', '...bbbbb..bbb.', '.bbbbbbbbbbbeb', 'bbbbbbbbbbbbbn', 'bbbbbbbbbbbb..', 'bbbbbbbbbbbb..', '.bbbbbbbbbbb..'], legs: [['.dd.dd..dd.dd.', '.nn.nn..nn.nn.'], ['..dd.dd.dd.dd.', '..nn.nn.nn.nn.']] },
  lion: { top: [], body: ['..........mmm..', '.........mmbbm.', '.........mbbbeb', 'd........mbbbbn', '.d.bbbbbbmmbm..', '..bbbbbbbbbb...', '..bbbbbbbbbb...', '...bbbbbbbb....'], legs: [['...d.d...d.d...', '...n.n...n.n...'], ['..d...dd...d...', '..n...nn...n...']] },
};

export function animalSprite(spId, c, frame, opts) {
  const art = ANIMAL_ART[spId] || ANIMAL_ART.rabbit, { horns, mane, lying } = opts;
  const key = `a|${spId}|${frame}|${+horns}|${+mane}|${+lying}|${c.body}|${c.dark}|${c.light}`;
  if (cache.has(key)) return cache.get(key);
  const rows = [...(horns ? art.top : art.top.map((r) => r.replace(/./g, '.'))), ...art.body, ...(lying ? [] : art.legs[frame])];
  return bake(key, rows, { b: c.body, d: c.dark, l: c.light, e: '#120c08', n: '#2a1d14', a: '#e8dcc0', m: mane ? c.dark : c.body }, 'bl');
}
