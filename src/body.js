// Body and health (section 7): growth (Preece-Baines curve toward a genetic height, stunted by
// childhood hunger), energy balance on the two clocks (a game day of eating stands for
// BIO_DAYS_PER_GAME_DAY real days of fat change), starvation, thirst, body heat, injuries per
// body part, diseases that spread through the spatial hash, fertility and pregnancy, and the
// background Siler mortality curve fitted to forager life tables. Every death has a cause.
import { CONFIG } from './config.js';
import { homeWarmth } from './town.js';
import { DISEASES, INJURIES, BIOMES, TRAITS, NEEDS } from './data.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, WATER, dateOf } from './world.js';
import { airTemp } from './climate.js';
import { heightPotential, expr, conditions } from './genetics.js';
import { ageOf, lifePace, stageOf, raceOf, kill, near, alive, person, createPerson, addLog, inbreeding, tileOf, TICKS_PER_YEAR } from './entities.js';
import { addMoodlet, emote } from './mind.js';
import { bandOf, placeOf, joinBand, ceremony } from './settlement.js';
import { addSecret } from './social.js';

const DISEASE = Object.fromEntries(DISEASES.map((d) => [d.id, d]));
const INJURY = Object.fromEntries(INJURIES.map((d) => [d.id, d]));
const BIO = CONFIG.BIO_DAYS_PER_GAME_DAY;
const traitMod = (p, key, base = 1) => { let m = base; for (const id of p.traits) { const v = TRAITS_BY_ID[id]?.mod[key]; if (v !== undefined) m *= v; } return m; };
const TRAITS_BY_ID = Object.fromEntries(TRAITS.map((t) => [t.id, t]));
const has = (p, id) => p.traits.includes(id);

// ---------- growth ----------
// Preece-Baines model 1 for ages 3+; infancy rises from birth length along a square-root curve.
function pb(t, h1, theta) { const ht = h1 * 0.93; return h1 - 2 * (h1 - ht) / (Math.exp(0.11 * (t - theta)) + Math.exp(1.2 * (t - theta))); }
export function heightAt(age, h1, theta) {
  if (age >= 3) return pb(age, h1, theta);
  const h3 = pb(3, h1, theta);
  return CONFIG.BIRTH_LENGTH_CM + (h3 - CONFIG.BIRTH_LENGTH_CM) * Math.sqrt(Math.max(0, age) / 3);
}
// Lean mass per m^2 of height: babies are mostly water and little muscle; adults reach the race value.
const leanBmiAt = (age, race, sex) => { const adult = sex === 'M' ? race.leanBmiM : race.leanBmiF; return age >= 18 ? adult : CONFIG.CHILD_LEAN_BMI + (adult - CONFIG.CHILD_LEAN_BMI) * Math.max(0, age - 2) / 16; };

export function createBody(w, p, race, age, rng) {
  const pot = heightPotential(p.genome, p.sex, race, p.devZ);
  const theta = (p.sex === 'M' ? race.peakHeightAgeM : race.peakHeightAgeF) + rng.gauss(0, 0.8);
  const b = {
    pot, theta, stunt: 0, height: 0, lean: 0, fat: 0,
    hunger: rng.range(60, 90), thirst: rng.range(60, 90), rest: rng.range(60, 90), warmth: 100, hygiene: 80,
    intake: 0, spent: 0, blood: 100, damage: { cold: 0, heat: 0, starve: 0, thirst: 0, illness: 0 }, zeroThirst: 0,
    injuries: [], ill: [], immune: [], statuses: [], asleep: false,
    menarche: rng.range(...race.pubertyF), menopause: rng.range(...race.menopause), preg: null, lastBirth: null,
    conditions: conditions(p.genome),
    nursing: false, balAvg: undefined, leanPeak: 0, lastBalance: 0, lastIntake: 0, feel: 20, air: 20,
  };
  b.height = heightAt(age, pot, theta);
  const h = b.height / 100;
  b.lean = leanBmiAt(age, race, p.sex) * h * h;
  const [lo, hi] = age < 14 ? [14, 20] : p.sex === 'M' ? race.fatPctM : race.fatPctF;
  const pct = rng.range(lo, hi) / 100;
  b.fat = b.lean * pct / (1 - pct);
  if (b.conditions.includes('infertility')) p.traits.push('infertile');
  return b;
}
export const weight = (b) => b.lean + b.fat;
// Essential fat: children carry little sex difference before puberty.
export const essentialPct = (p, age) => (age < 13 ? CONFIG.ESSENTIAL_FAT_PCT.M : CONFIG.ESSENTIAL_FAT_PCT[p.sex]);
export const fatPct = (b) => (100 * b.fat) / weight(b);
export const bmi = (b) => weight(b) / (b.height / 100) ** 2;

// Basal metabolic rate (kcal/day): Schofield for children, Mifflin-St Jeor for adults.
export function bmr(p, age) {
  const b = p.body, kg = weight(b), M = p.sex === 'M';
  if (age < 3) return M ? 59.5 * kg - 30 : 58.3 * kg - 31;
  if (age < 10) return M ? 22.7 * kg + 495 : 22.5 * kg + 499;
  if (age < 18) return M ? 17.5 * kg + 651 : 12.2 * kg + 746;
  return 10 * kg + 6.25 * b.height - 5 * age + (M ? 5 : -161);
}
// Daily energy needs at the usual forager activity level (used for meal sizes and hunger).
export function tdee(p, age = null) {
  const a = age ?? (p.age || 0);
  let e = bmr(p, a) * CONFIG.PAL_AVERAGE;
  if (p.body.preg) e += CONFIG.PREGNANCY_KCAL;
  if (p.body.nursing) e += CONFIG.LACTATION_KCAL;
  return Math.max(300, e);
}

// Eating: kcal go to the day's intake and fill the stomach (eating a day's needs over a day keeps
// hunger level). Returns the kcal actually eaten.
export function eat(p, kcal) {
  const b = p.body, need = tdee(p);
  // a thin body is hungrier: below a healthy fat level it can eat up to twice a day's needs to rebuild
  const room = (100 - b.hunger) * need * NEEDS_DECAY.hunger / 100 * (1 + Math.max(0, 1 - fatPct(b) / CONFIG.FAT_FOR_FERTILITY));
  const eaten = Math.max(0, Math.min(kcal, room));
  b.intake += eaten;
  b.hunger = Math.min(100, b.hunger + (eaten / need) * 100 / NEEDS_DECAY.hunger);
  return eaten;
}
export function drink(p) { p.body.thirst = 100; p.body.zeroThirst = 0; }
const NEEDS_DECAY = Object.fromEntries(NEEDS.map((n) => [n.id, n.decayDays])); // full to empty in game days (section 8)

// ---------- injuries and illness ----------
export function injure(w, p, part, type, sev, rng, bus) {
  const def = INJURY[type];
  p.body.injuries.push({ part, type, sev: Math.min(100, sev), days: def.heal * (sev / 50) * (1.5 - expr(p.genome, 'healing')), infected: rng.chance(def.infect * sev / 100) });
  addMoodlet(w, p, 'injured');
  if (part === 'head' && sev > 70) p.body.damage.illness += 10;
  if ((part === 'eyeL' || part === 'eyeR') && sev > 80 && !has(p, 'one_eyed')) p.traits.push('one_eyed');
  if ((part === 'legL' || part === 'legR') && type === 'fracture' && sev > 85 && rng.chance(0.3) && !has(p, 'crippled')) p.traits.push('crippled');
  if (sev > 60 && !has(p, 'scarred') && rng.chance(0.3)) p.traits.push('scarred');
  addLog(w, p, 'injured', { part, type });
}

// A blow from a disaster: a wound anywhere, and death at once when the body cannot take it.
export function hurt(w, p, sev, type, cause, bus) {
  if (!p.alive) return;
  injure(w, p, w.rng.pick(['head', 'torso', 'armL', 'armR', 'legL', 'legR']), type, sev, w.rng, bus);
  p.hurt = w.tick;
  p.health = healthOf(p);
  if (p.health <= 0) kill(w, p, cause, null, bus);
}

export function infect(w, p, id, bus) {
  const b = p.body;
  if (b.immune.includes(id) || b.ill.some((d) => d.id === id)) return false;
  b.ill.push({ id, phase: 'inc', left: DISEASE[id].incubation });
  return true;
}

function susceptibility(w, p, age) {
  const g = p.genome, immunity = (expr(g, 'immunity1') + expr(g, 'immunity2') + expr(g, 'immunity3')) / 3;
  let s = 1.6 - 1.2 * immunity;
  if (age < 3) s *= 1.5; else if (age > 60) s *= 1.3;
  if (fatPct(p.body) < (p.sex === 'M' ? 8 : 16)) s *= 1.5;
  return s * (1 / traitMod(p, 'immunity'));
}

// ---------- the hourly body step ----------
export function bodyHour(w, p, rng, bus, hour) {
  const b = p.body, age = (p.age = ageOf(w, p)), i = tileOf(w, p), t = w.tiles;
  const stage = (p.stage = stageOf(w, p));
  const need = tdee(p, age), H = 1 / CONFIG.HOURS_PER_DAY;
  // energy spent this hour; hunger follows it, so a day of eating what was burned keeps hunger level
  const burned = bmr(p, age) * (p.ai.act || 1.4) * H + (b.preg ? CONFIG.PREGNANCY_KCAL * H : 0) + (b.nursing ? CONFIG.LACTATION_KCAL * H : 0);
  b.spent += burned;
  // needs: hunger falls faster when lean, slower when fat (appetite)
  const appetite = Math.min(1.3, Math.max(0.6, 1 + (CONFIG.TARGET_FAT_PCT[p.sex] - fatPct(b)) * 0.03));
  const sleepMul = b.asleep ? CONFIG.SLEEP_NEED_SLOWDOWN : 1; // a sleeping body burns and sweats less
  b.hunger = Math.max(0, b.hunger - (burned / need) * (100 / NEEDS_DECAY.hunger) * appetite * traitMod(p, 'eat'));
  b.thirst = Math.max(0, b.thirst - (100 * H / NEEDS_DECAY.thirst) * (airTemp(w, i, w.tick) > CONFIG.HOT_THIRST_C ? 1.4 : 1) * sleepMul);
  if (b.asleep) b.rest = Math.min(100, b.rest + 100 * H / CONFIG.SLEEP_REFILL_DAYS);
  else b.rest = Math.max(0, b.rest - 100 * H / NEEDS_DECAY.rest);
  b.hygiene = Math.max(0, b.hygiene - 100 * H / NEEDS_DECAY.hygiene);
  if (b.thirst <= 0) { b.zeroThirst += H; b.damage.thirst += CONFIG.DEHYDRATION_DAMAGE_PER_HOUR; } else { b.zeroThirst = Math.max(0, b.zeroThirst - H); b.damage.thirst = Math.max(0, b.damage.thirst - 2); }
  // body heat
  const band = bandOf(w, p), at = placeOf(w, p), air = airTemp(w, i, w.tick);
  const own = CONFIG.CLOTHES_C + (band?.era || 0) * CONFIG.CLOTHES_ERA_C + (p.gear.boots ? CONFIG.BOOTS_C : 0) + (expr(p.genome, 'coldTolerance') - 0.5) * 8 + Math.min(4, fatPct(b) / 8); // what they wear and what they are made of
  let feel = air + own;
  const home = homeWarmth(w, p);
  if (home !== null) feel += home; // a hearth inside walls
  else if (at && at.fire && Math.hypot(p.x - at.campX, p.y - at.campY) <= CONFIG.FIRE_RADIUS) feel += CONFIG.FIRE_WARMTH + at.shelter * CONFIG.SHELTER_WARMTH;
  else if (p.trek || p.soldier?.f) feel += CONFIG.FIRE_WARMTH; // camp fires by the road and behind the line
  if (t.snow[i] > 40) feel -= 3;
  const hot = air + (expr(p.genome, 'heatTolerance') - 0.5) * -8;
  b.feel = feel;
  b.air = feel - own; // air plus fire, shelter and snow
  if (feel < CONFIG.COMFORT_LOW_C) b.warmth = Math.max(0, b.warmth - (CONFIG.COMFORT_LOW_C - feel) * CONFIG.COLD_LOSS_PER_C_HOUR);
  else if (hot > CONFIG.COMFORT_HIGH_C) b.warmth = Math.max(0, b.warmth - (hot - CONFIG.COMFORT_HIGH_C) * CONFIG.COLD_LOSS_PER_C_HOUR);
  else b.warmth = Math.min(100, b.warmth + CONFIG.WARMTH_RECOVERY_PER_HOUR);
  const cold = feel < CONFIG.COMFORT_LOW_C;
  if (b.warmth < 15) b.damage[cold ? 'cold' : 'heat'] += CONFIG.EXPOSURE_DAMAGE_PER_HOUR;
  else { b.damage.cold = Math.max(0, b.damage.cold - 2); b.damage.heat = Math.max(0, b.damage.heat - 2); }
  if (cold && b.warmth < 10 && feel < -10 && rng.chance(0.02)) injure(w, p, rng.pick(['armL', 'armR', 'legL', 'legR', 'head']), 'frostbite', rng.range(20, 60), rng, bus);
  // hazards on the tile
  if (t.lava[i]) return kill(w, p, 'lava', null, bus);
  if (t.fire[i]) { injure(w, p, 'torso', 'burn', rng.range(20, 50), rng, bus); emote(p, 'fear'); if (b.injuries.filter((x) => x.type === 'burn').length > 3) return kill(w, p, 'fire', null, bus); }
  if (t.radiation[i] > CONFIG.RADIATION_SHOWS && rng.chance(t.radiation[i] / 255 * CONFIG.RADIATION_HARM)) { hurt(w, p, rng.range(...CONFIG.RADIATION_HURTS), 'poison', 'radiation', bus); if (!p.alive) return; }
  if (t.flood[i] > CONFIG.FLOOD_DROWNS && !t.road[i] && rng.chance(CONFIG.FLOOD_DROWN_CHANCE * (1.5 - expr(p.genome, 'swimming')))) return kill(w, p, 'drowning', null, bus);
  if (t.waterType[i] !== WATER.NONE && t.waterDepth[i] > CONFIG.WADE_DEPTH && !t.ice[i] && !t.road[i] && rng.chance(CONFIG.DROWN_CHANCE_PER_HOUR * (1.5 - expr(p.genome, 'swimming')))) return kill(w, p, 'drowning', null, bus);
  // injuries bleed
  let bleed = 0;
  for (const inj of b.injuries) if (!inj.bandaged) bleed += INJURY[inj.type].bleed * inj.sev / 50;
  if (bleed > 0) b.blood = Math.max(0, b.blood - bleed);
  else b.blood = Math.min(100, b.blood + 1);
  // illness: spread to neighbours and fever damage
  for (const d of b.ill) {
    if (d.phase !== 'ill') continue;
    const def = DISEASE[d.id];
    if (def.spread === 'air' || def.spread === 'contact') {
      const r = def.spread === 'air' ? 2 : 1.2;
      near(w, p.x, p.y, r, (o) => { if (o !== p && rng.chance(def.contagion * susceptibility(w, o, o.age || 20))) infect(w, o, d.id, bus); });
    }
  }
  b.damage.illness = b.ill.reduce((s, d) => s + (d.phase === 'ill' ? DISEASE[d.id].fever * 6 : 0), 0);
  // health and death
  const health = healthOf(p);
  if (health <= 0 || b.blood <= 20 || b.zeroThirst >= CONFIG.DEHYDRATION_DEATH_DAYS) return kill(w, p, deathCause(p), null, bus);
  b.statuses = statusesOf(p, stage);
}

export function healthOf(p) {
  const b = p.body, d = b.damage, inj = b.injuries.reduce((s, x) => s + x.sev * CONFIG.INJURY_HEALTH_SHARE, 0);
  const max = 100 * traitMod(p, 'health') * (p.age > 60 ? Math.max(0.5, 1 - (p.age - 60) * 0.015) : 1);
  return Math.min(100, max - inj - d.cold - d.heat - d.starve - d.thirst - d.illness);
}

function deathCause(p) {
  const b = p.body;
  if (b.zeroThirst >= CONFIG.DEHYDRATION_DEATH_DAYS) return 'dehydration';
  if (b.blood <= 20) return 'bleeding';
  const d = b.damage, worst = Object.entries(d).sort((x, y) => y[1] - x[1])[0];
  if (worst[1] < 5) return b.injuries.length ? 'wounds' : 'illness';
  return { cold: 'hypothermia', heat: 'heatstroke', starve: 'starvation', thirst: 'dehydration', illness: b.ill[0] ? `disease_${b.ill[0].id}` : 'illness' }[worst[0]];
}

function statusesOf(p, stage) {
  const b = p.body, s = [];
  const fp = fatPct(b), ess = essentialPct(p, p.age);
  if (fp < ess + 1) s.push('starving'); else if (b.hunger < 25) s.push('hungry');
  if (b.thirst <= 0) s.push('dehydrated'); else if (b.thirst < 25) s.push('thirsty');
  if (b.rest < 15) s.push('exhausted');
  if (b.warmth < 15) s.push(b.feel < CONFIG.COMFORT_LOW_C ? 'hypothermic' : 'overheated');
  else if (b.warmth < 60) s.push(b.feel < CONFIG.COMFORT_LOW_C ? 'cold' : 'overheated');
  if (b.injuries.some((x) => !x.bandaged && INJURY[x.type].bleed > 0)) s.push('bleeding');
  if (b.injuries.reduce((m, x) => m + INJURY[x.type].pain * x.sev / 100, 0) > 15) s.push('in_pain');
  if (b.ill.some((d) => d.phase === 'ill')) s.push('sick');
  if (healthOf(p) < CONFIG.DOWNED_HEALTH) s.push('downed');
  if (b.preg) s.push('pregnant');
  if (b.nursing) s.push('nursing');
  if (b.asleep) s.push('asleep');
  if (p.mind?.inspired) s.push('inspired');
  if (p.mind?.breaking) s.push('breaking');
  if (has(p, 'blessed')) s.push('blessed');
  if (has(p, 'cursed')) s.push('cursed');
  return s;
}

// ---------- the daily body step ----------
export function bodyDay(w, p, rng, bus) {
  const b = p.body, age = ageOf(w, p), race = raceOf(p);
  // energy balance: one game day of eating stands for BIO real days of fat change
  const today = b.intake - b.spent;
  b.lastBalance = today; b.lastIntake = b.intake; b.intake = 0; b.spent = 0;
  b.balAvg = (b.balAvg ?? today) * (1 - CONFIG.BALANCE_SMOOTHING) + today * CONFIG.BALANCE_SMOOTHING;
  const balance = b.balAvg;
  const essential = weight(b) * essentialPct(p, age) / 100;
  const leanTarget = leanBmiAt(age, race, p.sex) * (b.height / 100) ** 2;
  // the fast life clock squeezes years of growing into days: a child that is not going hungry fills out
  // along with its height, whatever today's plate held
  if (age < CONFIG.GROWN_AGE && balance > -tdee(p, age) * CONFIG.STUNT_DEFICIT_SHARE) {
    const lean = Math.max(b.lean, leanTarget * CONFIG.CHILD_FED_LEAN);
    b.fat = Math.max(b.fat * lean / b.lean, lean * CONFIG.CHILD_FED_FAT); b.lean = lean;
  }
  if (balance >= 0) {
    // children put surplus into growing lean mass first
    const toLean = Math.min(Math.max(0, leanTarget - b.lean), balance * BIO / CONFIG.KCAL_PER_KG_LEAN);
    b.lean += toLean;
    b.fat += (balance - toLean * CONFIG.KCAL_PER_KG_LEAN / BIO) * BIO / CONFIG.KCAL_PER_KG_FAT;
    b.damage.starve = Math.max(0, b.damage.starve - 10);
  } else {
    let deficit = -balance * BIO;
    const fromFat = Math.min(deficit, Math.max(0, b.fat - essential) * CONFIG.KCAL_PER_KG_FAT);
    b.fat -= fromFat / CONFIG.KCAL_PER_KG_FAT; deficit -= fromFat;
    if (deficit > 0) { b.lean -= deficit / CONFIG.KCAL_PER_KG_LEAN; b.fat = Math.max(essential * 0.8, b.fat - deficit / CONFIG.KCAL_PER_KG_FAT * 0.1); }
    if (age < 18 && -balance > tdee(p, age) * CONFIG.STUNT_DEFICIT_SHARE) b.stunt = Math.min(CONFIG.STUNT_MAX_CM, b.stunt + CONFIG.STUNT_PER_HUNGRY_DAY);
  }
  b.leanPeak = Math.max(b.leanPeak || 0, b.lean);
  b.damage.starve = Math.max(0, (1 - b.lean / b.leanPeak) * 100 / (1 - CONFIG.STARVE_LEAN_SHARE));
  if (b.damage.starve >= 100) return kill(w, p, 'starvation', null, bus);
  // growth: height follows the curve toward the (stunted) potential
  if (age < 21) b.height = Math.max(b.height, heightAt(age, b.pot - b.stunt, b.theta));
  // illness progress (game days)
  for (const d of b.ill) {
    d.left -= 1;
    if (d.phase === 'inc' && d.left <= 0) { d.phase = 'ill'; d.left = DISEASE[d.id].days; addMoodlet(w, p, 'sick'); continue; }
    if (d.phase === 'ill' && d.left <= 0) {
      d.done = true;
      const def = DISEASE[d.id], gi = age < 3 ? 0 : age < 15 ? 1 : age < 50 ? 2 : 3;
      let m = def.mortality[gi] * susceptibility(w, p, age) * CONFIG.DISEASE_MORTALITY_MUL;
      if (d.cared) m *= CONFIG.CARE_MORTALITY_MUL;
      if (rng.chance(m)) return kill(w, p, `disease_${d.id}`, null, bus);
      if (def.immunity) b.immune.push(d.id);
      if (def.protects) b.immune.push(def.protects);
      if (def.scars && rng.chance(0.5) && !has(p, 'scarred')) p.traits.push('scarred');
    }
  }
  b.ill = b.ill.filter((d) => !d.done);
  // new strains: immunity to colds and flu fades after about a year
  if (b.immune.length && rng.chance(CONFIG.STRAIN_IMMUNITY_LOSS)) b.immune = b.immune.filter((id) => !DISEASE[id].fades);
  // new illnesses from the place and from age
  const i = tileOf(w, p), biome = BIOMES[w.tiles.biome[i]].id;
  const winter = dateOf(w.tick).season === 0;
  for (const def of DISEASES) {
    if (def.spread === 'biome' && def.biomes.includes(biome) && rng.chance(def.contagion * susceptibility(w, p, age))) infect(w, p, def.id, bus);
    if (def.spread === 'age' && age >= def.minAge && rng.chance(def.contagion * (age - def.minAge))) infect(w, p, def.id, bus);
    if (def.spread === 'air' && rng.chance(CONFIG.DISEASE_EMERGE_CHANCE * (winter ? def.winter || 1 : 0.3))) infect(w, p, def.id, bus);
  }
  // wounds heal (infected ones fester into wound rot)
  for (const inj of b.injuries) {
    inj.days -= (b.asleep || p.ai.task?.id === 'sleep' ? 1.2 : 1) * (0.5 + expr(p.genome, 'healing'));
    if (inj.infected && rng.chance(0.3)) { infect(w, p, 'wound_rot', bus); inj.infected = false; }
    inj.sev = Math.max(0, inj.sev - Math.max(4, inj.sev / Math.max(1, inj.days)));
  }
  b.injuries = b.injuries.filter((x) => x.sev > 0 && x.days > 0);
  if (!b.injuries.some((x) => INJURY[x.type].bleed)) b.blood = Math.min(100, b.blood + 20);
  // background mortality (Siler hazard per year; a game day is 1/24 year)
  const hazard = siler(age) * (1 + CONFIG.INBREEDING_MORTALITY * (p.f ?? 0)) * (age >= 30 ? traitMod(p, 'aging') * (1.6 - 1.2 * expr(p.genome, 'longevity')) : 1);
  if (rng.chance(hazard * lifePace(age) / (CONFIG.DAYS_PER_MONTH * CONFIG.MONTHS_PER_YEAR))) {
    const c = CONFIG.SILER;
    const parts = [c.a1 * Math.exp(-c.b1 * age), c.a2, c.a3 * Math.exp(c.b3 * age)];
    const r = rng.float() * (parts[0] + parts[1] + parts[2]);
    return kill(w, p, r < parts[0] ? 'infant_illness' : r < parts[0] + parts[1] ? 'accident' : p.age < 50 ? 'illness' : 'old_age', null, bus);
  }
  if (b.conditions.includes('weakHeart') && age > 30 && rng.chance(CONFIG.WEAK_HEART_DEATH)) return kill(w, p, 'heart', null, bus);
  // nursing: a mother nurses while her youngest is under the weaning age
  if (p.sex === 'F') {
    const kid = p.children.length ? alive(w, p.children[p.children.length - 1]) : null;
    b.nursing = !!(kid && ageOf(w, kid) < CONFIG.WEANING_YEARS);
    fertilityDay(w, p, rng, bus, age);
  }
}
const siler = (age) => { const c = CONFIG.SILER; return c.a1 * Math.exp(-c.b1 * age) + c.a2 + c.a3 * Math.exp(c.b3 * age); };

// ---------- fertility, pregnancy and birth (section 7) ----------
function fertilityDay(w, p, rng, bus, age) {
  const b = p.body;
  if (b.preg) { if (w.tick >= b.preg.due) giveBirth(w, p, rng, bus); return; }
  if (age < b.menarche || age >= b.menopause || has(p, 'infertile')) return;
  const partner = conceptionPartner(w, p, rng);
  if (!partner || ageOf(w, partner) < 14 || has(partner, 'infertile')) return;
  let c = CONFIG.CONCEPTION_PER_DAY * CONFIG.BIRTH_PACE * (0.6 + 0.8 * expr(p.genome, 'fertility')) * traitMod(p, 'fertility');
  c *= age < 18 ? CONFIG.TEEN_FECUNDITY : age > 30 ? Math.max(0.15, 1 - (age - 30) * 0.06) : 1;
  const fp = fatPct(b);
  if (fp < CONFIG.FAT_FOR_FERTILITY) c *= Math.max(0, (fp - CONFIG.ESSENTIAL_FAT_PCT.F) / (CONFIG.FAT_FOR_FERTILITY - CONFIG.ESSENTIAL_FAT_PCT.F));
  if (b.nursing) c *= CONFIG.AMENORRHEA_FACTOR;
  const band = bandOf(w, p);
  if (band && band.store < band.members.length * CONFIG.LEAN_STORE_DAYS * CONFIG.BAND_KCAL_PER_HEAD_DAY) c *= CONFIG.LEAN_TIMES_FERTILITY; // fewer babies while the store could not carry the band through a winter
  if (band?.settled && !p.homeId) c *= CONFIG.NO_HOME_FERTILITY; // couples wait for a roof: the builders set the pace of a town
  if (band?.holds) c *= Math.max(CONFIG.FULL_TOWN_BIRTHS, 1 - band.members.length / band.holds); // a town grows to the size of its age (ages.js)
  c *= Math.max(0, 1 - w.people.length / CONFIG.PEOPLE_SOFT_CAP); // the world fills up slowly near the most people a laptop can run
  const pa = ageOf(w, partner);
  if (pa > 50) c *= Math.max(0.2, 1 - (pa - 50) * 0.03);
  if (!rng.chance(c)) return;
  const twins = rng.chance(CONFIG.TWIN_CHANCE * (0.5 + expr(p.genome, 'twinning')));
  b.preg = { father: partner.id, start: w.tick, due: w.tick + Math.round(raceOf(p).pregnancyMonths * CONFIG.DAYS_PER_MONTH * TICKS_PER_DAY / CONFIG.BIRTH_PACE), twins, identical: twins && rng.chance(CONFIG.IDENTICAL_TWIN_SHARE) };
  addLog(w, p, 'pregnant', {});
}

// The spouse when he is in reach; an affair partner when there is one (social.js marks it).
function conceptionPartner(w, p, rng) {
  const lover = p.affairWith && alive(w, p.affairWith);
  if (lover && rng.chance(CONFIG.AFFAIR_CONCEPTION_SHARE) && Math.hypot(lover.x - p.x, lover.y - p.y) < CONFIG.PARTNER_REACH) return lover;
  const s = p.spouseId && alive(w, p.spouseId);
  if (s && s.sex !== p.sex && Math.hypot(s.x - p.x, s.y - p.y) < CONFIG.PARTNER_REACH) return s;
  return null;
}

export function giveBirth(w, p, rng, bus) {
  const preg = p.body.preg;
  p.body.preg = null;
  const father = person(w, preg.father), legal = p.spouseId || preg.father;
  const n = preg.twins ? 2 : 1, risk = CONFIG.MATERNAL_DEATH * (p.age > 35 ? 1.5 : p.age < 17 ? 1.5 : 1) * (n === 2 ? 2 : 1);
  const kids = [];
  let first = null;
  for (let k = 0; k < n; k++) {
    if (rng.chance(CONFIG.STILLBIRTH)) { addMoodlet(w, p, 'child_died'); continue; }
    const kid = createPerson(w, rng, {
      motherId: p.id, fatherId: father?.id, legalFatherId: legal, cultureId: p.cultureId, x: p.x, y: p.y,
      genome: preg.identical && first ? first.genome.slice() : undefined, sex: preg.identical && first ? first.sex : undefined,
    });
    kid.f = inbreeding(w, kid);
    if (preg.father !== legal) addSecret(w, 'illegitimate_child', p.id, kid.id, preg.father);
    const band = bandOf(w, p);
    if (band) joinBand(w, kid, band);
    first ||= kid;
    kids.push(kid);
    p.body.lastBirth = w.tick;
    addLog(w, p, 'gave_birth', { child: kid.id });
    if (bus) bus.emit('birth', { id: kid.id, mother: p.id, x: Math.round(p.x), y: Math.round(p.y) });
  }
  if (kids.length) {
    addMoodlet(w, p, 'child_born');
    const dad = alive(w, legal);
    if (dad) addMoodlet(w, dad, 'child_born');
    ceremony(w, bandOf(w, p), 'name_giving', kids[0]);
  }
  if (rng.chance(risk)) kill(w, p, 'childbirth', null, bus);
}

export function serializeBody(b) { return b; }
export function deserializeBody(b) { return b; }
export { NEEDS_DECAY, TICKS_PER_YEAR };
