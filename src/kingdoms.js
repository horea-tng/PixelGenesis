// Kingdoms (phases 7 and 8, WorldBox style): how they are founded, and how their towns change hands.
// A band that settles founds a kingdom, or joins the kingdom of a settled town of its own culture
// nearby (its mother town). Kingdoms whose borders touch can go to war (diplomacy.js); the armies, the
// fronts and the battles are in front.js and battle.js, and what becomes of the people in refuge.js.
// Here a town falls: when enemy soldiers have held its plaza long enough. Wars end in a truce after a
// while, or when one side has no towns left.
import { CONFIG } from './config.js';
import { alive, ageOf, near, addLog } from './entities.js';
import { healthOf } from './body.js';
import { eraOf, buildingsOf } from './town.js';
import { joinBand } from './settlement.js';
import { cultureOf, placeName } from './culture.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from './world.js';
import { diplomacyDay, countLand, countTown } from './diplomacy.js';
import { agesDay, enterEra, leadEra, takeTown } from './ages.js';
import { lands, landHour, landDay, territory, takeGround } from './land.js';
import { armyDay, frontTick, frontsHour, inLine, frontOf, oldFronts } from './front.js';
import { battleTick, clearField } from './battle.js';
import { refugeHour, lost, moveTo } from './refuge.js';

const KCOLORS = ['#d33ad6', '#e8392e', '#2f6ff0', '#f0c020', '#1fc0b4', '#f07a1a', '#8a3af0', '#3ac02a', '#f0508a', '#4a4ae0', '#20d0f0', '#c0f020']; // bright, unlike any ground
const S = (w) => { w.state.kingdoms ||= []; w.state.wars ||= []; w.state.nextKingdomId ||= 1; return w.state; };
export const kingdomOf = (w, band) => (band?.kingdom ? S(w).kingdoms.find((k) => k.id === band.kingdom) : null);
export const kingdomById = (w, id) => S(w).kingdoms.find((k) => k.id === id) || null;
export const townsIn = (w, k) => w.state.bands.filter((b) => b.settled && b.kingdom === k.id && b.members.length);
export const enemiesOf = (w, k) => S(w).wars.filter((x) => !x.end && (x.a === k || x.b === k)).map((x) => (x.a === k ? x.b : x.a));
export const able = (w, p) => p.alive && p.sex === 'M' && ageOf(w, p) >= CONFIG.ARMY_MIN_AGE && ageOf(w, p) <= CONFIG.ARMY_MAX_AGE && healthOf(p) > 50;

// ---------- founding ----------
export function newKingdom(w, band, bus, from = null) {
  const st = S(w), used = new Set(st.kingdoms.filter((o) => o.alive).map((o) => o.color)), id = st.nextKingdomId++;
  const named = st.kingdoms.some((o) => o.alive && o.name === band.name); // a rebel town whose name its old country bears takes another
  const k = { id, name: named ? placeName(cultureOf(w, band.cultureId) || w.state.cultures[0], w.rng) : band.name, color: KCOLORS[(id * 5 + 5) % KCOLORS.length], capital: band.id, founded: w.tick, culture: band.cultureId, alive: true };
  for (let n = 0; n < KCOLORS.length && used.has(k.color); n++) k.color = KCOLORS[(id * 5 + 5 + n) % KCOLORS.length]; // no two countries of one colour while there are enough
  // whoever founds a country knows of the world around it: at most one age behind the foremost
  k.era = Math.max(eraOf(band), leadEra(w) - 1); k.know = from?.know && from.era === k.era ? from.know : k.era ? CONFIG.ERA_KNOW[k.era - 1] : 0; k.eraTick = w.tick;
  st.kingdoms.push(k); band.kingdom = k.id; if (eraOf(band) < k.era) { enterEra(w, band, k.era); band.paved = 1; }
  if (bus && !from) bus.emit('kingdomFounded', { kingdom: k.id, x: band.campX, y: band.campY });
  return k;
}
function found(w, band, bus) {
  // a colony of a nearby settled town of the same culture belongs to that town's kingdom
  const sent = band.sentBy && kingdomById(w, band.sentBy); // settlers the player sent out stay with their country, however far, and so do the people of a lost town (refuge.js)
  let mother = null, best = sent ? Infinity : CONFIG.KINGDOM_JOIN_RADIUS;
  for (const b of w.state.bands) {
    if (b === band || !b.settled || !b.kingdom || (sent ? b.kingdom !== sent.id : b.cultureId !== band.cultureId)) continue;
    const d = Math.hypot(b.campX - band.campX, b.campY - band.campY);
    if (d < best) { best = d; mother = b; }
  }
  // a country that has a few towns already may see the next colony go its own way
  if (mother && !sent && best > CONFIG.FREE_COLONY_FROM && townsIn(w, { id: mother.kingdom }).length >= CONFIG.FREE_COLONY_TOWNS && w.rng.chance(CONFIG.FREE_COLONY)) mother = null;
  if (mother) {
    band.kingdom = mother.kingdom;
    takeTown(w, kingdomById(w, mother.kingdom), band); // what they knew better, their new countrymen learn
    if (eraOf(band) < eraOf(mother)) { enterEra(w, band, eraOf(mother)); band.paved = 1; } // colonists bring their mother town's know-how
  } else if (sent?.alive) { band.kingdom = sent.id; sent.capital = band.id; // it was their last town: the country lives on here
  } else newKingdom(w, band, bus);
  band.color = kingdomById(w, band.kingdom).color; // roofs and flags in the kingdom's colour
}

// ---------- a town falls ----------
// Every game hour: soldiers with nobody against them take the ground they stand on, and the towns they hold.
function siegeHour(w, bus) {
  for (const p of w.people) { // nobody in his way: the ground is his country's now
    const s = p.soldier; if (!s?.f || w.tick - (s.fight ?? -99) < TICKS_PER_HOUR || !(s.side === 'a' || inLine(frontOf(w, s.f) || {}, 'd'))) continue;
    const band = w.state.bands.find((b) => b.id === p.bandId), from = band && takeGround(w, p, band); if (from) countLand(w, band.kingdom, from);
  }
  // sieges: attackers at an enemy plaza with nobody left to defend it take the town
  for (const town of w.state.bands) {
    if (!town.settled || !town.kingdom) continue;
    const foes = enemiesOf(w, town.kingdom);
    if (!foes.length || w.tick - (town.taken ?? -1e9) < CONFIG.SIEGE_REST_DAYS * TICKS_PER_DAY) { town.siege = 0; continue; }
    let att = 0, def = 0, by = null;
    near(w, town.campX, town.campY, CONFIG.SIEGE_RADIUS, (o) => {
      if (!o.alive || healthOf(o) < CONFIG.HURT_HEALTH) return; // the badly hurt hold nothing
      if (o.soldier && foes.includes(o.soldier.k)) { att++; by = o.soldier.k; } else if (o.soldier ? o.soldier.k === town.kingdom && !(o.soldier.shy > w.tick) : o.bandId === town.id && !o.host && !o.trek && able(w, o)) def++;
    });
    town.siege = att >= CONFIG.SIEGE_MIN_SOLDIERS && att >= def * CONFIG.SIEGE_ODDS ? (town.siege || 0) + 1 : 0; // the plaza held by many more attackers than defenders
    if (town.siege >= (def ? CONFIG.SIEGE_HOURS : CONFIG.SIEGE_EMPTY_HOURS)) capture(w, town, by, bus);
  }
}

function capture(w, town, by, bus) {
  const old = kingdomById(w, town.kingdom), k = kingdomById(w, by);
  town.kingdom = by; town.color = k.color; town.siege = 0; town.taken = w.tick;
  takeTown(w, k, town); if (old) countTown(w, by, old.id);
  if (town.lostBy === by) delete town.lostBy; else if (old) town.lostBy ??= old.id; // whoever lost it wants it back
  lost(w, town, old); // those who fled stay where they are
  for (const b of buildingsOf(w, town)) b.color = k.color; // its roofs and flags change with its rulers
  for (const id of town.members) { const p = alive(w, id); if (p) { p.soldier = null; addLog(w, p, 'conquered', { kingdom: k.name }); } }
  if (town.members.length < CONFIG.GARRISON) { // an empty town: some of the men who took it stay there for good, and what the army has with it goes into the store
    const men = w.people.filter((p) => p.soldier?.k === by && !p.soldier.gun && Math.hypot(p.x - town.campX, p.y - town.campY) < 14).sort((a, b) => !!a.spouseId - !!b.spouseId || a.id - b.id).slice(0, CONFIG.GARRISON);
    const way = w.state.fronts?.find((f) => f.to === town.id)?.way;
    for (const p of men) { // ...and their families follow them there
      const kin = [p.spouseId, ...p.children].map((id) => alive(w, id)).filter((o) => o && o.bandId === p.bandId && !o.soldier && (o.id === p.spouseId || ageOf(w, o) < 18));
      joinBand(w, p, town); p.soldier = null; town.store += CONFIG.TRAVEL_KCAL * 2; addLog(w, p, 'garrison', { town: town.name });
      for (const o of kin) { o.inventory.food = Math.max(o.inventory.food, CONFIG.TRAVEL_KCAL); moveTo(w, o, town, way); }
    }
    w.roll = null; if (!town.chiefId && men.length) town.chiefId = men[0].id;
  }
  if (old && old.capital === town.id) { const next = townsIn(w, old).sort((a, b) => b.members.length - a.members.length)[0]; old.capital = next ? next.id : null; }
  if (w.terr) territory(w);
  if (bus) bus.emit('townCaptured', { town: town.id, from: old?.id, to: by, x: town.campX, y: town.campY });
}

export function kingdomSystems() {
  let bus = null, world = null;
  const day = {
    name: 'kingdoms', every: TICKS_PER_DAY, init(w, b) { bus = b; world = w; S(w); },
    tick(w) {
      for (const band of w.state.bands) if (band.settled && !band.kingdom) found(w, band, bus);
      agesDay(w, bus);
      landDay(w);
      territory(w);
      diplomacyDay(w, w.rng, bus);
      armyDay(w);
    },
    serialize: () => null, deserialize() { if (world.state.kingdoms.length) territory(world); }, // who borders on whom is not saved, and opinions depend on it
  };
  const hour = { name: 'war', every: TICKS_PER_HOUR, init: oldFronts, serialize: () => null, deserialize() {},
    tick(w) {
      if (S(w).wars.some((x) => !x.end) || w.state.fronts?.length) { frontsHour(w, w.rng, bus); siegeHour(w, bus); }
      refugeHour(w, bus); clearField(w);
      landHour(w);
      if (w.terr && w.terr.made !== lands(w).version) territory(w); // the map follows at once
    } };
  const tick = { name: 'battles', every: 1, init() {}, serialize: () => null, deserialize() {},
    tick(w) { if (w.state.fronts?.length || w.state.shells?.length || w.state.flights?.length) { if (w.tick % CONFIG.THINK_EVERY === 0) frontTick(w); battleTick(w, bus); } } };
  return [day, hour, tick];
}
