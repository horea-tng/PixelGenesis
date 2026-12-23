// Power tabs, laid out like WorldBox: Drawing (terrain), Civilizations (one button per race: click
// to place one of them, hold and drag to place more; a newcomer joins the band nearby), Creatures
// (one button per wild species, same placing), Nature (weather, plants, clouds, natural disasters, minerals,
// biomes: one button for every kind, nothing behind a list), Ages, Destruction (bombs, what you pour), Other. Each
// tab is a list of groups with a caption; the bar shows them side by side with a divider between them, two buttons
// high, or three smaller ones where there are many. After the races come the powers over countries: war, peace,
// alliances, their trade, their land. 'main' is the home panel (time, world, save, settings and the world stats).
import { TERRAIN_TOOLS, NATURE_TOOLS, DESTRUCTION_TOOLS, INFO_TOOLS, RACES, SPECIES, BIOMES, BIOME, MINERALS, AGES } from './data.js';

const pick = (list, ids) => ids.map((id) => list.find((x) => x.id === id)).filter(Boolean);
const T = (...ids) => pick(TERRAIN_TOOLS, ids), N = (...ids) => pick(NATURE_TOOLS, ids);
const G = (cap, tools) => ({ cap, tools });

export const RACE_TOOLS = RACES.map((r) => ({ id: `spawn_${r.id}`, race: r.id }));
const C = (...ids) => ids.map((id) => ({ id, kind: id === 'countries' || id === 'trade_routes' ? 'action' : id === 'land_give' || id === 'land_cut' ? 'brush' : 'click' })); // countries: country_tools.js
export const CREATURE_TOOLS = SPECIES.map((sp, k) => ({ id: `spawn_${sp.id}`, species: k })).filter((x) => !SPECIES[x.species].tame);
const creatures = (f) => CREATURE_TOOLS.filter((x) => f(SPECIES[x.species]));

// Every biome and every mineral is a button of its own; behind it works one brush of powers.js with this row.
// Biomes by kind: grass and scrub, woods, wet, dry, cold and rock, strange ones, the sea.
const BIOME_ORDER = ['grassland', 'flower_meadow', 'heath', 'steppe', 'savanna', 'bare_dirt', 'temperate_forest', 'birch_forest', 'maple_forest', 'blossom_grove', 'bamboo_forest', 'taiga', 'jungle', 'mangrove', 'swamp',
  'beach', 'desert', 'badlands', 'salt_flats', 'tundra', 'glacier', 'mountain', 'volcanic', 'ash_wasteland', 'mushroom_forest', 'enchanted_forest', 'crystal_fields', 'corrupted', 'ocean', 'deep_ocean', 'coral_reef', 'kelp_forest', 'pack_ice'];
export const BIOME_TOOLS = BIOME_ORDER.map((id) => ({ id: `biome_${id}`, kind: 'brush', brushTool: 'paint_biome', pick: BIOME[id], biome: BIOME[id] }));
export const MINERAL_TOOLS = MINERALS.map((m, k) => ({ id: `mineral_${m.id}`, kind: 'brush', brushTool: 'place_mineral', pick: k, mineral: k }));
export const PICK_TOOLS = new Map([...BIOME_TOOLS, ...MINERAL_TOOLS].map((x) => [x.id, x]));
export const AGE_TOOLS = AGES.map((a) => ({ id: `age_${a.id}`, kind: 'action', age: a.id }));
const D = (group) => DESTRUCTION_TOOLS.filter((x) => x.group === group);

export const TABS = [
  { id: 'drawing', groups: [G('land', T('raise', 'lower', 'flatten', 'smooth')), G('water', T('deep_sea', 'sea', 'shallows', 'river', 'lake')), G('islands', T('island_small', 'island_medium', 'island_large', 'mountain')), G('ground', T('sand', 'dirt', 'eraser'))] },
  { id: 'civ', groups: [G('races', RACE_TOOLS), G('diplomacy', C('dip_war', 'dip_peace', 'dip_ally', 'dip_break', 'dip_unite', 'dip_rebel')), G('trade', C('dip_trade', 'dip_embargo', 'trade_routes')), G('borders', C('land_expand', 'land_settlers', 'land_give', 'land_cut', 'countries'))] },
  { id: 'creatures', groups: [G('grazers', creatures((s) => s.diet === 'herb')), G('hunters', creatures((s) => s.diet !== 'herb' && !s.pest)), G('pests', creatures((s) => s.pest))] },
  { id: 'nature', groups: [G('weather', N('weather_clear', 'weather_rain', 'weather_storm', 'weather_snow', 'skip_day', 'skip_night')),
    G('plants', N('plant_trees', 'plant_bushes', 'plant_crops', 'plant_flowers', 'fertilize')),
    G('clouds', N('cloud_rain', 'cloud_storm', 'cloud_snow', 'cloud_hail', 'cloud_dry_storm', 'cloud_fog', 'life_rain', 'blood_rain', 'acid_rain', 'cloud_fire', 'cloud_lava', 'cloud_ash')),
    G('disasters', [...T('volcano'), ...D('disasters'), { id: 'law_disasters', kind: 'action' }]), // the last one switches those that come by themselves on and off
    G('minerals', MINERAL_TOOLS), G('biomes', BIOME_TOOLS)] },
  { id: 'ages', groups: [G('ages', AGE_TOOLS), G('agelock', [{ id: 'age_lock', kind: 'action' }])] },
  { id: 'destruction', groups: [G('bombs', D('bombs')), G('elements', [...D('elements'), ...N('corruption_seed')])] },
  { id: 'other', groups: [G('info', INFO_TOOLS)] },
];
for (const tab of TABS) tab.tools = tab.groups.flatMap((g) => g.tools);
export const SPAWN_TOOLS = new Map([...RACE_TOOLS, ...CREATURE_TOOLS].map((x) => [x.id, x]));
