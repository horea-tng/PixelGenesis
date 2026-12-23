// The player's hand on the countries (the Civilizations tab): a click tells which country is meant, two clicks
// which two; the border is pulled and cut with the brush. What the clicks do is in diplomacy.js.
import { CONFIG } from './config.js';
import { t } from './i18n.js';
import { kingdomById, kingdomOf, townsIn } from './kingdoms.js';
import { holder } from './land.js';
import { sendSettlers } from './settlement.js';
import { tradePact, embargo } from './trade.js';
import { declareWar, makePeace, warOf, ally, allied, allianceOf, leaveAlliance, unite, rebel, expand, nudge, paintLand } from './diplomacy.js';

export const ARROW = { dip_war: '#e8453a', dip_peace: '#f4f2ea', dip_ally: '#5ac8ff', dip_unite: '#ffd25a', dip_trade: '#7be07b', dip_embargo: '#ff9a3c' }; // the tools that take two countries, and the colour of their arrow
const TWO = ARROW;
export const LAND_BRUSHES = new Set(['land_give', 'land_cut']);
export const isCountryTool = (id) => id?.startsWith('dip_') || id === 'land_expand' || id === 'land_settlers';

// The town meant by a click: whose land it is, else the town whose streets are near.
export function townAt(w, x, y) {
  const b = holder(w, x, y);
  if (b?.kingdom && b.settled) return b;
  return w.state.bands.filter((o) => o.settled && o.kingdom && Math.hypot(o.campX - x, o.campY - y) < (o.reach || 6) + 2).sort((p, q) => Math.hypot(p.campX - x, p.campY - y) - Math.hypot(q.campX - x, q.campY - y))[0] || null;
}
// Two countries and one act: used by the clicks on the map and by the buttons of the country's window.
export function act(g, id, a, b) {
  const w = g.world, A = kingdomById(w, a), B = kingdomById(w, b), say = (k, p) => g.ui.toast(t(`toast.${k}`, p));
  if (a === b) return say('same');
  if (id === 'dip_war') { if (warOf(w, a, b)) return say('already'); declareWar(w, a, b, 'god', g.bus); if (!townsIn(w, A).some((p) => townsIn(w, B).some((q) => Math.hypot(p.campX - q.campX, p.campY - q.campY) < CONFIG.ARMY_REACH))) say('far', { a: A.name, b: B.name }); }
  else if (id === 'dip_peace') { if (!makePeace(w, a, b, g.bus)) { nudge(w, a, b, CONFIG.NUDGE); say('better', { a: A.name, b: B.name }); } }
  else if (id === 'dip_ally') { if (allied(w, a, b)) return say('alreadyAllied'); ally(w, a, b, g.bus); nudge(w, a, b, CONFIG.NUDGE); } // a friendship you made holds for a good while
  else if (id === 'dip_unite') unite(w, a, b, g.bus);
  else if (id === 'dip_trade') { if (warOf(w, a, b)) return say('noTradeWar', { a: A.name, b: B.name }); tradePact(w, a, b, g.bus); }
  else if (id === 'dip_embargo') embargo(w, a, b, g.bus);
  g.ui.updateTop(true); g.ui.renderInspector();
}
export function breakPact(g, k) { if (!allianceOf(g.world, k.id)) return g.ui.toast(t('toast.noPact', { a: k.name })); leaveAlliance(g.world, k.id, g.bus); g.ui.renderInspector(); }
export function expandNow(g, k) { const n = expand(g.world, k); g.ui.toast(t('toast.expand', { a: k.name, n })); g.ui.log('event.expand', { kingdom: k.name }); g.ui.renderInspector(); }

export function countryClick(g, tool, x, y) {
  const w = g.world, say = (k, p) => g.ui.toast(t(`toast.${k}`, p));
  if (tool === 'land_settlers') { const from = sendSettlers(w, x, y, g.bus); return from ? say('settlers', { a: from.name }) : say('noSettlers'); }
  const town = townAt(w, x, y), k = kingdomOf(w, town);
  if (!k) return say('noCountry');
  if (TWO[tool]) {
    const first = g.pickA && g.pickA.tool === tool && kingdomById(w, g.pickA.k)?.alive ? g.pickA.k : null;
    if (!first) { const c = w.state.bands.find((b) => b.id === k.capital) || town; g.pickA = { tool, k: k.id, x: c.campX + 0.5, y: c.campY + 0.5 }; return say('second', { a: k.name }); } // an arrow follows the pointer until the second click
    g.pickA = null;
    return act(g, tool, first, k.id);
  }
  if (tool === 'land_expand') return expandNow(g, k);
  if (tool === 'dip_break') return breakPact(g, k);
  if (tool === 'dip_rebel') { if (!rebel(w, town, g.bus)) say('oneTown', { a: k.name }); g.ui.renderInspector(); }
}
// A stroke of the land brush: it paints for the country it began in.
export function landStroke(g, x, y, begin) {
  const w = g.world;
  if (begin) { const k = kingdomOf(w, townAt(w, x, y)); if (k) g.landFor = k.id; else if (g.tool === 'land_give' && !kingdomById(w, g.landFor)?.alive) { g.landFor = null; g.ui.toast(t('toast.press')); } }
  if (g.tool === 'land_give' && !g.landFor) return;
  paintLand(w, g.tool === 'land_give' ? kingdomById(w, g.landFor) : null, x, y, Math.max(2, g.brush.size));
}
export const eventsOfCountries = (g, kname, tname, who, name) => { // the feed
  const log = (k, p, e) => g.ui.log(`event.${k}`, p, e.x === undefined ? undefined : [e.x, e.y]), min = (m) => name('mineral', m).toLowerCase();
  g.bus.on('oreFound', (e) => log('oreFound', { who: who(e.by), mineral: min(e.mineral), town: tname(e.band) }, e));
  g.bus.on('explored', (e) => e.news && log(e.mineral ? 'exploredOre' : 'explored', { who: who(e.by), kingdom: kname(e.kingdom), mineral: e.mineral && min(e.mineral) }, e));
  g.bus.on('kingdomEra', (e) => log('kingdomEra', { kingdom: kname(e.kingdom), era: t(`era.${e.era}`) }, e));
  g.bus.on('warDeclared', (e) => log(e.why ? 'warWhy' : 'warDeclared', { a: kname(e.a), b: kname(e.b), why: e.why && t(`why.${e.why}`) }, e));
  g.bus.on('joinedWar', (e) => log('joinedWar', { a: kname(e.a), b: kname(e.b) }, e));
  // the course of a front (front.js, refuge.js); a click on the line goes there
  const at = (e) => ({ a: kname(e.a), d: kname(e.d), town: tname(e.to), n: e.n, na: e.na, nd: e.nd, plan: e.plan && t(`plan.${e.plan}`) });
  for (const k of ['armyMarches', 'battle', 'counter', 'armyBroken']) g.bus.on(k, (e) => log(k, at(e), e));
  g.bus.on('assault', (e) => e.first && log('assault', at(e), e));
  g.bus.on('atTown', (e) => log('atTown', at(e), e)); g.bus.on('lineBroken', (e) => log(e.left ? 'lineBroken' : 'lastLine', at(e), e));
  g.bus.on('frontClosed', (e) => e.la + e.ld > 0 && log(e.houses ? 'frontClosedHouses' : 'frontClosed', { ...at(e), la: e.la, ld: e.ld, n: e.houses }, e));
  g.bus.on('razed', (e) => log('razed', { what: e.what, town: tname(e.town) }, e));
  g.bus.on('evacuated', (e) => log(e.camp ? 'evacuatedOut' : e.to ? 'evacuated' : 'shutIn', { town: tname(e.town), to: tname(e.to) }, e));
  g.bus.on('goingHome', (e) => log(e.camp ? 'goingHomeOut' : 'goingHome', { town: tname(e.town), from: tname(e.from) }, e));
  g.bus.on('allied', (e) => log('allied', { a: kname(e.a), b: kname(e.b), name: e.name }, e));
  g.bus.on('leftAlliance', (e) => log('leftAlliance', { a: kname(e.a), name: e.name }, e));
  g.bus.on('rebellion', (e) => log('rebellion', { town: tname(e.town), from: kname(e.from) }, e));
  // trade (trade.js)
  for (const k of ['tradeOpened', 'tradePact', 'embargo']) g.bus.on(k, (e) => log(k, { a: kname(e.a), b: kname(e.b) }, e));
  g.bus.on('firstShip', (e) => log('firstShip', { kingdom: kname(e.kingdom), kind: t(`ship.${e.kind}`).toLowerCase() }, e));
  g.bus.on('shipLost', (e) => log(e.sea ? `shipLost.${e.cause}` : `cartLost.${e.cause}`, { ship: e.ship, kind: t(`ship.${e.kind}`), kingdom: kname(e.k), by: e.by ? kname(e.by) : '' }, e));
  g.bus.on('united', (e) => log('united', { a: kname(e.a), b: kname(e.b) }, e));
};
