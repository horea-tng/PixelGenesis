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
    content = dl([
      [t('animal.state'), t(`astate.${a.st}`)],
      [t('animal.weight'), t('unit.kg', { n: kgOf(w, a) < 10 ? kgOf(w, a).toFixed(1) : Math.round(kgOf(w, a)) })],
      [t('animal.reserve'), bar(a.res * 100, '#7be07b')], [t('animal.thirst'), bar(a.thirst * 100, '#4a90d0')],
      [t('animal.group'), groupN > 1 ? t('animal.groupOf', { n: groupN }) + (leads ? `, ${t('animal.leader')}` : '') : t('animal.alone')],
      a.preg && [name('status', 'pregnant'), t('animal.pregnant', { n: a.preg.n, d: daysLeft.toFixed(1) })],
      ownerLink && [t('animal.owner'), ownerLink],
      sp.habituates && a.tame > 0.05 && [t('animal.tame'), bar(a.tame * 100, '#e0b040')],
      [t('animal.comfort'), t('animal.comfortRange', { lo: Math.round(lo), hi: Math.round(hi) })],
      !isAdult(w, a) && [name('stage', 'child'), ''],
    ]);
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
