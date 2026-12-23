// Person inspector (section 22): the person with their gear on top, then tabs for overview, inventory
// (inspector_items.js), body, mind, social, family, skills and the life log. Names of kin and friends are links that select that person. Archived dead people show
// what the archive keeps (name, dates, cause, family, last log lines).
import { CONFIG } from './config.js';
import { SKILLS, BIG_FIVE } from './data.js';
import { t, name } from './i18n.js';
import { dateOf } from './world.js';
import { person, alive, ageOf, lifeAge, kinType, inbreeding, stageOf } from './entities.js';
import { weight, bmi, fatPct, healthOf } from './body.js';
import { moodParts } from './mind.js';
import { opinion } from './social.js';
import { rankOf, jobTitle } from './skills.js';
import { bandOf } from './settlement.js';
import { townById } from './town.js';
import { frontOf } from './front.js';
import { cultureOf } from './culture.js';
import { gearHead, gearTab, itemName } from './inspector_items.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
// status chips: hardship red, ordinary states blue, gifts gold
const STATUS_TONE = { pregnant: 'info', nursing: 'info', asleep: 'info', hungry: 'warn', thirsty: 'warn', cold: 'warn', overheated: 'warn', wet: 'warn', in_pain: 'warn', exhausted: 'warn', inspired: 'good', blessed: 'good', drunk: 'warn' };
const TABS = ['overview', 'gear', 'body', 'mind', 'social', 'family', 'skills', 'log'];
const dl = (rows) => el('dl', {}, ...rows.filter(Boolean).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', {}, typeof v === 'object' ? v : String(v))]));
const bar = (v, color = '#6fbf5a') => el('span', { className: 'bar', title: Math.round(v) }, el('i', { style: `width:${Math.max(0, Math.min(100, v))}%;background:${color}` }));
const fmtDate = (tick) => { const d = dateOf(tick); return t('date.format', { day: d.day, month: t(`month.${d.month}`), year: d.year }); };
export const fullName = (p) => `${p.name.first} ${p.name.last}`.trim();

export function renderPerson(ui, body, id) {
  const w = ui.game.world, p = person(w, id);
  if (!p) { ui.personId = null; return false; }
  const link = (pid) => {
    const o = person(w, pid);
    if (!o) return el('span', { textContent: '?' });
    const a = el('a', { href: '#', textContent: fullName(o) + (o.alive ? '' : ' †'), className: 'plink' });
    a.addEventListener('click', (e) => { e.preventDefault(); ui.selectPerson(pid, true); });
    return a;
  };
  const tab = ui.personTab || 'overview';
  const age = lifeAge((p.alive ? w.tick : p.death) - p.birth);
  const head = el('h4', { textContent: `${fullName(p)}${p.alive ? '' : ' †'}` });
  const sub = el('p', { className: 'sub', textContent: `${t(`sex.${p.sex}${age < 13 ? 'c' : ''}`)}, ${t('unit.years', { n: Math.floor(age) })}` + (p.alive ? `, ${name('stage', stageOf(w, p))}` : `, ${t(`cause.${p.cause}`)}`) });
  if (!p.alive) {
    body.replaceChildren(head, sub, dl([
      [t('person.born'), p.birth < 0 ? t('person.beforeWorld') : fmtDate(p.birth)], [t('person.died'), fmtDate(p.death)], [t('person.cause'), t(`cause.${p.cause}`)],
      p.killer && [t('person.killer'), el('span', {}, link(p.killer), p.slainWith && p.cause !== 'murder' ? ` (${itemName(p.slainWith)})` : '')],
      p.motherId && [t('kin.mother'), link(p.motherId)], p.fatherId && [t('kin.father'), link(p.fatherId)],
      p.children.length && [t('kin.children'), el('span', {}, ...p.children.flatMap((c, k) => (k ? [', ', link(c)] : [link(c)])))],
    ]), logList(w, p));
    return true;
  }
  const tabs = el('div', { className: 'ptabs' }, ...TABS.map((k) => {
    const b = el('button', { textContent: t(`ptab.${k}`), className: k === tab ? 'active small' : 'small' });
    b.addEventListener('click', () => { ui.personTab = k; ui.renderInspector(); });
    return b;
  }));
  let content;
  const band = bandOf(w, p), b = p.body, m = p.mind;
  if (tab === 'overview') {
    const parts = moodParts(p).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 8);
    content = el('div', {},
      dl([
        [t('person.health'), bar(healthOf(p), '#7be07b')], [t('person.mood'), bar(m.mood, '#e0b040')], [t('person.stress'), bar(m.stress, '#c08cff')],
        [t('person.task'), warTask(w, p) || (p.ai.task ? t(`task.${p.ai.task.id}`) : p.age < CONFIG.TODDLER_UNTIL ? t('task.carried') : t('task.idle'))],
        p.host && [t('person.guest'), placeName(w, p.host)],
        [t('person.job'), p.soldier ? t('person.soldier', { kingdom: w.state.kingdoms?.find((k) => k.id === p.soldier.k)?.name || '' }) : p.job ? name('job', jobTitle(p.job, band?.era || 0)) : t('common.none')],
        band && [t('person.band'), band.name + (band.chiefId === p.id ? ` (${t('person.chief')})` : '')],
        [t('person.culture'), cultureOf(w, p.cultureId)?.name || ''],
        m.goal && [t('person.goal'), name('goal', m.goal)],
      ]),
      b.statuses.length ? el('p', { className: 'statuses' }, ...b.statuses.map((s) => el('span', { className: `chip st-${STATUS_TONE[s] || 'bad'}`, textContent: name('status', s) }))) : null,
      el('p', { className: 'traits' }, ...p.traits.map((tr) => el('span', { className: 'chip', textContent: name('trait', tr) }))),
      el('h5', { textContent: t('person.thoughts') }),
      el('ul', { className: 'thoughts' }, ...parts.map(([k, v]) => {
        const [kind, id] = k.split(':');
        const label = kind === 'trait' ? name('trait', id) : kind === 'moodlet' ? name('moodlet', id) : kind === 'need' ? name('need', id) : t('person.focusGood');
        return el('li', { className: v >= 0 ? 'good' : 'bad', textContent: `${v > 0 ? '+' : ''}${v} ${label}` });
      })));
  } else if (tab === 'gear') content = gearTab(ui, w, p, { link, dl, bar, fmtDate }); else if (tab === 'body') {
    content = el('div', {}, dl([
      [t('body.height'), t('unit.cm', { n: Math.round(b.height) })], [t('body.potential'), t('unit.cm', { n: Math.round(b.pot - b.stunt) })],
      [t('body.weight'), t('unit.kg', { n: weight(b).toFixed(1) })], [t('body.bmi'), bmi(b).toFixed(1)], [t('body.fat'), t('unit.pct', { n: fatPct(b).toFixed(1) })],
      [name('need', 'hunger'), bar(b.hunger)], [name('need', 'thirst'), bar(b.thirst, '#4a90d0')], [name('need', 'rest'), bar(b.rest, '#8080c0')],
      [name('need', 'warmth'), bar(b.warmth, '#e08040')], [name('need', 'hygiene'), bar(b.hygiene, '#60b0b0')],
      [t('body.blood'), bar(b.blood, '#b02020')], [t('body.feel'), t('unit.c', { n: (b.air ?? 0).toFixed(0) })],
      [t('body.looks'), `${t(`hair.${p.looks.hair}`)}, ${t(`hairType.${p.looks.hairType}`)}, ${t(`eyes.${p.looks.eyes}`)}`],
      b.preg && [t('status.pregnantDue'), fmtDate(b.preg.due)],
      b.conditions.length && [t('body.conditions'), b.conditions.map((c) => t(`condition.${c}`)).join(', ')],
      [t('body.inbreeding'), (p.f ?? inbreeding(w, p)).toFixed(3)],
    ]),
    el('h5', { textContent: t('body.injuries') }),
    el('ul', {}, ...(b.injuries.length ? b.injuries.map((x) => el('li', { textContent: `${name('part', x.part)}: ${name('injury', x.type)} (${Math.round(x.sev)})${x.bandaged ? ' 🩹' : ''}` })) : [el('li', { textContent: t('common.none') })])),
    el('h5', { textContent: t('body.illness') }),
    el('ul', {}, ...(b.ill.length ? b.ill.map((d) => el('li', { textContent: `${name('disease', d.id)} (${t(d.phase === 'inc' ? 'body.incubating' : 'body.ill')})` })) : [el('li', { textContent: t('common.none') })])),
    b.immune.length ? el('p', { className: 'sub', textContent: `${t('body.immune')}: ${[...new Set(b.immune)].map((d) => name('disease', d)).join(', ')}` }) : null);
  } else if (tab === 'mind') {
    const facets = Object.entries(m.facets).sort((x, y) => Math.abs(y[1] - 50) - Math.abs(x[1] - 50)).slice(0, 6);
    const values = Object.entries(m.values).sort((x, y) => y[1] - x[1]).slice(0, 5);
    content = el('div', {},
      el('h5', { textContent: t('mind.bigFive') }), dl(BIG_FIVE.map((f) => [name('big', f), bar(m.big[f], '#7aa0e0')])),
      el('h5', { textContent: t('mind.facets') }), dl(facets.map(([f, v]) => [name('facet', f), t(v >= 50 ? 'mind.high' : 'mind.low')])),
      el('h5', { textContent: t('mind.values') }), el('p', { textContent: values.map(([v]) => name('value', v)).join(', ') }),
      el('h5', { textContent: t('mind.personal') }),
      dl(Object.entries(m.personal).sort((x, y) => y[1].weight - x[1].weight).slice(0, 6).map(([k, v]) => [`${name('pneed', k)} (${v.weight})`, bar(v.met, '#c0a040')])),
      dl([[t('mind.focus'), Math.round(m.focus)], [t('mind.orientation'), t(`orientation.${m.orientation}`)], m.fears.length && [t('mind.fears'), m.fears.map((f) => name('fear', f)).join(', ')],
        m.emotion && [t('mind.emotion'), name('emotion', m.emotion)]]),
      el('h5', { textContent: t('mind.needs') }), dl(Object.entries(m.needs).map(([k, v]) => [name('need', k), bar(v, '#a0c060')])));
  } else if (tab === 'social') {
    const rels = [...p.rel.keys()].map((oid) => alive(w, oid)).filter(Boolean).map((o) => [o, opinion(w, p, o)]).sort((x, y) => Math.abs(y[1].total) - Math.abs(x[1].total)).slice(0, 12);
    const known = w.state.secrets.filter((s) => s.knownBy.includes(p.id) && s.owner !== p.id);
    content = el('div', {},
      dl([[t('social.renown'), Math.round(p.renown)], [t('social.notoriety'), Math.round(p.notoriety)], p.affairWith && alive(w, p.affairWith) && [t('social.lover'), link(p.affairWith)]]),
      el('h5', { textContent: t('social.relations') }),
      el('ul', { className: 'rels' }, ...rels.map(([o, op]) => {
        const k = kinType(w, p, o), r = p.rel.get(o.id);
        return el('li', { title: op.parts.map(([pk, v]) => `${t(`op.${pk.split(':')[0]}`)}${pk.includes(':') ? ` (${pk.split(':')[1]})` : ''}: ${v > 0 ? '+' : ''}${Math.round(v)}`).join('\n') },
          link(o.id), ` ${op.total > 0 ? '+' : ''}${Math.round(op.total)}`, k ? ` · ${t(`kin.${k}`)}` : '', r?.labels.includes('lover') ? ' ❤' : '');
      })),
      known.length ? el('h5', { textContent: t('social.secrets') }) : null,
      known.length ? el('ul', {}, ...known.slice(-6).map((s) => el('li', {}, link(s.owner), `: ${name('secret', s.type)}`))) : null);
  } else if (tab === 'family') {
    const sibs = p.motherId || p.fatherId ? [...new Set([...(person(w, p.motherId)?.children || []), ...(person(w, p.fatherId)?.children || [])])].filter((c) => c !== p.id) : [];
    const list = (ids) => (ids.length ? el('span', {}, ...ids.flatMap((c, k) => (k ? [', ', link(c)] : [link(c)]))) : t('common.none'));
    content = dl([
      [t('kin.mother'), p.motherId ? link(p.motherId) : t('common.unknown')], [t('kin.father'), p.fatherId ? link(p.fatherId) : t('common.unknown')],
      p.legalFatherId && p.legalFatherId !== p.fatherId && ui.game.debugTruth && [t('kin.legalFather'), link(p.legalFatherId)],
      p.adoptedBy && [t('kin.adoptedBy'), link(p.adoptedBy)],
      [t('kin.spouse'), p.spouseId ? link(p.spouseId) : t('common.none')],
      p.exSpouses.length && [t('kin.exSpouses'), list(p.exSpouses)],
      [t('kin.children'), list(p.children)], [t('kin.siblings'), list(sibs)],
    ]);
  } else if (tab === 'skills') {
    const rows = SKILLS.map((s, i) => [s, p.skills[i]]).filter(([, v]) => v >= 0.5).sort((x, y) => y[1] - x[1]);
    content = rows.length ? dl(rows.map(([s, v]) => [name('skill', s), `${v.toFixed(1)} · ${name('rank', rankOf(v))}`])) : el('p', { textContent: t('skills.none') });
  } else content = logList(w, p);
  body.replaceChildren(head, sub, gearHead(ui, w, p), tabs, content);
  return true;
}

// The town that took them in, or the camp they pitched where no town would.
const placeName = (w, id) => { const b = townById(w, id); return b?.fled ? t('place.camp') : b?.name || ''; };
// What the war has someone do, or null.
function warTask(w, p) {
  const home = townById(w, p.bandId), s = p.soldier, f = s && frontOf(w, s.f), town = f && townById(w, f.to)?.name;
  if (p.trek && !p.ai.carriedBy) return p.trek > 0 ? t('task.trek', { town: placeName(w, home?.refuge?.to) }) : t('task.trek_home', { town: home?.name });
  if (p.move) return t('task.move', { town: home?.name });
  if (!f) return null;
  if (s.o) return t(s.o === 'home' ? 'task.from_front' : 'task.to_front');
  if (f.state === 'muster' && s.side === 'a') return t('task.muster');
  if (f.state === 'march' && s.side === 'a') return t('task.march', { town });
  if (s.leap === 1 || s.leap === 2) return t('task.ride', { town });
  if (f.state === 'withdraw' && s.side === 'a') return t('task.fallback', { town });
  if (s.gun) return t('task.gun', { engine: t(`engine.${s.gun.e}`) });
  return t(s.side === 'a' && (f.state === 'charge' || f.state === 'take') ? 'task.storm' : 'task.line', { town });
}
function logList(w, p) {
  return el('ul', { className: 'plog' }, ...p.log.slice().reverse().slice(0, 25).map((e) => {
    const params = { ...e.params };
    for (const k of ['child', 'spouse', 'by', 'who', 'with', 'victim', 'owner']) if (params[k]) params[k] = (() => { const o = person(w, params[k]); return o ? fullName(o) : '?'; })();
    if (params.cause) params.cause = t(`cause.${params.cause}`);
    if (params.trait) params.trait = name('trait', params.trait);
    if (params.moodlet) params.moodlet = name('moodlet', params.moodlet);
    if (params.secret) params.secret = name('secret', params.secret);
    if (params.part) params.part = name('part', params.part);
    if (params.type) params.type = name('injury', params.type);
    if (params.kind) params.kind = t(`break.${params.kind}`);
    if (params.item) params.item = itemName(params.item);
    if (params.mineral) params.mineral = name('mineral', params.mineral).toLowerCase();
    if (params.what) params.what = t(`building.${params.what}`);
    const d = dateOf(e.tick);
    return el('li', {}, el('time', { textContent: `${d.year}/${d.month + 1} ` }), t(`log.${e.key}`, params));
  }));
}
export { ageOf };
