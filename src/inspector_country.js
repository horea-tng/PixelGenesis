// The window of a town and its country (section 22), opened by a click on their land: the town (people, store,
// armoury, explorers), the country (ruler, age and what the next one still needs, policy), diplomacy (wars,
// alliance, what it thinks of every other country and why, with the buttons to change it) and the ground under
// the click. Also the list of all countries.
import { CONFIG } from './config.js';
import { t, name } from './i18n.js';
import { TICKS_PER_DAY } from './world.js';
import { alive } from './entities.js';
import { fullName } from './inspector_person.js';
import { itemName } from './inspector_items.js';
import { itemURL } from './item_art.js';
import { oreColors } from './ore_art.js';
import { BUILDINGS, ERAS, STAGES, buildingsOf, eraOf, stageOf } from './town.js';
import { nextAge } from './ages.js';
import { landCap } from './land.js';
import { townById } from './town.js';
import { fronts, men, levyOf } from './front.js';
import { lineOf } from './line.js';
import { isAway } from './refuge.js';
import { jobTitle } from './skills.js';
import { GOODS, target } from './materials.js';
import { kingdomById, townsIn, able } from './kingdoms.js';
import { POLICIES, opinion, warsOf, warOf, allianceOf, allied, rulerOf, peopleOf, powerOf, truceDays, inTouch, setPolicy, nudge, moveCapital } from './diplomacy.js';
import { act, breakPact, expandNow } from './country_tools.js';
import { tradeTab, coins } from './inspector_trade.js';
import { wealthOf } from './trade.js';

export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
export const dl = (rows) => el('dl', {}, ...rows.filter(Boolean).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', {}, typeof v === 'object' ? v : String(v))]));
export const btn = (text, fn, o = {}) => { const b = el('button', { textContent: text, className: `small ${o.cls || ''}`, title: o.title || '' }); b.disabled = !!o.off; b.addEventListener('click', fn); return b; };
export const meter = (f, ok) => el('span', { className: `need ${ok ? 'ok' : ''}` }, el('i', { style: `width:${Math.round(Math.min(1, f) * 100)}%` }), el('b', { textContent: `${Math.round(Math.min(1, f) * 100)}%` }));
const dot = (color) => el('span', { className: 'kdot', style: `background:${color}` });
const TABS = ['town', 'trade', 'country', 'diplomacy', 'tile'];

export function links(ui) {
  const w = ui.game.world, a = (text, fn, cls = 'plink') => { const e = el('a', { href: '#', textContent: text, className: cls }); e.addEventListener('click', (ev) => { ev.preventDefault(); fn(); }); return e; };
  return {
    person: (p) => (p ? a(fullName(p), () => ui.selectPerson(p.id, true)) : t('country.noRuler')),
    town: (b) => a(b.fled ? t('place.camp') : b.name, () => { ui.game.camera.centerOn(b.campX, b.campY); if (!b.fled) ui.selectTown(b.id, 'town'); }),
    country: (k) => el('span', { className: 'kname' }, dot(k.color), a(k.name, () => { const b = w.state.bands.find((o) => o.id === k.capital); if (b) { ui.game.camera.centerOn(b.campX, b.campY); ui.selectTown(b.id, 'country'); } })),
  };
}

export function renderTown(ui, body, id) {
  const w = ui.game.world, b = w.state.bands.find((o) => o.id === id), k = b && kingdomById(w, b.kingdom);
  if (!b || !k || !b.settled || !b.members.length) { ui.townId = null; return false; }
  const tab = TABS.includes(ui.townTab) && (ui.townTab !== 'tile' || ui.inspected) ? ui.townTab : 'country', L = links(ui), redraw = () => ui.renderInspector();
  const head = el('h4', { className: 'khead' }, dot(k.color), tab === 'town' || tab === 'trade' || tab === 'tile' ? b.name : k.name), sub = el('p', { className: 'sub', textContent: `${t(`stage.${STAGES[stageOf(w, b)]}`)} · ${t('town.era', { era: t(`era.${ERAS[eraOf(b)]}`) })}` });
  const tabs = el('div', { className: 'ptabs' }, ...TABS.filter((x) => x !== 'tile' || ui.inspected).map((x) => btn(t(`ctab.${x}`), () => { ui.townTab = x; redraw(); }, { cls: x === tab ? 'active' : '' })));
  const content = tab === 'town' ? townTab(ui, w, b, k, L) : tab === 'trade' ? tradeTab(ui, w, b, k) : tab === 'country' ? countryTab(ui, w, b, k, L, redraw) : tab === 'diplomacy' ? diplomacyTab(ui, w, k, L, redraw) : ui.tileInfo(...ui.inspected);
  const y = body.scrollTop; body.replaceChildren(head, sub, tabs, ...content.filter(Boolean)); body.scrollTop = y;
  return true;
}
function townTab(ui, w, b, k, L) {
  const g = ui.game, folk = b.members.map((i) => alive(w, i)).filter(Boolean), n = folk.length, jobs = {}, homes = buildingsOf(w, b).filter((q) => q.built && BUILDINGS[q.type].home).length;
  for (const p of folk) if (p.job) jobs[p.job] = (jobs[p.job] || 0) + 1;
  // what the town builds with: what lies in the store and how much of it there should be, what it saves up for, what is being built
  const good = (g) => (g === 'stone' ? name('mineral', g).toLowerCase() : t(`ctown.${g}`)), sum = (list) => GOODS.map((g, k) => list[k] >= 1 && `${good(g)} ${Math.floor(list[k])}`).filter(Boolean).join(', ') || '0';
  const ores = Object.entries(b.ores || {}).filter(([, v]) => v >= 1), goal = b.goal, sites = {}; for (const q of buildingsOf(w, b)) if (!q.built || q.up) sites[q.up || q.type] = (sites[q.up || q.type] || 0) + 1;
  const part = goal && Math.min(...goal.cost.map((v, i) => (v ? (b[GOODS[i]] || 0) / v : 1)));
  const ex = folk.filter((p) => p.job === 'explorer'), arms = {};
  for (const it of b.armory || []) { const key = `${it.type}|${it.mat}`; (arms[key] ||= { it, n: 0 }).n++; }
  const shelf = Object.values(arms).sort((x, y) => y.n - x.n).slice(0, 14);
  return [
    dl([
      [t('country.people'), n], [t('ctown.homes'), homes], [t('ctown.food'), t('ctown.days', { n: Math.floor(b.store / (n * CONFIG.BAND_KCAL_PER_HEAD_DAY)) })],
      [t('ctown.mined'), Math.floor(b.mined || 0)], [t('country.land'), t('ctown.held', { n: b.land?.length || 0, m: landCap(w, b) })],
      [t('ctown.explorers'), ex.length ? el('span', {}, ...ex.flatMap((p, i) => (i ? [', ', L.person(p)] : [L.person(p)]))) : t('ctown.none')],
      folk.some((p) => p.soldier) && [t('ctown.soldiers'), folk.filter((p) => p.soldier).length],
      b.refuge ? [t('ctown.away'), b.refuge.to ? el('span', {}, `${t('ctown.awayTo', { n: folk.filter((p) => isAway(w, p)).length, m: n })} `, L.town(townById(w, b.refuge.to) || b)) : t('ctown.awayIn')] : b.alarm && [t('ctown.danger'), frontText(w, fronts(w).find((f) => f.id === b.alarm.f))],
      w.people.some((p) => p.host === b.id) && [t('ctown.guests'), w.people.filter((p) => p.host === b.id).length],
    ]),
    el('h5', { textContent: t('ctown.stock') }),
    dl(GOODS.map((g, i) => [good(g), el('span', { title: t('ctown.stockTip') }, meter((b[g] || 0) / target(b, i), (b[g] || 0) >= target(b, i)), el('span', { className: 'amount', textContent: t('ctown.of', { n: Math.floor(b[g] || 0), m: Math.ceil(target(b, i)) }) }))])),
    !!ores.length && el('div', { className: 'chips' }, ...ores.map(([m, v]) => el('span', { className: 'chip' }, el('i', { className: 'lump', style: `background:${oreColors(m)[0]}` }), `${name('mineral', m).toLowerCase()} ${Math.floor(v)}`))),
    el('h5', { textContent: t('ctown.building') }),
    goal && dl([[t(goal.redo ? 'ctown.goalRedo' : 'ctown.goal', { what: t(`building.${goal.type}`) }), el('span', {}, meter(part, part >= 1), ` ${GOODS.map((g, i) => goal.cost[i] && `${good(g)} ${Math.floor(Math.min(goal.cost[i], b[g] || 0))}/${goal.cost[i]}`).filter(Boolean).join(', ')}`)]]),
    Object.keys(sites).length ? el('div', {}, ...Object.entries(sites).map(([q, c]) => el('span', { className: 'chip', textContent: `${t(`building.${q}`)}${c > 1 ? ` ${c}` : ''}` }))) : !goal && el('p', { className: 'sub', textContent: t('ctown.idle') }),
    b.got && dl([[t('ctown.got'), sum(b.got)], b.bought && [t('trade.bought'), sum(b.bought)], b.sold && [t('trade.sold'), sum(b.sold)], b.used && [t('ctown.used'), sum(b.used)]]),
    el('h5', { textContent: t('ctown.jobs') }), el('div', {}, ...Object.entries(jobs).sort((x, y) => y[1] - x[1]).map(([j, c]) => el('span', { className: 'chip', textContent: `${name('job', jobTitle(j, eraOf(b)))} ${c}` }))),
    el('h5', { textContent: t('ctown.armory') }), shelf.length ? el('div', { className: 'shelf' }, ...shelf.map(({ it, n: c }) => el('span', { className: 'shelfitem', title: itemName(it) }, el('img', { src: itemURL(it.type, it.mat, k.color, 2), className: 'pxi', alt: '' }), c > 1 ? el('b', { textContent: c }) : ''))) : el('p', { className: 'sub', textContent: t('ctown.empty') }),
    el('div', { className: 'acts' }, btn(t('act.go'), () => g.camera.centerOn(b.campX, b.campY)), k.capital !== b.id && btn(t('act.capital'), () => { moveCapital(w, b); ui.toast(t('toast.capital', { a: b.name })); ui.renderInspector(); })),
  ];
}
// How many of its men who can fight are soldiers now, or would be: every country calls up a share of them (front.js).
function army(w, k) {
  const folk = townsIn(w, k).flatMap((b) => b.members.map((id) => w.byId.get(id))).filter((p) => p?.alive), m = folk.filter((p) => p.soldier || able(w, p)).length;
  return warsOf(w, k.id).length ? t('country.armyWar', { n: folk.filter((p) => p.soldier).length, m }) : t('country.armyPeace', { m, p: Math.round(levyOf(k) * 100) });
}
function countryTab(ui, w, b, k, L, redraw) {
  const g = ui.game, towns = townsIn(w, k).sort((x, y) => (y.id === k.capital) - (x.id === k.capital) || y.members.length - x.members.length), a = nextAge(w, k);
  let tiles = 0; if (w.terr) for (const o of w.terr.owner) if (o === k.id) tiles++;
  return [
    dl([[t('country.ruler'), L.person(rulerOf(w, k))], [t('country.people'), peopleOf(w, k)], [t('country.army'), army(w, k)], [t('country.power'), powerOf(w, k)], [t('trade.country'), coins(wealthOf(w, k))], [t('country.land'), t('country.tiles', { n: tiles })], [t('country.era'), t(`era.${ERAS[k.era || 0]}`)],
      [t('country.towns'), el('span', {}, ...towns.flatMap((o, i) => [i ? ', ' : '', L.town(o), o.id === k.capital ? ` (${t('country.capital')})` : ''])) ]]),
    el('h5', { textContent: a ? t('country.next', { era: t(`era.${ERAS[a.to]}`) }) : t('country.last') }),
    a && dl([
      [t('next.know'), meter(a.know, a.know >= 1)], [t('next.homes'), meter(a.homes, a.homes >= CONFIG.UPTAKE)], [t('next.gear'), meter(a.gear, a.gear >= CONFIG.UPTAKE)],
      a.ore && [t('next.ore', { mineral: name('mineral', a.ore).toLowerCase() }), t(a.found ? 'next.found' : 'next.missing')], !a.stage && [t('next.stage', { stage: t(`stage.${STAGES[a.needStage]}`) }), t('next.no')],
    ]),
    el('h5', {}, `${t('country.policy')} `, el('small', { textContent: t(k.policyBy === 'player' ? 'country.byYou' : 'country.byRuler') })),
    el('div', { className: 'acts' }, ...POLICIES.map((p) => btn(t(`policy.${p}`), () => { setPolicy(w, k, p); redraw(); }, { cls: k.policy === p ? 'active' : '', title: t(`policy.${p}.desc`) })), k.policyBy === 'player' && btn(t('act.free'), () => { k.policyBy = 'ruler'; redraw(); })),
    el('p', { className: 'sub', textContent: t(`policy.${k.policy || 'balanced'}.desc`) }),
    el('div', { className: 'acts' }, btn(t('act.expand'), () => expandNow(g, k), { cls: 'primary' }), btn(t('act.settlers'), () => { g.selectTool('land_settlers'); ui.toast(t('tool.land_settlers.desc')); })),
  ];
}
const frontText = (w, f) => (f ? t(`front.${f.state === 'home' ? 'regroup' : f.state}`, { a: kingdomById(w, f.a)?.name, d: kingdomById(w, f.d)?.name, town: townById(w, f.to)?.name }) : '');
// The fronts of a war: what happens there now, how both sides stand and what their generals mean to do.
function frontRows(ui, w, x) {
  return fronts(w).filter((f) => f.war === x.id && f.state !== 'home').map((f) => {
    const side = (s, K) => {
      const l = men(w, f, s), guns = l.filter((p) => p.soldier.gun).length, riders = l.filter((p) => p.soldier.m).length, cars = l.some((p) => p.soldier.m === 'chariot'), air = (f.air?.[s] || []).reduce((n, m) => n + m.n, 0), plan = s === 'a' ? f.plan && t(`plan.${f.plan}`) : f.guard && t(`guard.${f.guard}`);
      return el('small', { className: 'side' }, dot(K.color), [t('front.side', { n: l.length, lost: f[`l${s}`], m: Math.max(0, Math.round(f[`m${s}`])) }), riders && t(cars ? 'front.chariots' : 'front.riders', { n: riders }), guns && t('front.guns', { n: guns }), air && t('front.air', { n: air }), plan && t('front.wants', { plan })].filter(Boolean).join(' · '));
    };
    return el('div', { className: 'front' }, el('div', { textContent: frontText(w, f) }), side('a', kingdomById(w, f.a)), side('d', kingdomById(w, f.d)), btn(t('act.go'), () => { const q = lineOf(w, f, f.state === 'muster' ? 'a' : 'd'); ui.game.camera.centerOn(q.x, q.y); }));
  });
}
function diplomacyTab(ui, w, k, L, redraw) {
  const g = ui.game, wars = warsOf(w, k.id), pact = allianceOf(w, k.id), days = (x) => Math.floor((w.tick - x.start) / TICKS_PER_DAY);
  const others = w.state.kingdoms.filter((o) => o.alive && o !== k && (inTouch(w, k, o) || warOf(w, k.id, o.id) || allied(w, k.id, o.id))).map((o) => ({ o, mine: opinion(w, k, o), theirs: opinion(w, o, k).total })).sort((x, y) => x.mine.total - y.mine.total);
  return [
    el('h5', { textContent: t('country.wars') }),
    ...(wars.length ? wars.map((x) => { const foe = x.a === k.id ? x.b : x.a, F = kingdomById(w, foe); return el('div', { className: 'warcard' }, el('div', {}, L.country(F), el('small', { textContent: ` ${t('war.since', { n: days(x) })}${x.why ? ` · ${t(`why.${x.why}`)}` : ''}` })), x.dead && el('small', { className: 'score', textContent: t('war.score', { d1: x.dead[k.id], d2: x.dead[foe], l1: x.land[k.id], l2: x.land[foe], t1: x.towns[k.id], t2: x.towns[foe] }) }), ...frontRows(ui, w, x), btn(t('act.peace'), () => act(g, 'dip_peace', k.id, foe))); }) : [el('p', { className: 'sub', textContent: t('country.atPeace') })]),
    el('h5', { textContent: pact ? t('country.pact', { name: pact.name }) : t('country.noPact') }),
    pact && el('div', { className: 'pact' }, ...pact.members.filter((m) => m !== k.id).map((m) => L.country(kingdomById(w, m))), btn(t('act.break'), () => breakPact(g, k))),
    el('h5', { textContent: t('country.others') }),
    ...(others.length ? others.map(({ o, mine, theirs }) => {
      const war = warOf(w, k.id, o.id), friend = allied(w, k.id, o.id), truce = truceDays(w, k.id, o.id), tone = mine.total > 15 ? 'good' : mine.total < -15 ? 'bad' : '';
      return el('div', { className: 'relation' },
        el('div', { className: 'rtop' }, L.country(o), el('span', { className: `opinion ${tone}`, textContent: (mine.total > 0 ? '+' : '') + mine.total }), el('small', { textContent: t('country.they', { n: (theirs > 0 ? '+' : '') + theirs }) })),
        el('div', { className: 'whys' }, ...mine.parts.slice(0, 4).map((p) => el('span', { className: `chip ${p.v > 0 ? 'st-good' : 'st-bad'}`, textContent: `${t(`op.${p.id}`)} ${p.v > 0 ? '+' : ''}${p.v}` })), !!truce && !war && el('span', { className: 'chip st-info', textContent: t('country.truce', { n: truce }) })),
        el('div', { className: 'acts' }, war ? btn(t('act.peace'), () => act(g, 'dip_peace', k.id, o.id)) : btn(t('act.war'), () => act(g, 'dip_war', k.id, o.id), { cls: 'danger' }), !friend && btn(t('act.ally'), () => act(g, 'dip_ally', k.id, o.id)),
          btn(t('act.gift'), () => { nudge(w, k.id, o.id, CONFIG.NUDGE); redraw(); }), btn(t('act.insult'), () => { nudge(w, k.id, o.id, -CONFIG.NUDGE); redraw(); })));
    }) : [el('p', { className: 'sub', textContent: t('country.alone') })]),
  ];
}
// All countries, the biggest first.
export function renderCountries(ui, body) {
  const w = ui.game.world, L = links(ui), list = (w.state.kingdoms || []).filter((k) => k.alive).map((k) => [peopleOf(w, k), k]).sort((a, b) => b[0] - a[0]);
  body.replaceChildren(el('h4', { textContent: t('countries.title') }), ...(list.length ? list.map(([n, k]) => el('div', { className: 'relation' },
    el('div', { className: 'rtop' }, L.country(k), el('span', { className: 'opinion', textContent: n }), coins(wealthOf(w, k)), el('small', { textContent: t(`era.${ERAS[k.era || 0]}`) })),
    el('div', { className: 'whys' }, ...warsOf(w, k.id).map((x) => el('span', { className: 'chip st-bad', textContent: `${t('act.war')}: ${kingdomById(w, x.a === k.id ? x.b : x.a)?.name}` })), allianceOf(w, k.id) && el('span', { className: 'chip st-good', textContent: t('country.pact', { name: allianceOf(w, k.id).name }) }), el('span', { className: 'chip', textContent: `${t('country.towns')} ${townsIn(w, k).length}` }), el('span', { className: 'chip', textContent: t(`policy.${k.policy || 'balanced'}`) })))) : [el('p', { textContent: t('countries.none') })]));
  return true;
}
