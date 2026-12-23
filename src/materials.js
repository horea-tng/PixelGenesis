// What building takes (section 13). Every house, every street and every wall is made of timber, stone and
// metal that somebody of the town has cut, broken or smelted: a site is paid for from the store when it is
// begun, and while the store cannot pay the town saves up and its hands go out for what is lacking. So a town
// grows as fast as its people bring things in, and no faster (Decision 2026-12-23 Paid for in stone).
import { CONFIG } from './config.js';

export const GOODS = ['wood', 'stone', 'metal'];
// What a building consists of in each age, as shares of wood, stone and metal: the ones of timber, then all others.
const TIMBER = [[1, 0, 0], [1, 0, 0], [0.85, 0.15, 0], [0.7, 0.3, 0], [0.64, 0.33, 0.03], [0.55, 0.4, 0.05]];
const SOLID = [[0.7, 0.3, 0], [0.5, 0.45, 0.05], [0.35, 0.6, 0.05], [0.2, 0.75, 0.05], [0.2, 0.75, 0.05], [0.2, 0.7, 0.1], [0.15, 0.65, 0.2], [0.08, 0.57, 0.35], [0.05, 0.5, 0.45]];
// The bill of a building (d: its row in BUILDINGS) in an age; share: for doing one up or rebuilding it where it stands.
export const bill = (d, era, share = 1) => (d.free ? [0, 0, 0] : ((d.wood && TIMBER[era]) || SOLID[era]).map((f) => Math.round(f * d.work * share * CONFIG.BUILD_COST)));

export const canPay = (band, cost) => cost.every((n, k) => (band[GOODS[k]] || 0) >= n);
export function pay(band, cost) {
  band.used ||= [0, 0, 0];
  cost.forEach((n, k) => { if (n) { band[GOODS[k]] -= n; band.used[k] += n; } });
}
// Something for the store, brought in by its own people.
export function gain(band, k, n) { band[GOODS[k]] = (band[GOODS[k]] || 0) + n; (band.got ||= [0, 0, 0])[k] += n; }
// What comes back from a site given up or a building taken down.
export function refund(band, cost, share = 1) { cost.forEach((n, k) => { if (n) { band[GOODS[k]] = (band[GOODS[k]] || 0) + n * share; if (band.used) band.used[k] -= n * share; } }); }

// Metal not yet smelted counts as metal to come.
export const RAW = ['iron', 'copper', 'tin'];
export const raw = (band) => RAW.reduce((s, m) => s + (band.ores?.[m] || 0), 0);
// How much of each a town wants to have lying ready: what it saves up for, or as much of all it still means to
// build (band.want, worked out by the planner) as its people can be expected to bring in, and a little besides.
export function target(band, k) {
  const n = band.members.length;
  return Math.max(band.goal?.cost[k] || 0, Math.min(band.want?.[k] || 0, CONFIG.WANT_PER_PERSON * n)) + CONFIG.STORE_PER_PERSON[k] * n;
}
// How many units of it are missing (ore: what still has to be smelted counts as metal), and that as a share: 0 enough, 1 none at all.
export const missing = (band, k, ore = true) => Math.max(0, target(band, k) - (band[GOODS[k]] || 0) - (k === 2 && ore ? raw(band) : 0));
export const lack = (band, k, ore = true) => missing(band, k, ore) / Math.max(1, target(band, k));
// Ore becomes metal at the smithy or in a factory; from the industrial age on it takes coal, or goes half as fast.
export function smelt(band, units) {
  const coal = (band.era || 0) < 6 ? 0 : units * CONFIG.SMELT_COAL, o = band.ores || {};
  if (coal && (o.coal || 0) < coal) units /= 2; else if (coal) o.coal -= coal;
  for (const m of RAW) { const n = Math.min(units, o[m] || 0); if (n > 0) { o[m] -= n; units -= n; gain(band, 2, n); } }
}
// Merchants and craftsmen trade for what the town lacks most.
export function trade(band, units) {
  const by = GOODS.map((g, k) => lack(band, k)), k = by.indexOf(Math.max(...by));
  if (by[k] > 0) gain(band, k, units);
}
