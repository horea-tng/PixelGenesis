// Skills and jobs (section 11): skills 0-20 grow with practice (faster for the young, the clever,
// the focused and the taught, slower near mastery); a band hands out jobs by skill and need;
// growth moments at 7, 10 and 13 add traits shaped by childhood; coming of age at adulthood.
import { CONFIG } from './config.js';
import { SKILLS, JOBS, RANKS } from './data.js';
import { expr } from './genetics.js';
import { ageOf, raceOf, addLog } from './entities.js';
import { addInnateTrait, pickGoal } from './mind.js';
import { ceremony, bandOf } from './settlement.js';
import { buildingsOf, homeOf, staffOf } from './town.js';
import { missing } from './materials.js';
import { daring } from './land.js';
import { rush } from './mining.js';

export const SKILL = Object.fromEntries(SKILLS.map((s, i) => [s, i]));
export const skill = (p, id) => p.skills?.[SKILL[id]] ?? 0;

export function gainXp(p, id, amount) {
  const i = SKILL[id], cur = p.skills[i];
  const iq = (expr(p.genome, 'intelligence1') + expr(p.genome, 'intelligence2')) / 2;
  let rate = (0.5 + iq) * (p.traits.includes('genius') ? 1.5 : p.traits.includes('dull') ? 0.7 : 1);
  rate *= (p.age ?? 20) < 18 ? CONFIG.YOUNG_LEARNING : 1;
  rate *= 0.6 + (p.mind?.focus ?? 50) / 125;
  if (p.mind?.inspired) rate *= 1.5;
  p.skills[i] = Math.min(20, cur + amount * rate * CONFIG.SKILL_XP_RATE / (1 + cur * 0.15));
}
export const rankOf = (level) => RANKS.reduce((r, x) => (level >= x.skill ? x.id : r), RANKS[0].id);

// Jobs (section 11): the chief leads, the best healer heals, a toolmaker (smiths, once there is a smithy)
// makes tools and arms, guards walk the streets of a town from the bronze age on. The more a town lacks
// timber, stone and metal, the more of its people go out for them (materials.js). Its public buildings give
// work to merchants, priests, teachers, clerks and factory hands, so the bigger and the later the town, the
// fewer live off the land; only camps and young villages gather and fish by skill and by what lies around.
const SEATS = ['fisher', 'merchant', 'priest', 'teacher', 'healer', 'worker', 'clerk']; // in this order the posts are filled
export function assignJobs(w, band, members) {
  const adults = members.filter((p) => ageOf(w, p) >= 15), n = adults.length, era = band.era || 0, policy = w.state.kingdoms?.find((k) => k.id === band.kingdom)?.policy;
  for (const p of adults) p.job = null;
  const take = (job, pick) => { const free = adults.filter((p) => !p.job); if (!free.length) return; const p = free.reduce((a, b) => (pick(b) > pick(a) ? b : a)); p.job = job; };
  const share = (job, many, by = (p) => skill(p, jobSkill(job))) => { for (let k = 0; k < many; k++) take(job, by); };
  const chief = adults.find((p) => p.id === band.chiefId);
  if (chief) chief.job = 'leader';
  if (n >= 6) take('healer', (p) => skill(p, 'medicine') + (p.traits.includes('kind') ? 3 : 0));
  if (n >= 8 && !band.smithy) take('toolmaker', (p) => skill(p, 'carpentry'));
  if (band.settled) {
    // the most adventurous go exploring (land.js), whoever went before rather than somebody new
    const outward = band.expand > w.tick || policy === 'expand', go = n < CONFIG.EXPLORER_FROM ? 0 : Math.min(CONFIG.EXPLORERS_MAX, Math.ceil(n * CONFIG.EXPLORER_SHARE)) * (outward ? 2 : 1);
    share('explorer', go, (p) => daring(p) + (p.flags ? 0.3 : 0) + (p.ai.quest ? 0.5 : 0) - (ageOf(w, p) > 45 || ageOf(w, p) < 17 ? 0.6 : 0) - (p.body.nursing || p.body.preg ? 1 : 0));
    const all = buildingsOf(w, band);
    if (band.smithy) { // good hands first, and those who live close by
      const shop = all.find((b) => b.built && (b.type === 'blacksmith' || b.type === 'factory'));
      share('smith', Math.ceil(n * CONFIG.SMITH_SHARE), (p) => { const h = homeOf(w, p); return skill(p, 'smithing') * 2 + skill(p, 'carpentry') - (h && shop ? Math.hypot(h.x - shop.x, h.y - shop.y) : 20) * 0.2; });
    }
    share('builder', Math.ceil(n * CONFIG.BUILDER_SHARE * (policy === 'build' ? 1.5 : 1) * ((band.stage || 0) < 3 ? 2 : 1))); // a young place has everything still to build
    share('farmer', Math.ceil(all.filter((b) => b.type === 'field').length / (era >= 6 ? CONFIG.FIELDS_PER_TRACTOR : CONFIG.FIELDS_PER_FARMER)));
    // the hands that bring in what the town builds with, split between trees and rocks by the hours each will take
    const rock = (missing(band, 1) + missing(band, 2)) * CONFIG.ROCK_HOURS, hours = missing(band, 0) * CONFIG.WOOD_HOURS + rock;
    const hands = n * (era >= 6 ? CONFIG.HANDS_LATE : CONFIG.HANDS_SHARE) * Math.max(CONFIG.HANDS_IDLE, Math.min(1, hours / (n * CONFIG.HANDS_FULL))), cut = Math.round(hands * (hours ? 1 - rock / hours : 0.3));
    share('woodcutter', n >= 5 ? Math.max(1, cut) : 0);
    band.miners = n >= 4 ? Math.max(1, Math.round(hands) - cut, rush(w, band, n)) : 0; // more when there is a heap of ore at the door
    share('miner', band.miners, (p) => skill(p, 'mining') + (p.sex === 'M' ? 1 : 0));
    if ((band.game || 0) > 5 && era < 6) share('hunter', Math.ceil(n / 14), (p) => skill(p, 'hunting') + skill(p, 'archery') + (p.sex === 'M' ? 2 : 0) - (ageOf(w, p) > 50 ? 9 : 0)); // where game comes near
    if (era >= 1 && (band.stage || 0) >= 2) share('guard', Math.ceil(n * CONFIG.GUARD_SHARE), (p) => (p.sex === 'M' && ageOf(w, p) < 46 ? 20 : -20) + skill(p, 'melee') + (p.traits.includes('strong') ? 3 : 0));
    for (const job of SEATS) share(job, all.reduce((s, b) => { const post = b.built && staffOf(b.type, era); return s + (post && post[0] === job ? post[1] : 0); }, 0));
  } else if (n >= 10 && band.shelter < 2) take('builder', (p) => skill(p, 'construction'));
  for (const p of adults) {
    if (p.job) continue;
    if (band.settled && era >= 3 && (band.stage || 0) >= 2) { p.job = era >= 6 ? 'worker' : 'artisan'; continue; }
    const fish = skill(p, 'fishing') + (band.nearWater ? 2 : -10), gather = skill(p, 'foraging') + 1, hunt = skill(p, 'hunting') + ((band.game || 0) > 10 ? 1.5 : -10);
    p.job = hunt > gather && hunt >= fish ? 'hunter' : fish > gather ? 'fisher' : (skill(p, 'woodcutting') > gather + 3 ? 'woodcutter' : 'gatherer');
  }
}
// What some jobs are called from a certain age on.
const TITLES = { leader: [5, 'mayor'], guard: [7, 'policeman'], healer: [6, 'doctor'], woodcutter: [7, 'forester'], smith: [6, 'mechanic'], merchant: [6, 'shopkeeper'] };
export const jobTitle = (job, era) => (era >= TITLES[job]?.[0] ? TITLES[job][1] : job);
export const jobSkill = (job) => JOBS.find((j) => j.id === job)?.skill || 'foraging';

// Growth moments (section 9): at 7, 10 and 13 a child gains a trait (upbringing counts: an orphan or
// a hungry child leans one way, a well-loved one another); at the adult age, coming of age.
export function growthDay(w, p, rng) {
  const age = ageOf(w, p), m = p.mind;
  for (const at of CONFIG.GROWTH_MOMENTS) {
    if (age < at || m.growth.includes(at)) continue;
    m.growth.push(at);
    if (p.traits.includes('orphan') && rng.chance(0.4) && !p.traits.includes('cheerful')) p.traits.push(rng.chance(0.5) ? 'melancholic' : 'tough');
    else addInnateTrait(p, rng);
    if (at === 13 && !m.goal) m.goal = pickGoal(m, rng);
    addLog(w, p, 'growth_moment', { age: at });
  }
  const adult = raceOf(p).adult;
  if (age >= adult && !m.growth.includes(adult)) {
    m.growth.push(adult);
    ceremony(w, bandOf(w, p), 'coming_of_age', p);
  }
}
