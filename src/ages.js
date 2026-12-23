// The ages (section 17). A kingdom goes from one age to the next as one: every town learns, the knowledge is
// theirs together, and the next age begins for all of them on the same day. It begins only once this one has
// been taken up: the houses done up, the tools and arms replaced, the ore that the next one lives on found. So
// what stands and what people carry is of one age, the last of the old going while the first of the new comes.
// A people behind the others learns faster, and a town won from one catches up an age at a time.
import { CONFIG } from './config.js';
import { MINERAL } from './data.js';
import { TICKS_PER_DAY, markChunk } from './world.js';
import { ERAS, ERA_STAGE, BUILDINGS, buildingsOf, eraOf, outdated } from './town.js';
import { dated } from './items.js';
import { GOODS, gain, target } from './materials.js';

export const ERA_ORE = [null, 'copper', 'iron', null, null, null, 'coal', null, null]; // what an age lives on
export const townsOf = (w, k) => w.state.bands.filter((b) => b.settled && b.kingdom === k.id && b.members.length).sort((a, b) => b.members.length - a.members.length || a.id - b.id);
export const leadEra = (w) => (w.state.kingdoms || []).reduce((m, k) => (k.alive ? Math.max(m, k.era || 0) : m), 0);

// How far a town has taken up its age: the share of its homes, and of the arms and tools in people's hands, that are not of a bygone one.
export function uptake(w, band) {
  const era = eraOf(band);
  let homes = 0, done = 0, things = 0, good = 0;
  for (const b of buildingsOf(w, band)) if (b.built && BUILDINGS[b.type].home) { homes++; if (!outdated(b, era)) done++; }
  for (const id of band.members) { const g = w.byId.get(id)?.gear; if (g) for (const it of [g.weapon, g.tool]) if (it && it.type !== 'toy') { things++; if (!dated(it, era)) good++; } }
  return { homes: homes ? done / homes : 1, gear: things ? good / things : 1 };
}
// What stands between a kingdom and its next age (also shown in its window): null in the last one.
export function nextAge(w, k, towns = townsOf(w, k)) {
  const to = (k.era || 0) + 1;
  if (to >= ERAS.length || !towns.length) return null;
  let n = 0, homes = 0, gear = 0;
  for (const b of towns) { const m = b.members.length, u = eraOf(b) < k.era ? { homes: 0, gear: 0 } : uptake(w, b); n += m; homes += u.homes * m; gear += u.gear * m; }
  const ore = ERA_ORE[to], found = !ore || towns.some((b) => b.struck?.[MINERAL[ore] - 1] !== undefined || (b.ores?.[ore] || 0) > 0);
  const needStage = Math.max(0, ERA_STAGE[to] - Math.max(0, leadEra(w) - k.era)); // a small country need not invent everything itself: the further ahead others are, the less it takes
  return { to, know: Math.min(1, k.know / CONFIG.ERA_KNOW[to - 1]), stage: Math.max(...towns.map((b) => b.stage || 0)) >= needStage, needStage, ore, found, homes: homes / n, gear: gear / n };
}
export function enterEra(w, band, era) {
  band.era = era; band.eraTick = w.tick; band.paved = 0;
  for (const i of band.roads?.i || []) markChunk(w, i);
}
// A town changes hands: whoever takes a town of a more advanced people learns what it knows.
export function takeTown(w, k, band) {
  if (eraOf(band) <= (k.era || 0)) return;
  k.era = eraOf(band); k.know = Math.max(k.know || 0, CONFIG.ERA_KNOW[k.era - 1]); k.eraTick = w.tick; delete k.ready;
}
// The towns of a kingdom help each other out: ore, metal, stone and timber go from where they lie idle to where they lack.
function share(towns) {
  const goods = [...GOODS.map((g, k) => [(b) => b[g] || 0, (b, v) => gain(b, k, v - (b[g] || 0)), (b) => target(b, k)]),
    ...[...new Set(towns.flatMap((b) => Object.keys(b.ores || {})))].sort().map((m) => [(b) => b.ores?.[m] || 0, (b, v) => { (b.ores ||= {})[m] = v; }, (b) => b.members.length * CONFIG.ORE_PER_PERSON])];
  for (const [get, set, keep] of goods) {
    const left = (b) => get(b) / keep(b), rich = towns.reduce((a, b) => (left(b) > left(a) ? b : a)), poor = towns.reduce((a, b) => (left(b) < left(a) ? b : a));
    if (left(rich) < CONFIG.SHARE_FROM || left(poor) > left(rich) / 2) continue;
    const give = Math.min(get(rich) / 3, (left(rich) - left(poor)) / 2 * keep(poor));
    set(rich, get(rich) - give); set(poor, get(poor) + give);
  }
}
export function agesDay(w, bus) {
  const lead = leadEra(w), step = CONFIG.ERA_STEP_DAYS * TICKS_PER_DAY;
  for (const k of w.state.kingdoms) {
    const towns = k.alive ? townsOf(w, k) : [];
    if (!towns.length) continue;
    if (k.era === undefined) { k.era = Math.max(...towns.map(eraOf)); k.know = Math.max(...towns.map((b) => b.know || 0)); k.eraTick = w.tick; } // a save from when every town went its own way
    if (towns.length > 1) share(towns);
    const gap = Math.max(0, lead - k.era); // whoever is behind learns faster, and picks up what the others know already
    k.know += (CONFIG.ERA_KNOW[k.era] || 0) * CONFIG.KNOW_SPREADS * gap + towns.reduce((s, b, i) => s + (b.learn || 0) * (i ? CONFIG.KNOW_TOWN_SHARE : 1), 0) * (1 + CONFIG.KNOW_CATCH_UP * gap);
    for (const b of towns) if (eraOf(b) < k.era && w.tick - (b.eraTick ?? -step) >= step) { enterEra(w, b, eraOf(b) + 1); if (bus) bus.emit('townEra', { band: b.id, era: ERAS[b.era], x: b.campX, y: b.campY }); }
    const a = nextAge(w, k, towns);
    if (!a || a.know < 1 || !a.stage) { delete k.ready; continue; }
    // ripe for the next age. What still holds it back holds it for some days only: without ore, traders bring the first of it in the end
    k.ready ??= w.tick;
    const waited = (w.tick - k.ready) / TICKS_PER_DAY, bar = CONFIG.UPTAKE - Math.max(0, waited - CONFIG.ERA_STEP_DAYS) * CONFIG.UPTAKE_GIVES;
    if (w.tick - k.eraTick < step || (!a.found && waited < CONFIG.ORE_WAIT_DAYS) || a.homes < bar || a.gear < bar) continue;
    k.era = a.to; k.eraTick = w.tick; delete k.ready;
    for (const b of towns) if (eraOf(b) === k.era - 1) enterEra(w, b, k.era);
    if (bus) bus.emit('kingdomEra', { kingdom: k.id, era: ERAS[k.era], x: towns[0].campX, y: towns[0].campY });
  }
}
