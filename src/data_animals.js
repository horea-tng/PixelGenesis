// Animal content tables (section 4). A species is a row here, not code: diet, biomes, size, real
// gestation and maturity (converted by the calendar, 365 real days = 24 game days), litter, social
// life, speeds, fear and comfort temperatures. Names shown to the player live in i18n under
// "species.<id>". Fantasy creatures, birds, bees, crabs and sea animals are later rows (backlog).
//
// diet: herb grazes plants, carn hunts and scavenges, omni grazes at `graze` efficiency and hunts small prey.
// social: colony | herd | pack | pride | pair | solitary; group: [min, max] at spawn.
// run: running speed in tiles per game hour (people walk 5); fear: flee radius in tiles.
// tMin/tMax: comfort air temperature range in C before fur, size and heat genes shift it.
// reserve: real days a well fed adult lasts without food. births: seasons young may be born in
// (0 winter, 1 spring, 2 summer, 3 autumn). charge: distance a hunter sprints from after stalking.
// browse: also eats the leaves and twigs of trees (deer, elk), food grazers cannot reach.
// huntSkill: multiplies the hunt odds (a fox seldom catches a healthy adult rabbit).
// endurance: ticks an animal runs at full speed before it tires (a deer outlasts a wolf's sprint, a rabbit does not).
// territory: tiles between the homes of two groups of the species (burrows, home ranges, pack lands);
// a group without free land cannot breed, which keeps every species under what its land can feed.
// look: sprite colours [body, dark, light]; shape picks the sprite in sprites.js.
export const SPECIES = [
  { id: 'rabbit', endurance: 10, territory: 10, diet: 'herb', biomes: ['grassland', 'flower_meadow', 'heath', 'steppe', 'birch_forest', 'temperate_forest', 'maple_forest', 'blossom_grove'], kg: 2, gest: 31, mature: 5, life: 7, young: [4, 8], social: 'colony', group: [4, 10], run: 15, fear: 5, tMin: -10, tMax: 30, reserve: 4, births: [1, 2], habituates: false, look: ['#a8896a', '#6e5a46', '#e8ddd0'], shape: 'small', prey: true },
  { id: 'hare', endurance: 30, territory: 6, diet: 'herb', biomes: ['steppe', 'tundra', 'heath', 'grassland', 'taiga'], kg: 4, gest: 36, mature: 8, life: 5, young: [2, 4], social: 'solitary', group: [1, 2], run: 20, fear: 6, tMin: -25, tMax: 25, reserve: 5, births: [1, 2], look: ['#b8a68a', '#7a6a52', '#f2ede4'], shape: 'small', prey: true },
  { id: 'deer', territory: 10, browse: true, endurance: 60, diet: 'herb', biomes: ['temperate_forest', 'birch_forest', 'maple_forest', 'blossom_grove', 'grassland', 'flower_meadow'], kg: 90, gest: 200, mature: 18, life: 15, young: [1, 2], social: 'herd', group: [4, 10], run: 20, fear: 9, tMin: -15, tMax: 30, reserve: 30, births: [1, 2], look: ['#9a6a3c', '#5e3e22', '#e6d2b0'], shape: 'deer', antlers: true },
  { id: 'elk', browse: true, endurance: 50, diet: 'herb', biomes: ['taiga', 'birch_forest', 'swamp', 'tundra'], kg: 400, gest: 245, mature: 24, life: 17, young: [1, 1], social: 'herd', group: [2, 5], run: 17, fear: 8, tMin: -35, tMax: 20, reserve: 45, births: [1, 2], look: ['#5a4030', '#3a2818', '#b89a7a'], shape: 'deer', antlers: true },
  { id: 'reindeer', endurance: 80, diet: 'herb', biomes: ['tundra', 'taiga', 'glacier'], kg: 120, gest: 225, mature: 24, life: 15, young: [1, 1], social: 'herd', group: [8, 20], run: 18, fear: 9, tMin: -40, tMax: 15, reserve: 35, births: [1, 2], migrates: true, domestic: ['milk', 'hides', 'pull'], look: ['#8a7a6a', '#4e4236', '#ece6dc'], shape: 'deer', antlers: true },
  { id: 'sheep', territory: 10, endurance: 25, diet: 'herb', biomes: ['grassland', 'heath', 'mountain', 'steppe'], kg: 70, gest: 150, mature: 12, life: 11, young: [1, 2], social: 'herd', group: [6, 14], run: 12, fear: 7, tMin: -20, tMax: 30, reserve: 25, births: [1, 2], domestic: ['wool', 'milk', 'meat'], look: ['#e8e2d4', '#7a7066', '#ffffff'], shape: 'sheep' },
  { id: 'goat', territory: 10, endurance: 30, diet: 'herb', biomes: ['mountain', 'badlands', 'heath', 'savanna'], kg: 50, gest: 150, mature: 12, life: 13, young: [1, 2], social: 'herd', group: [4, 10], run: 13, fear: 7, tMin: -20, tMax: 38, reserve: 25, births: [1, 2], domestic: ['milk', 'meat', 'hides'], look: ['#b09a7e', '#5a4a3a', '#e8dccb'], shape: 'sheep', horns: true },
  { id: 'aurochs', endurance: 40, diet: 'herb', biomes: ['grassland', 'savanna', 'steppe', 'flower_meadow'], kg: 650, gest: 280, mature: 24, life: 20, young: [1, 1], social: 'herd', group: [6, 16], run: 14, fear: 6, tMin: -20, tMax: 38, reserve: 50, births: [1, 2], domestic: ['milk', 'meat', 'hides', 'plow'], look: ['#4a3426', '#2a1c12', '#a88a6a'], shape: 'big', horns: true },
  { id: 'horse', endurance: 80, diet: 'herb', biomes: ['steppe', 'grassland', 'savanna'], kg: 500, gest: 340, mature: 36, life: 27, young: [1, 1], social: 'herd', group: [5, 12], run: 22, fear: 8, tMin: -30, tMax: 35, reserve: 40, births: [1, 2], domestic: ['riding', 'pull', 'meat'], look: ['#8a5a32', '#3e2614', '#d8b48a'], shape: 'big' },
  { id: 'boar', territory: 16, endurance: 25, charge: 2, diet: 'omni', graze: 0.8, biomes: ['temperate_forest', 'birch_forest', 'maple_forest', 'jungle', 'swamp', 'bamboo_forest'], kg: 90, gest: 114, mature: 12, life: 12, young: [2, 4], social: 'herd', group: [3, 8], run: 14, fear: 5, tMin: -20, tMax: 35, reserve: 25, births: [1, 2], domestic: ['meat', 'hides'], look: ['#4e4038', '#2a2220', '#8a7a6e'], shape: 'boar' },
  { id: 'wolf', endurance: 60, territory: 28, charge: 10, diet: 'carn', biomes: ['temperate_forest', 'birch_forest', 'maple_forest', 'taiga', 'steppe', 'tundra', 'grassland', 'heath'], kg: 45, gest: 63, mature: 22, life: 8, young: [2, 4], social: 'pack', group: [2, 4], run: 18, fear: 3, tMin: -40, tMax: 28, reserve: 14, births: [1], habituates: true, sight: 16, stamina: 4, look: ['#7a7a76', '#3e3e3c', '#cfcfc8'], shape: 'dog' },
  { id: 'dog', endurance: 40, charge: 6, diet: 'omni', graze: 0, biomes: [], kg: 25, gest: 63, mature: 12, life: 12, young: [3, 8], social: 'solitary', group: [1, 1], run: 16, fear: 2, tMin: -25, tMax: 32, reserve: 10, births: [0, 1, 2, 3], tame: true, sight: 10, stamina: 2, look: ['#a8783e', '#5a3a1c', '#e8c890'], shape: 'dog' },
  { id: 'fox', huntSkill: 0.45, endurance: 20, territory: 12, charge: 4, diet: 'omni', graze: 0.25, biomes: ['temperate_forest', 'birch_forest', 'maple_forest', 'grassland', 'tundra', 'taiga', 'heath', 'steppe', 'flower_meadow'], kg: 6, gest: 52, mature: 10, life: 4, young: [3, 6], social: 'pair', group: [1, 2], run: 14, fear: 5, tMin: -35, tMax: 32, reserve: 7, births: [1], habituates: true, sight: 9, stamina: 1, preyOn: ['rabbit', 'hare', 'rat'], look: ['#c8622a', '#6a2e12', '#f2e6d8'], shape: 'dog' },
  { id: 'bear', endurance: 20, territory: 16, charge: 3, diet: 'omni', graze: 0.6, biomes: ['temperate_forest', 'taiga', 'birch_forest', 'maple_forest', 'mountain'], kg: 300, gest: 210, mature: 48, life: 25, young: [1, 3], social: 'solitary', group: [1, 1], run: 14, fear: 2, tMin: -40, tMax: 28, reserve: 150, births: [0, 1], hibernates: true, sight: 8, stamina: 0.5, preyOn: ['deer', 'boar', 'sheep', 'goat', 'elk'], look: ['#5a3e28', '#2e2014', '#8a6a4e'], shape: 'bear' },
  { id: 'lion', huntsAtHome: true, preyOn: ['deer', 'sheep', 'goat', 'aurochs', 'horse', 'boar', 'elk', 'reindeer'], endurance: 15, territory: 50, charge: 4, diet: 'carn', biomes: ['savanna', 'desert', 'badlands'], kg: 180, gest: 108, mature: 36, life: 12, young: [2, 4], social: 'pride', group: [3, 8], run: 22, fear: 2, tMin: -5, tMax: 45, reserve: 14, births: [0, 1, 2, 3], sight: 12, stamina: 0.4, look: ['#c8a05a', '#7a5a2a', '#ecd8a8'], shape: 'cat' },
  { id: 'rat', endurance: 10, diet: 'omni', graze: 1, biomes: [], kg: 0.3, gest: 22, mature: 2, life: 2, young: [6, 10], social: 'colony', group: [4, 8], run: 7, fear: 3, tMin: -10, tMax: 40, reserve: 3, births: [0, 1, 2, 3], habituates: true, pest: true, look: ['#6a625a', '#3a342e', '#a89e94'], shape: 'small', prey: true },
];
export const SP = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));

// Animal genome (section 4.1): 7 additive loci, two alleles each, 0-1 (0.5 is the species norm).
// size: body mass (Bergmann: big bodies keep heat); speed: running; fur: cold tolerance (costly in
// heat); heat: heat tolerance; litter: young per birth; bold: fear radius (habituation, wariness);
// hue: coat colour. Natural selection acts through the energy budget and through predators.
export const ANIMAL_LOCI = ['size', 'speed', 'fur', 'heat', 'litter', 'bold', 'hue'];

// Subspecies name prefixes by the locus that moved most and its direction (i18n "subname.<id>").
export const SUBSPECIES_PREFIX = {
  size: ['dwarf', 'great'], speed: ['stout', 'swift'], fur: ['bare', 'frost'], heat: ['shade', 'dune'],
  litter: ['lone', 'teeming'], bold: ['shy', 'bold'], hue: ['pale', 'dark'],
};
