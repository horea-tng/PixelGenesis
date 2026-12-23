// Items (section 13): weapons, armour, tools, jewellery and toys. Every item is a thing of its own, with a
// type, a material, a quality, sometimes a special property, wear, a maker, its owners and its kills.
// Smiths make what their town lacks from the best metal it has; once a day the town's store hands things
// out, fighters first; heirs inherit; the victor takes the arms of the fallen; and a smith's best piece,
// or a weapon that has seen enough blood, gets a name.
import { CONFIG } from './config.js';
import { ITEM_TYPES as TYPES, MATERIALS as MATS, QUALITIES, ITEM_MODS as MODS, TACTICS } from './data.js';
import { alive, ageOf, addLog } from './entities.js';
import { skill, gainXp } from './skills.js';
import { bandOf } from './settlement.js';
import { buildingsOf } from './town.js';
import { cultureOf, placeName } from './culture.js';
import { TICKS_PER_DAY } from './world.js';
import { gain } from './materials.js';

export const SLOTS = ['weapon', 'shield', 'helmet', 'armor', 'boots', 'ring', 'amulet', 'tool'];
export const noGear = () => ({ weapon: null, shield: null, helmet: null, armor: null, boots: null, ring: null, amulet: null, tool: null });
const JOB_TOOL = { gatherer: 'sickle', fisher: 'rod', hunter: 'knife', woodcutter: 'axe', miner: 'pick', builder: 'hammer', farmer: 'hoe', toolmaker: 'hammer', smith: 'hammer', healer: 'satchel', explorer: 'satchel', artisan: 'knife', worker: 'hammer', merchant: null, priest: null, teacher: null, clerk: null, leader: null, guard: null };
const COST = { weapon: 1, shield: 1, helmet: 1, armor: 2, ring: 0.2, amulet: 0.2, tool: 0.6 }; // units of metal
const HASTE = { helmet: 3, armor: 3, shield: 2, weapon: 1.5, boots: 0.6, ring: 0.5, amulet: 0.4, toy: 0.4 }; // what a smith sees to first: whoever guards the town
const typesOf = (slot, era) => Object.keys(TYPES).filter((t) => TYPES[t].slot === slot && TYPES[t].from <= era && TYPES[t].to >= era);

// ---------- what an item is worth ----------
const cache = new WeakMap();
export function power(it) { // never changes for one item, and is asked for often
  let v = cache.get(it);
  if (v === undefined) { v = it.mods.reduce((a, m) => a * (MODS[m].power || 1), TYPES[it.type].power * (TYPES[it.type].plain ? 1 : MATS[it.mat].p) * QUALITIES[it.q].mul); cache.set(it, v); }
  return v;
}
const worth = (it) => power(it) * (0.6 + 0.4 * it.dur);
const archer = (p) => p.job === 'hunter' || p.id % 3 === 0; // a third of the men are bowmen, and all hunters
const bow = (it) => TYPES[it.type].shot && !TYPES[it.type].plain;
const jewel = (type) => TYPES[type].slot === 'ring' || TYPES[type].slot === 'amulet';
const lastOf = (type, mat) => (TYPES[type].plain || jewel(type) ? 9 : MATS[mat].last ?? 9); // a copper ring is never old-fashioned, a copper axe is
// Nobody makes such things any more: of a type or a material of a bygone age. Masterly jewels stay in the family; what has a name is carried one age longer.
export const dated = (it, era) => { const e = it.name ? era - 1 : era; return (TYPES[it.type].to < e || lastOf(it.type, it.mat) < e) && (TYPES[it.type].slot !== 'amulet' || it.q < 3); };
const valueTo = (p, it, era) => worth(it) * (it.name ? 1.5 : 1) * (dated(it, era) ? 0.3 : 1) * (TYPES[it.type].slot === 'weapon' && !TYPES[it.type].plain ? (bow(it) === archer(p) ? 1.3 : 0.7) : 1);
// Power of an ordinary new thing in this era: what is far below it is due for replacement.
const std = new Map();
function standard(key, era) {
  const k = `${key}|${era}`;
  if (!std.has(k)) std.set(k, Math.max(0, ...(TYPES[key] ? [key] : typesOf(key, era)).map((t) => TYPES[t].power * (TYPES[t].plain ? 1 : Math.max(...TYPES[t].mats.filter((m) => !MATS[m].rare && (MATS[m].era || 0) <= era).map((m) => MATS[m].p), 0)))));
  return std.get(k);
}

// ---------- fighting, walking and working with them ----------
const fist = { reach: 1.6 };
export const armsOf = (p) => (p.gear?.weapon ? TYPES[p.gear.weapon.type] : fist);
export const reachOf = (p) => armsOf(p).reach || 1.6;
export const blowOf = (p) => (p.gear?.weapon ? power(p.gear.weapon) : CONFIG.FIST);
export const hitOf = (p) => (p.gear?.weapon?.mods || []).reduce((a, m) => a * (MODS[m].hit || 1), armsOf(p).hit || 1);
export function guardOf(p, pierce = 0) { // share of a blow stopped
  let g = 0;
  for (const s of SLOTS) { const it = p.gear?.[s]; if (!it) continue; if (s === 'shield' || s === 'helmet' || s === 'armor' || s === 'boots') g += power(it); for (const m of it.mods) g += MODS[m].guard || 0; }
  return Math.min(CONFIG.GUARD_MAX, g) * (1 - pierce);
}
export function paceOf(p) {
  let v = 1;
  for (const s of ['armor', 'boots', 'shield']) { const it = p.gear?.[s]; if (it) { v *= TYPES[it.type].pace || 1; for (const m of it.mods) v *= MODS[m].pace || 1; } }
  return v;
}
// How much a tool helps: `base` with a plain stone one, more with a better one and with the right one.
export function toolBoost(p, base, type) {
  const it = p.gear?.tool;
  return !it || it.type === 'toy' ? 1 : 1 + (base - 1) * power(it) * (it.type === type ? 1.15 : 1);
}
export function useItem(p, slot) {
  const it = p.gear?.[slot];
  if (!it) return;
  it.dur -= 1 / (CONFIG.ITEM_USES * MATS[it.mat].p * it.mods.reduce((a, m) => a * (MODS[m].uses || 1), 1));
  if (it.dur <= 0) { if (it.name) it.dur = 0.01; else p.gear[slot] = null; } // broken; what has a name is mended for ever
}

// ---------- making ----------
export function makeItem(w, rng, type, mat, maker = null, craft = 4, luck = 0) {
  const T = TYPES[type], s = craft / 10 + rng.float() * 1.6 + luck; // crude work only from beginners, masterworks only from masters
  let q = s < 0.5 ? 0 : s < 1.8 ? 1 : s < 2.9 ? 2 : 3;
  if (q === 3 && T.slot !== 'tool' && T.slot !== 'boots' && rng.chance(CONFIG.LEGEND_SHARE * (luck ? 3 : 1))) q = 4;
  const it = { id: (w.state.nextItemId = (w.state.nextItemId || 0) + 1), type, mat, q, mods: [], dur: 1, by: maker?.id || null, town: (maker && bandOf(w, maker)?.name) || null, tick: w.tick, kills: 0, fame: 0, owners: [], name: null };
  const fit = Object.keys(MODS).filter((m) => (MODS[m].fits.includes(T.slot) || MODS[m].fits.includes(type)) && (q === 4 || !MODS[m].legend));
  for (let n = q > 2 ? q - 2 : q === 2 && rng.chance(0.35) ? 1 : 0; n > 0 && fit.length; n--) it.mods.push(...fit.splice(rng.int(0, fit.length - 1), 1));
  if (q === 4) nameIt(w, rng, it, maker, rng.pick(['word', 'oath', 'pride', 'star']));
  return it;
}
function nameIt(w, rng, it, who, kind) { const c = cultureOf(w, who?.cultureId) || w.state.cultures[0]; it.name = { k: kind, w: placeName(c, rng), who: who?.name.first || '' }; }
// The best material of the age that the town can pay for: once stone and bone have had their day, no metal means no tools.
function material(band, type, era, rng) {
  const T = TYPES[type], cost = COST[T.slot] || 0, ok = T.mats.filter((m) => { const M = MATS[m]; return (M.era || 0) <= era && lastOf(type, m) >= era && (!M.ore || (band.ores?.[M.ore] || 0) >= cost || (!M.rare && (band.metal || 0) >= cost * (M.dear || 1))); });
  if (!ok.length) return null;
  if (T.slot !== 'ring' && T.slot !== 'amulet') return ok[ok.length - 1];
  const fine = ok.filter((m) => MATS[m].ore); // jewellers use whatever metal or stone comes to hand
  return rng.pick(fine.length ? fine : ok);
}
function pay(band, type, mat) {
  const ore = MATS[mat].ore, cost = COST[TYPES[type].slot] || 0;
  if (!ore) return; // wood, bone, stone and hide cost nothing
  if ((band.ores?.[ore] || 0) >= cost) band.ores[ore] -= cost; else band.metal -= cost * (MATS[mat].dear || 1);
}
// One shift at the anvil (or by the camp fire): what the town lacks most goes into its store.
export function forge(w, p, band, rng) {
  const era = band.smithy ? band.era || 0 : 0, need = (band.need ||= {}), store = (band.armory ||= []);
  for (let n = !band.smithy ? 1 : era >= 6 ? CONFIG.FACTORY_ITEMS : CONFIG.FORGE_ITEMS; n > 0; n--) {
    const key = Object.keys(need).reduce((a, k) => (need[k] > 0 && need[k] * (HASTE[k] || 1) > (a ? need[a] * (HASTE[a] || 1) : 0) ? k : a), null);
    if (!key) break;
    need[key]--;
    const all = (TYPES[key] ? [key] : typesOf(key, era)).map((t) => [t, material(band, t, era, rng)]).filter(([, m]) => m);
    const like = TACTICS[era].arms, from = key === 'weapon' ? all.flatMap((a) => Array(Math.ceil((like[a[0]] || 0.5) * 2)).fill(a)) : all; // arms in the mixture this age fights with
    if (!from.length) { band.noMetal = Math.floor(w.tick / TICKS_PER_DAY); continue; } // nothing to make it of: the miners know
    const [type, mat] = rng.pick(from), level = Math.max(skill(p, 'smithing'), skill(p, 'carpentry') * 0.6);
    pay(band, type, mat);
    const it = makeItem(w, rng, type, mat, p, level, p.mind?.inspired ? 0.5 : 0);
    store.push(it);
    if (it.name) { addLog(w, p, 'made_legend', { item: label(it) }); w.bus?.emit('legend', { item: label(it), by: p.id, x: Math.round(p.x), y: Math.round(p.y) }); }
  }
  gainXp(p, 'smithing', CONFIG.FORGE_XP);
}
export const label = (it) => ({ type: it.type, mat: it.mat, name: it.name }); // enough to name it in the log for ever
// In a camp everyone makes their own: a tool first, then a weapon for a man.
const armed = (p, era) => p.sex === 'M' && p.age >= 16 && p.age <= 60 && (era < 3 || p.id % (era < 6 ? 2 : 4) === 0); // every man at first, later one in two, then one in four
const toyish = (p) => p.gear.tool?.type === 'toy' && p.age >= 13; // too old for it now
export const lacks = (p, era) => (p.age >= 13 && (!p.gear.tool || toyish(p)) && JOB_TOOL[p.job] !== null ? 'tool' : era < 2 && armed(p, era) && !p.gear.weapon ? 'weapon' : null);
export function craftOwn(w, p, band, rng) {
  const slot = lacks(p, 0);
  if (toyish(p) && band) (band.armory ||= []).push(p.gear.tool); // for the next child
  const era = band?.era || 0, type = slot === 'tool' ? JOB_TOOL[p.job] || 'knife' : slot && rng.pick(typesOf('weapon', era)); // later people barter for the metal
  if (slot) put(p, slot, makeItem(w, rng, type, TYPES[type].mats.find((m) => (MATS[m].era || 0) <= era && lastOf(type, m) >= era) || TYPES[type].mats[0], p, skill(p, 'carpentry')));
  gainXp(p, 'carpentry', CONFIG.FORGE_HOURS);
}
// Who feels like making something beautiful carves an amulet, for someone at home who has none or for themselves.
export function carve(w, p, band, rng) {
  const to = [p.spouseId, ...p.children, p.id].map((id) => alive(w, id)).find((o) => o && o.age >= 6 && !o.gear.amulet);
  if (!to || (band?.era || 0) > TYPES.amulet.to) return;
  const mat = material(band || {}, 'amulet', band?.era || 0, rng) || 'bone';
  if (band) pay(band, 'amulet', mat);
  put(to, 'amulet', makeItem(w, rng, 'amulet', mat, p, skill(p, 'art')));
}
// What people bring along when they first come: arms for the men, a tool for everyone.
export function outfit(w, rng, p, era = 0) {
  const age = ageOf(w, p), mat = (t) => TYPES[t].mats.filter((m) => !MATS[m].rare && (MATS[m].era || 0) <= era).pop();
  if (age < 13) return;
  p.gear ||= noGear();
  const tool = rng.pick(['knife', 'axe', 'sickle', 'hammer']), arms = typesOf('weapon', Math.min(era, 4)).filter((t) => !!TYPES[t].shot === archer(p));
  put(p, 'tool', makeItem(w, rng, tool, mat(tool)));
  if (p.sex === 'M' && age >= 16 && era < 5) { const t = rng.pick(arms); put(p, 'weapon', makeItem(w, rng, t, mat(t))); }
}

// ---------- owners ----------
export function put(p, slot, it) { p.gear[slot] = it; it.owners.push(p.id); if (it.owners.length > 8) it.owners.splice(1, 1); } // the first owner and the last few
// What one person should have: false for nothing, else the slot or the kind of tool.
function wants(p, slot, band, era) {
  const fights = !!p.soldier || p.job === 'guard', chief = p.id === band.chiefId;
  switch (slot) {
    case 'tool': return p.age < 13 ? p.age >= 4 && 'toy' : p.job && JOB_TOOL[p.job] === null ? false : JOB_TOOL[p.job] || 'knife';
    case 'weapon': return (fights || chief || p.job === 'hunter' || armed(p, era)) && slot;
    case 'shield': return fights && era > 0 && era < 5 && !!p.gear.weapon && !TYPES[p.gear.weapon.type].two && slot;
    case 'helmet': return fights && !chief && slot;
    case 'armor': return fights && slot;
    case 'boots': return era > 0 && p.age >= 13 && slot;
    case 'ring': return !!p.spouseId && slot;
    default: return (chief || era > 5 && p.age >= 13) && slot;
  }
}
// The town's store hands things out once a day and when an army is raised: fighters choose first, what they
// give up goes to the next. band.need: what is still missing, for the smiths.
export function handOut(w, band, members) {
  const era = band.era || 0, n = members.length, need = {}, shelf = {}, kept = (it) => !!it.name && !dated(it, era), keyOf = (it) => (TYPES[it.type].slot === 'tool' ? it.type : TYPES[it.type].slot);
  const back = (it) => (shelf[keyOf(it)] ||= []).push(it);
  for (const it of band.armory || []) back(it);
  const rank = (p) => (p.soldier ? 0 : p.id === band.chiefId ? 1 : p.job === 'guard' ? 2 : p.job === 'hunter' ? 3 : 4);
  for (const p of members.filter((q) => q.age >= 4 && q.gear).sort((a, b) => rank(a) - rank(b) || a.id - b.id)) {
    for (const slot of SLOTS) {
      const have = p.gear[slot], key = wants(p, slot, band, era);
      if (!key) { if (have && slot !== 'ring' && slot !== 'amulet' && !kept(have)) { p.gear[slot] = null; back(have); } continue; }
      const list = shelf[key];
      let best = -1, top = have ? valueTo(p, have, era) * (slot === 'tool' && have.type !== key ? 0.8 : 1.15) : 0;
      if (list && !(have && kept(have))) for (let k = 0; k < list.length; k++) { const v = valueTo(p, list[k], era); if (v > top) { top = v; best = k; } }
      if (best >= 0) { if (have) back(have); const it = list[best]; list.splice(best, 1); put(p, slot, it); }
      const now = p.gear[slot];
      if (!now || (slot === 'tool' && toyish(p)) || (!kept(now) && (now.dur < 0.25 || dated(now, era) || worth(now) < standard(key, era) * 0.72))) need[key] = (need[key] || 0) + 1;
    }
  }
  if (era > 0 && band.smithy) for (const k of ['weapon', 'shield', 'helmet', 'armor']) { const more = Math.ceil(n * CONFIG.ARMORY_SPARE) - (shelf[k]?.length || 0); if (more > 0 && (k !== 'shield' || era < 5)) need[k] = (need[k] || 0) + more * 0.5; } // for the day war comes
  // the store keeps the best; the rest, and whatever is of an age before the last, is melted down
  const melt = (it) => { if (!it.lent && MATS[it.mat].ore && !MATS[it.mat].rare && !MATS[it.mat].dear) gain(band, 2, (COST[TYPES[it.type].slot] || 0) * 0.5); };
  const rest = Object.values(shelf).flat().filter((it) => it.name || !dated(it, era - 1) || melt(it)).map((it) => [it, (it.name ? 99 : 0) + worth(it) * (dated(it, era) ? 0.3 : 1) / (standard(keyOf(it), era) || 9)]).sort((a, b) => b[1] - a[1] || a[0].id - b[0].id).map(([it]) => it);
  rest.splice(Math.ceil(n * CONFIG.ARMORY_MAX) + 4).forEach(melt);
  band.armory = rest; band.need = need;
}
// The call to arms: whoever has nothing of this age to fight with gets it out of the town's stores, in the mixture his
// age fights with (TACTICS), and a shield, a helmet and armour. Metal is paid for; when there is none left, a town
// still finds a weapon for every man (lent: nobody can melt that down later), but no more armour.
export function equip(w, band, men) {
  const era = band.era || 0, arms = TACTICS[era].arms, have = {}, fit = (p) => arms[p.gear.weapon?.type] > 0;
  const give = (p, type, must) => {
    const slot = TYPES[type].slot, cost = COST[slot], all = TYPES[type].mats.filter((m) => !MATS[m].rare && !MATS[m].dear && (MATS[m].era || 0) <= era && lastOf(type, m) >= era);
    const paid = all.filter((m) => !MATS[m].ore || (band.ores?.[MATS[m].ore] || 0) >= cost || (band.metal || 0) >= cost).pop(), mat = paid || (must && all[all.length - 1]); if (!mat) return;
    const it = makeItem(w, w.rng, type, mat); if (paid) pay(band, type, mat); else it.lent = true;
    if (p.gear[slot]) (band.armory ||= []).push(p.gear[slot]);
    put(p, slot, it);
  };
  for (const p of men) { p.gear ||= noGear(); if (fit(p)) have[p.gear.weapon.type] = (have[p.gear.weapon.type] || 0) + 1; }
  for (const p of men) {
    if (!fit(p)) { // of what suits him, the kind there is least of next to what there should be
      const all = Object.keys(arms), mine = all.filter((t) => !!TYPES[t].shot === archer(p)), type = (mine.length ? mine : all).reduce((a, t) => ((have[t] || 0) / arms[t] < (have[a] || 0) / arms[a] ? t : a));
      have[type] = (have[type] || 0) + 1; give(p, type, true);
    }
    const g = p.gear; if (!g.shield && era > 0 && era < 5 && !TYPES[g.weapon.type].two) give(p, 'shield');
    if (!g.helmet) give(p, w.rng.pick(typesOf('helmet', era))); if (!g.armor && era !== 5) give(p, w.rng.pick(typesOf('armor', era))); // musketeers wear cloth
  }
}
export function itemsDay(w, band, members) {
  if (!members.length) return;
  const n = members.length, has = (t) => buildingsOf(w, band).find((b) => b.built && b.type === t);
  band.smithy = !!(band.settled && (has('factory') || has('blacksmith')));
  const short = n * CONFIG.STORE_PER_PERSON[2] - (band.metal || 0);
  if (band.era && short > 0) gain(band, 2, Math.min(short, n * (CONFIG.METAL_PEDDLER + (has('market') ? CONFIG.METAL_MARKET : 0))));
  handOut(w, band, members);
  if (band.smithy || !band.era) return;
  // a place without a smith buys from the nearest town of its kingdom that has one
  const from = w.state.bands.filter((b) => b.smithy && b.kingdom && b.kingdom === band.kingdom && (b.era || 0) >= band.era).sort((a, b) => Math.hypot(a.campX - band.campX, a.campY - band.campY) - Math.hypot(b.campX - band.campX, b.campY - band.campY))[0], smith = from && from.members.map((id) => alive(w, id)).find((p) => p?.job === 'smith');
  if (smith) { const need = from.need; from.need = band.need; const had = from.armory?.length || 0; forge(w, smith, from, w.rng); from.need = need; (band.armory ||= []).push(...(from.armory || []).splice(had)); }
}

// ---------- blood and inheritance ----------
// A kill is counted for the hand and for the weapon in it.
export function credit(w, p, dead, cause = null) {
  p.kills = (p.kills || 0) + 1;
  const it = p.gear?.weapon;
  if (cause === 'battle') addLog(w, p, it ? 'slew' : 'slew_bare', { who: dead.id, item: it && label(it) });
  if (!it) return;
  it.kills++;
  it.fame = (it.fame || 0) + (dead.name ? CONFIG.FAME_PERSON : 1);
  if (it.name || it.fame < CONFIG.LEGEND_FAME) return;
  nameIt(w, w.rng, it, dead.name ? dead : p, dead.name ? 'bane' : 'word');
  addLog(w, p, 'named_weapon', { item: label(it) });
  w.bus?.emit('legend', { item: label(it), by: p.id, x: Math.round(p.x), y: Math.round(p.y) });
}
// What the dead leave behind: arms to the enemy who won them, rings, amulets and named things to the family,
// the rest to the town's store; what is worn out goes into the grave.
export function estate(w, p, killer) {
  if (!p.gear) return;
  const foe = killer && killer.soldier && killer.bandId !== p.bandId && Math.hypot(killer.x - p.x, killer.y - p.y) < 4 ? killer : null, home = foe ? bandOf(w, foe) : bandOf(w, p);
  const kin = foe ? [] : [p.spouseId, ...p.children].map((id) => alive(w, id)).filter((o) => o?.gear && o.age >= 13);
  for (const slot of SLOTS) {
    const it = p.gear[slot];
    if (!it) continue;
    p.gear[slot] = null;
    const own = foe?.gear?.[slot];
    if (foe && slot !== 'tool' && slot !== 'boots' && (!own || worth(it) > worth(own) * 1.15)) {
      if (own && home) (home.armory ||= []).push(own);
      put(foe, slot, it); addLog(w, foe, 'looted', { item: label(it), who: p.id });
    } else {
      const heir = (slot === 'ring' || slot === 'amulet' || it.name) && kin.find((o) => !o.gear[slot] || (it.name && !o.gear[slot].name));
      if (heir) { const old = heir.gear[slot]; put(heir, slot, it); if (old && home) (home.armory ||= []).push(old); addLog(w, heir, 'inherited', { item: label(it), who: p.id }); }
      else if (home && (it.name || (it.dur > 0.2 && it.q > 0))) (home.armory ||= []).push(it);
    }
  }
}
