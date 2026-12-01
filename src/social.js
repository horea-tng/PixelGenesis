// Social life (section 10): relationships with an opinion breakdown, conversations picked from
// the interaction table, attraction and the romance pipeline (crush, lovers, wedding), marriage
// rules and residence, divorce, affairs, secrets that spread by gossip, reputation, grief, and the
// rare murder scheme. Kin and taboos come from the family tree in entities.js.
import { CONFIG } from './config.js';
import { INTERACTIONS, SECRETS, BIG_FIVE } from './data.js';
import { hash01 } from './rng.js';
import { alive, person, ageOf, relOf, kinType, canMarry, addLog, near, kill } from './entities.js';
import { addMoodlet, emote } from './mind.js';
import { gainXp, skill } from './skills.js';
import { injure } from './body.js';
import { bandOf, joinBand, ceremony } from './settlement.js';
import { cultureOf } from './culture.js';

const ACT = Object.fromEntries(INTERACTIONS.map((x) => [x.id, x]));
const SECRET = Object.fromEntries(SECRETS.map((x) => [x.id, x]));
const KIN_BONUS = { parent: 30, child: 30, sibling: 20, spouse: 25, half_sibling: 12, grandparent: 15, grandchild: 15, aunt_uncle: 8, nephew_niece: 8, cousin: 6, in_law: 5, step: 5 };

// ---------- opinion ----------
export function opinion(w, a, b) {
  const r = a.rel.get(b.id), parts = [];
  if (r) { if (r.deeds) parts.push(['deeds', r.deeds]); if (r.talk) parts.push(['talk', r.talk]); if (r.gossip) parts.push(['gossip', r.gossip]); }
  const k = kinType(w, a, b);
  if (k && KIN_BONUS[k]) parts.push([`kin:${k}`, KIN_BONUS[k]]);
  if (a.mind && b.mind) parts.push(['compatibility', Math.round(compat(a, b))]);
  if (a.cultureId !== b.cultureId) parts.push(['culture', a.traits.includes('xenophobe') ? -25 : a.traits.includes('xenophile') ? 10 : -5]);
  if (b.traits.includes('beautiful')) parts.push(['looks', 5]); else if (b.traits.includes('ugly')) parts.push(['looks', -5]);
  if (b.traits.includes('charismatic')) parts.push(['charisma', 8]);
  if (b.traits.includes('kind') && !a.traits.includes('cruel')) parts.push(['kind', 5]);
  if (b.notoriety) parts.push(['notoriety', -Math.min(30, Math.round(b.notoriety / 2))]);
  if (b.renown) parts.push(['renown', Math.min(20, Math.round(b.renown / 5))]);
  for (const s of w.state.secrets) if (s.owner === b.id && s.knownBy.includes(a.id)) parts.push([`secret:${s.type}`, -Math.round(SECRET[s.type].weight * (s.with === a.id ? 0 : 0.4))]);
  const total = Math.max(-100, Math.min(100, parts.reduce((s, [, v]) => s + v, 0)));
  return { total, parts };
}
// Personality fit: alike in agreeableness and values, extraverts get on with anyone.
function compat(a, b) {
  let d = 0;
  for (const f of BIG_FIVE) d += Math.abs(a.mind.big[f] - b.mind.big[f]);
  return 12 - d / 12 + (a.mind.big.agreeableness + b.mind.big.agreeableness - 100) / 20;
}

// Attraction (section 10): orientation, age, looks, chemistry (a fixed pair value).
export function attraction(w, a, b) {
  const r = relOf(a, b.id);
  if (r.attraction >= 0 && r.attrSet) return r.attraction;
  let v = 0;
  const aa = ageOf(w, a), ba = ageOf(w, b);
  const orient = a.mind.orientation === 'bi' || (a.mind.orientation === 'straight') === (a.sex !== b.sex);
  const k = kinType(w, a, b);
  if (orient && aa >= 16 && ba >= 16 && (k === null || k === 'in_law' || k === 'cousin')) {
    v = 40 + compat(a, b);
    for (const t of b.traits) v += t === 'beautiful' ? 25 : t === 'ugly' ? -25 : t === 'plain' ? -5 : t === 'scarred' ? -8 : 0;
    v -= Math.max(0, Math.abs(ba - (a.sex === 'M' ? Math.min(aa, 26) : Math.max(aa + 2, 22))) - 5) * 2;
    v += (hash01(Math.min(a.id, b.id), Math.max(a.id, b.id), 77) - 0.5) * 40; // chemistry
  }
  r.attraction = Math.max(0, Math.min(100, Math.round(v)));
  r.attrSet = true;
  return r.attraction;
}

// ---------- conversations ----------
export function interact(w, a, b, rng, forced = null) {
  const ra = relOf(a, b.id), rb = relOf(b, a.id);
  const op = opinion(w, a, b).total, opB = opinion(w, b, a).total;
  const id = forced || pickInteraction(w, a, b, op, ra, rng);
  const act = ACT[id];
  let ok = rng.chance(Math.max(0.1, Math.min(0.95, 0.5 + skill(a, 'diplomacy') / 40 + (a.traits.includes('charismatic') ? 0.15 : 0) + (a.traits.includes('shy') ? -0.1 : 0) + opB / 200)));
  if (act.tone < 0) ok = true;
  const delta = ok ? act.ok : act.fail;
  rb.talk = clampTalk(rb.talk + delta); ra.talk = clampTalk(ra.talk + delta * (act.tone < 0 ? 1 : 0.5));
  ra.familiarity = Math.min(100, ra.familiarity + act.fam); rb.familiarity = Math.min(100, rb.familiarity + act.fam);
  ra.last = rb.last = w.tick;
  if (act.tone >= 0) { a.mind.needs.social = Math.min(100, a.mind.needs.social + 15); b.mind.needs.social = Math.min(100, b.mind.needs.social + 15); }
  a.bubble = { icon: act.icon, t: CONFIG.BUBBLE_TICKS }; b.bubble = { icon: ok ? '🙂' : '😒', t: CONFIG.BUBBLE_TICKS };
  gainXp(a, 'diplomacy', 0.3);
  switch (id) {
    case 'deep_talk': case 'comfort': if (ok) { rb.trust = Math.min(100, rb.trust + 4); ra.trust = Math.min(100, ra.trust + 2); if (id === 'comfort') b.mind.stress = Math.max(0, b.mind.stress - 10); } break;
    case 'gossip': if (ok) spreadSecret(w, a, b, rng); break;
    case 'compliment': if (ok) addMoodlet(w, b, 'complimented'); break;
    case 'gift': addMoodlet(w, b, 'gift'); rb.deeds = Math.min(100, rb.deeds + 3); break;
    case 'flirt': if (ok) { ra.romance = (ra.romance || 0) + CONFIG.FLIRT_ROMANCE; rb.romance = (rb.romance || 0) + CONFIG.FLIRT_ROMANCE; emote(b, 'love'); } else addMoodlet(w, a, 'rejected'); break;
    case 'insult': case 'threaten': addMoodlet(w, b, 'insulted'); emote(b, 'anger'); break;
    case 'teach': { const best = bestSkillIndex(a); if (best >= 0) b.skills[best] = Math.min(20, b.skills[best] + CONFIG.TEACH_XP * (1 + skill(a, 'teaching') / 10) / (1 + b.skills[best] * 0.15)); gainXp(a, 'teaching', 0.5); if (b.mind.needs.learning !== undefined) b.mind.needs.learning = Math.min(100, b.mind.needs.learning + 20); break; }
    case 'brawl': brawl(w, a, b, rng); break;
    default: break;
  }
  return { id, ok };
}
const clampTalk = (v) => Math.max(-60, Math.min(60, v));
const bestSkillIndex = (p) => { let best = -1, v = 3; for (let i = 0; i < p.skills.length; i++) if (p.skills[i] > v) { v = p.skills[i]; best = i; } return best; };

function pickInteraction(w, a, b, op, r, rng) {
  const aa = ageOf(w, a), ba = ageOf(w, b), f = a.mind.facets;
  const wts = {
    greet: r.familiarity < 5 ? 5 : 0.5, small_talk: 4, joke: f.humor / 25, deep_talk: r.familiarity > 30 ? 2 + a.mind.big.openness / 50 : 0,
    gossip: knowsGossip(w, a, b) ? 1 + (100 - a.mind.big.agreeableness) / 50 : 0, compliment: a.mind.big.agreeableness / 40, gift: op > 40 ? 0.3 : 0,
    flirt: canFlirt(w, a, b, aa, ba) ? 2 + attraction(w, a, b) / 25 : 0, comfort: b.mind.mood < 30 ? 2 + f.altruism / 30 : 0,
    teach: aa >= 18 && ba < 18 && bestSkillIndex(a) >= 0 ? 2 : 0, boast: f.vanity / 40,
    argue: op < -10 || a.traits.includes('irritable') || a.traits.includes('wrathful') ? 1 + f.anger / 40 : 0.05,
    insult: op < -30 ? (a.traits.includes('cruel') ? 2 : 0.6) : 0, apologize: op < 0 && r.talk < -10 && a.mind.big.agreeableness > 55 ? 1.5 : 0,
    threaten: op < -50 ? 0.4 : 0, brawl: op < -60 && aa >= 15 && ba >= 15 && (a.traits.includes('wrathful') || a.traits.includes('bloodthirsty')) ? 0.6 : 0,
  };
  if (a.mind.breaking?.kind === 'major') return 'insult';
  let total = 0;
  for (const k in wts) total += wts[k];
  let x = rng.float() * total;
  for (const k in wts) { x -= wts[k]; if (x <= 0) return k; }
  return 'small_talk';
}
function canFlirt(w, a, b, aa, ba) {
  if (aa < 16 || ba < 16 || a.spouseId === b.id) return a.spouseId === b.id;
  if (!canMarry(w, a, b) && !(a.spouseId && a.traits.includes('unfaithful'))) return false;
  if (a.spouseId && !a.traits.includes('unfaithful') && !a.traits.includes('flirtatious')) return false;
  return attraction(w, a, b) >= CONFIG.FLIRT_ATTRACTION;
}

function brawl(w, a, b, rng) {
  const sa = skill(a, 'melee') + (a.traits.includes('strong') ? 4 : 0) + rng.range(0, 10), sb = skill(b, 'melee') + (b.traits.includes('strong') ? 4 : 0) + rng.range(0, 10);
  const [win, lose] = sa >= sb ? [a, b] : [b, a];
  injure(w, lose, rng.pick(['head', 'torso', 'armL', 'armR']), rng.chance(0.7) ? 'bruise' : 'cut', rng.range(15, 45), rng);
  addMoodlet(w, win, 'won_brawl'); addMoodlet(w, lose, 'brawl');
  gainXp(a, 'melee', 1); gainXp(b, 'melee', 1);
  relOf(lose, win.id).deeds -= 15; relOf(lose, win.id).fear = Math.min(100, (relOf(lose, win.id).fear || 0) + 20);
}

// ---------- secrets (section 10) ----------
export function addSecret(w, type, owner, about = null, withId = null) {
  const s = { id: w.state.nextSecretId++, type, owner, about, with: withId, knownBy: [owner], tick: w.tick };
  if (withId) s.knownBy.push(withId);
  w.state.secrets.push(s);
  if (w.state.secrets.length > CONFIG.SECRETS_MAX) w.state.secrets.shift();
  return s;
}
function knowsGossip(w, a, b) { return w.state.secrets.some((s) => s.knownBy.includes(a.id) && !s.knownBy.includes(b.id) && s.owner !== b.id && s.owner !== a.id); }
function spreadSecret(w, a, b, rng) {
  const options = w.state.secrets.filter((s) => s.knownBy.includes(a.id) && !s.knownBy.includes(b.id) && s.owner !== b.id && s.owner !== a.id);
  if (!options.length) return;
  learnSecret(w, b, rng.pick(options), rng);
}
export function learnSecret(w, p, s, rng) {
  if (s.knownBy.includes(p.id)) return;
  s.knownBy.push(p.id);
  const owner = person(w, s.owner);
  if (!owner) return;
  addLog(w, p, 'learned_secret', { owner: owner.id, secret: s.type });
  if (owner.alive && s.knownBy.length > CONFIG.SECRET_PUBLIC_AT) owner.notoriety = Math.min(100, owner.notoriety + SECRET[s.type].weight / 10);
  if (!owner.alive) return;
  if (s.type === 'affair' && owner.spouseId === p.id) {
    addMoodlet(w, p, 'betrayed'); emote(p, 'anger');
    relOf(p, owner.id).deeds -= 50; relOf(p, owner.id).trust = 0;
    const lover = alive(w, s.with);
    if (lover) relOf(p, lover.id).deeds -= 60;
    addMoodlet(w, owner, 'caught_cheating');
    if (rng.chance(CONFIG.DIVORCE_ON_BETRAYAL) && cultureOf(w, p.cultureId)?.divorce) divorce(w, p, owner);
  }
  if (s.type === 'illegitimate_child' && alive(w, s.about)?.legalFatherId === p.id) { addMoodlet(w, p, 'betrayed'); relOf(p, owner.id).deeds -= 40; }
}

// ---------- marriage (section 10) ----------
export function marry(w, a, b, bus) {
  a.spouseId = b.id; b.spouseId = a.id;
  for (const [x, y] of [[a, b], [b, a]]) {
    const r = relOf(x, y.id);
    r.labels = r.labels.filter((l) => l !== 'lover').concat('spouse');
    r.deeds = Math.min(100, r.deeds + 20); r.trust = Math.min(100, r.trust + 20);
    addMoodlet(w, x, 'married');
    addLog(w, x, 'married', { spouse: y.id });
    if (x.affairWith === y.id) x.affairWith = null;
  }
  // residence by the culture's rule (section 10)
  const c = cultureOf(w, a.cultureId);
  const [man, woman] = a.sex === 'M' ? [a, b] : [b, a];
  const rule = c?.residence || 'patrilocal';
  const ba = bandOf(w, man), bb = bandOf(w, woman);
  if (ba && bb && ba !== bb) {
    if (rule === 'matrilocal') joinBand(w, man, bb); else if (rule === 'patrilocal') joinBand(w, woman, ba);
    else (ba.members.length >= bb.members.length ? joinBand(w, woman, ba) : joinBand(w, man, bb));
  }
  ceremony(w, bandOf(w, a), 'wedding', a);
  if (bus) bus.emit('marriage', { a: a.id, b: b.id, x: Math.round(a.x), y: Math.round(a.y) });
}
export function divorce(w, a, b) {
  a.spouseId = null; b.spouseId = null;
  a.exSpouses.push(b.id); b.exSpouses.push(a.id);
  for (const [x, y] of [[a, b], [b, a]]) { relOf(x, y.id).labels = relOf(x, y.id).labels.filter((l) => l !== 'spouse'); addMoodlet(w, x, 'divorced'); addLog(w, x, 'divorced', { spouse: y.id }); }
}

// The daily social step for one person: romance, marriage, divorce, affairs, schemes, decay.
export function socialDay(w, p, rng, bus) {
  const age = ageOf(w, p), c = cultureOf(w, p.cultureId);
  for (const [id, r] of p.rel) {
    r.talk *= 0.97; r.gossip *= 0.99;
    if (!alive(w, id) && w.tick - r.last > CONFIG.REL_FORGET_TICKS && !kinType(w, p, person(w, id) || {})) p.rel.delete(id);
  }
  if (p.rel.size > CONFIG.REL_MAX) {
    const list = [...p.rel.entries()].sort((x, y) => (Math.abs(x[1].deeds + x[1].talk) + x[1].familiarity) - (Math.abs(y[1].deeds + y[1].talk) + y[1].familiarity));
    for (const [id] of list.slice(0, p.rel.size - CONFIG.REL_MAX)) if (!kinType(w, p, person(w, id) || {})) p.rel.delete(id);
  }
  if (age < 16) return;
  const spouse = p.spouseId && alive(w, p.spouseId);
  if (spouse) {
    const r = relOf(p, spouse.id);
    if (Math.hypot(spouse.x - p.x, spouse.y - p.y) < 20) r.deeds = Math.min(100, r.deeds + 0.3);
    const op = opinion(w, p, spouse).total;
    if (op < CONFIG.DIVORCE_OPINION && opinion(w, spouse, p).total < CONFIG.DIVORCE_OPINION && c?.divorce && rng.chance(CONFIG.DIVORCE_CHANCE)) { divorce(w, p, spouse); return; }
    affairDay(w, p, spouse, op, rng);
  } else if (p.spouseId) {
    p.spouseId = null;
  }
  if (!p.spouseId && age >= (p.sex === 'F' ? c?.marriageAgeF : c?.marriageAgeM) - 2) romanceDay(w, p, rng, bus, age);
  schemeDay(w, p, rng, bus, age);
}

// Romance (section 10): a single picks the most attractive suitable person nearby; time together
// and successful flirts build romance; at full mutual romance they marry.
function romanceDay(w, p, rng, bus, age) {
  const c = cultureOf(w, p.cultureId);
  let best = null, bestV = 0;
  near(w, p.x, p.y, CONFIG.MATE_SEARCH_RADIUS, (o) => {
    if (o === p || o.spouseId || !canMarry(w, p, o)) return;
    const oa = ageOf(w, o);
    if (oa < (o.sex === 'F' ? c.marriageAgeF : c.marriageAgeM) - 2 || Math.abs(oa - age) > CONFIG.MAX_AGE_GAP) return;
    const v = Math.min(attraction(w, p, o), attraction(w, o, p)) + opinion(w, p, o).total * 0.3;
    if (v > bestV) { bestV = v; best = o; }
  });
  if (!best || bestV < CONFIG.ROMANCE_MIN_ATTRACTION) return;
  p.ai.date = best.id;
  const ra = relOf(p, best.id), rb = relOf(best, p.id);
  const gain = CONFIG.ROMANCE_PER_DAY * (bestV / 50) * (p.traits.includes('romantic') ? 1.5 : 1) * (Math.hypot(best.x - p.x, best.y - p.y) < 25 ? 1 : 0.3);
  ra.romance = (ra.romance || 0) + gain; rb.romance = (rb.romance || 0) + gain * 0.7;
  if (ra.romance > 40 && !ra.labels.includes('lover')) { ra.labels.push('lover'); rb.labels.includes('lover') || rb.labels.push('lover'); addMoodlet(w, p, 'new_lover'); addMoodlet(w, best, 'new_lover'); }
  if (ra.romance >= 100 && rb.romance >= 100 && opinion(w, best, p).total > CONFIG.MARRY_OPINION) marry(w, p, best, bus);
}

// Affairs (section 10): the unfaithful, or the unhappily married, take a lover; it is a secret
// that witnesses can stumble on.
function affairDay(w, p, spouse, op, rng) {
  if (p.affairWith) {
    const lover = alive(w, p.affairWith);
    if (!lover) { p.affairWith = null; return; }
    if (rng.chance(CONFIG.AFFAIR_WITNESS_CHANCE)) {
      const band = bandOf(w, p), ids = band ? band.members.filter((id) => id !== p.id && id !== lover.id) : [];
      const witness = ids.length && alive(w, rng.pick(ids));
      const s = w.state.secrets.find((x) => x.type === 'affair' && x.owner === p.id && x.with === lover.id);
      if (witness && s) learnSecret(w, witness, s, rng);
    }
    if (rng.chance(0.02)) p.affairWith = null;
    return;
  }
  const tempted = p.traits.includes('unfaithful') ? 1 : op < 0 ? 0.3 : 0.03;
  if (!rng.chance(CONFIG.AFFAIR_CHANCE * tempted)) return;
  let best = null;
  near(w, p.x, p.y, 15, (o) => { if (o !== p && o !== spouse && ageOf(w, o) >= 16 && attraction(w, p, o) >= 60 && attraction(w, o, p) >= 50 && canMarry(w, p, o)) best = o; });
  if (!best) return;
  p.affairWith = best.id; best.affairWith = p.id;
  addSecret(w, 'affair', p.id, spouse.id, best.id);
  addLog(w, p, 'affair', { with: best.id });
}

// Murder schemes (section 10): rare, only against a deep rival, by the cruel or vengeful.
function schemeDay(w, p, rng, bus, age) {
  if (age < 16 || p.traits.includes('pacifist') || p.traits.includes('kind')) return;
  const s = p.schemes.find((x) => x.type === 'murder');
  if (!s) {
    if (!(p.traits.includes('cruel') || p.traits.includes('wrathful') || p.mind.facets.vengefulness > 75)) return;
    if (!rng.chance(CONFIG.MURDER_SCHEME_CHANCE)) return;
    let target = null;
    for (const [id] of p.rel) { const o = alive(w, id); if (o && opinion(w, p, o).total < CONFIG.MURDER_OPINION) { target = o; break; } }
    if (target) p.schemes.push({ type: 'murder', target: target.id, progress: 0 });
    return;
  }
  const target = alive(w, s.target);
  if (!target || opinion(w, p, target).total > CONFIG.MURDER_OPINION + 20) { p.schemes.splice(p.schemes.indexOf(s), 1); return; }
  s.progress += 5 + skill(p, 'melee') + rng.range(0, 5);
  if (s.progress < 80 || Math.hypot(target.x - p.x, target.y - p.y) > 30) return;
  p.schemes.splice(p.schemes.indexOf(s), 1);
  if (rng.chance(0.6)) {
    const kin = kinType(w, p, target);
    addSecret(w, 'murder', p.id, target.id);
    if (kin && !p.traits.includes('kinslayer')) p.traits.push('kinslayer');
    addLog(w, p, 'murdered', { victim: target.id });
    kill(w, target, 'murder', p.id, bus);
  } else brawl(w, p, target, rng);
}

// ---------- grief (section 10): every death touches kin, spouse and friends ----------
export function onDeath(w, dead) {
  const seen = new Set();
  const touch = (id, moodlet) => {
    const p = alive(w, id);
    if (!p || seen.has(id)) return;
    seen.add(id);
    addMoodlet(w, p, moodlet);
    addLog(w, p, 'lost', { who: dead.id, moodlet });
  };
  if (dead.spouseId) {
    const s = alive(w, dead.spouseId);
    if (s) { touch(s.id, 'spouse_died'); s.spouseId = null; s.exSpouses.push(dead.id); if (!s.traits.includes('widowed')) s.traits.push('widowed'); }
  }
  for (const c of dead.children) touch(c, 'parent_died');
  for (const id of [dead.motherId, dead.fatherId]) {
    const parent = alive(w, id);
    if (!parent) continue;
    touch(id, 'child_died');
    for (const sib of parent.children) if (sib !== dead.id) touch(sib, 'sibling_died');
  }
  for (const [id, r] of dead.rel) if (r.deeds + r.talk > 25) touch(id, 'friend_died');
  for (const c of dead.children) {
    const k = alive(w, c);
    if (k && ageOf(w, k) < 13 && !alive(w, k.motherId) && !alive(w, k.fatherId) && !k.traits.includes('orphan')) k.traits.push('orphan');
  }
  near(w, dead.x, dead.y, 5, (p) => { if (!seen.has(p.id)) addMoodlet(w, p, 'witnessed_death'); });
  const band = bandOf(w, dead);
  if (band) ceremony(w, band, 'funeral', null);
}
