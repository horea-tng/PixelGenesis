// Power tabs, laid out like WorldBox: Drawing (terrain), Civilizations (one button per race: click
// to place one of them, hold and drag to place more; a newcomer joins the band nearby), Creatures
// (one button per wild species, same placing), Nature and disasters, Destruction, Other. Each tab
// is a list of groups; the bar shows the groups side by side, two buttons high, with a divider
// between groups. 'main' is the home panel (time, world, save, settings and the world stats).
import { TERRAIN_TOOLS, NATURE_TOOLS, INFO_TOOLS, RACES, SPECIES } from './data.js';

const pick = (list, ids) => ids.map((id) => list.find((x) => x.id === id)).filter(Boolean);
const T = (...ids) => pick(TERRAIN_TOOLS, ids), N = (...ids) => pick(NATURE_TOOLS, ids);

export const RACE_TOOLS = RACES.map((r) => ({ id: `spawn_${r.id}`, race: r.id }));
export const CREATURE_TOOLS = SPECIES.map((sp, k) => ({ id: `spawn_${sp.id}`, species: k })).filter((x) => !SPECIES[x.species].tame);
const creatures = (f) => CREATURE_TOOLS.filter((x) => f(SPECIES[x.species]));

export const TABS = [
  { id: 'drawing', groups: [T('raise', 'lower', 'flatten', 'smooth'), T('deep_sea', 'sea', 'shallows', 'river', 'lake'), T('island_small', 'island_medium', 'island_large', 'mountain'), T('sand', 'dirt', 'eraser')] },
  { id: 'civ', groups: [RACE_TOOLS] },
  { id: 'creatures', groups: [creatures((s) => s.diet === 'herb'), creatures((s) => s.diet !== 'herb' && !s.pest), creatures((s) => s.pest)] },
  { id: 'nature', groups: [N('weather_clear', 'weather_rain', 'weather_storm', 'weather_snow', 'skip_day', 'skip_night', 'force_age'),
    N('plant_trees', 'plant_bushes', 'plant_crops', 'plant_flowers', 'fertilize', 'place_mineral', 'paint_biome', 'enchant_land'),
    [...T('volcano'), ...N('cloud_rain', 'cloud_snow', 'cloud_storm', 'life_rain', 'acid_rain', 'blood_rain')]] },
  { id: 'destruction', groups: [N('corruption_seed')] },
  { id: 'other', groups: [INFO_TOOLS] },
];
for (const tab of TABS) tab.tools = tab.groups.flat();
export const SPAWN_TOOLS = new Map([...RACE_TOOLS, ...CREATURE_TOOLS].map((x) => [x.id, x]));
