// The inventory in the person window (sections 13 and 22), WorldBox style. On top, on every tab, the person
// as they look now with a slot beside them for each thing worn or held, edged in the colour of its quality.
// The Inventory tab shows what the gear does for them, the card of the picked item (quality, power, wear,
// special properties, maker, place and date, kills, earlier owners) and what is in the bag.
import { ITEM_TYPES as TYPES, QUALITIES, MINERALS } from './data.js';
import { t, name, getLanguage } from './i18n.js';
import { SLOTS, power, blowOf, guardOf, reachOf, paceOf } from './items.js';
import { homeOf } from './town.js';
import { itemURL } from './item_art.js';
import { oreColors } from './ore_art.js';
import { drawPortrait } from './sprites.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); return e; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// "Iron sword"; the material is left out where there is only one it can be made of.
const kindName = (it) => cap(TYPES[it.type].plain || TYPES[it.type].mats.length === 1 ? name('item', it.type) : t('item.of', { type: name('item', it.type), mat: name('mat', it.mat) }));
export const itemName = (it) => (it.name ? t(`iname.${it.name.k}`, it.name) : kindName(it));
const pic = (it, scale, flag) => el('img', { src: itemURL(it.type, it.mat, flag, scale), alt: '', className: 'pxi', draggable: false });
const GHOST = { weapon: 'sword', shield: 'shield', helmet: 'helmet', armor: 'cuirass', boots: 'boots', ring: 'ring', amulet: 'amulet', tool: 'hammer' }; // the faint shape in an empty slot

export function gearHead(ui, w, p) {
  const cv = el('canvas', { width: 84, height: 108, className: 'gear-face' }), g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  const flag = drawPortrait(g, w, p, 42, 96, 6);
  const slots = SLOTS.map((slot) => {
    const it = p.gear[slot], tip = `${t(`slot.${slot}`)}: ${it ? `${itemName(it)} (${name('quality', QUALITIES[it.q].id)})` : t('item.empty')}`;
    const b = el('button', { className: `slot ${it ? `q${it.q}` : 'none'}${ui.personTab === 'gear' && it && ui.gearSlot === slot ? ' on' : ''}`, title: tip, ariaLabel: tip }, it ? pic(it, 3, flag) : pic({ type: GHOST[slot], mat: 'iron' }, 3, null));
    b.addEventListener('click', () => { ui.personTab = 'gear'; ui.gearSlot = slot; ui.renderInspector(); document.querySelector('.item-card')?.scrollIntoView({ block: 'nearest' }); });
    return b;
  });
  return el('div', { className: 'gear-top' }, cv, el('div', { className: 'slots' }, ...slots));
}

export function gearTab(ui, w, p, { link, dl, bar, fmtDate }) {
  const box = (type, v, title) => el('div', { className: 'gear-box', title }, el('img', { src: itemURL(type, 'steel', null, 2), alt: title, className: 'pxi' }), el('b', { textContent: v }));
  const num = (v) => v.toLocaleString(getLanguage()), pct = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
  const slot = p.gear[ui.gearSlot] ? ui.gearSlot : SLOTS.find((s) => p.gear[s]), it = slot && p.gear[slot];
  return el('div', { className: 'gear' },
    el('div', { className: 'gear-stats' },
      box('sword', num(Math.round(blowOf(p) * 10)), t('gear.attack')), box('shield', `${Math.round(guardOf(p) * 100)}%`, t('gear.guard')), box('bow', num(Math.round(reachOf(p))), t('gear.reach')),
      box('boots', pct(paceOf(p) - 1), t('gear.pace')), box('skull', num(p.kills), t('gear.kills'))),
    it ? card(it, { link, dl, bar, fmtDate, num }) : el('p', { className: 'sub', textContent: t('item.nothing') }),
    el('h5', { textContent: t('gear.bag') }), bag(w, p, dl, num));
}

function card(it, { link, dl, bar, fmtDate, num }) {
  const T = TYPES[it.type], P = power(it), before = it.owners.slice(0, -1).filter((id, k, a) => a.indexOf(id) === k).reverse(), stop = ['shield', 'helmet', 'armor', 'boots'].includes(T.slot);
  return el('div', { className: `item-card q${it.q}` },
    el('div', { className: 'item-title' }, pic(it, 4, null), el('div', {}, el('b', { textContent: itemName(it) }), it.name ? el('span', { textContent: kindName(it) }) : null, el('span', { className: 'quality', textContent: name('quality', QUALITIES[it.q].id) }))),
    dl([
      T.slot === 'weapon' && [t('item.attack'), num(Math.round(P * 10))],
      T.slot === 'weapon' && [t('item.reach'), t('item.tiles', { n: num(Math.round(T.reach || 1.6)) })],
      stop && [t('item.guard'), t('item.guardOf', { n: num(Math.round(P * 100)) })],
      T.slot === 'tool' && it.type !== 'toy' && P > 1.02 && [t('item.work'), t('item.workOf', { n: num(Math.round((P - 1) * 100)) })],
      T.slot !== 'ring' && T.slot !== 'amulet' && [t('item.wear'), bar(it.dur * 100, it.dur > 0.5 ? '#7be07b' : it.dur > 0.25 ? '#e0b040' : '#e2493b')],
      it.mods.length && [t('item.mods'), el('span', {}, ...it.mods.flatMap((m, k) => [k ? el('br') : null, name('mod', m)]))],
      T.slot === 'weapon' && [t('item.kills'), num(it.kills)],
      [t('item.maker'), it.by ? link(it.by) : t('item.unknown')], it.town && [t('item.town'), it.town], [t('item.date'), fmtDate(it.tick)],
      before.length && [t('item.before'), el('span', {}, ...before.flatMap((id, k) => (k ? [', ', link(id)] : [link(id)])))],
    ]));
}

const FOOD = { hunt: 'meat', fish: 'fish', forage: 'berries' }, LOAD = { firewood: 'log', build: 'plank' }; // what the food and the load look like
function bag(w, p, dl, num) {
  const food = Math.round(p.inventory.food), task = p.ai.task, back = task?.phase === 'back' ? task.id : null, load = LOAD[back] || (task?.id === 'build' && task.phase === 'go' && p.id & 1 ? 'plank' : null), home = homeOf(w, p), { ore, timber } = p.inventory;
  const thing = (type, label) => el('div', { className: 'gear-box' }, el('img', { src: itemURL(type, 'wood', null, 2), alt: '', className: 'pxi' }), el('b', { textContent: label }));
  const stone = ore && el('div', { className: 'gear-box' }, el('i', { className: 'lump', style: `background:${oreColors(MINERALS[ore.m].id)[0]}` }), el('b', { textContent: `${name('mineral', MINERALS[ore.m].id).toLowerCase()} ${num(Math.round(ore.n))}` })); // what they bring home for the town
  return el('div', {}, food > 0 || load || timber || ore ? el('div', { className: 'bag' }, food > 0 ? thing(FOOD[back] || 'bread', t('gear.foodOf', { n: num(food) })) : null, load ? thing(load, t(`load.${load}`)) : null, timber ? thing('log', `${t('ctown.wood')} ${num(Math.round(timber))}`) : null, stone) : el('p', { className: 'sub', textContent: t('gear.bagEmpty') }),
    dl([[t('gear.home'), home ? t(`building.${home.type}`) : t('gear.noHome')]]));
}
