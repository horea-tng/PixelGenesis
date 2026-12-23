// The windows of trade (section 22): the Trade tab of a town (its treasury and its country's, its ships and carts,
// what it has, wants and pays, its last bargains, and who trades with whom, with the buttons for an agreement or an
// embargo) and the window of a ship or a cart: where it is bound, what is on board, what it has earned.
import { t, name } from './i18n.js';
import { TICKS_PER_DAY, dateOf } from './world.js';
import { oreColors } from './ore_art.js';
import { townById } from './town.js';
import { kingdomById } from './kingdoms.js';
import { tieOf } from './diplomacy.js';
import { TRADED, stock, wanted, priceOf, goldOf, kindOf, fleet, fleetOf, wealthOf, refusal, worth } from './trade.js';
import { shipSprite, artOf } from './ship_art.js';
import { act } from './country_tools.js';
import { el, dl, btn, meter, links } from './inspector_country.js';

export const coins = (n) => el('span', { className: 'coins', title: t('trade.coins') }, el('i', { className: 'coin' }), Math.floor(n + 1e-6).toLocaleString());
const LOOK = { food: '#e2b84a', wood: '#946535', stone: '#989a9a', metal: '#8f99a2', wares: '#c8704a' };
const good = (g) => t(`good.${g}`), lump = (g) => el('i', { className: 'lump', style: `background:${LOOK[g] || oreColors(g)[0]}` });
const load = (o) => Object.entries(o).filter(([, n]) => n >= 1).map(([g, n]) => `${good(g)} ${Math.floor(n)}`).join(', ');
const picture = (w, s) => el('img', { src: shipSprite(artOf(s), kingdomById(w, s.k)?.color || '#b0a080').toDataURL(), className: 'pxi ship', alt: '' });
export const shipTitle = (s) => { const kind = t(`ship.${artOf(s)}`); return s.name ? t('ship.named', { kind, name: s.name }) : kind; };
const doing = (w, s) => t(`voyage.${s.state === 'home' ? 'back' : s.state}${s.trade || s.state === 'port' || s.state === 'held' || s.state === 'sink' ? '' : '.fish'}`, { town: townById(w, s.to)?.name || '', home: townById(w, s.home)?.name || '' });

export function tradeTab(ui, w, b, k) {
  const L = links(ui), g = ui.game, mine = fleetOf(w, b).filter((s) => s.state !== 'sink').sort((x, y) => y.trade - x.trade || y.sea - x.sea || x.id - y.id), rank = w.state.kingdoms.filter((o) => o.alive).map((o) => wealthOf(w, o)).sort((x, y) => y - x), all = wealthOf(w, k);
  const others = w.state.kingdoms.filter((o) => o.alive && o !== k).map((o) => ({ o, T: tieOf(w, k.id, o.id), no: refusal(w, k.id, o.id) })).filter((x) => x.T).sort((x, y) => (y.T.sum || 0) - (x.T.sum || 0));
  return [
    dl([[t('trade.town'), goldOf(b) >= 1 ? coins(goldOf(b)) : t('trade.barter')], b.purse >= 1 && [t('trade.pockets'), coins(b.purse)], [t('trade.country'), el('span', {}, coins(all), ` ${t('trade.rank', { n: rank.indexOf(all) + 1, m: rank.length })}`)], [t('trade.sum'), coins(b.traded || 0)]]),
    el('h5', { textContent: t('trade.fleet') }),
    ...(mine.length ? mine.map((s) => { const a = el('a', { href: '#', className: 'shiprow' }, picture(w, s), el('span', {}, el('b', { textContent: shipTitle(s) }), el('small', { textContent: doing(w, s) + (load(s.cargo) ? `: ${load(s.cargo)}` : '') }))); a.addEventListener('click', (e) => { e.preventDefault(); ui.selectShip(s.id, true); }); return a; }) : [el('p', { className: 'sub', textContent: t('trade.noFleet') })]),
    el('h5', { textContent: t('trade.prices') }),
    el('div', { className: 'goods' }, ...Object.keys(TRADED).filter((q) => stock(b, q) >= 1 || wanted(b, q) >= 1).flatMap((q) => { const p = priceOf(b, q), r = p / TRADED[q][0];
      return [el('span', {}, lump(q), good(q)), el('span', { title: t('trade.has') }, meter(stock(b, q) / Math.max(1, wanted(b, q)), stock(b, q) >= wanted(b, q)), ` ${Math.floor(stock(b, q))}/${Math.ceil(wanted(b, q))}`), el('span', { className: r > 1.25 ? 'dear' : r < 0.8 ? 'cheap' : '', textContent: p.toFixed(1), title: t(r > 1.25 ? 'trade.dear' : r < 0.8 ? 'trade.cheap' : 'trade.fair') })]; })),
    !!b.deals?.length && el('h5', { textContent: t('trade.last') }),
    ...(b.deals || []).map((d) => { const o = townById(w, d.with), when = Math.floor((w.tick - d.t) / TICKS_PER_DAY); return el('div', { className: 'relation deal' }, el('div', {}, o ? L.town(o) : '?', el('small', { textContent: ` · ${t(d.sea ? 'trade.bySea' : 'trade.byLand')} · ${when > 1 ? t('trade.ago', { n: when }) : t(when ? 'trade.yesterday' : 'trade.today')}` })), el('div', { className: 'whys' }, load(d.out) && el('span', { className: 'chip', textContent: `${t('trade.gave')} ${load(d.out)}` }), load(d.back) && el('span', { className: 'chip st-good', textContent: `${t('trade.got')} ${load(d.back)}` }), !!d.coins && el('span', { className: `chip ${d.coins > 0 ? 'st-good' : 'st-bad'}` }, d.coins > 0 ? '+' : '−', coins(Math.abs(d.coins))))); }),
    el('h5', { textContent: t('trade.partners') }),
    ...(others.length ? others.map(({ o, T, no }) => el('div', { className: 'relation' }, el('div', { className: 'rtop' }, L.country(o), T.sum ? coins(T.sum) : el('small', { textContent: t('trade.nothing') })), el('div', { className: 'whys' }, no ? el('span', { className: 'chip st-bad', textContent: t(`trade.no.${no}`) }) : T.pact ? el('span', { className: 'chip st-good', textContent: t('trade.pact') }) : null),
      el('div', { className: 'acts' }, no !== 'war' && !T.pact && btn(t('act.trade'), () => act(g, 'dip_trade', k.id, o.id)), !T.embargo && btn(t('act.embargo'), () => act(g, 'dip_embargo', k.id, o.id), { cls: 'danger' })))) : [el('p', { className: 'sub', textContent: t('trade.alone') })]),
  ];
}
// A ship or a cart: false once it is gone.
export function renderShip(ui, body, id) {
  const w = ui.game.world, s = fleet(w).find((q) => q.id === id), k = s && kingdomById(w, s.k), home = s && townById(w, s.home);
  if (!s || !k || !home) { ui.shipId = null; ui.game.renderer.selectedShip = null; return false; }
  const L = links(ui), to = s.to && townById(w, s.to), d = dateOf(s.built), kind = kindOf(s), row = (x) => Object.entries(x).filter(([, n]) => n >= 1).map(([g, n]) => el('span', { className: 'chip' }, lump(g), `${good(g)} ${Math.floor(n)}`));
  const y = body.scrollTop;
  body.replaceChildren(el('h4', { className: 'khead' }, shipTitle(s)), el('div', { className: 'portrait' }, picture(w, s)), el('p', { className: 'sub', textContent: doing(w, s) }),
    dl([[t('trade.owner'), L.country(k)], [t('trade.home'), L.town(home)], to && [t('trade.bound'), L.town(to)], s.trade && s.purse >= 1 && [t('trade.purse'), coins(s.purse)], s.trade && [t('trade.trips'), s.trips], s.trade && s.earned >= 1 && [t('trade.earned'), coins(s.earned)], [t('trade.speed'), t('trade.tilesDay', { n: Math.round(kind.speed * TICKS_PER_DAY) })], [t('trade.room'), kind.room], [t('trade.built'), t('date.format', { day: d.day, month: t(`month.${d.month}`), year: d.year })]].map((r) => r || null)),
    ...(s.trade ? [el('h5', { textContent: t('trade.cargo') }), el('div', {}, ...(row(s.cargo).length ? [...row(s.cargo), ' ', coins(worth(s.cargo))] : [el('p', { className: 'sub', textContent: t('trade.empty') })]))] : []),
    el('div', { className: 'acts' }, btn(t('act.go'), () => ui.game.camera.centerOn(s.x, s.y)), btn(t('trade.showHome'), () => { ui.game.camera.centerOn(home.campX, home.campY); ui.selectTown(home.id, 'trade'); })));
  body.scrollTop = y; return true;
}
