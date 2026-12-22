// Skills and jobs (section 11): skills 0-20 grow with practice (faster for the young, the clever,
// the focused and the taught, slower near mastery); a band hands out jobs by skill and need;
// growth moments at 7, 10 and 13 add traits shaped by childhood; coming of age at adulthood.
import { CONFIG } from './config.js';
import { SKILLS, JOBS, RANKS } from './data.js';
import { expr } from './genetics.js';
import { ageOf, raceOf, addLog } from './entities.js';
import { addInnateTrait, pickGoal } from './mind.js';
import { ceremony, bandOf } from './settlement.js';
import { buildingsOf, homeOf } from './town.js';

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
// makes tools and arms, guards walk the streets of a town from the bronze age on, the rest
// gather or fish by skill and by what the camp has around it.
export function assignJobs(w, band, members) {
  const adults = members.filter((p) => ageOf(w, p) >= 15);
  for (const p of adults) p.job = null;
  const take = (job, pick) => { const free = adults.filter((p) => !p.job); if (!free.length) return; const p = free.reduce((a, b) => (pick(b) > pick(a) ? b : a)); p.job = job; };
  const chief = adults.find((p) => p.id === band.chiefId);
  if (chief) chief.job = 'leader';
  if (adults.length >= 6) take('healer', (p) => skill(p, 'medicine') + (p.traits.includes('kind') ? 3 : 0));
  if (adults.length >= 8 && !band.smithy) take('toolmaker', (p) => skill(p, 'carpentry'));
  if (band.settled) { // a town: builders for its sites, farmers for its fields, timber and stone
    const share = (job, n, by) => { for (let k = 0; k < n; k++) take(job, by); };
    if (band.smithy) { // good hands first, and those who live close by
      const shop = buildingsOf(w, band).find((b) => b.built && (b.type === 'blacksmith' || b.type === 'factory'));
      share('smith', Math.ceil(adults.length * CONFIG.SMITH_SHARE), (p) => { const h = homeOf(w, p); return skill(p, 'smithing') * 2 + skill(p, 'carpentry') - (h && shop ? Math.hypot(h.x - shop.x, h.y - shop.y) : 20) * 0.2; });
    }
    share('builder', Math.ceil(adults.length * CONFIG.BUILDER_SHARE), (p) => skill(p, 'construction'));
    share('farmer', Math.ceil(buildingsOf(w, band).filter((b) => b.type === 'field').length / 3), (p) => skill(p, 'farming'));
    share('woodcutter', adults.length >= 5 ? Math.ceil(adults.length / 14) : 0, (p) => skill(p, 'woodcutting'));
    if ((band.stage || 0) >= 1) share('miner', adults.length >= 8 ? Math.ceil(adults.length / 25) : 0, (p) => skill(p, 'mining'));
    if ((band.game || 0) > 5) share('hunter', Math.ceil(adults.length / ((band.era || 0) < 6 ? 14 : 40)), (p) => skill(p, 'hunting') + skill(p, 'archery') + (p.sex === 'M' ? 2 : 0) - (ageOf(w, p) > 50 ? 9 : 0)); // where game comes near
    if ((band.era || 0) >= 1 && (band.stage || 0) >= 2) share('guard', Math.ceil(adults.length * CONFIG.GUARD_SHARE), (p) => (p.sex === 'M' && ageOf(w, p) < 46 ? 20 : -20) + skill(p, 'melee') + (p.traits.includes('strong') ? 3 : 0));
  } else if (adults.length >= 10 && band.shelter < 2) take('builder', (p) => skill(p, 'construction'));
  for (const p of adults) {
    if (p.job) continue;
    const fish = skill(p, 'fishing') + (band.nearWater ? 2 : -10), gather = skill(p, 'foraging') + 1, hunt = skill(p, 'hunting') + ((band.game || 0) > 10 ? 1.5 : -10);
    p.job = hunt > gather && hunt >= fish ? 'hunter' : fish > gather ? 'fisher' : (skill(p, 'woodcutting') > gather + 3 ? 'woodcutter' : 'gatherer');
  }
}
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
