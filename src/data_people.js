// Content tables for people (sections 5-11). Re-exported by data.js; tools/gen_data.mjs writes a
// vault note per row. Names shown to players live in i18n.js.

// ---------- Races (section 6). Phase 4 builds humans; elves, dwarves and orcs arrive in phase 9 ----------
// height: mean and SD in cm for men / women (real global averages for well-fed adults, section 28).
// life: ages in years (all CONFIG-like numbers of the race live here).
export const RACES = [
  {
    id: 'human', home: 'temperate', heightM: [171, 7], heightF: [159, 6], bmi: [19, 27],
    pubertyF: [8, 13], pubertyM: [9, 14], adult: 18, elder: 50, pregnancyMonths: 9,
    menopause: [45, 55], peakHeightAgeF: 11.5, peakHeightAgeM: 13.5,
    leanBmiM: 19.2, leanBmiF: 16.2, // lean mass per m^2: a 171 cm man at 18% fat weighs about 70 kg
    fatPctM: [14, 22], fatPctF: [23, 31], // starting body fat at spawn (the average bands, section 7)
    clothes: ['#8a6a48', '#9a7a52', '#6f5a40', '#a88a60'], // hides and plant fibre in the Stone era
  },
];

// ---------- Genome layout (section 5) ----------
// mode: add (additive, alleles 0-1), dom (dominant: allele 1 shows over 0), rec (recessive: shows with
// two copies), x (on the X chromosome; men have one copy), inc (incomplete dominance).
// chrom/pos: chromosome and position 0-1; loci on one chromosome are inherited together unless a
// crossover falls between them. freq: starting frequency of allele 1 for discrete loci.
const L = (id, group, mode, chrom, pos, freq = 0.5) => ({ id, group, mode, chrom, pos, freq });
export const LOCI = [
  L('height1', 'size', 'add', 1, 0.1), L('height2', 'size', 'add', 2, 0.3), L('height3', 'size', 'add', 3, 0.5),
  L('height4', 'size', 'add', 4, 0.7), L('height5', 'size', 'add', 5, 0.2), L('frame', 'size', 'add', 1, 0.6),
  L('muscle', 'size', 'add', 2, 0.8), L('fatStore', 'size', 'add', 3, 0.1), L('metabolism', 'size', 'add', 4, 0.4),
  L('strength', 'physical', 'add', 5, 0.6), L('speed', 'physical', 'add', 6, 0.2), L('endurance', 'physical', 'add', 6, 0.7),
  L('agility', 'physical', 'add', 7, 0.3), L('reflexes', 'physical', 'add', 7, 0.8),
  L('skin1', 'pigment', 'add', 8, 0.1), L('skin2', 'pigment', 'add', 8, 0.5), L('skin3', 'pigment', 'add', 9, 0.3),
  L('hairDark', 'pigment', 'dom', 9, 0.7, 0.6), L('hairRed', 'pigment', 'rec', 10, 0.2, 0.15),
  L('eyeBrown', 'pigment', 'dom', 10, 0.6, 0.55), L('eyeGreen', 'pigment', 'dom', 10, 0.65, 0.3), L('albinism', 'pigment', 'rec', 1, 0.9, 0.05),
  L('hairType', 'hair', 'inc', 2, 0.1, 0.35), L('beard', 'hair', 'add', 3, 0.8), L('earlyGray', 'hair', 'add', 4, 0.9), L('balding', 'hair', 'x', 0, 0.3, 0.3),
  L('immunity1', 'health', 'add', 5, 0.9), L('immunity2', 'health', 'add', 6, 0.5), L('immunity3', 'health', 'add', 7, 0.5),
  L('longevity', 'health', 'add', 8, 0.8), L('fertility', 'health', 'add', 9, 0.1), L('healing', 'health', 'add', 1, 0.4), L('twinning', 'health', 'add', 2, 0.5),
  L('brittleBones', 'hidden', 'rec', 3, 0.3, 0.06), L('weakHeart', 'hidden', 'rec', 4, 0.1, 0.06), L('blindness', 'hidden', 'rec', 5, 0.4, 0.04),
  L('deafness', 'hidden', 'rec', 6, 0.9, 0.04), L('infertility', 'hidden', 'rec', 7, 0.6, 0.05), L('colorBlind', 'hidden', 'x', 0, 0.7, 0.08),
  L('intelligence1', 'mind', 'add', 8, 0.3), L('intelligence2', 'mind', 'add', 9, 0.7),
  L('openness', 'mind', 'add', 10, 0.1), L('conscientiousness', 'mind', 'add', 10, 0.3), L('extraversion', 'mind', 'add', 1, 0.2),
  L('agreeableness', 'mind', 'add', 2, 0.6), L('neuroticism', 'mind', 'add', 3, 0.4), L('chronotype', 'mind', 'add', 4, 0.6),
  L('coldTolerance', 'adaptation', 'add', 5, 0.5), L('heatTolerance', 'adaptation', 'add', 6, 0.4), L('nightVision', 'adaptation', 'add', 7, 0.1),
  L('swimming', 'adaptation', 'add', 8, 0.6), L('altitude', 'adaptation', 'add', 9, 0.5),
  L('intelligenceComm', 'mind', 'add', 10, 0.9), // communication: with intelligence decides sapience
];

// ---------- Traits (section 8). opposite: cannot coexist. innate: can be born with it.
// mod: stat or behaviour modifiers read by the systems (mood, work, social, task weights...) ----------
const T = (id, group, innate, opposite, mod = {}) => ({ id, group, innate, opposite, mod });
export const TRAITS = [
  // body
  T('strong', 'body', true, 'weak', { strength: 1.2 }), T('weak', 'body', true, 'strong', { strength: 0.8 }),
  T('tall', 'body', false, 'short'), T('short', 'body', false, 'tall'),
  T('beautiful', 'body', true, 'ugly', { looks: 25 }), T('plain', 'body', true, null, { looks: -5 }), T('ugly', 'body', true, 'beautiful', { looks: -25 }),
  T('fast', 'body', true, 'slow', { speed: 1.15 }), T('slow', 'body', true, 'fast', { speed: 0.85 }),
  T('tough', 'body', true, 'frail', { health: 1.25 }), T('frail', 'body', true, 'tough', { health: 0.8 }),
  T('fertile', 'body', true, 'infertile', { fertility: 1.3 }), T('infertile', 'body', false, 'fertile', { fertility: 0 }),
  T('long_lived', 'body', true, 'sickly', { aging: 0.8 }), T('sickly', 'body', true, 'long_lived', { immunity: 0.7 }),
  T('giant', 'body', false, null), T('keen_eyed', 'body', true, null, { sight: 1.3 }),
  T('early_bird', 'body', false, 'night_owl'), T('night_owl', 'body', false, 'early_bird'),
  // mind
  T('genius', 'mind', true, 'dull', { learn: 1.5 }), T('dull', 'mind', true, 'genius', { learn: 0.7 }),
  T('wise', 'mind', true, null), T('creative', 'mind', true, null, { art: 1.5 }), T('curious', 'mind', true, null, { explore: 1.5 }),
  T('lazy', 'mind', true, 'diligent', { work: 0.8 }), T('diligent', 'mind', true, 'lazy', { work: 1.2 }),
  T('brave', 'mind', true, 'cowardly', { fear: 0.6 }), T('cowardly', 'mind', true, 'brave', { fear: 1.6 }),
  T('ambitious', 'mind', true, 'content'), T('content', 'mind', true, 'ambitious', { mood: 5 }),
  T('greedy', 'mind', true, 'generous'), T('generous', 'mind', true, 'greedy'),
  T('honest', 'mind', true, 'deceitful'), T('deceitful', 'mind', true, 'honest'),
  T('kind', 'mind', true, 'cruel'), T('cruel', 'mind', true, 'kind'), T('just', 'mind', true, null), T('schemer', 'mind', true, null),
  T('patient', 'mind', true, 'wrathful'), T('wrathful', 'mind', true, 'patient'),
  T('paranoid', 'mind', true, 'trusting'), T('trusting', 'mind', true, 'paranoid'),
  T('cheerful', 'mind', true, 'melancholic', { mood: 10 }), T('melancholic', 'mind', true, 'cheerful', { mood: -10 }),
  T('romantic', 'mind', true, null), T('flirtatious', 'mind', true, null), T('loyal', 'mind', true, 'unfaithful'), T('unfaithful', 'mind', true, 'loyal'),
  T('pious', 'mind', true, 'cynical'), T('cynical', 'mind', true, 'pious'),
  T('xenophobe', 'mind', true, 'xenophile'), T('xenophile', 'mind', true, 'xenophobe'),
  T('pacifist', 'mind', true, 'bloodthirsty'), T('bloodthirsty', 'mind', true, 'pacifist'),
  T('nature_lover', 'mind', true, null), T('gluttonous', 'mind', true, 'ascetic', { eat: 1.3 }), T('ascetic', 'mind', true, 'gluttonous', { eat: 0.85 }),
  T('perfectionist', 'mind', true, null), T('jealous', 'mind', true, null), T('charismatic', 'mind', true, 'shy', { social: 1.3 }), T('shy', 'mind', true, 'charismatic', { social: 0.7 }),
  T('born_leader', 'mind', true, null),
  // coping (gained under stress)
  T('athletic', 'coping', false, null), T('journal_keeper', 'coping', false, null), T('confider', 'coping', false, null),
  T('workaholic', 'coping', false, null, { work: 1.15 }), T('devout', 'coping', false, null), T('drunkard', 'coping', false, null),
  T('comfort_eater', 'coping', false, null, { eat: 1.2 }), T('recluse', 'coping', false, null, { social: 0.6 }), T('irritable', 'coping', false, null), T('gambler', 'coping', false, null),
  // acquired
  T('veteran', 'acquired', false, null), T('scarred', 'acquired', false, null, { looks: -10 }), T('one_eyed', 'acquired', false, null, { sight: 0.7 }),
  T('crippled', 'acquired', false, null, { speed: 0.6, work: 0.7 }), T('widowed', 'acquired', false, null), T('orphan', 'acquired', false, null),
  T('hero', 'acquired', false, null), T('monster_slayer', 'acquired', false, null), T('kinslayer', 'acquired', false, null), T('kingslayer', 'acquired', false, null),
  T('survivor', 'acquired', false, null), T('traumatized', 'acquired', false, null, { mood: -8 }), T('pilgrim', 'acquired', false, null),
  T('famous', 'acquired', false, null), T('infamous', 'acquired', false, null), T('exile', 'acquired', false, null), T('enlightened', 'acquired', false, null),
  T('fulfilled', 'acquired', false, null, { mood: 12 }), T('heartbroken', 'acquired', false, null, { mood: -12 }), T('mad', 'acquired', false, null),
  // special (rare or god-given)
  T('chosen_one', 'special', false, null), T('prophet', 'special', false, null), T('blessed', 'special', false, 'cursed', { mood: 10, health: 1.2 }),
  T('cursed', 'special', false, 'blessed', { mood: -10, health: 0.8 }), T('immortal', 'special', false, null, { aging: 0 }),
  T('lucky', 'special', false, 'unlucky'), T('unlucky', 'special', false, 'lucky'),
];

// ---------- Needs (section 8). decayDays: full to empty in game days. weight: Maslow-like importance ----------
export const NEEDS = [
  { id: 'hunger', weight: 10, decayDays: 1 }, { id: 'thirst', weight: 10, decayDays: 0.75 }, { id: 'rest', weight: 8, decayDays: 0.67 },
  { id: 'warmth', weight: 8, decayDays: 0 }, { id: 'safety', weight: 7, decayDays: 0 }, { id: 'health', weight: 7, decayDays: 0 },
  { id: 'hygiene', weight: 2, decayDays: 3 }, { id: 'social', weight: 4, decayDays: 1 }, { id: 'romance', weight: 3, decayDays: 2 },
  { id: 'family', weight: 4, decayDays: 2 }, { id: 'fun', weight: 3, decayDays: 1 }, { id: 'comfort', weight: 2, decayDays: 0 },
  { id: 'beauty', weight: 1, decayDays: 0 }, { id: 'status', weight: 2, decayDays: 0 }, { id: 'purpose', weight: 3, decayDays: 1.5 },
  { id: 'learning', weight: 3, decayDays: 1 }, // children have learning instead of purpose
  { id: 'faith', weight: 2, decayDays: 3 }, // believers only (religions arrive in phase 7)
];

// Personal needs (section 8): weighted 1-10 per person from personality; met ones raise focus.
// from: the personality numbers that raise the weight. tasks: the tasks that satisfy it.
export const PERSONAL_NEEDS = [
  { id: 'craft', from: ['conscientiousness'], tasks: ['toolmaking', 'build_shelter'] },
  { id: 'create', from: ['openness'], tasks: ['make_art'] },
  { id: 'learn', from: ['openness', 'curiosity'], tasks: ['teach', 'explore', 'watch_view'] },
  { id: 'pray', from: ['faith'], tasks: [] },
  { id: 'friends', from: ['extraversion'], tasks: ['socialize'] },
  { id: 'merry', from: ['extraversion', 'cheerfulness'], tasks: ['socialize', 'play'] },
  { id: 'ease', from: ['-conscientiousness'], tasks: ['watch_view', 'sleep'] },
  { id: 'compete', from: ['martial', 'ambition'], tasks: ['train'] },
  { id: 'nature', from: ['nature'], tasks: ['explore', 'watch_view', 'forage'] },
  { id: 'animals', from: ['nature'], tasks: [] }, // animals arrive in phase 3
  { id: 'help', from: ['agreeableness', 'altruism'], tasks: ['care_sick', 'teach', 'comfort'] },
  { id: 'acquire', from: ['greed'], tasks: ['forage', 'fish', 'toolmaking'] },
  { id: 'good_meal', from: ['-conscientiousness'], tasks: ['eat'] },
  { id: 'tradition', from: ['tradition'], tasks: ['attend'] },
  { id: 'alone', from: ['-extraversion'], tasks: ['explore', 'watch_view'] },
];

export const FACETS = ['love', 'anger', 'anxiety', 'cheerfulness', 'envy', 'greed', 'bravery', 'confidence', 'vanity', 'ambition',
  'gratitude', 'vengefulness', 'cruelty', 'curiosity', 'trust', 'altruism', 'humor', 'perseverance'];
export const VALUES = ['family', 'friendship', 'romance', 'tradition', 'law', 'loyalty', 'honesty', 'fairness', 'power', 'commerce',
  'hard_work', 'leisure', 'craftsmanship', 'knowledge', 'nature', 'peace', 'martial', 'faith', 'independence', 'merriment'];
export const BIG_FIVE = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'neuroticism'];
export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'black', 'brown'];

// Life goals and fears (section 8).
export const LIFE_GOALS = ['big_family', 'true_love', 'rich', 'master_craft', 'rule', 'famous_warrior', 'great_book', 'monument', 'see_world', 'serve_faith', 'revenge', 'peace'];
export const FEARS = ['darkness', 'deep_water', 'fire', 'monsters', 'disease', 'alone'];

// Moodlets (section 8): value, days it lasts. Repeats stack with diminishing effect.
export const MOODLETS = [
  { id: 'feast', value: 8, days: 1 }, { id: 'good_meal', value: 3, days: 0.5 }, { id: 'same_food', value: -3, days: 1 },
  { id: 'slept_rough', value: -6, days: 1 }, { id: 'slept_in_rain', value: -6, days: 1 }, { id: 'slept_by_fire', value: 3, days: 1 },
  { id: 'married', value: 40, days: 48 }, { id: 'engaged', value: 20, days: 4 }, { id: 'child_born', value: 30, days: 12 },
  { id: 'child_died', value: -80, days: 48 }, { id: 'spouse_died', value: -60, days: 18 }, { id: 'parent_died', value: -35, days: 12 },
  { id: 'friend_died', value: -20, days: 6 }, { id: 'sibling_died', value: -30, days: 12 },
  { id: 'pet_bond', value: 4, days: 1 }, { id: 'pet_died', value: -15, days: 6 },
  { id: 'saw_corpse', value: -8, days: 2 }, { id: 'witnessed_death', value: -15, days: 4 }, { id: 'saw_fire', value: -10, days: 1 },
  { id: 'saw_miracle', value: 25, days: 24 }, { id: 'saw_disaster', value: -20, days: 6 }, { id: 'lightning_near', value: -6, days: 0.5 },
  { id: 'heartbreak', value: -30, days: 12 }, { id: 'rejected', value: -15, days: 4 }, { id: 'new_lover', value: 20, days: 6 },
  { id: 'betrayed', value: -35, days: 24 }, { id: 'scandal', value: -25, days: 12 }, { id: 'insulted', value: -8, days: 1 },
  { id: 'complimented', value: 5, days: 1 }, { id: 'gift', value: 6, days: 2 }, { id: 'good_talk', value: 4, days: 0.5 },
  { id: 'brawl', value: -10, days: 1 }, { id: 'won_brawl', value: 6, days: 1 }, { id: 'catharsis', value: 30, days: 3 },
  { id: 'wedding_guest', value: 10, days: 2 }, { id: 'funeral', value: -5, days: 2 }, { id: 'coming_of_age', value: 15, days: 6 },
  { id: 'name_giving', value: 6, days: 2 }, { id: 'inspired', value: 15, days: 1 }, { id: 'made_art', value: 8, days: 2 }, { id: 'planted_flag', value: 12, days: 3 }, { id: 'fled', value: -25, days: 4 }, { id: 'came_home', value: 18, days: 4 },
  { id: 'injured', value: -10, days: 2 }, { id: 'sick', value: -10, days: 1 }, { id: 'pain', value: -12, days: 0.3 },
  { id: 'goal_fulfilled', value: 30, days: 72 }, { id: 'goal_lost', value: -25, days: 48 }, { id: 'faced_fear', value: -15, days: 1 },
  { id: 'adopted', value: 10, days: 12 }, { id: 'became_chief', value: 20, days: 12 }, { id: 'stole', value: -4, days: 2 },
  { id: 'robbed', value: -12, days: 4 }, { id: 'caught_cheating', value: -25, days: 12 }, { id: 'divorced', value: -20, days: 18 },
];

// Emotions (section 8): short states shown as emotes.
export const EMOTIONS = ['joy', 'love', 'pride', 'awe', 'gratitude', 'grief', 'fear', 'anger', 'disgust', 'shame', 'guilt', 'jealousy', 'loneliness', 'boredom'];

// Diseases (section 7). spread: air | contact | water | biome | wound | age | animal (phase 3) | rats (phase 6).
// incubation and days in game days; mortality per age group over the illness (baby <3, child <15, adult, elder 50+);
// fever in C; weak: work and walking multiplier while ill; immunity: survivors are immune; contagion: chance per
// contact-hour within 2 tiles (air, contact) or per exposure (water, biome).
export const DISEASES = [
  { id: 'cold', spread: 'air', contagion: 0.01, incubation: 0.1, days: 0.5, fever: 0.5, weak: 0.9, mortality: [0.01, 0.002, 0, 0.002], immunity: true, fades: true, winter: 2 },
  { id: 'flu', spread: 'air', fades: true, contagion: 0.025, incubation: 0.1, days: 0.6, fever: 2, weak: 0.6, mortality: [0.06, 0.012, 0.003, 0.04], immunity: true, winter: 2 },
  { id: 'fever', spread: 'biome', contagion: 0.02, incubation: 0.3, days: 1, fever: 2.5, weak: 0.5, mortality: [0.12, 0.05, 0.02, 0.08], immunity: true, biomes: ['jungle', 'swamp', 'mangrove'] },
  { id: 'dysentery', spread: 'water', contagion: 0.025, incubation: 0.1, days: 0.5, fever: 1, weak: 0.5, mortality: [0.18, 0.05, 0.01, 0.05], immunity: false },
  { id: 'wound_rot', spread: 'wound', contagion: 0.04, incubation: 0.2, days: 1, fever: 2, weak: 0.4, mortality: [0.4, 0.3, 0.2, 0.35], immunity: false },
  { id: 'plague', spread: 'contact', contagion: 0.06, incubation: 0.2, days: 0.5, fever: 3, weak: 0.3, mortality: [0.5, 0.4, 0.35, 0.6], immunity: true, rats: true },
  { id: 'red_pox', spread: 'contact', contagion: 0.05, incubation: 0.4, days: 0.8, fever: 2.5, weak: 0.4, mortality: [0.3, 0.2, 0.15, 0.3], immunity: true, scars: true },
  { id: 'cattle_pox', spread: 'animal', contagion: 0.02, incubation: 0.3, days: 0.6, fever: 1, weak: 0.8, mortality: [0.01, 0, 0, 0.01], immunity: true, protects: 'red_pox' },
  { id: 'biting_madness', spread: 'animal', contagion: 0.3, incubation: 1, days: 0.5, fever: 2, weak: 0.5, mortality: [1, 1, 1, 1], immunity: false },
  { id: 'wasting', spread: 'age', contagion: 0.0004, incubation: 0, days: 6, fever: 0, weak: 0.5, mortality: [0, 0, 0.3, 0.6], immunity: false, minAge: 55 },
];

// Body parts (section 7) with their share of health and what losing them does.
export const BODY_PARTS = ['head', 'eyeL', 'eyeR', 'torso', 'armL', 'armR', 'legL', 'legR'];
export const INJURIES = [
  { id: 'cut', bleed: 2, pain: 15, heal: 1, infect: 0.15 }, { id: 'bruise', bleed: 0, pain: 8, heal: 0.5, infect: 0 },
  { id: 'fracture', bleed: 0.5, pain: 35, heal: 6, infect: 0.02 }, { id: 'burn', bleed: 0, pain: 30, heal: 3, infect: 0.25 },
  { id: 'bite', bleed: 2.5, pain: 20, heal: 1.5, infect: 0.3 }, { id: 'frostbite', bleed: 0, pain: 20, heal: 3, infect: 0.1 },
  { id: 'poison', bleed: 0, pain: 15, heal: 1, infect: 0 },
];

// Statuses (section 7): small icons over the person and in the inspector.
export const STATUSES = [
  { id: 'hungry', icon: '🍖' }, { id: 'starving', icon: '💀' }, { id: 'thirsty', icon: '💧' }, { id: 'dehydrated', icon: '🏜' },
  { id: 'exhausted', icon: '😩' }, { id: 'cold', icon: '🥶' }, { id: 'hypothermic', icon: '❄' }, { id: 'overheated', icon: '🥵' },
  { id: 'wet', icon: '💦' }, { id: 'bleeding', icon: '🩸' }, { id: 'in_pain', icon: '😣' }, { id: 'downed', icon: '⛔' },
  { id: 'sick', icon: '🤒' }, { id: 'poisoned', icon: '☠' }, { id: 'drunk', icon: '🍺' }, { id: 'burning', icon: '🔥' },
  { id: 'pregnant', icon: '🤰' }, { id: 'nursing', icon: '🍼' }, { id: 'inspired', icon: '✨' }, { id: 'breaking', icon: '💢' },
  { id: 'blessed', icon: '😇' }, { id: 'cursed', icon: '👿' }, { id: 'asleep', icon: '💤' },
];

// Skills (section 11), 0-20.
export const SKILLS = ['foraging', 'farming', 'animal_handling', 'hunting', 'fishing', 'cooking', 'woodcutting', 'mining', 'construction', 'carpentry',
  'smithing', 'tailoring', 'pottery', 'trade', 'medicine', 'teaching', 'research', 'writing', 'art', 'music', 'leadership', 'diplomacy',
  'melee', 'archery', 'riding', 'sailing', 'preaching', 'magic'];

// Jobs of a band (section 11; the rest come with their techs). skill: main skill; needs: tech that unlocks it.
export const JOBS = [
  { id: 'gatherer', skill: 'foraging', needs: null }, { id: 'fisher', skill: 'fishing', needs: null },
  { id: 'hunter', skill: 'hunting', needs: 'animals' }, // prey arrives in phase 3
  { id: 'woodcutter', skill: 'woodcutting', needs: null }, { id: 'miner', skill: 'mining', needs: null }, { id: 'builder', skill: 'construction', needs: null }, { id: 'farmer', skill: 'farming', needs: null },
  { id: 'toolmaker', skill: 'carpentry', needs: 'stone_tools' }, { id: 'healer', skill: 'medicine', needs: null },
  { id: 'smith', skill: 'smithing', needs: 'bronze' }, { id: 'guard', skill: 'melee', needs: 'bronze' },
  { id: 'merchant', skill: 'trade', needs: 'market' }, { id: 'priest', skill: 'preaching', needs: 'shrine' }, { id: 'teacher', skill: 'teaching', needs: 'school' }, { id: 'clerk', skill: 'writing', needs: 'town_hall' }, // these work in the public buildings of a town
  { id: 'artisan', skill: 'pottery', needs: 'classical' }, { id: 'worker', skill: 'smithing', needs: 'industrial' }, // everyone else in a town of the classical age, and in a factory town
  { id: 'explorer', skill: 'hunting', needs: null }, { id: 'leader', skill: 'leadership', needs: null },
];
// Career ranks by skill level (section 11).
export const RANKS = [{ id: 'apprentice', skill: 0 }, { id: 'journeyman', skill: 6 }, { id: 'master', skill: 12 }];

// Social interactions (section 10): opinion change on success/failure, familiarity gained,
// icon for the speech bubble, needs a friendly or hostile mood to be picked.
export const INTERACTIONS = [
  { id: 'greet', ok: 1, fail: 0, fam: 1, icon: '👋', tone: 0 }, { id: 'small_talk', ok: 2, fail: -1, fam: 2, icon: '💬', tone: 0 },
  { id: 'joke', ok: 4, fail: -3, fam: 2, icon: '😄', tone: 1 }, { id: 'deep_talk', ok: 7, fail: -2, fam: 4, icon: '💭', tone: 1 },
  { id: 'share_meal', ok: 5, fail: 0, fam: 3, icon: '🍲', tone: 1 }, { id: 'gift', ok: 8, fail: 2, fam: 2, icon: '🎁', tone: 1 },
  { id: 'compliment', ok: 5, fail: -1, fam: 1, icon: '🌟', tone: 1 }, { id: 'flirt', ok: 6, fail: -4, fam: 2, icon: '❤', tone: 2 },
  { id: 'comfort', ok: 8, fail: 0, fam: 3, icon: '🤗', tone: 1 }, { id: 'teach', ok: 3, fail: 0, fam: 2, icon: '📖', tone: 0 },
  { id: 'gossip', ok: 3, fail: -1, fam: 2, icon: '🗨', tone: 0 }, { id: 'boast', ok: 1, fail: -4, fam: 1, icon: '💪', tone: 0 },
  { id: 'argue', ok: -6, fail: -8, fam: 2, icon: '⚡', tone: -1 }, { id: 'insult', ok: -12, fail: -12, fam: 1, icon: '💢', tone: -2 },
  { id: 'apologize', ok: 10, fail: 0, fam: 1, icon: '🙏', tone: 1 }, { id: 'threaten', ok: -8, fail: -15, fam: 1, icon: '☝', tone: -2 },
  { id: 'brawl', ok: -15, fail: -20, fam: 2, icon: '👊', tone: -3 },
];

// Secrets (section 10): what a culture frowns on. weight: how hard it hits trust when it comes out.
export const SECRETS = [
  { id: 'affair', weight: 60 }, { id: 'illegitimate_child', weight: 45 }, { id: 'murder', weight: 90 }, { id: 'theft', weight: 30 },
  { id: 'heresy', weight: 35 }, { id: 'hidden_debt', weight: 20 }, { id: 'treason', weight: 85 }, { id: 'cowardice', weight: 30 },
];
// Personal schemes (section 10): progress needed (scheme points) and the skill that drives it.
export const SCHEMES = [
  { id: 'befriend', cost: 30, skill: 'diplomacy' }, { id: 'court', cost: 40, skill: 'diplomacy' }, { id: 'sway', cost: 30, skill: 'diplomacy' },
  { id: 'slander', cost: 40, skill: 'diplomacy' }, { id: 'find_secrets', cost: 50, skill: 'diplomacy' }, { id: 'steal', cost: 30, skill: 'foraging' },
  { id: 'murder', cost: 80, skill: 'melee' },
];
// Ceremonies (section 10).
export const CEREMONIES = ['name_giving', 'coming_of_age', 'wedding', 'funeral'];

// Food value of plants for foraging (kcal per hour of gathering at full density, by season
// winter, spring, summer, autumn). Plants with no row give no food.
export const FORAGE = {
  berry_bush: [150, 300, 700, 900], fruit_tree: [100, 300, 700, 1000], wild_grain: [100, 250, 600, 900], root_crop: [500, 450, 500, 700],
  giant_mushroom: [400, 500, 500, 600], cactus: [150, 200, 250, 200], kelp: [300, 400, 400, 400], reeds: [200, 300, 350, 300],
  palm: [400, 500, 600, 600], hardwood: [100, 150, 300, 600], softwood: [80, 100, 200, 300], bamboo: [150, 300, 300, 200],
  flowers: [0, 100, 150, 50], heather: [50, 80, 150, 150], acacia: [100, 150, 200, 150], cherry: [50, 200, 600, 200],
  grass: [30, 60, 80, 80], moss: [20, 30, 40, 30], scrub: [60, 80, 120, 100], mangrove: [200, 300, 300, 300],
  healing_herb: [80, 150, 200, 150], poison_plant: [0, 0, 0, 0], glow_tree: [200, 300, 300, 300],
};

// Items (section 13). Materials: p, how good a thing made of it is next to a stone one; era, when people
// learn to work it; last, the last age that still makes arms and tools of it; ore, the metal it takes (rare: only from the town's own mines, the others are also
// bought from peddlers; dear: for so many times its weight in common metal); c, its colours: main, shade, light.
export const MATERIALS = {
  wood: { p: 0.9, c: ['#9a6a3a', '#66421f', '#c08c54'] }, bone: { p: 1, last: 1, c: ['#e0d4b4', '#a5977a', '#f8f1dc'] }, stone: { p: 1, last: 1, c: ['#96948e', '#67655f', '#c2bfb8'] },
  leather: { p: 1, c: ['#8f5e36', '#5e3a1e', '#b58150'] }, cloth: { p: 0.8, c: ['#7d8794', '#525b68', '#a9b3bf'] },
  obsidian: { p: 1.35, last: 2, ore: 'obsidian', rare: true, c: ['#3c2f56', '#1b1428', '#9a7cd8'] },
  copper: { p: 1.1, era: 1, last: 2, ore: 'copper', c: ['#cc7a42', '#8c4a24', '#f0a670'] }, bronze: { p: 1.3, era: 1, last: 3, ore: 'copper', c: ['#c28c40', '#835821', '#ecc070'] },
  iron: { p: 1.55, era: 2, last: 6, ore: 'iron', c: ['#99a1ab', '#5f6771', '#ccd3da'] }, steel: { p: 1.8, era: 4, ore: 'iron', c: ['#c2ccd6', '#7a8794', '#f4f9fc'] },
  silver: { p: 1.6, era: 1, ore: 'silver', dear: 5, c: ['#d6dfe8', '#8f9caa', '#ffffff'] }, gold: { p: 2, era: 3, ore: 'gold', dear: 8, c: ['#f2c230', '#a87a18', '#fff2a8'] },
  gems: { p: 2.4, era: 1, ore: 'gems', rare: true, c: ['#e04a6a', '#8e2440', '#ffb0c0'] },
  mythril: { p: 2.2, era: 2, ore: 'mythril', rare: true, c: ['#6fdbe4', '#2f93a4', '#dcffff'] }, adamantine: { p: 2.5, era: 2, ore: 'adamantine', rare: true, c: ['#9d52e2', '#55278c', '#dcb0ff'] },
};
const METALS = ['copper', 'bronze', 'iron', 'steel', 'mythril', 'adamantine'], HEADS = ['stone', 'obsidian', ...METALS];
// Item types. from, to: the eras that make them; power: a weapon's blow, the share of a blow armour stops,
// how much a tool helps; mats: from the poorest to the best; plain: power whatever it is made of; reach:
// tiles it strikes at; shot: what flies; two: needs both hands; hit: how surely it lands; pierce: share of
// the armour it ignores; pace: walking speed of who wears it; beat: ticks between two blows or shots; front: tiles it
// carries from one line of battle to the other, further than at prey; blade: a bayonet on it.
export const ITEM_TYPES = {
  club: { slot: 'weapon', from: 0, to: 1, power: 1, beat: 14, mats: ['wood', 'bone'] },
  battle_axe: { slot: 'weapon', from: 0, to: 4, power: 1.25, beat: 15, hit: 0.95, mats: HEADS },
  spear: { slot: 'weapon', from: 0, to: 4, power: 1.15, beat: 14, reach: 2.3, mats: HEADS },
  bow: { slot: 'weapon', from: 0, to: 4, power: 1.05, beat: 26, reach: 6, front: 11.5, hit: 0.75, shot: 'arrow', two: true, mats: ['wood', ...METALS] },
  sword: { slot: 'weapon', from: 1, to: 5, power: 1.35, beat: 12, hit: 1.05, mats: METALS },
  mace: { slot: 'weapon', from: 3, to: 5, power: 1.3, beat: 14, pierce: 0.4, mats: METALS },
  halberd: { slot: 'weapon', from: 4, to: 5, power: 1.5, beat: 16, reach: 2.5, two: true, mats: METALS },
  crossbow: { slot: 'weapon', from: 4, to: 5, power: 1.3, beat: 38, reach: 6, front: 12, hit: 0.75, pierce: 0.4, shot: 'bolt', two: true, mats: METALS },
  musket: { slot: 'weapon', from: 5, to: 6, power: 3, beat: 46, plain: true, reach: 6, front: 11, blade: true, hit: 0.95, pierce: 0.6, shot: 'bullet', two: true, mats: ['iron'] },
  pistol: { slot: 'weapon', from: 6, to: 8, power: 2.6, beat: 15, plain: true, reach: 5, front: 6, hit: 0.75, pierce: 0.6, shot: 'bullet', two: true, mats: ['iron'] },
  rifle: { slot: 'weapon', from: 6, to: 7, power: 3.4, beat: 24, plain: true, reach: 7, front: 17, blade: true, hit: 1, pierce: 0.6, shot: 'bullet', two: true, mats: ['iron'] },
  assault_rifle: { slot: 'weapon', from: 8, to: 8, power: 3.7, beat: 14, plain: true, reach: 7, front: 20, hit: 0.85, pierce: 0.6, shot: 'burst', two: true, mats: ['steel'] },
  machine_gun: { slot: 'weapon', from: 6, to: 8, power: 3.9, beat: 9, plain: true, reach: 7, front: 19, hit: 1.5, pierce: 0.6, shot: 'burst', two: true, mats: ['iron'] },
  shield: { slot: 'shield', from: 1, to: 4, power: 0.1, mats: ['wood', 'leather', ...METALS] },
  cap: { slot: 'helmet', from: 0, to: 2, power: 0.04, mats: ['leather'] },
  helmet: { slot: 'helmet', from: 1, to: 5, power: 0.07, mats: METALS },
  great_helm: { slot: 'helmet', from: 4, to: 4, power: 0.08, mats: METALS },
  shako: { slot: 'helmet', from: 6, to: 6, power: 0.05, plain: true, mats: ['cloth'] },
  steel_helmet: { slot: 'helmet', from: 7, to: 8, power: 0.17, plain: true, mats: ['steel'] },
  leather_armor: { slot: 'armor', from: 0, to: 4, power: 0.09, mats: ['leather'] },
  cuirass: { slot: 'armor', from: 1, to: 3, power: 0.12, pace: 0.98, mats: METALS },
  mail: { slot: 'armor', from: 3, to: 4, power: 0.13, pace: 0.97, mats: ['iron', 'steel', 'mythril', 'adamantine'] },
  plate: { slot: 'armor', from: 4, to: 5, power: 0.15, pace: 0.94, mats: ['steel', 'mythril', 'adamantine'] },
  uniform: { slot: 'armor', from: 6, to: 7, power: 0.08, plain: true, mats: ['cloth'] },
  vest: { slot: 'armor', from: 8, to: 8, power: 0.34, plain: true, pace: 0.98, mats: ['cloth'] },
  boots: { slot: 'boots', from: 1, to: 8, power: 0.015, pace: 1.04, mats: ['leather'] },
  ring: { slot: 'ring', from: 0, to: 8, power: 1, mats: ['bone', 'copper', 'silver', 'gold', 'gems'] },
  amulet: { slot: 'amulet', from: 0, to: 5, power: 1, mats: ['bone', 'stone', 'silver', 'gold', 'gems'] },
  watch: { slot: 'amulet', from: 6, to: 7, power: 1.5, mats: ['iron', 'silver', 'gold'] },
  phone: { slot: 'amulet', from: 8, to: 8, power: 3, plain: true, mats: ['steel'] },
  knife: { slot: 'tool', from: 0, to: 8, power: 1, mats: HEADS }, sickle: { slot: 'tool', from: 0, to: 8, power: 1, mats: HEADS }, axe: { slot: 'tool', from: 0, to: 8, power: 1, mats: HEADS },
  pick: { slot: 'tool', from: 0, to: 8, power: 1, mats: HEADS }, hoe: { slot: 'tool', from: 0, to: 8, power: 1, mats: HEADS }, hammer: { slot: 'tool', from: 0, to: 8, power: 1, mats: HEADS },
  rod: { slot: 'tool', from: 0, to: 8, power: 1.2, mats: ['wood', 'bone', 'steel'] }, satchel: { slot: 'tool', from: 0, to: 8, power: 1, mats: ['leather'] }, toy: { slot: 'tool', from: 0, to: 8, power: 1, mats: ['wood', 'bone', 'cloth'] },
};
// Engines of war (section 19). from, to: the ages that build them; reach, least: how far they throw, in tiles, at
// most and at least; every: hours between two shots; blow: what a hit does to walls and houses (a wooden house
// stands about 80); r, hurt: tiles around it where people are hit, and how badly; shell: what flies; arc: how high,
// as a share of the way; ticks: per tile of it; fire: chance that a house burns; salvo: shots in one go; armour:
// rolls ahead of the men in an assault; ram: is pushed up to a town wall and beats on it; wood, metal: what one costs its town.
export const ENGINES = {
  ram: { from: 2, to: 4, reach: 2.2, least: 0, every: 1.1, blow: 15, r: 0, hurt: 0, shell: '', arc: 0, ticks: 1, fire: 0, wood: 30, metal: 1, ram: true },
  ballista: { from: 2, to: 3, reach: 14, least: 2, every: 1.8, blow: 16, r: 0.7, hurt: 60, shell: 'bolt', arc: 0.08, ticks: 0.9, fire: 0.05, wood: 25, metal: 2 },
  catapult: { from: 3, to: 4, reach: 16, least: 4, every: 2.6, blow: 34, r: 1.2, hurt: 45, shell: 'stone', arc: 0.5, ticks: 1.7, fire: 0.12, wood: 40, metal: 2 },
  trebuchet: { from: 4, to: 4, reach: 20, least: 5, every: 3.2, blow: 48, r: 1.3, hurt: 55, shell: 'stone', arc: 0.6, ticks: 1.9, fire: 0.1, wood: 60, metal: 3 },
  bombard: { from: 5, to: 5, reach: 17, least: 2, every: 3, blow: 46, r: 1, hurt: 70, shell: 'ball', arc: 0.14, ticks: 0.9, fire: 0.15, wood: 15, metal: 8 },
  field_gun: { from: 6, to: 6, reach: 24, least: 3, every: 2.2, blow: 42, r: 1.6, hurt: 60, shell: 'shell', arc: 0.2, ticks: 0.8, fire: 0.3, wood: 10, metal: 10 },
  howitzer: { from: 7, to: 8, reach: 32, least: 7, every: 2.8, blow: 72, r: 2.2, hurt: 65, shell: 'shell', arc: 0.42, ticks: 1, fire: 0.35, metal: 12 },
  landship: { from: 7, to: 7, reach: 13, least: 0, every: 2.4, blow: 38, r: 1.1, hurt: 55, shell: 'shot', arc: 0.03, ticks: 0.5, fire: 0.2, metal: 14, armour: true },
  tank: { from: 8, to: 8, reach: 19, least: 0, every: 1.6, blow: 48, r: 1.2, hurt: 60, shell: 'shot', arc: 0.03, ticks: 0.5, fire: 0.25, metal: 16, armour: true },
  rockets: { from: 8, to: 8, reach: 38, least: 9, every: 6, blow: 34, r: 1.7, hurt: 50, shell: 'rocket', arc: 0.3, ticks: 0.8, fire: 0.45, metal: 14, salvo: 5 },
};
// What flies over the front (section 19). pace: tiles per tick; per: men of an army to each one; every: hours between
// two flights of one machine; drops: bombs in one flight; hover: hours it stays over the front, firing at the beat of
// its drops; dives: comes down with its load itself; lost: chance that a flight ends in flames, against an army of its
// own age; metal: what one costs. The rest says what its bombs do, as for the engines above.
export const AIRCRAFT = {
  biplane: { from: 7, to: 7, pace: 0.5, per: 24, every: 10, drops: 3, lost: 0.09, metal: 10, blow: 30, r: 1.6, hurt: 55, shell: 'bomb', arc: 0, ticks: 1, fire: 0.3 },
  jet: { from: 8, to: 8, pace: 1.5, per: 40, every: 13, drops: 3, lost: 0.06, metal: 26, blow: 58, r: 2, hurt: 62, shell: 'bomb', arc: 0, ticks: 1, fire: 0.45 },
  helicopter: { from: 8, to: 8, pace: 0.42, per: 45, every: 11, hover: 3, drops: 12, lost: 0.08, metal: 22, blow: 20, r: 1.2, hurt: 48, shell: 'rocket', arc: 0.02, ticks: 0.6, fire: 0.3 },
  drone: { from: 8, to: 8, pace: 0.3, per: 9, every: 6, drops: 1, dives: true, lost: 0.25, metal: 2, blow: 16, r: 1.1, hurt: 58, shell: 'shell', arc: 0, ticks: 1, fire: 0.2 },
};
// How every age draws up its men and fights (section 19.1). gap: tiles between two lines that only shoot at each other;
// press: how close an assault comes; wide, deep: tiles from man to man along the line and from rank to rank; ranks: how
// many it has when there are men enough; jag: how crooked the line is; pace: how fast an assault goes, next to running;
// drill: crowd (a warband), wall (shields locked, in step), block (men-at-arms with their horsemen), volley (ranks that
// fire together, then the bayonet), trench (waves out of the trenches), squad (small groups from cover to cover); mount,
// ride: what some of the men ride, and their share; dig: what the men build in the open field (def: only those who
// defend it); guns: tiles from the first rank to the guns; arms: what those without arms of the age are given, by weight.
export const TACTICS = [
  { gap: 5, press: 1.1, wide: 1.3, deep: 1.3, ranks: 3, jag: 0.8, pace: 1, drill: 'crowd', guns: 5, arms: { spear: 4, battle_axe: 2, club: 2, bow: 3 } },
  { gap: 6, press: 1.1, wide: 0.8, deep: 0.85, ranks: 4, jag: 0, pace: 0.6, drill: 'wall', mount: 'chariot', ride: 0.12, guns: 8, arms: { spear: 6, battle_axe: 1, sword: 2, bow: 3 } },
  { gap: 6, press: 1.1, wide: 0.8, deep: 0.85, ranks: 4, jag: 0, pace: 0.6, drill: 'wall', mount: 'chariot', ride: 0.12, guns: 8, arms: { spear: 6, sword: 3, bow: 3 } },
  { gap: 6.5, press: 1.1, wide: 0.8, deep: 0.85, ranks: 4, jag: 0, pace: 0.65, drill: 'wall', mount: 'chariot', ride: 0.1, dig: 'stakes', def: true, guns: 8, arms: { spear: 4, sword: 4, bow: 3 } },
  { gap: 8, press: 1.1, wide: 0.95, deep: 1, ranks: 3, jag: 0.3, pace: 0.9, drill: 'block', mount: 'horse', ride: 0.2, dig: 'stakes', def: true, guns: 8, arms: { sword: 3, spear: 2, battle_axe: 1.5, mace: 1, halberd: 1.5, bow: 2, crossbow: 2 } },
  { gap: 8.5, press: 1.2, wide: 0.8, deep: 1, ranks: 3, jag: 0, pace: 0.8, drill: 'volley', mount: 'horse', ride: 0.14, dig: 'gabion', def: true, guns: 0.6, arms: { musket: 1 } },
  { gap: 11.5, press: 1.2, wide: 1.35, deep: 2.4, ranks: 2, jag: 0.6, pace: 1, drill: 'trench', mount: 'horse', ride: 0.08, dig: 'trench', guns: 8, arms: { rifle: 12, machine_gun: 1 } },
  { gap: 14, press: 1.2, wide: 1.5, deep: 3.4, ranks: 2, jag: 0.95, pace: 1, drill: 'trench', dig: 'trench', guns: 11, arms: { rifle: 7, machine_gun: 1 } },
  { gap: 16, press: 6.5, wide: 1.9, deep: 5.5, ranks: 3, jag: 0, pace: 1.1, drill: 'squad', dig: 'sandbag', guns: 13, arms: { assault_rifle: 7, machine_gun: 1 } },
];
// Quality, from the maker's skill, mood and luck; the last one gets a name of its own.
export const QUALITIES = [{ id: 'crude', mul: 0.85 }, { id: 'normal', mul: 1 }, { id: 'fine', mul: 1.15 }, { id: 'masterwork', mul: 1.35 }, { id: 'legendary', mul: 1.7 }];
// Special properties of fine things, and the slots or types they fit: power and hit multiply those of the
// item, uses its life, pace the walk of who wears it; guard adds to what armour stops; legend: only on legends.
export const ITEM_MODS = {
  sharp: { fits: ['battle_axe', 'spear', 'sword', 'halberd', 'knife', 'sickle', 'axe', 'pick', 'hoe'], power: 1.15 }, strong: { fits: ['club', 'mace', 'bow', 'crossbow', 'musket', 'pistol', 'rifle', 'assault_rifle', 'machine_gun', 'hammer'], power: 1.15 },
  balanced: { fits: ['weapon'], hit: 1.12 }, flaming: { fits: ['battle_axe', 'spear', 'sword', 'mace', 'halberd', 'bow'], power: 1.25, legend: true },
  thick: { fits: ['shield', 'helmet', 'armor'], power: 1.15 }, light: { fits: ['shield', 'armor', 'boots'], pace: 1.04 }, sturdy: { fits: ['weapon', 'shield', 'helmet', 'armor', 'boots', 'tool'], uses: 2 },
  blessed: { fits: ['weapon', 'shield', 'armor', 'ring', 'amulet'], guard: 0.05 },
};

// Life stages (section 9), human ages; other races scale them.
export const LIFE_STAGES = [
  { id: 'baby', from: 0 }, { id: 'toddler', from: 1 }, { id: 'child', from: 3 }, { id: 'teen', from: 13 }, { id: 'adult', from: 18 }, { id: 'elder', from: 50 },
];

// Life tab (section 20, the parts for people; animals and monsters arrive in phase 3).
export const LIFE_TOOLS = [
  { id: 'spawn_person', icon: '🧍' }, { id: 'spawn_man', icon: '👨' }, { id: 'spawn_woman', icon: '👩' },
  { id: 'spawn_couple', icon: '💑' }, { id: 'spawn_family', icon: '👪' }, { id: 'spawn_tribe', icon: '🏕' },
  { id: 'spawn_animal', picker: 'species' }, { id: 'spawn_group', picker: 'species' }, // phase 3
];
