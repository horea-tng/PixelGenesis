// Mind (section 8): Big Five personality (about 45% from genes), 18 facets, 20 values, traits,
// a life goal and fears, needs that decay on the game-day clock, mood from needs + traits +
// stacking moodlets, stress and mental breaks, inspiration, short emotions shown as emotes, and
// personal needs that raise focus when met. The person log doubles as their memories.
import { CONFIG } from './config.js';
import { NEEDS, PERSONAL_NEEDS, FACETS, VALUES, BIG_FIVE, LIFE_GOALS, FEARS, MOODLETS, TRAITS } from './data.js';
import { geneZ, expr } from './genetics.js';
import { addLog, raceOf } from './entities.js';

const MOODLET = Object.fromEntries(MOODLETS.map((m) => [m.id, m]));
const TRAIT = Object.fromEntries(TRAITS.map((t) => [t.id, t]));
const NEED_W = Object.fromEntries(NEEDS.map((n) => [n.id, n]));
const MIND_NEEDS = ['social', 'romance', 'family', 'fun', 'purpose', 'learning']; // the ones that decay in mind.js
const H = 1 / CONFIG.HOURS_PER_DAY;
const clamp = (v, lo = 0, hi = 100) => (v < lo ? lo : v > hi ? hi : v);

// Facet -> [Big Five factor, sign]: facets lean on the factor they belong to.
const FACET_OF = {
  love: ['agreeableness', 1], anger: ['neuroticism', 1], anxiety: ['neuroticism', 1], cheerfulness: ['extraversion', 1], envy: ['neuroticism', 1],
  greed: ['agreeableness', -1], bravery: ['neuroticism', -1], confidence: ['extraversion', 1], vanity: ['extraversion', 1], ambition: ['conscientiousness', 1],
  gratitude: ['agreeableness', 1], vengefulness: ['agreeableness', -1], cruelty: ['agreeableness', -1], curiosity: ['openness', 1], trust: ['agreeableness', 1],
  altruism: ['agreeableness', 1], humor: ['extraversion', 1], perseverance: ['conscientiousness', 1],
};
// Innate mind traits that personality makes likelier: trait -> [number, sign].
const TRAIT_LEAN = {
  cheerful: ['cheerfulness', 1], melancholic: ['cheerfulness', -1], brave: ['bravery', 1], cowardly: ['bravery', -1], kind: ['altruism', 1], cruel: ['cruelty', 1],
  greedy: ['greed', 1], generous: ['greed', -1], ambitious: ['ambition', 1], content: ['ambition', -1], curious: ['curiosity', 1], creative: ['openness', 1],
  diligent: ['conscientiousness', 1], lazy: ['conscientiousness', -1], charismatic: ['extraversion', 1], shy: ['extraversion', -1], paranoid: ['trust', -1],
  trusting: ['trust', 1], wrathful: ['anger', 1], patient: ['anger', -1], honest: ['honesty', 1], deceitful: ['honesty', -1], romantic: ['romance', 1],
  loyal: ['loyalty', 1], pious: ['tradition', 1], nature_lover: ['nature', 1], schemer: ['power', 1], just: ['fairness', 1], born_leader: ['power', 1],
};

export function createMind(w, p, rng, mother, father, culture, age) {
  const big = {};
  for (const f of BIG_FIVE) big[f] = clamp(50 + 15 * (Math.sqrt(CONFIG.PERSONALITY_HERITABILITY) * geneZ(p.genome, [f]) + Math.sqrt(1 - CONFIG.PERSONALITY_HERITABILITY) * rng.gauss(0, 1)));
  const facets = {};
  for (const f of FACETS) { const [b, s] = FACET_OF[f]; facets[f] = clamp(50 + 0.6 * s * (big[b] - 50) + rng.gauss(0, 12)); }
  const values = {};
  for (const v of VALUES) {
    const inherited = [mother, father].filter((x) => x?.mind).map((x) => x.mind.values[v]);
    values[v] = clamp(inherited.length ? inherited.reduce((a, b) => a + b, 0) / inherited.length + rng.gauss(0, 12) : 50 + rng.gauss(0, 20));
  }
  const m = {
    big, facets, values, orientation: rng.chance(CONFIG.ORIENTATION_GAY) ? 'gay' : rng.chance(CONFIG.ORIENTATION_BI) ? 'bi' : 'straight',
    goal: null, fears: rng.chance(0.3) ? [rng.pick(FEARS)] : [],
    needs: Object.fromEntries(MIND_NEEDS.concat(['safety', 'comfort', 'beauty', 'status']).map((n) => [n, rng.range(60, 90)])),
    personal: {}, focus: 50, mood: 50, moodlets: [], emotion: null, stress: 0, inspired: false, breaking: null,
    growth: CONFIG.GROWTH_MOMENTS.filter((a) => age >= a).concat(age >= raceOf(p).adult ? [raceOf(p).adult] : []),
  };
  for (const pn of PERSONAL_NEEDS) {
    const lean = pn.from.map((k) => { const neg = k[0] === '-', key = neg ? k.slice(1) : k; const v = big[key] ?? facets[key] ?? values[key] ?? 50; return neg ? 100 - v : v; });
    m.personal[pn.id] = { weight: Math.round(1 + 9 * (lean.reduce((a, b) => a + b, 0) / lean.length) / 100), met: 60 };
  }
  p.mind = m;
  geneTraits(p, rng);
  const innate = age < 7 ? 1 : age < 13 ? 2 : 3;
  for (let k = 0; k < innate; k++) addInnateTrait(p, rng);
  if (age >= 13) m.goal = pickGoal(m, rng);
  return m;
}

// Body and mind traits that follow straight from genes (section 5 -> 8).
function geneTraits(p, rng) {
  const g = p.genome, race = raceOf(p), [mean, sd] = p.sex === 'M' ? race.heightM : race.heightF;
  const pot = p.body?.pot ?? mean;
  const add = (id) => { if (!p.traits.includes(id) && !p.traits.includes(TRAIT[id].opposite)) p.traits.push(id); };
  if (expr(g, 'strength') > 0.62) add('strong'); else if (expr(g, 'strength') < 0.38) add('weak');
  if (expr(g, 'speed') > 0.63) add('fast'); else if (expr(g, 'speed') < 0.37) add('slow');
  if (expr(g, 'endurance') > 0.64) add('tough'); else if (expr(g, 'endurance') < 0.36) add('frail');
  if ((expr(g, 'immunity1') + expr(g, 'immunity2') + expr(g, 'immunity3')) / 3 < 0.4) add('sickly');
  if (expr(g, 'longevity') > 0.64) add('long_lived');
  const iq = (expr(g, 'intelligence1') + expr(g, 'intelligence2')) / 2;
  if (iq > 0.63) add('genius'); else if (iq < 0.37) add('dull');
  if (pot > mean + 1.5 * sd) add('tall'); else if (pot < mean - 1.5 * sd) add('short');
  if (pot > mean + 3 * sd) add('giant');
  if (rng.chance(0.07)) add('beautiful'); else if (rng.chance(0.05)) add('ugly');
  const chrono = expr(g, 'chronotype');
  if (chrono > 0.62) add('night_owl'); else if (chrono < 0.38) add('early_bird');
}

export function addInnateTrait(p, rng) {
  const m = p.mind, pool = TRAITS.filter((t) => t.innate && t.group === 'mind' && !p.traits.includes(t.id) && !p.traits.includes(t.opposite));
  if (!pool.length) return null;
  const weights = pool.map((t) => { const l = TRAIT_LEAN[t.id]; if (!l) return 1; const v = m.big[l[0]] ?? m.facets[l[0]] ?? m.values[l[0]] ?? 50; return Math.max(0.1, 1 + l[1] * (v - 50) / 15); });
  let r = rng.float() * weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < pool.length; k++) { r -= weights[k]; if (r <= 0) { p.traits.push(pool[k].id); return pool[k].id; } }
  return null;
}

const GOAL_LEAN = { big_family: 'family', true_love: 'romance', rich: 'commerce', master_craft: 'craftsmanship', rule: 'power', famous_warrior: 'martial', great_book: 'knowledge', monument: 'tradition', see_world: 'nature', serve_faith: 'faith', peace: 'peace', revenge: 'loyalty' };
export function pickGoal(m, rng) {
  const options = LIFE_GOALS.filter((g) => g !== 'revenge');
  const weights = options.map((g) => 1 + Math.max(0, (m.values[GOAL_LEAN[g]] ?? 50) - 40) / 10);
  let r = rng.float() * weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < options.length; k++) { r -= weights[k]; if (r <= 0) return options[k]; }
  return options[0];
}

// ---------- moodlets and emotions ----------
export function addMoodlet(w, p, id, scale = 1) {
  const def = MOODLET[id];
  if (!def || !p.mind) return;
  const until = w.tick + Math.round(def.days * CONFIG.SECONDS_PER_DAY * CONFIG.TICKS_PER_SECOND);
  const ex = p.mind.moodlets.find((m) => m.id === id);
  if (ex) { ex.stack = Math.min(CONFIG.MOODLET_STACK_MAX, ex.stack + 1); ex.until = until; return; }
  p.mind.moodlets.push({ id, value: def.value * scale, until, stack: 1 });
  if (Math.abs(def.value) >= 20) emote(p, def.value > 0 ? (id.includes('child') || id.includes('married') ? 'love' : 'joy') : id.includes('died') ? 'grief' : 'anger');
}
export function emote(p, id) { p.emote = { id, t: CONFIG.EMOTE_TICKS }; if (p.mind) p.mind.emotion = id; }

// Stacked moodlets count fully once, then half, then a quarter (diminishing returns).
const stackValue = (m) => m.value * (1 + (m.stack > 1 ? 0.5 : 0) + (m.stack > 2 ? 0.25 : 0));

// Mood breakdown for the inspector and for the mood number: [label, value].
export function moodParts(p) {
  const m = p.mind, b = p.body, parts = [];
  for (const id of p.traits) { const v = TRAIT[id]?.mod.mood; if (v) parts.push([`trait:${id}`, v]); }
  for (const x of m.moodlets) parts.push([`moodlet:${x.id}`, Math.round(stackValue(x))]);
  const bodyNeeds = { hunger: b.hunger, thirst: b.thirst, rest: b.rest, warmth: b.warmth, hygiene: b.hygiene, health: Math.max(0, p.health ?? 100) };
  const all = { ...bodyNeeds, ...m.needs };
  for (const [id, v] of Object.entries(all)) {
    const def = NEED_W[id];
    if (!def) continue;
    if (id === 'learning' && p.age >= 18) continue;
    if (id === 'purpose' && p.age < 13) continue;
    if (id === 'romance' && p.age < 16) continue;
    const c = ((v - 50) / 50) * def.weight * CONFIG.NEED_MOOD_SCALE;
    if (Math.abs(c) >= 1) parts.push([`need:${id}`, Math.round(c)]);
  }
  if (m.focus > 70) parts.push(['focus', 4]);
  return parts;
}

// ---------- the hourly mind step ----------
export function mindHour(w, p, rng, bus) {
  const m = p.mind;
  if (!m) return;
  for (const id of MIND_NEEDS) m.needs[id] = clamp(m.needs[id] - (100 * H / NEED_W[id].decayDays) * needDecayMod(p, id));
  m.needs.safety = clamp(m.needs.safety + 10); // threats knock it down (ai.js flee)
  m.needs.comfort = clamp(m.needs.comfort + (p.body.warmth > 60 ? 3 : -4));
  m.moodlets = m.moodlets.filter((x) => x.until > w.tick);
  for (const pn of Object.values(m.personal)) pn.met = clamp(pn.met - 100 * H / 3);
  const pw = Object.values(m.personal).reduce((s, x) => s + x.weight, 0);
  m.focus = Object.values(m.personal).reduce((s, x) => s + x.met * x.weight, 0) / pw;
  m.mood = clamp(50 + moodParts(p).reduce((s, [, v]) => s + v, 0));
  // stress builds under a bad mood and fades under a good one (section 8)
  m.stress = clamp(m.stress + (m.mood < CONFIG.STRESS_MOOD ? (CONFIG.STRESS_MOOD - m.mood) * 0.15 : -(m.mood - CONFIG.STRESS_MOOD) * 0.08) * (0.5 + m.big.neuroticism / 100));
  if (m.breaking) { if (w.tick >= m.breaking.until) endBreak(w, p, rng); }
  else if (m.stress > CONFIG.BREAK_STRESS && rng.chance(CONFIG.BREAK_CHANCE_PER_HOUR * (m.stress - CONFIG.BREAK_STRESS) / (100 - CONFIG.BREAK_STRESS))) startBreak(w, p, rng, bus);
  m.inspired = m.inspired ? w.tick < m.inspiredUntil : m.mood > CONFIG.INSPIRATION_MOOD && rng.chance(CONFIG.INSPIRATION_CHANCE);
  if (m.inspired && !m.inspiredUntil) { m.inspiredUntil = w.tick + CONFIG.SECONDS_PER_DAY * CONFIG.TICKS_PER_SECOND; addMoodlet(w, p, 'inspired'); }
  if (!m.inspired) m.inspiredUntil = 0;
  if (m.mood < 20 && rng.chance(0.05)) emote(p, m.needs.social < 20 ? 'loneliness' : 'grief');
  else if (m.mood > 80 && rng.chance(0.03)) emote(p, 'joy');
}

function needDecayMod(p, id) {
  const t = p.traits;
  if (id === 'social') return (t.includes('charismatic') ? 1.3 : 1) * (t.includes('shy') || t.includes('recluse') ? 0.6 : 1) * (0.6 + p.mind.big.extraversion / 125);
  if (id === 'romance') return t.includes('romantic') ? 1.4 : 1;
  if (id === 'learning') return p.age < 18 ? 1 : 0;
  return 1;
}

// Mental breaks (section 8): minor (sulk), major (tantrum, insults), extreme (runs off, or goes mad).
function startBreak(w, p, rng, bus) {
  const m = p.mind, kind = m.stress > 95 ? 'extreme' : m.stress > 85 ? 'major' : 'minor';
  m.breaking = { kind, until: w.tick + Math.round((kind === 'minor' ? 0.15 : kind === 'major' ? 0.25 : 0.5) * CONFIG.SECONDS_PER_DAY * CONFIG.TICKS_PER_SECOND) };
  emote(p, kind === 'minor' ? 'grief' : 'anger');
  addLog(w, p, 'break', { kind });
  if (kind === 'extreme' && rng.chance(CONFIG.MADNESS_CHANCE) && !p.traits.includes('mad')) p.traits.push('mad');
  if (bus) bus.emit('mentalBreak', { id: p.id, kind });
}
function endBreak(w, p, rng) {
  const m = p.mind;
  m.breaking = null;
  m.stress = Math.max(0, m.stress - 45);
  addMoodlet(w, p, 'catharsis');
  if (rng.chance(CONFIG.COPING_TRAIT_CHANCE)) {
    const options = ['athletic', 'journal_keeper', 'confider', 'workaholic', 'comfort_eater', 'recluse', 'irritable'].filter((t) => !p.traits.includes(t));
    const lean = { athletic: m.big.conscientiousness, journal_keeper: m.big.openness, confider: m.big.extraversion, workaholic: m.big.conscientiousness, comfort_eater: m.big.neuroticism, recluse: 100 - m.big.extraversion, irritable: m.big.neuroticism };
    options.sort((a, b) => lean[b] - lean[a] + rng.range(-20, 20));
    if (options[0]) { p.traits.push(options[0]); addLog(w, p, 'gained_trait', { trait: options[0] }); }
  }
}

// A personal need was met by a task (section 8): raises focus.
export function meetPersonal(p, taskId, amount = 25) {
  for (const pn of PERSONAL_NEEDS) if (pn.tasks.includes(taskId)) p.mind.personal[pn.id].met = clamp(p.mind.personal[pn.id].met + amount);
}

export function serializeMind(m) { return m; }
export function deserializeMind(m) { return m; }
