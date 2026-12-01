// Cultures and languages, the part phase 4 needs (section 15): when the first band of a race
// appears it founds a culture with a generated language (consonant and vowel sets, syllable
// patterns, common endings). Every name in that culture comes from it: people, surnames, places
// and month names. Phase 7 adds values drift, splits, dialects, festivals and the rest.
import { CONFIG } from './config.js';
import { RACES } from './data.js';

const CONSONANTS = ['b', 'd', 'g', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'h', 'f', 'sh', 'th', 'kh', 'ch', 'j', 'w', 'y'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ae', 'ei', 'ou', 'ia', 'y'];
const PATTERNS = ['CV', 'CVC', 'V', 'VC', 'CVV', 'CCV'];
const SURNAME_RULES = ['patronymic', 'matronymic', 'clan', 'place', 'none'];

export function createCulture(w, raceId, rng) {
  const pick = (list, n) => { const copy = list.slice(), out = []; while (out.length < n && copy.length) out.push(copy.splice(rng.int(0, copy.length - 1), 1)[0]); return out; };
  const lang = {
    c: pick(CONSONANTS, rng.int(7, 13)), v: pick(VOWELS, rng.int(3, 6)),
    patterns: pick(PATTERNS, rng.int(2, 4)), endsM: [], endsF: [], suffix: '',
  };
  const word = (syl) => makeWord(lang, rng, syl);
  lang.endsM = [word(1), word(1)].map((e) => e.slice(-2));
  lang.endsF = [lang.v[0], lang.v[1] || 'a', word(1).slice(-2)];
  lang.suffix = rng.pick(['son', 'escu', 'ov', 'sen', 'ian', 'ez', 'ak', '']) || word(1);
  const culture = {
    id: w.state.nextCultureId++, raceId, lang,
    name: cap(word(2)),
    surnameRule: rng.pick(SURNAME_RULES.slice(0, 3)), // patronymic, matronymic or clan names to start
    cousinMarriage: rng.chance(CONFIG.COUSIN_MARRIAGE_CULTURES), // section 10 taboo covers cousins in half of cultures; many forager peoples allow it
    polygamy: false, divorce: true, marriageAgeF: rng.int(16, 20), marriageAgeM: rng.int(18, 23),
    residence: rng.pick(['patrilocal', 'matrilocal', 'new_home']), genderRoles: 'egalitarian',
    burial: rng.pick(['burial', 'cremation', 'burial']),
    clothes: RACES.find((r) => r.id === raceId).clothes.slice(),
    techs: ['fire', 'stone_tools', 'foraging'], // spawned people start with Stone-era knowledge (section 9)
    months: Array.from({ length: CONFIG.MONTHS_PER_YEAR }, () => cap(word(2))),
    clans: [],
  };
  w.state.cultures.push(culture);
  return culture;
}

function makeWord(lang, rng, syllables) {
  let s = '';
  for (let k = 0; k < syllables; k++) {
    for (const ch of rng.pick(lang.patterns)) s += ch === 'C' ? rng.pick(lang.c) : rng.pick(lang.v);
  }
  return s;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// A first name in the culture's language: 1-3 syllables with sex-typical endings, sometimes the
// name of a famous ancestor (section 15).
export function firstName(culture, sex, rng) {
  const l = culture.lang;
  let n = makeWord(l, rng, rng.int(1, 2));
  n += rng.pick(sex === 'F' ? l.endsF : l.endsM);
  return cap(n.slice(0, CONFIG.NAME_MAX_LENGTH));
}

// Surname by the culture's rule: father's or mother's first name with the suffix, or the clan name.
export function surname(culture, father, mother, rng) {
  switch (culture.surnameRule) {
    case 'patronymic': return father ? father.name.first + culture.lang.suffix : cap(makeWord(culture.lang, rng, 2));
    case 'matronymic': return mother ? mother.name.first + culture.lang.suffix : cap(makeWord(culture.lang, rng, 2));
    case 'clan': return (father || mother)?.name.last || cap(makeWord(culture.lang, rng, 2));
    default: return '';
  }
}

export const placeName = (culture, rng) => cap(makeWord(culture.lang, rng, rng.int(2, 3)));
export const cultureOf = (w, id) => w.state.cultures.find((c) => c.id === id);
