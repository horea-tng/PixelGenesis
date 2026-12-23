// Content tables (spec section 1: all content is data, separate from logic).
// Adding a biome, plant, mineral, map type or tool means adding a row here, not code.
// tools/gen_data.mjs writes one vault note per row into vault/03 Data.
// Names shown to the player live in i18n.js under "biome.<id>", "plant.<id>" and so on.

// Biomes (section 2). palette: 5 shades dark to light, used with per-tile noise.
// fertility and veg are 0-100 starting values; flammability 0-3 (none, low, medium, high).
// specks: optional colours scattered over tiles (flowers, coral, crystals, lava cracks).
// trees: share of vegetation drawn as tree canopies. flora: plant ids that grow there.
export const BIOMES = [
  { id: 'deep_ocean', water: true, palette: ['#0b1f3a', '#0e2645', '#112b4f', '#14315a', '#173763'], fertility: 0, veg: 5, trees: 0, flammability: 0, flora: ['kelp'], climate: 'any', animals: 'whales, sharks, sea serpent', special: 'impassable without ships' },
  { id: 'ocean', water: true, palette: ['#163f73', '#1a4880', '#1e508c', '#235a98', '#2a64a3'], fertility: 0, veg: 10, trees: 0, flammability: 0, flora: ['kelp'], climate: 'any', animals: 'fish, turtles', special: 'fishing' },
  { id: 'kelp_forest', water: true, palette: ['#1c4f5c', '#215b63', '#27666b', '#2c7072', '#337b78'], specks: ['#2c5a2e', '#3d6b2a'], fertility: 0, veg: 70, trees: 0, flammability: 0, flora: ['kelp'], climate: 'cool shallow sea', animals: 'fish, seals', special: 'high fish yield' },
  { id: 'coral_reef', water: true, palette: ['#2a7a8c', '#2f8496', '#358ea0', '#3b98a9', '#42a1b1'], specks: ['#e98a9a', '#f2a65a', '#f4d27a'], fertility: 0, veg: 60, trees: 0, flammability: 0, flora: [], climate: 'warm shallow sea', animals: 'reef fish, crabs', special: 'high fish yield' },
  { id: 'pack_ice', water: true, palette: ['#b9d3e3', '#c8dde9', '#d6e7ef', '#e3eff5', '#f0f7fa'], fertility: 0, veg: 0, trees: 0, flammability: 0, flora: [], climate: 'polar sea', animals: 'seals, penguins', special: 'walkable in winter' },
  { id: 'beach', water: false, palette: ['#cdb57a', '#d8c287', '#e2cd93', '#ead79f', '#f1e0ad'], fertility: 10, veg: 10, trees: 0, flammability: 1, flora: ['grass'], climate: 'coast', animals: 'crabs, gulls, turtles', special: 'turtle nesting' },
  { id: 'grassland', water: false, palette: ['#4f8a34', '#5a973a', '#65a340', '#71ad47', '#7db850'], fertility: 70, veg: 60, trees: 0.03, flammability: 2, flora: ['grass', 'berry_bush', 'wild_grain', 'healing_herb'], climate: 'temperate', animals: 'rabbits, deer, horses', special: 'best early farming' },
  { id: 'flower_meadow', water: false, palette: ['#558f3a', '#5c9a3e', '#68a645', '#74b14d', '#80bb56'], specks: ['#e8dc6a', '#e08ac4', '#f4f4f4', '#9a7fe0'], fertility: 75, veg: 70, trees: 0.02, flammability: 2, flora: ['flowers', 'healing_herb', 'grass'], climate: 'temperate wet', animals: 'bees, rabbits', special: 'beauty +, honey' },
  { id: 'heath', water: false, palette: ['#5b5a3e', '#655d44', '#6f614b', '#7a6452', '#846b58'], specks: ['#8f6f96', '#a07aa8'], fertility: 30, veg: 55, trees: 0.02, flammability: 2, flora: ['heather', 'grass'], climate: 'cool wet uplands', animals: 'sheep, grouse', special: 'peat fuel' },
  { id: 'savanna', water: false, palette: ['#9c8f3d', '#aa9b44', '#b7a74c', '#c3b257', '#cdbd63'], fertility: 40, veg: 40, trees: 0.06, flammability: 3, flora: ['grass', 'acacia', 'wild_grain'], climate: 'hot dry', animals: 'lions, buffalo, elephants, giraffes', special: 'wildfires' },
  { id: 'steppe', water: false, palette: ['#8c9a55', '#97a35d', '#a2ad66', '#acb66f', '#b6bf79'], fertility: 45, veg: 40, trees: 0.01, flammability: 2, flora: ['grass', 'wild_grain'], climate: 'cool dry', animals: 'horses, wolves, camels in the south', special: 'nomads' },
  { id: 'temperate_forest', water: false, palette: ['#2b5a26', '#33672b', '#3b7330', '#447f36', '#4d8a3d'], fertility: 60, veg: 85, trees: 0.6, flammability: 3, flora: ['hardwood', 'berry_bush', 'healing_herb', 'poison_plant'], climate: 'temperate', animals: 'deer, wolves, bears, boar', special: 'wood' },
  { id: 'birch_forest', water: false, palette: ['#3d6b33', '#47783a', '#528541', '#5e9049', '#699a52'], specks: ['#d9dccb', '#eef0e4'], fertility: 55, veg: 80, trees: 0.55, flammability: 3, flora: ['softwood', 'berry_bush'], climate: 'cool', animals: 'deer, foxes', special: 'wood' },
  { id: 'maple_forest', water: false, palette: ['#3a5f27', '#456c2c', '#507832', '#5a8438', '#648f3f'], specks: ['#a8502c', '#c9733a', '#d9a03a'], fertility: 60, veg: 85, trees: 0.6, flammability: 3, flora: ['hardwood'], climate: 'temperate', animals: 'deer, squirrels', special: 'syrup, autumn beauty' },
  { id: 'blossom_grove', water: false, palette: ['#4a833c', '#4f8a3f', '#5b9748', '#66a350', '#72ae5a'], specks: ['#e3a6c3', '#eeb8d0', '#f7cde0'], fertility: 65, veg: 75, trees: 0.45, flammability: 2, flora: ['cherry', 'grass', 'flowers'], climate: 'mild', animals: 'birds, bees', special: 'beauty ++ in spring' },
  { id: 'bamboo_forest', water: false, palette: ['#4e7d2a', '#5a8b2f', '#679935', '#74a63c', '#83b246'], fertility: 60, veg: 90, trees: 0.5, flammability: 2, flora: ['bamboo'], climate: 'warm wet', animals: 'monkeys, birds', special: 'very fast-growing wood' },
  { id: 'jungle', water: false, palette: ['#1d4a1c', '#235621', '#296226', '#2f6e2b', '#367a31'], fertility: 55, veg: 100, trees: 0.75, flammability: 1, flora: ['palm', 'fruit_tree', 'healing_herb', 'poison_plant'], climate: 'hot wet', animals: 'snakes, frogs, parrots, big cats, monkeys', special: 'fever' },
  { id: 'swamp', water: false, palette: ['#3c4a2a', '#45532f', '#4e5c35', '#4a6655', '#53706a'], fertility: 35, veg: 75, trees: 0.2, flammability: 1, flora: ['reeds'], climate: 'warm wet', animals: 'frogs, crocodiles', special: 'fever, peat' },
  { id: 'mangrove', water: false, palette: ['#2f4f32', '#365a37', '#3d653c', '#4a7066', '#567b70'], fertility: 30, veg: 80, trees: 0.5, flammability: 1, flora: ['mangrove'], climate: 'hot coast', animals: 'crabs, fish', special: 'shelters the coast from waves' },
  { id: 'desert', water: false, palette: ['#d1a95e', '#dab367', '#e2bd72', '#e9c77e', '#efd08b'], fertility: 3, veg: 4, trees: 0, flammability: 0, flora: ['cactus'], climate: 'hot dry', animals: 'snakes, scorpions, camels, sand worm', special: 'oasis tiles' },
  { id: 'salt_flats', water: false, palette: ['#d9d4c5', '#e1dccf', '#e8e4d9', '#efece3', '#f6f4ee'], fertility: 0, veg: 0, trees: 0, flammability: 0, flora: [], climate: 'hot dry lowland', animals: 'few', special: 'salt' },
  { id: 'badlands', water: false, palette: ['#8c4a2b', '#9c5631', '#ab6238', '#b86f41', '#c47d4c'], fertility: 8, veg: 10, trees: 0, flammability: 1, flora: ['scrub'], climate: 'hot dry high', animals: 'goats, vultures', special: 'gold, red rock' },
  { id: 'taiga', water: false, palette: ['#1f4433', '#24503a', '#2a5b41', '#306648', '#377150'], fertility: 30, veg: 80, trees: 0.65, flammability: 3, flora: ['softwood', 'berry_bush'], climate: 'cold', animals: 'elk, wolves, bears', special: 'fur' },
  { id: 'tundra', water: false, palette: ['#77806a', '#838c74', '#8f977f', '#9aa28a', '#a6ad96'], fertility: 10, veg: 30, trees: 0, flammability: 1, flora: ['moss'], climate: 'very cold', animals: 'reindeer, foxes', special: 'permafrost' },
  { id: 'glacier', water: false, palette: ['#c9d9e4', '#d5e2ea', '#e0eaf0', '#eaf1f5', '#f5f9fb'], fertility: 0, veg: 0, trees: 0, flammability: 0, flora: [], climate: 'frozen', animals: 'yetis, penguins', special: 'impassable when deep' },
  { id: 'mountain', water: false, palette: ['#5e5a55', '#6b6761', '#79746d', '#86817a', '#948f88'], fertility: 5, veg: 10, trees: 0.02, flammability: 0, flora: ['moss'], climate: 'high', animals: 'goats, eagles', special: 'ores, gems' },
  { id: 'volcanic', water: false, palette: ['#2a2422', '#332c29', '#3c3431', '#463d39', '#514743'], specks: ['#c2421d', '#ff6a1a'], fertility: 0, veg: 0, trees: 0, flammability: 0, flora: [], climate: 'hot high', animals: 'fire elementals', special: 'lava, obsidian, hot springs' },
  { id: 'ash_wasteland', water: false, palette: ['#4a4744', '#55524e', '#605c58', '#6b6762', '#76716c'], fertility: 10, veg: 0, trees: 0, flammability: 0, flora: [], climate: 'after eruptions or fire', animals: 'few', special: 'becomes very fertile in time' },
  { id: 'mushroom_forest', water: false, palette: ['#43364b', '#4a3b52', '#56445e', '#624e6a', '#6e5876'], specks: ['#c0505a', '#d9c7a8', '#e0e0d0'], fertility: 40, veg: 85, trees: 0.45, flammability: 1, flora: ['giant_mushroom', 'healing_herb', 'poison_plant'], climate: 'damp, dark', animals: 'slimes, insects', special: 'magic herbs' },
  { id: 'crystal_fields', water: false, palette: ['#55697f', '#5a6f86', '#6a7f98', '#7b90a9', '#8a9eb6'], specks: ['#8fd6e6', '#c6a3f0', '#ffffff'], fertility: 5, veg: 5, trees: 0, flammability: 0, flora: [], climate: 'rare', animals: 'golems', special: 'mana crystals, gems' },
  { id: 'enchanted_forest', water: false, palette: ['#22494f', '#28565b', '#2f6367', '#376f72', '#3f7b7c'], specks: ['#5fc4b8', '#a7f0d8', '#f0f8a0'], fertility: 70, veg: 90, trees: 0.55, flammability: 1, flora: ['glow_tree', 'healing_herb'], climate: 'rare', animals: 'fairies, unicorns', special: 'cleanses corruption, elves love it' },
  { id: 'corrupted', water: false, palette: ['#2b1a2e', '#351f37', '#402541', '#4b2b4b', '#553152'], specks: ['#7a2b55', '#a03060'], fertility: 0, veg: 20, trees: 0.2, flammability: 1, flora: ['dead_tree'], climate: 'spreads', animals: 'demons, undead', special: 'kills plants, drives people mad' },
  { id: 'bare_dirt', water: false, palette: ['#6e5236', '#795b3c', '#846443', '#8f6d4a', '#997652'], fertility: 25, veg: 0, trees: 0, flammability: 0, flora: [], climate: 'bare soil', animals: 'none', special: 'overgrazed or cleared land; painted with the dirt tool' },
];
export const BIOME = Object.fromEntries(BIOMES.map((b, i) => [b.id, i]));

// Plants (section 2). Rows from the plant table plus the plants named in the biome table.
export const PLANTS = [
  { id: 'grass', biomes: 'most', use: 'grazing', notes: 'regrows fast, burns' },
  { id: 'berry_bush', biomes: 'grassland, forest edge', use: 'food', notes: 'seasonal, regrow' },
  { id: 'fruit_tree', biomes: 'by climate', use: 'food', notes: 'apple, fig, date palm, coconut; take years to bear' },
  { id: 'wild_grain', biomes: 'grassland, wetland, savanna', use: 'food; domesticated into crops', notes: 'wheat, barley, rice, maize ancestors; agriculture tech' },
  { id: 'root_crop', biomes: 'cool or wet', use: 'food', notes: 'potato, yam, carrot; store well' },
  { id: 'healing_herb', biomes: 'meadow, forest, mushroom', use: 'medicine', notes: 'healroot, feverleaf, sleepwort; used by healers' },
  { id: 'poison_plant', biomes: 'forest, mushroom', use: 'none', notes: 'nightberry, deathcap; unskilled foragers mistake them for food' },
  { id: 'fiber_plant', biomes: 'temperate, hot', use: 'fiber', notes: 'flax, cotton; cloth' },
  { id: 'grapes', biomes: 'warm hills', use: 'food, wine', notes: '' },
  { id: 'hardwood', biomes: 'forests', use: 'strong wood', notes: 'oak, beech, maple; slow growth' },
  { id: 'softwood', biomes: 'cool forests', use: 'wood, resin', notes: 'pine, spruce, birch; faster growth' },
  { id: 'bamboo', biomes: 'warm wet', use: 'light wood', notes: 'very fast growth' },
  { id: 'cactus', biomes: 'desert', use: 'water, food', notes: 'spines hurt' },
  { id: 'reeds', biomes: 'water edges', use: 'thatch, food', notes: '' },
  { id: 'kelp', biomes: 'sea', use: 'food', notes: '' },
  { id: 'giant_mushroom', biomes: 'mushroom forest', use: 'food, magic herbs', notes: '' },
  { id: 'flowers', biomes: 'flower meadow', use: 'beauty, honey', notes: 'from the biome table' },
  { id: 'heather', biomes: 'heath and moor', use: 'peat', notes: 'heather and peat moss, from the biome table' },
  { id: 'acacia', biomes: 'savanna', use: 'wood', notes: 'from the biome table' },
  { id: 'cherry', biomes: 'blossom grove', use: 'beauty, food', notes: 'flowering cherry, from the biome table' },
  { id: 'palm', biomes: 'jungle', use: 'wood, food', notes: 'palms and vines, from the biome table' },
  { id: 'mangrove', biomes: 'mangrove', use: 'wood', notes: 'from the biome table' },
  { id: 'moss', biomes: 'tundra, mountain', use: 'grazing', notes: 'moss and lichen, from the biome table' },
  { id: 'scrub', biomes: 'badlands', use: 'firewood', notes: 'from the biome table' },
  { id: 'glow_tree', biomes: 'enchanted forest', use: 'magic', notes: 'glowing trees, from the biome table' },
  { id: 'dead_tree', biomes: 'corrupted land', use: 'none', notes: 'from the biome table' },
];
export const PLANT = Object.fromEntries(PLANTS.map((p, i) => [p.id, i]));

// Minerals (section 2). Resource id = index + 1 (0 = none). Deposits are finite.
// color: speck drawn on the map; where: rule used by world generation to place clusters; want: how eagerly
// a town of each era looks for it; gives: what a load turns into in the town's store (stone to build with,
// or so much smelted metal a unit), nothing for the ores smiths take as they are; ore: worth a line in the feed.
export const MINERALS = [
  { id: 'stone', color: '#8a8a8a', where: 'everywhere on land; quarried from hills and mountains', want: [1, 1, 1, 1, 1, 1, 1, 1, 1], gives: 'stone' },
  { id: 'clay', color: '#b5651d', where: 'land next to rivers and lakes', want: [0.15, 0.4, 0.4, 0.5, 0.5, 0.6, 0.7, 0.4, 0.3], gives: 'stone' },
  { id: 'salt', color: '#f4f1ea', where: 'dry coasts and salt flats', want: [0, 0.2, 0.2, 0.25, 0.25, 0.25, 0.2, 0.1, 0.1], gives: 0.3 },
  { id: 'copper', color: '#c8743a', where: 'hills and mountains along plate seams', want: [0.7, 1.2, 0.4, 0.3, 0.3, 0.3, 0.5, 0.6, 0.7], ore: true },
  { id: 'tin', color: '#c9cfd4', where: 'hills and mountains along plate seams, rarer than copper', want: [0.1, 0.6, 0.3, 0.2, 0.2, 0.2, 0.3, 0.3, 0.3], gives: 1, ore: true },
  { id: 'iron', color: '#7a4b3a', where: 'hills and mountains', want: [0, 0.6, 1.3, 1.2, 1.3, 1.3, 1.5, 1.5, 1.3], ore: true },
  { id: 'coal', color: '#1d1d1d', where: 'hills, often under old forests', want: [0, 0, 0.3, 0.3, 0.6, 0.7, 1.4, 1.2, 0.9], ore: true },
  { id: 'silver', color: '#dfe6ec', where: 'high mountains', want: [0, 0.25, 0.25, 0.3, 0.35, 0.35, 0.3, 0.2, 0.2], ore: true },
  { id: 'gold', color: '#f2c230', where: 'high mountains and badlands', want: [0.3, 0.7, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9], ore: true },
  { id: 'gems', color: '#3fd0c9', where: 'high mountains and crystal fields', want: [0, 0.15, 0.2, 0.2, 0.25, 0.25, 0.2, 0.15, 0.15], ore: true },
  { id: 'mythril', color: '#9ad8ff', where: 'rare, the highest peaks', want: [0, 0, 0.6, 0.6, 0.7, 0.6, 0.3, 0.2, 0.2], ore: true },
  { id: 'adamantine', color: '#7b2fbf', where: 'very rare, the highest peaks near volcanoes', want: [0, 0, 0.6, 0.6, 0.7, 0.6, 0.3, 0.2, 0.2], ore: true },
  { id: 'obsidian', color: '#2a1f3d', where: 'around volcanoes (cooled lava)', want: [0.6, 0.3, 0, 0, 0, 0, 0, 0, 0], ore: true },
];
export const MINERAL = Object.fromEntries(MINERALS.map((m, i) => [m.id, i + 1]));

// Map types (section 2): landmass mask shapes. blobs: number of continent centers,
// blobRadius in map widths, spacing: minimum center distance in sums of radii,
// noise: weight of fBm against the mask, frequency: noise scale.
export const MAP_TYPES = [
  { id: 'pangea', blobs: 1, blobRadius: 0.42, spacing: 0, noise: 0.5, frequency: 1 },
  { id: 'continents', blobs: 4, blobRadius: 0.16, spacing: 1.5, noise: 0.45, frequency: 1.2 },
  { id: 'archipelago', blobs: 22, blobRadius: 0.06, spacing: 1.6, noise: 0.45, frequency: 2.4 },
  { id: 'islands', blobs: 0, blobRadius: 0, spacing: 0, noise: 1, frequency: 3.2 },
];

// Terrain tab tools (section 20). brush: uses the brush size; stamp: fixed shape at the cursor.
export const TERRAIN_TOOLS = [
  { id: 'raise', icon: '▲', brush: true },
  { id: 'lower', icon: '▼', brush: true },
  { id: 'flatten', icon: '▬', brush: true },
  { id: 'smooth', icon: '≈', brush: true },
  { id: 'deep_sea', icon: '◼', brush: true },
  { id: 'sea', icon: '◧', brush: true },
  { id: 'shallows', icon: '◻', brush: true },
  { id: 'island_small', icon: '•', brush: false },
  { id: 'island_medium', icon: '●', brush: false },
  { id: 'island_large', icon: '⬤', brush: false },
  { id: 'mountain', icon: '⛰', brush: true },
  { id: 'volcano', icon: '🌋', brush: false },
  { id: 'river', icon: '〰', brush: true },
  { id: 'lake', icon: '◍', brush: true },
  { id: 'sand', icon: '░', brush: true },
  { id: 'dirt', icon: '▒', brush: true },
  { id: 'eraser', icon: '⌫', brush: true },
];

// Info tab: inspect tool and map modes (section 21; the modes for later systems arrive with them).
export const INFO_TOOLS = [{ id: 'inspect', icon: '🔍', brush: false }, { id: 'phylogeny', kind: 'action' }];
export const MAP_MODES = ['normal', 'trade', 'height', 'temperature', 'moisture', 'fertility'];

// ---------- Phase 2: living nature ----------

// World ages (section 3): eras of 20-80 years, each a set of multipliers read by the systems.
// weight: chance to be picked next. tempShift C and moistShift (moisture points) move the climate;
// seasonAmp scales seasonal swings; rain, storm, fire, growth scale weather, wildfire spread and
// plant growth; nightLight is how bright nights are (1 = normal); daylightShift hours of daylight;
// disasters: per-type frequency multipliers. disease, mood, war, monsters, births, plots, madness,
// magic and conversion are hooks for the systems of later phases (people, kingdoms, monsters).
export const AGES = [
  { id: 'hope', weight: 3, tempShift: 0, moistShift: 3, seasonAmp: 0.9, rain: 1, storm: 0.6, fire: 0.8, growth: 1.2, nightLight: 1, daylightShift: 0, disasters: {}, disease: 0.8, mood: 1.15, war: 0.5, monsters: 1, births: 1.2, plots: 0.8, madness: 1, magic: 1, conversion: 1 },
  { id: 'sun', weight: 1, tempShift: 4, moistShift: -12, seasonAmp: 1, rain: 0.75, storm: 0.8, fire: 2.2, growth: 0.85, nightLight: 1, daylightShift: 0, disasters: { wildfire: 2.5, drought: 0.5, heat_wave: 3, locusts: 2 }, disease: 1, mood: 1, war: 1, monsters: 1, births: 1, plots: 1, madness: 1, magic: 1, conversion: 1 },
  { id: 'tears', weight: 1, tempShift: -0.5, moistShift: 22, seasonAmp: 1, rain: 2.2, storm: 1.5, fire: 0.4, growth: 1, nightLight: 0.9, daylightShift: 0, disasters: { flood: 3, drought: 0.2, wildfire: 0.3 }, disease: 1.2, mood: 0.85, war: 1, monsters: 1, births: 1, plots: 1, madness: 1, magic: 1, conversion: 1 },
  { id: 'ice', weight: 1, tempShift: -8, moistShift: -5, seasonAmp: 1.3, rain: 0.9, storm: 0.8, fire: 0.5, growth: 0.75, nightLight: 1, daylightShift: 0, disasters: { harsh_winter: 4, heat_wave: 0.1 }, disease: 1.1, mood: 0.9, war: 1, monsters: 1, births: 0.9, plots: 1, madness: 1, magic: 1, conversion: 1 },
  { id: 'dark', weight: 1, tempShift: -1, moistShift: 0, seasonAmp: 1, rain: 1, storm: 1, fire: 1, growth: 0.9, nightLight: 0.45, daylightShift: -3, disasters: {}, disease: 1, mood: 0.9, war: 1, monsters: 2, births: 1, plots: 1, madness: 1.2, magic: 1, conversion: 1 },
  { id: 'pale_moon', weight: 1, tempShift: 0, moistShift: 0, seasonAmp: 1, rain: 1, storm: 1, fire: 1, growth: 1, nightLight: 1.8, daylightShift: 0, disasters: {}, disease: 1, mood: 1, war: 1, monsters: 1.3, births: 1.3, plots: 1, madness: 1.5, magic: 1.2, conversion: 1 },
  { id: 'chaos', weight: 1, tempShift: 0, moistShift: 0, seasonAmp: 1.1, rain: 1, storm: 1.4, fire: 1.2, growth: 1, nightLight: 1, daylightShift: 0, disasters: { earthquake: 2 }, disease: 1, mood: 0.95, war: 2, monsters: 1.2, births: 1, plots: 2, madness: 1.2, magic: 1, conversion: 1 },
  { id: 'sorrow', weight: 1, tempShift: -0.5, moistShift: 5, seasonAmp: 1, rain: 1.2, storm: 1, fire: 1, growth: 0.95, nightLight: 0.9, daylightShift: 0, disasters: {}, disease: 1.1, mood: 0.75, war: 1, monsters: 1, births: 0.8, plots: 1, madness: 1.3, magic: 1, conversion: 1.5 },
  { id: 'plague', weight: 1, tempShift: 0, moistShift: 5, seasonAmp: 1, rain: 1.1, storm: 1, fire: 1, growth: 1, nightLight: 1, daylightShift: 0, disasters: { plague: 4, locusts: 1.5 }, disease: 2.5, mood: 0.85, war: 0.8, monsters: 1, births: 1, plots: 1, madness: 1, magic: 1, conversion: 1.2 },
  { id: 'ash', weight: 1, tempShift: -2, moistShift: -5, seasonAmp: 1, rain: 0.9, storm: 1.2, fire: 1.3, growth: 0.8, nightLight: 0.8, daylightShift: 0, disasters: { eruption: 5, earthquake: 1.5 }, disease: 1.1, mood: 0.9, war: 1, monsters: 1, births: 1, plots: 1, madness: 1, magic: 1, conversion: 1 },
  { id: 'wonder', weight: 1, tempShift: 0, moistShift: 5, seasonAmp: 1, rain: 1, storm: 1, fire: 1, growth: 1.15, nightLight: 1.2, daylightShift: 0, disasters: { meteor_shower: 3 }, disease: 1, mood: 1.1, war: 1, monsters: 1, births: 1, plots: 1, madness: 1, magic: 3, conversion: 1 },
];

// Natural disasters (section 2): how often each strikes a 512 map in a hundred years of the calendar. History runs
// fast (Decision 2026-12-22 Fast history: stone age to today in about four years), so these are set for about one
// disaster a game year on a small map (Decision 2026-12-23 Disasters that work); scaled by the map's width and
// by the world age. needs: what the world must have for the disaster to happen.
export const DISASTERS = [
  { id: 'wildfire', perCentury: 60, needs: 'dryLand', note: 'lightning in the dry season; it runs with the wind until rain, water or bare ground' },
  { id: 'flood', perCentury: 35, needs: 'rivers', note: 'days of storms over a big river, which spills over its banks' },
  { id: 'drought', perCentury: 8, needs: 'land', note: 'a dry spell of a few months: grass and crops wither' },
  { id: 'harsh_winter', perCentury: 10, needs: 'land', note: 'months of deep cold and snow' },
  { id: 'heat_wave', perCentury: 12, needs: 'land', note: 'a month or two of great heat: dry soil, fires' },
  { id: 'earthquake', perCentury: 35, needs: 'land', note: 'along the plate seams; the ground cracks and houses fall, a tsunami when it is under the sea' },
  { id: 'eruption', perCentury: 35, needs: 'volcano', note: 'one of the volcanoes throws out lava, burning rocks and ash' },
  { id: 'tsunami', perCentury: 15, needs: 'coast', note: 'a wave from the open sea runs inland' },
  { id: 'tornado', perCentury: 35, needs: 'land', note: 'a whirlwind wanders over the land and tears up what it meets' },
  { id: 'locusts', perCentury: 10, needs: 'hotDryLand', note: 'savanna and desert in hot dry years; they eat the fields too' },
  { id: 'plague', perCentury: 12, needs: 'towns', note: 'breaks out in a crowded town and spreads by touch' },
  { id: 'meteor_shower', perCentury: 12, needs: 'land', note: 'burning rocks fall over a stretch of land, some with metal' },
];

// World events (section 3): small random seeds rolled monthly. needs: what must exist first.
export const WORLD_EVENTS = [
  { id: 'comet', monthly: 0.004, needs: null, effect: 'omen: a comet crosses the night sky for two days (faith and fear rise once there are believers)' },
  { id: 'bountiful_year', monthly: 0.008, needs: null, effect: 'plants grow 25% faster for a year' },
  { id: 'poor_harvest', monthly: 0.008, needs: null, effect: 'plants grow 20% slower for a year' },
  { id: 'wandering_stranger', monthly: 0.01, needs: 'people', effect: 'a stranger brings a skill or a disease (phase 4)' },
  { id: 'lost_child', monthly: 0.004, needs: 'people', effect: 'a lost child is found in the wild (phase 4)' },
  { id: 'rich_ore_vein', monthly: 0.008, needs: null, effect: 'a rich deposit appears in the hills or mountains' },
  { id: 'ancient_ruins', monthly: 0.004, needs: 'ruins', effect: 'ruins with old books and items are found (phase 6)' },
  { id: 'herd_migration', monthly: 0.008, needs: 'animals', effect: 'a great herd migrates (phase 3)' },
  { id: 'marvel_birth', monthly: 0.004, needs: 'people', effect: 'an albino or twin birth seen as a sign (phase 4)' },
  { id: 'solar_eclipse', monthly: 0.003, needs: null, effect: 'the sun goes dark for two hours' },
];

// Clouds (section 2): moving weather entities. radius in tiles, life in game hours.
// water: soil water added per weather step; snow: snow added when cold; growth/fertility: life and
// acid rain effects; lightning: chance per weather step; dark: how dark the cloud is drawn;
// falls: what comes down besides water and what it does to the land, the houses and the living (disasters.js).
export const CLOUD_TYPES = [
  { id: 'rain', color: '#d8dde4', radius: [6, 14], life: [6, 18], water: 6, snow: 0, lightning: 0, growth: 0, fertility: 0, extinguish: true, dark: 0.2 },
  { id: 'snow', color: '#eef2f6', radius: [8, 16], life: [8, 20], water: 1, snow: 4, lightning: 0, growth: 0, fertility: 0, extinguish: true, dark: 0.1 },
  { id: 'storm', color: '#7c8592', radius: [8, 18], life: [4, 10], water: 14, snow: 0, lightning: 0.25, growth: 0, fertility: 0, extinguish: true, dark: 0.55 },
  { id: 'dry_storm', color: '#8f8a82', radius: [6, 12], life: [3, 8], water: 0, snow: 0, lightning: 0.3, growth: 0, fertility: 0, extinguish: false, dark: 0.45 },
  { id: 'hail', color: '#a9b4c0', radius: [5, 10], life: [2, 5], water: 6, snow: 0, lightning: 0.1, growth: -3, fertility: 0, extinguish: true, dark: 0.45, falls: 'hail' },
  { id: 'fog', color: '#cfd5da', radius: [10, 22], life: [3, 7], water: 0.5, snow: 0, lightning: 0, growth: 0, fertility: 0, extinguish: false, dark: 0 },
  { id: 'life_rain', color: '#9ff0b8', radius: [6, 12], life: [6, 12], water: 5, snow: 0, lightning: 0, growth: 6, fertility: 2, extinguish: true, dark: 0, falls: 'life' },
  { id: 'acid_rain', color: '#c8e04a', radius: [6, 12], life: [6, 12], water: 3, snow: 0, lightning: 0, growth: -8, fertility: -2, extinguish: true, dark: 0.15, falls: 'acid' },
  { id: 'blood_rain', color: '#c0303a', radius: [6, 12], life: [6, 12], water: 4, snow: 0, lightning: 0, growth: 0, fertility: 0, extinguish: true, dark: 0.3, falls: 'blood' },
  { id: 'fire_rain', color: '#f0802e', radius: [5, 9], life: [5, 9], water: 0, snow: 0, lightning: 0, growth: 0, fertility: 0, extinguish: false, dark: 0.5, falls: 'fire' },
  { id: 'lava_rain', color: '#7a3a34', radius: [5, 8], life: [5, 9], water: 0, snow: 0, lightning: 0, growth: 0, fertility: 0, extinguish: false, dark: 0.7, falls: 'lava' },
  { id: 'ash_cloud', color: '#77726f', radius: [7, 13], life: [10, 20], water: 0, snow: 0, lightning: 0, growth: -1, fertility: 0, extinguish: false, dark: 0.6, falls: 'ash' },
  { id: 'locusts', color: '#3d3a22', radius: [6, 10], life: [48, 96], water: 0, snow: 0, lightning: 0, growth: -10, fertility: 0, extinguish: false, dark: 0, falls: 'locusts' },
];

// Nature tab (section 20). kind: brush (painted with the brush), cloud (stamps a cloud), action (happens at
// once). paint_biome and place_mineral are one button per biome and per mineral (tabs.js).
export const NATURE_TOOLS = [
  { id: 'paint_biome', icon: '🎨', kind: 'brush' },
  { id: 'plant_trees', icon: '🌳', kind: 'brush' },
  { id: 'plant_bushes', icon: '🌿', kind: 'brush' },
  { id: 'plant_crops', icon: '🌾', kind: 'brush' },
  { id: 'plant_flowers', icon: '🌼', kind: 'brush' },
  { id: 'fertilize', icon: '✨', kind: 'brush' },
  { id: 'place_mineral', icon: '💎', kind: 'brush' },
  { id: 'corruption_seed', icon: '☠', kind: 'brush' },
  { id: 'cloud_rain', icon: '🌧', kind: 'cloud', cloud: 'rain' },
  { id: 'cloud_snow', icon: '🌨', kind: 'cloud', cloud: 'snow' },
  { id: 'cloud_storm', icon: '⛈', kind: 'cloud', cloud: 'storm' },
  { id: 'cloud_dry_storm', icon: '🌩', kind: 'cloud', cloud: 'dry_storm' },
  { id: 'cloud_hail', icon: '🧊', kind: 'cloud', cloud: 'hail' },
  { id: 'cloud_fog', icon: '🌫', kind: 'cloud', cloud: 'fog' },
  { id: 'life_rain', icon: '💚', kind: 'cloud', cloud: 'life_rain' },
  { id: 'blood_rain', icon: '🩸', kind: 'cloud', cloud: 'blood_rain' },
  { id: 'acid_rain', icon: '🧪', kind: 'cloud', cloud: 'acid_rain' },
  { id: 'cloud_fire', icon: '🔥', kind: 'cloud', cloud: 'fire_rain' },
  { id: 'cloud_lava', icon: '🌋', kind: 'cloud', cloud: 'lava_rain' },
  { id: 'cloud_ash', icon: '🌑', kind: 'cloud', cloud: 'ash_cloud' },
  { id: 'weather_clear', icon: '☀', kind: 'action' },
  { id: 'weather_rain', icon: '☔', kind: 'action' },
  { id: 'weather_storm', icon: '🌩', kind: 'action' },
  { id: 'weather_snow', icon: '❄', kind: 'action' },
  { id: 'skip_day', icon: '🌅', kind: 'action' },
  { id: 'skip_night', icon: '🌙', kind: 'action' },
];

// Disasters and weapons (section 20): the natural ones have a box in the Nature tab, the rest is the Destruction
// tab. kind: drop (falls from the sky where you click; dragging drops more, `gap` tiles apart), click (starts where
// you click), brush (poured with the brush while held), beam (burns while held), cloud (as in the Nature tab), action
// (the whole world at once). r: tiles marked around the pointer; blast: a row of BLASTS; fall: ms it takes to come
// down; group: its box.
export const DESTRUCTION_TOOLS = [
  { id: 'quake', group: 'disasters', icon: '🫨', kind: 'click', r: 16 },
  { id: 'tsunami', group: 'disasters', icon: '🌊', kind: 'click', r: 14 },
  { id: 'tornado', group: 'disasters', icon: '🌪', kind: 'click', r: 3, gap: 10 },
  { id: 'lightning', group: 'disasters', icon: '⚡', kind: 'click', r: 1, gap: 2 },
  { id: 'meteor', group: 'disasters', icon: '☄', kind: 'drop', blast: 'meteor', gap: 6, fall: 650 },
  { id: 'meteor_shower', group: 'disasters', icon: '🌠', kind: 'click', r: 16, gap: 24 },
  { id: 'flood', group: 'disasters', icon: '🌧', kind: 'brush' },
  { id: 'locusts', group: 'disasters', icon: '🦗', kind: 'cloud', cloud: 'locusts' },
  { id: 'plague', group: 'disasters', icon: '🦠', kind: 'brush' },
  { id: 'drought', group: 'disasters', icon: '🏜', kind: 'action' },
  { id: 'heat_wave', group: 'disasters', icon: '🌡', kind: 'action' },
  { id: 'harsh_winter', group: 'disasters', icon: '🥶', kind: 'action' },
  { id: 'grenade', group: 'bombs', icon: '💣', kind: 'drop', blast: 'grenade', gap: 3, fall: 420 },
  { id: 'bomb', group: 'bombs', icon: '💣', kind: 'drop', blast: 'bomb', gap: 5, fall: 600 },
  { id: 'cluster_bomb', group: 'bombs', icon: '🧨', kind: 'drop', blast: 'bomblet', gap: 12, fall: 600, split: 12, r: 9 },
  { id: 'napalm', group: 'bombs', icon: '🔥', kind: 'drop', blast: 'napalm', gap: 8, fall: 600 },
  { id: 'atomic_bomb', group: 'bombs', icon: '☢', kind: 'drop', blast: 'atomic_bomb', gap: 20, fall: 1100 },
  { id: 'hydrogen_bomb', group: 'bombs', icon: '☢', kind: 'drop', blast: 'hydrogen_bomb', gap: 40, fall: 1300 },
  { id: 'black_hole', group: 'bombs', icon: '🕳', kind: 'click', r: 9, gap: 24 },
  { id: 'sky_ray', group: 'bombs', icon: '🔦', kind: 'beam', r: 2 },
  { id: 'fire', group: 'elements', icon: '🔥', kind: 'brush' },
  { id: 'lava', group: 'elements', icon: '🌋', kind: 'brush' },
  { id: 'acid', group: 'elements', icon: '🧪', kind: 'brush' },
  { id: 'frost', group: 'elements', icon: '🧊', kind: 'brush' },
];

// What goes off and what it does. r: tiles it reaches; dig: height units dug out at the centre (deep: below the
// sea level too, so water fills it); power: against buildings at the centre (1 fells a wooden house); deadly: chance
// to die at the centre; fire: share of the ground around that catches fire; fuel: burning stuff it spreads
// (napalm); fallout: radiation left at the centre; metal: chance it leaves a deposit; shock: how far beyond r
// windows break and trees fall, in shares of r.
export const BLASTS = {
  grenade: { r: 2.4, dig: 2, power: 1.3, deadly: 0.8, fire: 0.12, cause: 'blast' },
  bomblet: { r: 2.8, dig: 3, power: 1.7, deadly: 0.9, fire: 0.25, cause: 'blast' },
  bomb: { r: 5, dig: 7, power: 4.2, deadly: 1, fire: 0.35, cause: 'blast' },
  napalm: { r: 7, dig: 0, power: 0.5, deadly: 0.45, fire: 1, fuel: 130, cause: 'fire' },
  atomic_bomb: { r: 16, dig: 9, power: 9, deadly: 1, fire: 0.45, fuel: 40, fallout: 255, shock: 0.8, cause: 'blast' },
  hydrogen_bomb: { r: 28, dig: 22, deep: true, power: 12, deadly: 1, fire: 0.5, fuel: 60, fallout: 255, shock: 0.8, cause: 'blast' },
  meteor: { r: 4, dig: 9, power: 4, deadly: 1, fire: 0.7, fuel: 60, metal: 0.45, cause: 'meteor' },
  lava_bomb: { r: 1.4, dig: 0, power: 0.35, deadly: 0.35, fire: 0.5, fuel: 40, lava: 34, cause: 'lava' },
  collapse: { r: 7, dig: 26, deep: true, power: 9, deadly: 1, fire: 0, cause: 'black_hole' },
};

export * from './data_people.js';
export * from './data_animals.js';
