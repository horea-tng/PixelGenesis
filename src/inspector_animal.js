// Animal inspector (section 22) and the tree of life (section 4.1). The inspector shows the
// species and subspecies, body, what the animal is doing, its group, and a genome view: both
// alleles of every gene and the expressed value against the species norm. The tree lists every
// species with its subspecies nested under the one they split from, living and extinct.
import { CONFIG } from './config.js';
import { SPECIES, ANIMAL_LOCI } from './data.js';
import { t, name, subspeciesLabel } from './i18n.js';
import { dateOf } from './world.js';
import { alive } from './entities.js';
import { animal, kgOf, ageYears, comfort, isAdult, LOC } from './animals.js';
import { fullName } from './inspector_person.js';
import { animalSprite } from './sprite_art.js';

// Small pixel icons for the stat boxes (original art, WorldBox-style: one icon and one number per box)
const PIX = {
  heart: ['.rr.rr.', 'rRRrRRr', 'rRRRRRr', '.rRRRr.', '..rRr..', '...r...'],
  drop: ['...b...', '..bBb..', '.bBBBb.', '.bBWBb.', '.bBBBb.', '..bbb..'],
  weight: ['..ooo..', '..o.o..', '.OOOOO.', 'OOOOOOO', 'OOOOOOO', '.OOOOO.'],
  age: ['GGGGGGG', '.GyyyG.', '..GyG..', '..GyG..', '.GyyyG.', 'GGGGGGG'],
  group: ['.w...w.', 'www.www', '.w...w.', '...w...', '..www..', '...w...'],
  kill: ['R.....R', '.R...R.', '..R.R..', '...R...', '..R.R..', '.R...R.'],
  temp: ['...w...', '..wRw..', '..wRw..', '..wRw..', '.wRRRw.', '..www..'],
};
const PIXC = { r: '#7a1410', R: '#ef4a3c', b: '#1d4f8a', B: '#4aa8f0', W: '#e8f6ff', o: '#5b4a2a', O: '#c9a25c', G: '#8a6a3a', y: '#f0d070', w: '#e8e2d0' };
const pixCache = new Map();
function pix(id) {
  if (pixCache.has(id)) return pixCache.get(id);
  const rows = PIX[id], c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const x = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, i) => { if (PIXC[ch]) { x.fillStyle = PIXC[ch]; x.fillRect(i, y, 1, 1); } }));
  const url = c.toDataURL(); pixCache.set(id, url); return url;
}
const icon = (id) => el('img', { className: 'ai-ico', src: pix(id), alt: '' });
// The creature itself, large, in the portrait frame
function portrait(w, a) {
  const sp = SPECIES[a.sp], [b, d, l] = sp.look;
  const cv = animalSprite(sp.id, { body: b, dark: d, light: l }, 0, { horns: sp.antlers ? a.sex === 'M' && isAdult(w, a) : !!sp.horns && isAdult(w, a), mane: sp.id === 'horse' || (a.sex === 'M' && sp.shape === 'cat' && isAdult(w, a)), lying: false });
  const out = document.createElement('canvas'), k = Math.max(2, Math.floor(56 / Math.max(cv.width, cv.height)));
  out.width = cv.width * k; out.height = cv.height * k; out.className = 'ai-sprite';
  const x = out.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(cv, 0, 0, out.width, out.height);
  return el('div', { className: 'ai-portrait' }, out);
}

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const dl = (rows) => el('dl', {}, ...rows.filter(Boolean).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', {}, typeof v === 'object' ? v : String(v))]));
const bar = (v, color) => el('span', { className: 'bar', title: Math.round(v) }, el('i', { style: `width:${Math.max(0, Math.min(100, v))}%;background:${color}` }));

// Display name of a subspecies: "Frost Wolf"; a second subspecies with the same prefix adds its home biome.
export function subspeciesName(w, s) {
  if (!s) return '';
  const base = subspeciesLabel(SPECIES[s.sp].id, s.prefix);
  const twin = s.prefix && w.state.subs.some((o) => o !== s && o.sp === s.sp && o.prefix === s.prefix && o.id < s.id);
  return twin && s.home ? t('subname.home', { name: base, biome: name('biome', s.home) }) : base;
}

export function renderAnimal(ui, body, id) {
  const w = ui.game.world, a = animal(w, id);
  if (!a) { ui.animalId = null; return false; }
  const sp = SPECIES[a.sp], sub = w.state.subs.find((s) => s.id === a.sub);
  const yrs = ageYears(w, a);
  const age = yrs < 1 ? t('animal.ageMonths', { n: Math.floor(yrs * 12) }) : t('animal.age', { n: Math.floor(yrs) });
  const head = el('h4', { textContent: subspeciesName(w, sub) || name('species', sp.id) });
  const subline = el('p', { className: 'sub', textContent: `${t(`animal.sex.${a.sex}`)}, ${age}` });
  const tab = ui.animalTab || 'overview';
  const tabs = el('div', { className: 'ptabs' }, ...['overview', 'genome'].map((k) => {
    const b = el('button', { textContent: t(`animal.tab.${k}`), className: k === tab ? 'active small' : 'small' });
    b.addEventListener('click', () => { ui.animalTab = k; ui.renderInspector(); });
    return b;
  }));
  let content;
  if (tab === 'overview') {
    const owner = a.owner && alive(w, a.owner);
    const ownerLink = owner ? el('a', { href: '#', className: 'plink', textContent: fullName(owner) }) : null;
    if (ownerLink) ownerLink.addEventListener('click', (e) => { e.preventDefault(); ui.selectPerson(owner.id, true); });
    const groupN = w.agroupSize?.get(a.grp) || 1, leads = w.aleaders?.get(a.grp) === a.id && groupN > 1;
    const [lo, hi] = comfort(a);
    const daysLeft = a.preg ? Math.max(0, (a.preg.due - w.tick) / (CONFIG.TICKS_PER_SECOND * CONFIG.SECONDS_PER_DAY)) : 0;
    const kg = kgOf(w, a);
    // WorldBox layout: portrait and orange label lines, then bars, then a grid of icon + number boxes
    const kv = (rows) => el('div', { className: 'ai-kv' }, ...rows.filter(Boolean).map(([k, v]) => el('div', {}, el('span', { textContent: k }), typeof v === 'object' ? v : el('b', { textContent: String(v) }))));
    const meter = (ic, v, col, label) => el('div', { className: 'ai-meter' }, icon(ic), el('span', { className: 'ai-track' }, el('i', { style: `width:${Math.max(0, Math.min(100, v))}%;background:${col}` }), el('em', { textContent: label })));
    const box = (ic, v, title) => el('div', { className: 'ai-box', title }, icon(ic), el('b', { textContent: String(v) }));
    content = el('div', { className: 'ai-card' },
      el('div', { className: 'ai-top' }, portrait(w, a), kv([
        [t('animal.state'), t(`astate.${a.st}`)],
        [t('animal.weight'), t('unit.kg', { n: kg < 10 ? kg.toFixed(1) : Math.round(kg) })],
        a.preg && [name('status', 'pregnant'), t('animal.pregnant', { n: a.preg.n, d: daysLeft.toFixed(1) })],
        ownerLink && [t('animal.owner'), ownerLink],
        !isAdult(w, a) && [name('stage', 'child'), ''],
      ])),
      meter('heart', a.res * 100, '#5ec85a', `${Math.round(a.res * 100)}/100`),
      meter('drop', a.thirst * 100, '#4aa8f0', `${Math.round(a.thirst * 100)}/100`),
      sp.habituates && a.tame > 0.05 ? el('p', { className: 'ai-note' }, t('animal.tame'), ' ', bar(a.tame * 100, '#e0b040')) : null,
      el('div', { className: 'ai-grid' },
        box('weight', kg < 10 ? kg.toFixed(1) : Math.round(kg), t('animal.weight')),
        box('age', Math.floor(yrs), t('animal.ageLabel')),
        box('group', groupN + (leads ? '★' : ''), groupN > 1 ? t('animal.groupOf', { n: groupN }) + (leads ? `, ${t('animal.leader')}` : '') : t('animal.alone')),
        box('kill', a.win || 0, t('animal.kills')),
        box('temp', `${Math.round(lo)}..${Math.round(hi)}`, t('animal.comfort')),
      ));
  } else {
    const K = ANIMAL_LOCI.length;
    content = el('div', { className: 'genome' },
      el('p', { className: 'note', textContent: t('animal.genomeNote') }),
      ...ANIMAL_LOCI.map((l) => {
        const i = LOC[l], x = a.g[i], y = a.g[i + K], e = (x + y) / 2;
        const g = el('span', { className: 'gene' },
          el('i', { className: 'norm' }), el('b', { className: 'allele', style: `left:${(x * 100).toFixed(1)}%` }), el('b', { className: 'allele', style: `left:${(y * 100).toFixed(1)}%` }),
          el('i', { className: 'expr', style: `left:${(e * 100).toFixed(1)}%` }));
        return el('div', { className: 'generow' }, el('span', { textContent: t(`locus.${l}`) }), g, el('small', { textContent: `${(x * 100).toFixed(0)}/${(y * 100).toFixed(0)}` }));
      }));
  }
  body.replaceChildren(head, subline, tabs, content);
  return true;
}

// The tree of life: species, then subspecies nested by parent; extinct ones greyed with a dagger.
export function renderPhylogeny(w, list) {
  const subs = w.state.subs;
  if (!subs.length) { list.replaceChildren(el('li', { textContent: t('phylo.empty') })); return; }
  const year = (tick) => dateOf(tick).year, pop = new Map();
  for (const a of w.animals) if (a.alive) pop.set(a.sub, (pop.get(a.sub) || 0) + 1);
  const node = (s) => {
    const sp = SPECIES[s.sp];
    const meta = s.ext ? t('phylo.extinct', { year: year(s.ext) }) : `${t('phylo.pop', { n: pop.get(s.id) || 0 })}, ${t('phylo.since', { year: year(s.born) })}`;
    const li = el('li', { className: s.ext ? 'extinct' : '' },
      el('span', { className: 'swatch', style: `background:${sp.look[0]};filter:brightness(${(1 + s.hue / 200).toFixed(2)})` }),
      el('b', { textContent: subspeciesName(w, s) + (s.ext ? ' †' : '') }),
      el('small', { textContent: ` ${meta}` + (s.home ? `, ${name('biome', s.home)}` : '') }));
    const ch = subs.filter((c) => c.parent === s.id);
    if (ch.length) li.append(el('ul', {}, ...ch.map(node)));
    return li;
  };
  const roots = subs.filter((s) => s.parent === null);
  list.replaceChildren(...SPECIES.map((sp, i) => roots.filter((s) => s.sp === i)).filter((r) => r.length).flat().map(node));
}
