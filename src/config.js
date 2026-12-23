// CONFIG: every tuning number of the game, one per line, each with its source or reason.
// tools/gen_data.mjs reads this file and writes every key into vault/03 Data/CONFIG.md,
// so keep the "KEY: value, // reason" shape on a single line.

export const CONFIG = {
  // ---- Time (section 3) ----
  TICKS_PER_SECOND: 20, // spec section 1: fixed timestep, 20 ticks/s at 1x
  SECONDS_PER_DAY: 30, // spec section 3: 1 game day = 30 s at 1x
  DAYS_PER_MONTH: 2, // spec section 3: 2 days = 1 month
  MONTHS_PER_YEAR: 12, // spec section 3: 12 months = 1 year (24 days)
  MONTHS_PER_SEASON: 3, // spec section 3: 3 months per season
  HOURS_PER_DAY: 24, // spec section 3: 1 game hour = 1/24 of a game day (1.25 s at 1x)
  WORLD_START_HOUR: 7, // a new world opens in the morning, so the first people placed are up and working
  // people live faster than the calendar (Decision 2026-12-22 Fast history)
  GROWN_AGE: 18, // the age at which the child pace ends and the adult pace starts
  CHILD_PACE: 24, // years a child lives per game year: a newborn is an adult in 18 days (9 minutes at 1x; RimWorld speeds childhood up the same way)
  ADULT_PACE: 5, // years an adult lives per game year: a life of 65 lasts about 10 game years
  BIRTH_PACE: 12, // pregnancy runs this many times faster, and couples conceive as much more often per day
  BIO_DAYS_PER_GAME_DAY: 365 / 24, // spec section 3: one game day stands for about 15.2 real days of slow biology
  SPEEDS: [0, 1, 3, 10, 50, 200], // spec section 3: pause, 1x, 3x, 10x, 50x, 200x
  FRAME_SIM_BUDGET_MS: 10, // spec section 1: default simulation budget per frame
  MAX_FRAME_DT_S: 0.25, // a frame longer than this (tab in background) is clamped so the sim never spirals
  EFFECTIVE_SPEED_WINDOW_S: 0.5, // the effective speed in the top bar is measured over windows this long
  SLOW_WARNING_SHARE: 0.85, // the top bar shows the effective speed when it falls below this share of the requested one

  // ---- Map and rendering (sections 2 and 21) ----
  MAP_SIZES: [256, 512, 1024], // spec section 1: 512x512 default with 256 and 1024 presets
  DEFAULT_MAP_SIZE: 512, // spec section 1
  TILE_PX: 8, // spec section 21: 1 tile = 8x8 px at zoom 1
  CHUNK_TILES: 64, // spec section 21: map cached in 64x64-tile chunk canvases
  CHUNK_CACHE_MAX: 72, // spec section 21: LRU chunk cache; 72 chunks of 512x512 px is about 72 MB, enough for a 1080p screen at zoom 1
  CHUNK_REDRAW_MS: 350, // a chunk that keeps changing (a town being built) is drawn anew at most this often
  ZOOM_MIN: 0.1, // abstraction: spec says 1x-16x, but seeing a whole 512 or 1024 map on one screen needs zooming out (Decision 002)
  ZOOM_MAX: 16, // spec section 21
  ZOOM_STEP: 1.2, // zoom factor per wheel notch
  ZOOM_LERP: 0.25, // smooth zoom: share of the remaining zoom gap closed per frame
  SHIMMER_MIN_ZOOM: 1.5, // water shimmer is drawn only when single pixels are visible enough to read
  SHIMMER_SHARE: 0.06, // share of visible water tiles that sparkle in a given animation step
  SHIMMER_STEP_MS: 220, // water animation frame length
  EDGE_PAN_PX: 12, // spec section 21: optional edge pan, distance from the screen border
  PAN_SPEED_TILES_PER_S: 40, // keyboard and edge pan speed at zoom 1 (scaled by 1/zoom)
  MINIMAP_PX: 180, // size of the minimap box
  NARROW_PX: 820, // screens this wide or narrower get the compact layout (matches the CSS media query)
  MINIMAP_MIN_PX: 110, // the minimap shrinks to the dock's content height, but not below this

  // ---- World generation (section 2) ----
  SEA_LEVEL: 100, // height value of the sea surface on the 0-255 scale; leaves 155 steps for land
  SEA_SLIDER_DEFAULT: 50, // new world dialog sea slider (0-100)
  OCEAN_SHARE_MIN: 0.35, // sea slider 0 means 35% of the map is sea
  OCEAN_SHARE_MAX: 0.8, // sea slider 100 means 80% of the map is sea
  LAND_HEIGHT_CURVE: 1.6, // power curve so most land is lowland and peaks are rare, as on Earth
  MAX_ELEVATION_KM: 5, // height 255 is 5 km above the sea (Earth's big ranges are 4-8 km)
  MAX_DEPTH_KM: 6, // height 0 is 6 km under the sea (typical abyssal plain depth)
  NOISE_OCTAVES: 6, // fBm octaves for the landmass
  NOISE_LACUNARITY: 2, // frequency multiplier per octave
  NOISE_GAIN: 0.5, // amplitude multiplier per octave
  LAND_FREQUENCY: 3, // base noise cycles across the map for landmass shape
  WARP_STRENGTH: 0.35, // domain warping offset in quarter map widths, gives curved coastlines
  NOISE_CONTRAST: 1.8, // fBm output spreads over about +-0.4; this stretches it so the noise can outvote the mask
  EDGE_PENALTY: 1.2, // height taken off at the very border, fading to 0 over EDGE_FALLOFF
  EDGE_FALLOFF: 0.2, // width (share of the map) over which land fades into ocean at the borders, so the world is surrounded by sea
  PLATE_COUNT: 14, // tectonic plates per world; seams become mountain ranges and earthquake lines
  SEAM_WIDTH: 0.025, // plate seam width as a share of the map size
  RIDGE_STRENGTH: 0.55, // height added along seams by ridged noise
  RIDGE_FREQUENCY: 6, // ridged noise cycles across the map
  VOLCANO_CHANCE: 0.12, // chance that a seam peak above the mountain line is a volcano
  VOLCANO_MIN_SPACING: 24, // tiles between volcanoes
  VOLCANIC_RADIUS: 4, // tiles of volcanic biome around a volcano
  EQUATOR_TEMP_C: 27, // annual mean sea-level temperature at the equator (Earth about 26-28 C)
  MAP_LAT_MAX: 75, // the map spans 75 S to 75 N: polar seas stay at the edges instead of filling a third of the map
  POLE_TEMP_C: -25, // annual mean at the poles, between the Arctic (-18) and Antarctica (-49) at sea level
  TEMP_NOISE_C: 6, // regional climate noise
  TEMP_SLIDER_C: 10, // new world dialog temperature slider shifts the whole world by up to this much
  LAPSE_RATE_C_PER_KM: 6.5, // standard atmosphere lapse rate
  MOISTURE_OCEAN_RANGE: 0.12, // share of the map width over which ocean moisture fades inland
  RAIN_SHADOW: 1.8, // how strongly rising terrain wrings rain out of moving air
  PRECIP_BLUR_TILES: 4, // box blur radius on precipitation
  AIR_MOISTURE_DECAY: 0.012, // moisture lost per tile as air moves over flat land
  MOISTURE_SLIDER: 25, // new world dialog moisture slider shifts moisture by up to this much
  TRADE_WIND_LAT: 30, // latitude bands of prevailing winds: easterlies under 30, westerlies 30-60, polar easterlies above 60
  POLAR_WIND_LAT: 60, // see TRADE_WIND_LAT
  RIVER_LAND_SHARE: 0.018, // share of land tiles that carry a river (a readable network at 512)
  RIVER_MEANDER: 1.2, // height units of noise added to the routing surface so rivers wind across plains
  LAKE_MIN_DEPTH: 2.5, // depressions shallower than this (height units) drain instead of becoming lakes
  RIVER_CARVE: 1, // height units a river bed is carved
  GROUNDWATER_RANGE_TILES: 10, // groundwater falls off over this many tiles from fresh water
  COAST_BEACH_MAX_ELEV: 4, // land this many height units above the sea next to the sea is beach
  MOUNTAIN_KM: 2.2, // land above this is mountain biome
  RARE_BIOME_SHARE: 0.012, // share of suitable land turned into each rare biome (mushroom, crystal, enchanted)
  ORE_FREQUENCY: 12, // ore cluster noise cycles across the map
  ORE_DENSITY: 0.45, // share of the tiles of an ore field in the hills that hold ore, so there is ground to walk on between them
  ORE_AMOUNT_MIN: 30, // units in a deposit tile: a few shifts of a miner, so you see rocks give way
  ORE_AMOUNT_MAX: 90, // units in a rich deposit tile
  ROCK_SHARE: 0.008, // share of open land with a loose boulder on it, so every town has stone to break
  ROCK_HILL_MUL: 4, // hills have this many times as many, mountains twice that
  OUTCROP_NOISE: 0.32, // copper, iron, coal and tin also come to the surface in the lowlands, in patches where the noise is above this
  OUTCROP_SHARE: 0.03, // share of the tiles of such a patch that show ore
  ROCK_WHOLE: 45, // a rock with more units than this is drawn whole
  ROCK_RUBBLE: 18, // with fewer than this it is rubble
  VEIN_TRIES: 60, // random spots a day (on a 256 map) where rain may lay a new vein bare: about two a day

  // ---- Living nature (sections 2 and 3, phase 2) ----
  TREE_MATURE_YEARS: 6, // years until a regrown tree canopy is full; spec acceptance: forests regrow over a few years
  TREE_LIFESPAN_YEARS: 150, // oldest trees fall after about this age (a tile's oldest trees, not one tree)
  TREE_SEED_AGE: 3, // trees seed neighbouring tiles from this age
  TREE_SEED_CHANCE: 0.04, // daily sprout chance on an empty forest tile with every neighbour seeding (about a year of growing days)
  TREE_WIND_SEED: 0.04, // wind-blown seeds: extra sprout weight even with no seed trees nearby
  FIRE_SEED_BANK: 1, // burned ground resprouts from seeds and roots: extra sprout weight while ash lies
  ASH_COVERED_VEG: 60, // vegetation density that hides the ash of a fire
  GROW_MIN_C: 4, // plants grow on days warmer than this (temperate growing season threshold, about 5 C)
  GROWTH_RATE: 0.06, // share of the gap to the vegetation target closed per growing day: grass recovers within a year
  DIEBACK_RATE: 0.05, // share of excess vegetation lost per day when conditions get worse
  DROUGHT_SOIL: 10, // soil water under which plants die back every day
  DROUGHT_DIEOFF: 2, // vegetation lost per day in drought
  FERTILITY_RECOVERY: 0.003, // share of the gap to natural fertility closed per day (decades to recover fully)
  DESERT_SOIL: 15, // soil water under which bare ground counts a dry day
  DESERT_DIRT_DAYS: 48, // dry days (2 years) until bare grassland becomes dirt
  DESERT_SAND_DAYS: 144, // dry days (6 years) until dirt becomes desert
  RECOVER_SOIL: 45, // dirt and sand recover to their natural biome when the soil is this wet
  LAND_RECOVERY_CHANCE: 0.01, // daily chance that wet dirt or sand recovers
  CRATER_HEALS: 0.05, // daily chance that ground blown bare by a bomb begins to grow over: most of a crater within two years
  ASH_YEARS: 15, // ash wasteland heals after about this long
  ASH_FERTILITY_BONUS: 30, // healed ash wasteland is very fertile
  CORRUPTION_GROWTH: 1, // corruption added per day where it already is
  CORRUPTION_SPREAD: 0.05, // daily chance corruption infects a neighbour
  ENCHANT_CLEANSE: 30, // corruption removed per day from a neighbour of enchanted forest
  CLIMATE_DRIFT_DAYS: 12, // each tile re-derives its biome from the drifting climate every this many days (twice a year)
  RARE_BIOME_CREEP: 0.002, // daily chance (per extra magic) that a rare biome spreads in the Age of Wonder
  // climate (section 2)
  EQUINOX_YEAR_FRACTION: 0.22, // spring equinox around 21 March
  COLDEST_YEAR_FRACTION: 0.05, // coldest days a little after midwinter (late January)
  SEASON_AMP_EQUATOR_C: 1.5, // seasonal swing at the equator (+- C), tropics barely change
  SEASON_AMP_POLE_C: 20, // seasonal swing toward the poles (+- C), like Siberia or northern Canada
  TWILIGHT_HOURS: 0.75, // dawn and dusk ramps on each side of sunrise and sunset
  MOON_CYCLE_MONTHS: 1, // spec section 2: the moon goes through its phases once a month
  DAILY_SWING_WET_C: 3, // daily temperature swing (+- C) in wet places
  DAILY_SWING_DRY_C: 11, // daily swing in deserts (cold nights, hot afternoons)
  WARMEST_HOUR: 15, // warmest hour of the day
  SUMMER_DRYING: 1.2, // soil water lost per degree of summer warmth above the annual mean
  REGIONAL_ANOMALY_C: 3, // regional weather noise on temperature (+- C)
  REGIONAL_ANOMALY_M: 12, // regional weather noise on soil water (+- points): local wet and dry spells
  ANOMALY_REVERT: 0.0015, // share of the anomaly lost per game hour (anomalies last months)
  ANOMALY_STEP_C: 0.12, // hourly random step of the world temperature anomaly
  ANOMALY_STEP_M: 0.45, // hourly random step of the world moisture anomaly
  CLIMATE_SHIFT_RATE: 0.0012, // share of the gap to the world age's climate closed per hour (about a year)
  EVENT_ONSET: 0.12, // share of the way per hour a drought, a heat wave or a harsh winter sets in, and passes: about a day
  HARSH_WINTER_C: 9, // a harsh winter pulls temperatures down this much
  HEAT_WAVE_C: 7, // a heat wave pushes temperatures up this much
  DROUGHT_MOISTURE: 35, // a drought takes this much from soil water targets
  WIND_DRIFT: 0.15, // radians the wind direction can turn per hour
  WIND_MIN: 0.5, // wind speed range, tiles per game hour
  WIND_MAX: 3, // see WIND_MIN
  SOIL_RELAX: 0.15, // share of the gap to the daily soil water target closed per day
  SNOWFALL_PER_DAY: 12, // snow added per cold day at full moisture (one game day is about two real weeks)
  MELT_PER_DEGREE_DAY: 3, // snow melted per degree above freezing per day
  LAKE_FREEZE_C: -2, // lakes freeze below this daily mean
  RIVER_FREEZE_C: -8, // rivers freeze only in hard winters
  SEA_FREEZE_C: -5, // seas grow pack ice below this daily mean
  ICE_GROWTH: 25, // ice added per freezing day
  ICE_MELT: 20, // ice lost per thawing day per degree
  // clouds and weather (section 2)
  WEATHER_EVERY_TICKS: 10, // weather step cadence (0.4 game hours)
  CLOUDS_PER_512: 25, // clouds kept in the sky of a 512 map in a normal age
  CLOUD_MAX: 80, // most clouds at once on any map
  CLOUD_SPAWN_CHANCE: 0.3, // chance per step that a new cloud forms when the sky has room
  SEA_CLOUD_CHANCE: 0.35, // chance a cloud forms over a sea tile it tried
  STORM_CHANCE: 0.18, // share of new clouds that are storms (more in warm weather and stormy ages)
  HAIL_SHARE: 0.12, // share of warm storms that bring hail
  GOD_STORM: 3, // a storm you make yourself throws this many times as many bolts
  FOG_CHANCE: 0.4, // chance of fog instead of rain on cool, damp mornings
  MAGIC_RAIN_CHANCE: 0.1, // chance (per extra magic) of a life rain in the Age of Wonder
  LIGHTNING_DRY_SOIL: 40, // lightning starts a fire where the soil is drier than this
  RUNOFF_TO_FLOOD: 0.5, // share of runoff that becomes standing flood water (the rest sinks into the ground)
  EROSION_MIN_DROP: 3, // height drop to a neighbour that makes a slope erode under heavy rain
  // floods (section 2: cellular water only in the active region)
  FLOOD_EVERY_TICKS: 5, // flood step cadence (a quarter of a game hour)
  FLOOD_UNITS_PER_HEIGHT: 10, // flood amounts are tenths of a height unit
  FLOOD_MAX: 20000, // most flooded tiles tracked at once (keeps the cost bounded)
  FLOOD_SOAK: 3, // flood soaked into dry soil per step
  FLOOD_EVAPORATION: 1, // flood evaporated per step (twice in hot places)
  RIVER_CAPACITY: 20, // flood a river tile carries per unit of river depth before spilling over its banks
  RIVER_CARRY: 0.8, // share of a river tile's flood passed downstream per step
  LAKE_ABSORB: 20, // flood a lake tile takes in per step
  SILT_MIN_FLOOD: 10, // a flood at least this deep leaves silt when it recedes
  FLOOD_SILT: 2, // fertility added by silt
  RUNOFF_SATURATION: 85, // rain on soil wetter than this partly runs off as flood water
  BARE_RUNOFF: 0.5, // share of rain that runs off bare ground (deforestation raises flood risk downstream)
  // fire and lava (section 2)
  FIRE_EVERY_TICKS: 10, // fire step cadence (0.4 game hours)
  FIRE_MAX: 6000, // most burning tiles at once
  FIRE_START: 100, // intensity of a new fire
  FIRE_MIN_FUEL: 3, // vegetation density below which nothing burns
  FIRE_BURN: 12, // vegetation burned per step: a forest burns for a few hours, grass in one
  FIRE_TREE_LOSS_VEG: 40, // trees are lost once the vegetation burns below this
  FIRE_SPREAD: 0.35, // base chance per step to ignite a neighbour (scaled by flammability, fuel, dryness, wind)
  FIRE_FULL_VEG: 60, // vegetation this dense or more catches fire at the full chance, so dry grassland burns as a forest does
  FIRE_WIND: 0.35, // how much wind speed (tiles per hour) pushes fire downwind
  FIRE_FUEL_BURN: 10, // napalm, embers and lava bombs bring fuel of their own; this much of it burns per step before the plants do
  FIRE_HOUSE: 0.04, // chance per step that a burning tile sets the house beside it alight: a grass fire maybe, a forest fire for sure
  ASH_FERTILITY: 8, // fertility added by the ash of a fire
  LAVA_EVERY_TICKS: 10, // lava step cadence
  LAVA_MAX: 4000, // most lava tiles at once
  LAVA_UNITS_PER_HEIGHT: 10, // lava amounts are tenths of a height unit
  LAVA_SOURCE_RATE: 45, // lava that wells up per step from each vent at the foot of an erupting volcano
  LAVA_MIN_FLOW: 12, // lava thinner than this stops flowing (it is viscous)
  LAVA_STONE_AMOUNT: 20, // lava entering water in this amount builds a height unit of stone
  LAVA_COOL: 1, // lava lost per step as it cools into rock
  OBSIDIAN_CHANCE: 15, // percent of cooled lava tiles that hold obsidian
  LAVA_HOUSE: 0.25, // damage lava does per step to a building it stands in (1 fells a wooden house)
  LAVA_DRIES: 4, // soil water its heat takes per step from the tiles beside it
  LAVA_SPARKS: 0.05, // chance per step that it sets fire even to bare or wet ground beside it
  LAVA_SPARK_FUEL: 20, // ...for this much fuel

  // world ages and disasters (sections 2 and 3)
  AGE_MIN_YEARS: 20, // spec section 3: eras of 20 to 80 years
  AGE_MAX_YEARS: 80, // see AGE_MIN_YEARS
  AGE_NAME_VARIANTS: 3, // chronicle names per age in the strings table ("The Long Winter"...)
  DISASTER_NEAR_TOWN: 0.5, // share of natural disasters that strike close to a town, so there is somebody to live through them
  DISASTER_TOWN_REACH: 18, // ...within this many tiles of its square
  FLOOD_STORMS: 4, // storms gathered over a river in a flood
  FLOOD_DISASTER_RADIUS: 12, // tiles of river around the flood center that overflow at once
  FLOOD_DISASTER_WATER: 120, // flood water put on each of those river tiles
  FLOOD_DROWNS: 140, // flood this deep (tenths of a height unit) sweeps people and animals off their feet
  FLOOD_DROWN_CHANCE: 0.12, // chance per hour in it to drown for an average swimmer
  WILDFIRE_DRY: 14, // a wildfire starts in the middle of a stretch of dry ground this many tiles each way
  DROUGHT_DAYS: [6, 14], // a drought lasts a quarter to half a year of the fast calendar
  HEAT_WAVE_DAYS: [3, 8], // a heat wave a month and a half to four months
  HARSH_WINTER_DAYS: [4, 9], // a harsh winter two to four months, whatever the season it starts in
  HEAT_WAVE_DRIES: 25, // soil water the first days of a heat wave take at once
  SNOW_LINE_C: 16, // a harsh winter lays snow at once where the year is colder than this on average, the more the colder
  PLAGUE_TOWN: 20, // people a town must have for the plague to break out in it
  QUAKE_RADIUS: [12, 20], // a natural earthquake shakes this many tiles around
  QUAKE_TICKS: 90, // it lasts four and a half seconds at 1x
  QUAKE_EVERY: 6, // ticks between two jolts
  QUAKE_SLIDE_DROP: 8, // slopes steeper than this many height units may slide
  QUAKE_FELLS: 0.25, // chance a jolt that hits a tile fells its trees
  QUAKE_HITS: 0.8, // chance per jolt that a house at the epicenter takes damage; none at the rim
  QUAKE_BLOW: [0.1, 0.6], // the damage (1 fells a wooden house): wood falls two thirds of the way to the rim, stone a third
  QUAKE_SURPRISE: 24, // ticks before people understand and run out: until then the roofs fall on them
  CRACK_HOUSE: 1.2, // damage to a house the ground opens under
  TSUNAMI_WIDTH: 14, // half the width of the wave, in tiles
  TSUNAMI_STEP: 0.7, // it is reckoned in columns this many tiles apart, close enough that no tile is missed
  TSUNAMI_BOW: 5, // its middle runs this many tiles ahead of the ends
  TSUNAMI_RUNUP: 12, // it rises this far out at sea, so you see it come
  TSUNAMI_SPEED: 0.14, // tiles per tick: about twelve seconds from the open sea to the end of its run at 1x
  TSUNAMI_REACH: 60, // it dies after this many tiles at the latest
  TSUNAMI_SEARCH: 40, // a click this far from the shore still finds the sea
  TSUNAMI_CLIMB: 0.4, // height units above the sea a wave climbs per point of its strength (100 at first)
  TSUNAMI_TIRES: 2.6, // strength lost per tile of flat land: a dozen to thirty tiles inland, by the lie of the land
  TSUNAMI_SLOPE: 0.15, // ...and this much more per height unit above the sea
  TSUNAMI_SHIPS: 0.4, // chance per step of the wave that a ship it meets at full strength goes down
  TSUNAMI_HOUSE: 0.3, // damage per tile of a house and step at full strength: near the shore all fall, further in the wooden ones
  TSUNAMI_DEADLY: 0.25, // chance to drown for whoever the full wave hits; the rest are swept inland
  TORNADO_TICKS: [600, 900], // a tornado lasts 30 to 45 seconds at 1x
  TORNADO_RADIUS: 3, // tiles its whirl reaches
  TORNADO_SPEED: 0.09, // tiles per tick it wanders: a path of about 65 tiles
  TORNADO_EVERY: 5, // ticks between two rounds of damage
  TORNADO_BLOW: 0.24, // damage per round to a house in its middle: wood is torn apart as it passes, stone often too
  TORNADO_BURNS: 40, // rounds it goes on spreading fire after it crossed one
  HOLE_TICKS: 240, // a black hole feeds for twelve seconds at 1x
  HOLE_RADIUS: 9, // tiles it swallows; it pulls from further
  HOLE_EVERY: 6, // ticks between two bites
  METEOR_EVERY: 18, // ticks between two rocks of a meteor shower
  METEOR_TICKS: 14, // ticks a rock is seen falling
  VOLCANO_SLOPE: [12, 34], // the volcano tool: height above the sea at the foot and what the slope adds up to the crater; the mountain is drawn on top of it
  VOLCANO_FOOT: 4, // tiles from the crater to where the lava wells up, at the foot of the mountain
  VOLCANO_HEAT: 12, // tiles around that an eruption dries out, so what falls there burns
  VOLCANO_REST: [1800, 4200], // ticks between the first two eruptions of a volcano you made: three to seven days
  VOLCANO_CALMS: 0.5, // ...and every rest is longer than the one before by this share of it, so a town beside it can live in the end
  VOLCANO_EVERY: 5, // ticks between two throws of an eruption
  ERUPTION_TICKS: [500, 900], // an eruption lasts 25 to 45 seconds at 1x
  LAVA_BOMB_CHANCE: 0.25, // chance per throw of a burning rock: about 35 in an eruption
  LAVA_BOMB_REACH: 4.5, // they mostly fall this close beyond the foot, a few three times as far
  LAVA_BOMB_TICKS: [14, 26], // ticks they fly
  ASH_RADIUS: 10, // ash falls this far around an erupting volcano
  HEAT_DRIES_TO: 10, // soil water left where an eruption or a blast has scorched the ground
  SCALD_TICKS: 12, // ticks before the same person can be hurt again by acid, cold or a wave
  BOLT_HOUSE: 0.1, // chance that a storm's bolt sets the house it hits on fire (the storm's rain mostly puts it out)
  BOLT_LIVING: 0.3, // chance that a storm's bolt is any danger to whoever is there
  ACID_HOUSE: 0.1, // damage per drop of acid: a cloud that passes over takes wooden houses apart, and stone ones if it stays
  ACID_DIGS: 0.04, // chance a drop eats a height unit of the ground
  ACID_COVERED_VEG: 30, // vegetation density that hides an acid stain
  STUMP_FALLS: 0.04, // daily chance a burnt trunk falls: most stand for about a year, or until a young tree takes its place
  CRACK_CLOSES: 0.04, // daily chance a crack in the ground falls in: gone after about a year
  BLOOD_WASHES: 0.15, // daily chance a blood stain fades: gone in a week
  RADIATION_SHOWS: 20, // radiation above this is seen on the ground and harms
  RADIATION_HARM: 0.35, // chance per hour of radiation sickness on the worst ground
  RADIATION_HURTS: [15, 45], // how bad a dose is
  RADIATION_KILLS: 0.04, // chance per hour that an animal there dies
  RADIATION_FADES: 10, // points lost a day: the worst ground is safe again after a year
  // what it takes to bring a house down (town.js); damage 1 fells a plain wooden house
  STONE_TOUGH: 1.6, // stone and brick stand this much more than wood
  ERA_TOUGH: 0.08, // ...and every later age builds this much stronger
  RUBBLE_HURTS: [40, 100], // the wound of whoever is inside when it falls
  WRECKS_MAX: 120, // ruins kept on the map at once
  WRECK_DAYS: 4, // days a ruin lies there
  REPAIR_DAY: 0.2, // share of the damage a town repairs per day
  MEND_ROADS: 12, // tiles of broken street, square and wall a town lays again per day
  RESETTLE_REACH: 20, // a town whose square the sea has taken moves it to dry open ground this close
  BURN_WOOD: 0.045, // damage fire does per fire step to a wooden house: ash in about ten seconds at 1x
  BURN_STONE: 0.05, // ...and to a stone one, which takes twice as much of it
  BURN_OUT_WOOD: 0.008, // chance per step that a wooden house stops burning by itself
  BURN_OUT_STONE: 0.02, // the same for a stone one: about a third of them come down, the rest lose a roof
  FIREMEN: 0.002, // a town of 60 or more puts a house out with this chance per step, times its age (bucket chains, then engines)
  SPARK_REACH: 1.6, // tiles sparks jump from a burning house to the next
  SPARK_WOOD: 0.025, // chance per step that they set a wooden neighbour on fire (about four in ten before the house is ash)
  SPARK_STONE: 0.006, // ...or a stone one

  // sky and effects (section 21)
  ALERT_MS: 7000, // how long the plate about a natural disaster stays at the top of the screen
  POWER_TIP_MS: 2500, // how long the picked power's description stays on screen
  DEMO_WORLD_SIZE: 128, // the live world behind the main menu
  DEMO_ZOOM: 2.2, // how close the menu camera flies over it
  DEMO_DRIFT: 6, // how far, in tiles, it drifts around the village there
  DEMO_SPEED: 4, // and how fast its time runs
  TREE_FRONT_ALPHA: 0.55, // a tree standing in front of someone is drawn this opaque over them (they show through the crown)
  TREE_SHOW_SHARE: 0.72, // share of tiles with a tree that show one (the rest are the gaps between crowns); fixed per tile so trees never jump
  FLORA_MIN_SCALE: 5, // CSS px per tile from which trees are drawn as sprites; further out each tree is a small coloured square (WorldBox)
  TILE_DITHER: false, // dithered pixels where two biomes meet (off: crisp tile edges like WorldBox)
  ALWAYS_DAY: true, // show the map in daylight at every hour; people still sleep at night
  NIGHT_DARKNESS: 0.6, // how dark a moonless night is drawn (0-1)
  MOONLIGHT: 0.35, // share of the darkness a full moon takes away
  ECLIPSE_DARKNESS: 0.7, // darkness during a solar eclipse
  MAX_NIGHT_LIGHTS: 250, // most fire and lava glows drawn at night
  NIGHT_GLOW: 0.3, // brightness of one fire or lava glow at night, times the darkness
  CLOUD_SHADOW_TILES: 2, // cloud shadows fall this far south-east of the cloud
  MAX_DROPS_PER_CLOUD: 60, // rain, snow or hail particles drawn per cloud
  LIGHTNING_MS: 380, // how long a lightning bolt shows
  QUAKE_SHAKE_PX: 6, // strongest camera shake

  // ---- Genetics (section 5) ----
  ALLELE_SD: 0.15, // spread of additive alleles around 0.5; with 10 alleles per polygenic trait it gives a smooth bell curve
  CROSSOVER_PER_CHROMOSOME: 1, // humans average one to two crossovers per chromosome per meiosis
  MUTATION_RATE: 0.005, // abstraction: chance per allele per birth, far above real rates so evolution shows within a game
  MUTATION_PER_FATHER_YEAR: 0.03, // paternal age effect: about 2 extra new mutations per year of the father's age, roughly 3% more
  MUTATION_BIG_SHARE: 0.05, // share of mutations with a large effect; the rest are small nudges
  HEIGHT_HERITABILITY: 0.8, // twin studies: about 80% of adult height variance is genetic
  PERSONALITY_HERITABILITY: 0.45, // twin studies: 40-50% of Big Five variance is genetic
  SAPIENCE_THRESHOLD: 0.3, // mean of intelligence and communication genes needed for sapience; every human genome passes
  KINSHIP_DEPTH: 6, // generations walked back when computing kinship and inbreeding
  NAME_MAX_LENGTH: 10, // generated first names are cut to this many letters so labels stay readable

  // ---- People and bands (sections 6-12, phases 4 and 5) ----
  SPATIAL_CELL_TILES: 16, // spec section 1: spatial hash cells of 16 tiles for neighbour queries
  THINK_EVERY: 5, // people run their AI step every 5 ticks (4 times a second at 1x)
  PATH_NODE_CAP: 6000, // A* gives up after this many tiles and the person picks another task
  NO_WAY_PAUSE: 60, // ticks a person who found no way somewhere waits before trying something else
  PATH_GUESS: 0.85, // weight of the straight-line guess: a little under 1, so people find the road that runs beside their way
  ROAD_COST: 0.6, // a road tile counts as this much of a step: people keep to the roads
  WALL_COST: 40, // over the town wall instead of through a gate: only when there is no other way
  HOUSE_COST: 7, // walking through a yard or a building counts as this many steps: they go round
  TRUCK_SPEED: 2.2, // trucks that fetch timber and ore from the modern age on, next to walking
  ROAD_SPEED: 1.25, // walking speed on a road (WorldBox: roads speed people up)
  WALK_SPREAD: 0.6, // width, in tiles, over which people spread across a road instead of walking in single file
  DETOUR: 20, // people swim a river rather than walk round it when the dry way is this many tiles longer than twice the straight line
  SWIM_SEA_DEPTH: 6, // sea this close to sea level can be swum along the shore when no dry path exists
  WALK_TILES_PER_TICK: 0.16, // 3.2 tiles a second at 1x, 4 tiles per game hour: a brisk walk on the screen, not a run
  WORK_SCORE: 50, // score of food work when the store is empty: it beats chat and play, as hunger would
  AI_NOISE: 3, // random score added to each task so people do not all pick the same thing at once
  TASK_TIMEOUT_HOURS: 16, // a task still walking after this many game hours is dropped (80 tiles of walking)
  LOG_MAX: 60, // life log lines kept per living person
  ARCHIVE_LOG: 20, // life log lines kept for the dead
  TRIBE_MIN: 10, // spec section 9: a spawned tribe has 10-30 people
  SPAWN_DRAG_SPACING: 2, // tiles between people or animals placed by dragging a Civilizations or Creatures tool
  SPAWN_JOIN_RADIUS: 8, // a placed animal joins a group of its species within this many tiles
  JOIN_BAND_RADIUS: 40, // a spawned person joins a band of their race within this many tiles, else founds one
  COUSIN_MARRIAGE_CULTURES: 0.5, // share of new cultures that allow cousin marriage (common among foragers)
  SAME_SEX_MARRIAGE: false, // Stone-era cultures do not marry same-sex couples; culture laws can change it later
  ORIENTATION_GAY: 0.03, // surveys put the share of gay people at about 2-5%
  ORIENTATION_BI: 0.04, // surveys put the share of bisexual people at about 3-6%
  TODDLER_UNTIL: 3, // children under 3 are carried or follow a caretaker instead of choosing tasks
  GROWTH_MOMENTS: [7, 10, 13], // spec section 9: growth moments at ages 7, 10 and 13
  // body (section 7)
  BIRTH_LENGTH_CM: 50, // WHO median birth length is about 50 cm
  CHILD_LEAN_BMI: 12.5, // lean mass per m^2 of a small child; rises to the adult value by 18
  PAL_AVERAGE: 1.8, // physical activity level of foragers (Hadza and !Kung about 1.7-1.9)
  PREGNANCY_KCAL: 300, // extra energy a day in pregnancy (about 340-450 in late pregnancy, little early on)
  LACTATION_KCAL: 500, // extra energy a day while nursing (about 500 for exclusive breastfeeding)
  BALANCE_SMOOTHING: 0.4, // body fat follows a running average of daily energy balance (biology integrates over weeks)
  KCAL_PER_KG_FAT: 7700, // energy in a kilogram of body fat
  KCAL_PER_KG_LEAN: 1800, // energy from a kilogram of lean tissue burned in starvation (mostly water and protein)
  ESSENTIAL_FAT_PCT: { M: 3, F: 12 }, // essential body fat: 2-5% in men, 10-13% in women
  TARGET_FAT_PCT: { M: 16, F: 25 }, // appetite settles around these body fat levels
  STARVE_LEAN_SHARE: 0.7, // death by starvation after losing about 30% of lean mass (about 35-40% of body weight)
  STUNT_DEFICIT_SHARE: 0.3, // a child short of more than 30% of daily energy counts a hungry day
  STUNT_PER_HUNGRY_DAY: 0.3, // cm of adult height lost per hungry game day (15 real days) in childhood
  STUNT_MAX_CM: 12, // chronic childhood hunger costs at most about 10-15 cm of adult height
  SLEEP_NEED_SLOWDOWN: 0.4, // hunger and thirst grow 60% slower in sleep (lower metabolism, no sweating)
  SLEEP_REFILL_DAYS: 0.33, // eight hours of sleep refill rest from empty
  DEHYDRATION_DEATH_DAYS: 1.5, // abstraction: a game day and a half without water kills (needs run on the game-day clock)
  DEHYDRATION_DAMAGE_PER_HOUR: 2, // health lost per hour of empty thirst
  CLOTHES_C: 8, // hides and furs make air 8 C colder feel comfortable
  CLOTHES_ERA_C: 0.8, // ...and the cloth, wool and coats of each later era this much more
  BOOTS_C: 2, // dry feet are worth this much
  COMFORT_LOW_C: 14, // felt temperature under which a person starts losing warmth
  HOT_THIRST_C: 28, // over this air temperature people sweat and thirst grows 40% faster
  COMFORT_HIGH_C: 36, // air temperature over which a person starts overheating (shade and rest handle less)
  COLD_LOSS_PER_C_HOUR: 1.5, // warmth points lost per degree outside the comfort range per hour
  WARMTH_RECOVERY_PER_HOUR: 15, // warmth points regained per hour in comfort
  EXPOSURE_DAMAGE_PER_HOUR: 4, // health lost per hour of hypothermia or heatstroke (death in about a game day)
  FIRE_RADIUS: 4, // tiles around the camp fire that it warms
  FIRE_WARMTH: 12, // degrees a camp fire adds to the felt temperature
  SHELTER_WARMTH: 5, // degrees per camp shelter level near the fire
  DROWN_CHANCE_PER_HOUR: 0.004, // chance per hour of swimming deep water for an average swimmer
  WADE_DEPTH: 2, // water this deep or shallower (height units) can be waded
  INJURY_HEALTH_SHARE: 0.4, // health lost per point of injury severity
  DOWNED_HEALTH: 20, // under this health a person lies down and cannot work
  DISEASE_EMERGE_CHANCE: 0.002, // daily chance a person catches a cold or flu from nowhere (twice in winter, a third in summer)
  STRAIN_IMMUNITY_LOSS: 0.04, // daily chance immunity to colds and flu fades (new strains): about one bout a year, as for real adults
  DISEASE_MORTALITY_MUL: 1, // multiplier on the disease table death rates (balance knob)
  CARE_MORTALITY_MUL: 0.6, // nursing care cuts the death rate of an illness by 40%
  SILER: { a1: 0.06, b1: 1.1, a2: 0.002, a3: 0.0001, b3: 0.088 }, // background yearly hazard (Siler model); lower than for real foragers (0.12, 0.005), so most children grow up and towns grow
  WEAK_HEART_DEATH: 0.002, // daily death chance from the weak heart condition after 30
  INBREEDING_MORTALITY: 4, // hazard multiplier 1 + 4f: a child of first cousins (f = 1/16) has 25% higher mortality
  WEANING_YEARS: 2.5, // foragers wean at about 2-3 years
  CONCEPTION_PER_DAY: 0.07, // chance per game day (half a month) for a cycling woman with her partner; fecundability is about 0.2 a month
  TEEN_FECUNDITY: 0.5, // adolescent subfecundity: conception half as likely before 18
  FAT_FOR_FERTILITY: 17, // Frisch: about 17% body fat for menarche, ovulation fades below it
  LEAN_TIMES_FERTILITY: 0.4, // conception multiplier while the band store holds less than LEAN_STORE_DAYS of food (stress and hunger lower fertility)
  LEAN_STORE_DAYS: 6, // a winter's food: below it a band has fewer children, so it does not outgrow its lean season
  AMENORRHEA_FACTOR: 0.45, // nursing suppresses ovulation (0.05 for real foragers); raised so babies come a few days apart and towns fill quickly
  NO_HOME_FERTILITY: 0.3, // couples of a town without a house of their own mostly wait for one
  PEOPLE_SOFT_CAP: 2500, // births fade out as the world nears this many people, so the game stays smooth
  CHILD_FED_LEAN: 0.92, // a fed child keeps at least this share of the lean mass of its age, however fast it grows
  CHILD_FED_FAT: 0.16, // ...and this much fat per kg of lean mass
  TWIN_CHANCE: 0.012, // about 1.2% of births are twins
  IDENTICAL_TWIN_SHARE: 0.3, // about a third of twins are identical
  MATERNAL_DEATH: 0.01, // premodern maternal deaths: about 1-1.5% per birth
  STILLBIRTH: 0.03, // premodern stillbirth rate: about 3%
  AFFAIR_CONCEPTION_SHARE: 0.3, // share of conception chances that come from a woman's lover rather than her husband
  PARTNER_REACH: 30, // partners must be within this many tiles to conceive
  // mind (section 8)
  NEED_MOOD_SCALE: 0.4, // mood points per need weight point at an empty or full need
  MOODLET_STACK_MAX: 3, // a repeated moodlet stacks up to 3 times with diminishing effect
  EMOTE_TICKS: 60, // an emote shows for 3 seconds at 1x
  BUBBLE_SHARE: 0.35, // share of remarks that show a bubble, so a full square stays readable
  BUBBLE_CROWD: 30, // in a town with more people than this the share shrinks with its size
  BUBBLE_TICKS: 50, // a speech bubble shows for 2.5 seconds at 1x
  STRESS_MOOD: 35, // stress builds under this mood and fades over it
  BREAK_STRESS: 70, // mental breaks can happen over this stress
  BREAK_CHANCE_PER_HOUR: 0.03, // break chance per game hour at full stress
  MADNESS_CHANCE: 0.03, // chance an extreme break leaves the person mad
  COPING_TRAIT_CHANCE: 0.15, // chance a break leaves a coping trait
  INSPIRATION_MOOD: 80, // inspiration can strike over this mood
  INSPIRATION_CHANCE: 0.01, // inspiration chance per game hour of high mood
  // work and the AI (section 11)
  SLEEP_HOUR: 22, // people go to sleep around 22:00 on their own clock
  WAKE_HOUR: 5, // and wake around 5:00
  SLEEP_SPREAD: 9, // hours by which people's nights differ: the map is always in daylight, so a town never goes empty at once
  THREAT_RADIUS: 4, // fire or lava this close makes a person flee
  EXPLORE_RANGE: 25, // explorers roam up to this many tiles from camp
  SOCIAL_RADIUS: 20, // people look for company within this many tiles
  LEISURE_RANGE: 20, // talk, play and lessons happen within this many tiles of camp
  CHASE_TIMEOUT_HOURS: 3, // a person walking after someone gives up after this many game hours
  PACKED_KCAL: 2200, // food someone puts in the bag after a meal while the store is well filled (about a day of it): the next meal is eaten where they work
  MEAL_SHARE: 0.5, // a meal is half of daily energy needs (two big meals a day)
  FORAGE_HOURS: 6, // hours of gathering per foraging trip (one long trip a day, as foragers do)
  FISH_HOURS: 6, // hours per fishing trip
  FORAGE_SAMPLES: 24, // tiles a forager compares when choosing where to go
  FORAGE_RADIUS: 12, // tiles around camp a band forages (up to four hours' walk)
  FORAGE_RETURN_MUL: 6, // the plant table is kcal per hour of picking; real forager returns are 1000-3000 kcal/h (Decision 010; hunting brings the meat since phase 3)
  SMALL_GAME_KCAL_PER_HOUR: 150, // snares, eggs, grubs and lizards gathered on the way (big game is hunted since phase 3)
  FORAGE_KCAL_PER_VEG: 300, // kcal gathered per point of vegetation density taken from a tile (picking thins plants, it does not clear them)
  FISH_KCAL_PER_HOUR: 1500, // forager fishing returns are about 500-2000 kcal an hour
  POISON_CHANCE: 0.02, // chance per trip an unskilled forager eats a poison plant where they grow
  STORE_TARGET_DAYS: 3, // a band forages hard until its store holds this many days of food
  BAND_KCAL_PER_HEAD_DAY: 2500, // what a band eats per member and game day, children and adults together (measured: about 2,500)
  STORE_SEASON_MUL: [3, 2, 1, 5], // that many times the target in winter, spring, summer and autumn: a winter is six days and the first harvest ripens a week later
  WINTER_SPOIL_MUL: 0.4, // food keeps better in the cold
  YOUNG_LEARNING: 1.5, // children and teens learn skills 50% faster
  SKILL_XP_RATE: 0.3, // skill points per hour of practice at level 0 (raised with the life clock: a working life is about ten game years)
  TEACH_XP: 0.3, // skill points a lesson gives a child at level 0
  // bands (section 12, Stone era)
  CAMP_RADIUS: 3, // tiles around the fire people sleep and gather in
  CAMP_SEARCH_RADIUS: 15, // a new band looks this far for a camp spot
  CAMP_CANDIDATES: 40, // spots compared when choosing a camp
  CAMP_WATER_MAX: 3, // a camp must be this close to fresh water (an hour's walk)
  WATER_SEARCH_RADIUS: 30, // people look this far for water
  BAND_START_STORE: 30000, // a new band carries a few days of food
  FIRE_FUEL_START: 4, // days of firewood a new camp starts with
  FIRE_FUEL_TARGET: 4, // a band keeps about this many days of firewood
  STORE_SPOIL_PER_DAY: 0.02, // share of the food store lost per game day (15 real days) to spoilage: dried, smoked and buried food keeps
  SHELTER_WORK: 20, // work hours per shelter level (windbreaks, then huts)
  MIGRATE_FOOD_PER_PERSON: 300, // food around camp per person under which the band counts a poor day
  MIGRATE_STORE_KCAL: 1500, // a store under this many kcal per member also counts a poor day (the land is not feeding them)
  MIGRATE_POOR_DAYS: 3, // poor days before the band looks for a new camp
  MIGRATE_MIN_DAYS: 12, // a band moves at most twice a year
  MIGRATE_RADIUS: 50, // how far a band looks for a new camp
  SETTLE_MIN_PEOPLE: 2, // two people are enough to found a village (WorldBox)
  SETTLE_HOURS: 2, // hours a band gathers at its fire before it settles and starts to build
  SETTLER_KCAL: 30000, // provisions each person placed by the player brings (about twelve days of food)
  SETTLER_WOOD: 8, // timber each of them brings
  SETTLER_GOODS: [8, 6, 3], // wood, stone and metal each colonist takes along from the store of the mother town, if it has as much
  STAGE_PEOPLE: [0, 0, 12, 35, 90, 150, 230], // people a camp, hamlet, village, town, city, great city and metropolis need
  HAMLET_HOMES: 3, // homes that turn a camp into a hamlet
  PLAN_HOURS: 2, // a town plans new sites every this many hours
  TOWN_PLANS_AT_ONCE: 3, // most sites one planning round starts
  TOWN_PEOPLE_PER_SITE: 7, // one more building site at once per this many people
  SITE_FAR: 48, // steps from the plaza to a site beyond which it counts as out of reach
  FARMLAND_KEPT_DAYS: 9, // with less food in store than this, no house goes up on farmland
  SITE_GIVE_UP_DAYS: 3, // a building site without a single hour of work after this many days is given up
  TOWN_SITES_MAX: 14, // most sites open at once in a town
  BUILD_PACE: 5, // building work done per hour, times the hours in the building table
  REBUILD_SHARE: 0.5, // rebuilding a home where it stands takes this share of building it anew
  RENOVATE_SHARE: 0.22, // ...and doing it up in the style of a new age this share
  RENEW_DAYS: 24, // a new age spreads through a town from the plaza outward: the furthest home gets its turn after this many days (12 minutes at normal speed)
  PAVE_DAYS: 24, // days it takes a town to repave its streets in a new age
  BUILDER_SHARE: 0.12, // share of a town's adults who are builders by trade
  SITE_SPREAD: 14, // workers pick different sites: a random detour of up to this many tiles
  PLAZA_RADIUS: 3.2, // tiles of open square around the town's fire
  WALL_STEP: 3, // a town wall moves outward in steps of this many tiles
  TOWN_SCATTER: 4.5, // how loosely houses are scattered (tiles of random preference); 0 packs them in rings
  TOWN_TREE_SHARE: 0.3, // share of the trees a town leaves standing between its houses (half of it from the industrial age)
  ROAD_NODE_CAP: 1500, // tiles searched for a way from a new door to a road
  ROAD_LINK_CAP: 16000, // tiles searched for a road to another town
  ROAD_LINK_REACH: 90, // towns of one kingdom this close are joined by a road
  ROAD_LINK_DAYS: 4, // days between two such roads from one town
  TOWN_PEOPLE_PER_FIELD: 4, // the planner keeps one 3x3 field per this many people
  TOWN_HOLDS: [30, 44, 60, 80, 105, 135, 175, 225, 280], // people the biggest town of a country has room for in each age: the fuller it is, the fewer are born
  TOWN_RANK: 0.5, // ...and the next ones less, by this power of their rank (the second 0.71 of it, the fourth half), but never less than a village of the stone age
  FULL_TOWN_BIRTHS: 0.03, // ...but a woman never conceives less often than this share of the usual: about as many children as people who die
  COLONY_FROM: 0.75, // a town this full starts to send colonists
  COLONY_DAYS: 36, // days between two groups of colonists from one town
  TOWNS_MAX: 18, // with this many towns in the world only countries with a single one still found more: the rest of the people it can hold is left for the cities of later ages
  COLONY_PEOPLE: 10, // people in such a group
  COLONY_RADIUS: 80, // they look for land this far from home
  COLONY_FLAG_RADIUS: 14, // settlers look for a place this close to an explorer's flag
  COAST_PULL: 1.6, // land by the sea counts for this many times as much to settlers: they want a harbour
  DOCK_RANGE: 26, // tiles from the town's houses a dock on the open sea may lie; one on a pond 16
  DOCK_SEA: 24, // tiles further they go for the open sea than for a pond
  COLONY_GAP: 42, // and at least this far from every other town
  COLONY_FROST: 0.25, // land counts for this much less per degree its winter nights are too cold for people by a fire
  COLONY_FROST_MAX: 10, // ...and nobody settles where they are this many degrees too cold: a hut and warm clothes make up for that much, not for more
  TRAVEL_KCAL: 5000, // food each of them carries for the road, two days of it
  TOWN_SKIP_DAYS: 10, // a mine or dock with no rock or shore close by, or a home with no room to grow, is tried again after this many days
  ERA_PACE: 1, // how fast the ages go by: 1 is WorldBox's pace, where one lasts 35 to 55 minutes at normal speed, 45 on average (a day here is half a minute); the checks run a faster one (tests_land.js)
  ERA_DAYS: 84, // the fewest days an age takes, 42 minutes at normal speed: a country learns at most this part of what the next one needs in a day
  KNOW_TOWN_SHARE: 0.15, // the biggest town of a kingdom counts in full for its knowledge, every other one this much
  KNOW_CATCH_UP: 0.7, // a kingdom learns this much faster for every age it is behind the foremost
  KNOW_SPREADS: 0.008, // ...and picks up this share of what its next age takes each day, for every age it is behind
  UPTAKE: 0.9, // share of homes, and of arms and tools, that must be of the current age before the next one begins
  UPTAKE_GIVES: 0.05, // ...a little less for each day a kingdom has been ripe for it
  ORE_WAIT_DAYS: 7, // days a kingdom without the ore of the next age waits until traders bring the first of it
  STAGE_WAIT_DAYS: 60, // ...and one without a town as big as the next age wants, before it begins without it: an island may never feed a city
  ERA_STEP_DAYS: 16, // days a town that is behind its country takes for each age it has to catch up
  CLOTHES_DAYS: 24, // days until the last person has the clothes of a new age
  KNOW_PER_PERSON_DAY: 3, // knowledge points each townsperson adds per game day (schools, libraries and universities add more)
  ERA_KNOW: [6700, 24000, 54000, 103000, 175000, 272000, 394000, 554000], // knowledge a kingdom needs to enter bronze, iron, classical, medieval, renaissance, industrial, modern and contemporary
  ERA_FARM_MUL: 0.35, // each era adds this share to field harvests (plough, crop rotation, machines, fertiliser)
  ERA_BUILD_MUL: 0.15, // each era adds this share to building speed (tools, cranes, machines)
  MILL_BONUS: 0.15, // each windmill (two at most) adds this share to every harvest
  FIELD_KCAL: 90000, // kcal a ripe 3x3 field gives at harvest; a warm year brings three or four harvests
  CROP_GROW_DAYS: 4, // good growing days a crop needs to ripen, so you see fields go from green to gold
  CROP_MIN_C: 6, // day temperature under which crops do not grow
  CROP_FROST_C: -3, // colder days kill a standing crop
  FRAIL: 15, // somebody this far gone from hunger (0 well, 100 dead) does not set out for the rocks, the woods or the borders
  CROP_USUAL: 0.8, // how much a crop grows on a warm day on decent land; towns on poorer land plough more of it
  CROP_SOIL_WATER: 35, // soil water at which crops grow at full speed
  IRRIGATION: 0.08, // on dry land each era brings this share of the water a crop needs: buckets, canals, pumps
  GRANARY_SPOIL_MUL: 0.3, // a granary keeps the store: spoilage times this
  RUIN_DAYS: 48, // buildings of a vanished town decay to nothing in about two years
  FARM_SCORE: 45, // sowing and harvest cannot wait: they beat foraging (up to twice this when the store is empty)
  BUILD_SCORE: 20, // building beats gathering once a few days of food are stored
  CHOP_HOURS: 2, // hours of one woodcutting shift
  CHOP_WORK: 3, // axe hours (more with a tool and skill) to fell a grown tree
  CHOP_MIN_AGE: 4, // trees younger than this many years are left to grow
  TREE_WOOD: 30, // timber from one grown tree
  ORE_PER_PERSON: 3, // a town keeps this much of each ore of its age per person
  MINE_RADIUS: 34, // tiles around the plaza a town's miners go to
  MINE_NEAR: 10, // a rock this many tiles away is worth half as much as one at the door
  MINE_DOOR: 6, // rocks in a town and up to this many tiles outside it are picked up whatever lies in store
  MINE_DOOR_WISH: 0.6, // ...with this much more zeal than the same rock far away
  MINE_RUSH: 0.35, // share of the adults who go to the rocks at most when a heap of them lies there
  MINE_RUSH_DAYS: 3, // ...as many as it takes to bring it in within about this many days
  MINE_SCORE: 30, // how much a miner wants to go to the rocks when the town has none of what they hold
  MINE_HOURS: 6, // hours of one mining shift
  MINE_UNITS_PER_HOUR: 1.4, // units a miner breaks off per hour with a stone pick: a small rock lasts one man a day or two
  ORE_NEXT_WISH: 1, // added to the wish for the ore of the next age until the town has struck some
  // what building takes (materials.js)
  BUILD_COST: 1, // units of material per builder hour in the building table: a hut takes 24, a house 60, a castle 520
  STORE_PER_PERSON: [5, 3, 3], // wood, stone and metal per person a town keeps ready even when it has nothing to build
  WANT_PER_PERSON: 14, // ...and at most this much more of each, for what it still means to build
  GOAL_DAYS: 3, // days without getting any nearer to what it saves up for, after which a town builds something else first
  SALVAGE: 0.3, // share of the material that can be used again when a building or a wall comes down
  ROAD_STONE: 0.3, // stone a tile of street takes when it is repaved in a new age (from the classical age on)
  WALL_STONE: 3, // stone a tile of town wall takes
  WALL_TILES_DAY: 12, // most tiles of wall the masons raise in a day
  HANDS_SHARE: 0.34, // share of a town's adults who fell trees and break rocks while it lacks material to build with
  HANDS_LATE: 0.24, // ...from the industrial age on, when machines help
  HANDS_IDLE: 0.25, // ...and the part of them who keep at it when the store is full
  HANDS_FULL: 4, // hours of cutting and quarrying per adult still to be done that send all of them out
  WOOD_HOURS: 0.12, // hours it takes to bring in one unit of wood, the way included
  ROCK_HOURS: 0.6, // ...and one of stone or ore
  ERA_GATHER_MUL: 0.2, // each age adds this share to what a shift among the trees or the rocks brings (saws, drills, trucks)
  SMELT_UNITS: 10, // ore a smith turns into metal in one shift
  SMELT_FACTORY: 24, // ...and a factory hand
  SMELT_COAL: 0.2, // coal that takes per unit from the industrial age on
  CRAFT_UNITS: 2.5, // wares a craftsman or factory hand makes in a shift out of a unit of timber or metal that lies idle; half as many without
  STUDY_SHIFT: 4, // knowledge a teacher or a clerk adds in one shift
  SERVE_HOURS: 5, // hours of a shift in one of the town's buildings
  SERVE_SCORE: 24, // how much somebody with such a post wants to be there: more than building, less than what cannot wait
  FIELDS_PER_FARMER: 3, // fields one farmer sees to
  FIELDS_PER_TRACTOR: 5, // ...and with the machines of the industrial age
  MINE_BUILD: 3, // how much more a town wants the stone and metal it lacks to build with than ore for its smiths
  MINE_SURFACE: 0.4, // a town with a mine leaves alone the rocks it wants less than this share of what it wants most, and digs below instead
  MINE_IDLE: 0.15, // miners keep at the rocks with this much zeal when the store is full
  DIG_SHARE: 0.2, // of a rock that stands in the way of a house or a street, this much ends up in the town's store
  SHAFT_SHARE: 0.6, // ...and this share of it below ground, in the mine building
  BUILD_HOURS: 3, // hours of one building or farming shift
  BAND_SPLIT_SIZE: 35, // forager bands are about 25-50 people; past 35 one splits so camps spread over the land
  BAND_MIN_SPLIT: 8, // the smallest group that leaves to found a band
  STRANGER_CHANCE: 0.05, // daily chance a wanderer joins a camp
  NEWCOMER_CHANCE: 0.7, // daily chance a wanderer comes to live in a young town (new blood: a village founded by one couple needs it)
  NEWCOMERS_UNTIL: 45, // towns bigger than this no longer draw them
  NEWCOMER_FOOD_DAYS: 5, // nor do towns with less food than this in store
  RELIEF_BELOW_DAYS: 3, // a town with less food than this gets help from the fullest granary of its kingdom
  RELIEF_DAYS: 5, // days of food such a help brings at most
  RELIEF_KEEP_DAYS: 8, // the helper keeps at least this many days for itself
  MAX_GRAVES: 400, // graves kept on the map
  // social life (section 10)
  REL_MAX: 60, // relationships kept per person (kin are never dropped)
  REL_FORGET_TICKS: 28800, // the dead who were not kin are forgotten after 2 years
  FLIRT_ATTRACTION: 45, // attraction needed to flirt
  FLIRT_ROMANCE: 8, // romance a successful flirt adds
  ROMANCE_MIN_ATTRACTION: 35, // a single only courts someone at least this attractive (both ways)
  ROMANCE_PER_DAY: 60, // romance gained per day of courting at attraction 50 (marriage in a few days, on the life clock)
  MATE_SEARCH_RADIUS: 60, // singles look for partners this far, so bands marry into each other
  MAX_AGE_GAP: 15, // largest age gap between partners
  MARRY_OPINION: 10, // the partner's opinion needed to accept a proposal
  DIVORCE_OPINION: -30, // both spouses below this opinion may divorce
  DIVORCE_CHANCE: 0.02, // daily divorce chance for such a couple
  DIVORCE_ON_BETRAYAL: 0.4, // chance a spouse who learns of an affair divorces
  AFFAIR_CHANCE: 0.003, // daily chance an unfaithful spouse starts an affair (less for the faithful)
  AFFAIR_WITNESS_CHANCE: 0.05, // daily chance someone in the band stumbles on an affair
  SECRETS_MAX: 400, // secrets remembered by the world
  SECRET_PUBLIC_AT: 5, // a secret known by more than this many people raises notoriety
  MURDER_SCHEME_CHANCE: 0.002, // daily chance a cruel or vengeful person starts plotting against a deep rival
  MURDER_OPINION: -60, // opinion under which someone is a deep rival

  PERSON_DOT_SCALE: 6, // under this many screen px per tile people are drawn as dots
  FRONT_LINE_SCALE: 13, // under this many the fronts are drawn as lines over the map, as on a general's table
  HIT_BAR_TICKS: 90, // a building that has been hit shows for this long how much of it still stands
  ICON_MIN_SCALE: 16, // emotes and speech icons show from this zoom
  GRAVE_DAYS: 48, // a grave can be seen for two years, then the grass covers it
  GRAVES_PER_TOWN: 12, // and a churchyard holds this many
  GRAVE_MIN_SCALE: 12, // graves show from this zoom

  FOREST_TREE_SHARE: 0.2, // the plant-trees brush keeps biomes with at least this tree share and turns open land into forest

  // ---- Animals and ecosystem (section 4, phase 3) ----
  ANIMAL_CELL_TILES: 8, // spatial hash cell for animals (rebuilt every game hour)
  ANIMAL_THINK_ACTIVE: 5, // ticks between AI steps of chasing and fleeing animals (calm ones think once a game hour)
  ANIMAL_MOVE_EVERY: 5, // calm animals take their steps in batches of this many ticks (chasers and fleers move every tick); divides the 25-tick hour
  ANIMAL_RECALC_TICKS: 150, // ticks between recomputing an animal's mass, speed, needs and heat stress
  ANIMAL_WALK_SHARE: 0.3, // walking speed as a share of running speed
  ANIMAL_ALLELE_SD: 0.06, // spread of founder alleles around the subspecies mean
  ANIMAL_MUTATION_RATE: 0.004, // chance per allele per birth
  ANIMAL_MUTATION_SD: 0.04, // size of a mutation step
  ANIMAL_SIZE_EFFECT: 0.4, // body mass +-40% across the size gene range
  KLEIBER_KCAL: 70, // basal kcal per real day = 70 kg^0.75 (Kleiber)
  FIELD_METABOLISM: 2.5, // field metabolic rate over basal for wild animals (about 2-3x)
  FUR_COLD_C: 15, // the cold limit moves this many C across the fur gene range
  SIZE_COLD_C: 6, // and this many across the size gene range (Bergmann's rule)
  HEAT_GENE_C: 12, // the heat limit moves this many C across the heat gene range
  THERMAL_COST_PER_C: 0.03, // extra energy per C outside the comfort range
  THERMAL_LETHAL_C: 14, // C outside the comfort range where exposure starts to kill
  THERMAL_HAZARD: 0.002, // death chance per hour per C beyond the lethal margin
  GENE_UPKEEP: 0.08, // extra energy for thick fur, fast muscles and heat tolerance (selection pushes back without need)
  HIBERNATION_METABOLISM: 0.15, // share of energy burned while hibernating
  HIBERNATE_BELOW_C: 0, // bears den up in winter below this day temperature
  MIN_RESERVE_GAME_DAYS: 1.5, // reserves last at least this many game days (Decision 015)
  HUNTER_RESERVE_GAME_DAYS: 4, // the same floor for hunters, whose meals come days apart
  STARVE_HAZARD_PER_HOUR: 0.15, // death chance per hour with no reserve left
  THIRST_HAZARD_PER_HOUR: 0.1, // death chance per hour without water
  WEAN_SHARE: 0.25, // young drink milk for this share of the time to maturity
  LACTATION_PER_YOUNG: 0.12, // extra energy a nursing mother burns per young at the breast
  PREY_KG_PER_HUNTER: 150, // live prey (kg) a hunter the size of a wolf needs on its land before its group may add young
  PREY_COUNT_RADIUS: 20, // tiles around the mother counted as the group's hunting land
  MATE_RESERVE: 0.75, // a female hunter conceives only when well fed (lean years, fewer litters)
  BREED_VEG: 30, // a grazing female conceives freely where the land around holds at least this vegetation density
  BREED_VEG_POWER: 3, // below it, the chance falls with the cube of the shortfall (thin pasture, few young, but not none)
  MATE_RESERVE_GRAZER: 0.85, // a grazing female conceives only when well fed (crowded herds breed less long before they starve)
  MATE_CHANCE_PER_HOUR: 0.15, // chance per hour that a female in breeding condition mates
  MATE_RADIUS: 14, // tiles a female looks for males
  MATE_FAR_MUL: 3, // with no mate in reach, a female looks this many times farther (rare species, loners)
  APPETITE_HUNGRY: 1.8, // grazing intake while reserves are below full
  GRAZE_KCAL_PER_VEG: 200, // kcal a grazer gets per point of vegetation density eaten
  GRAZE_MASS_EXPONENT: 0, // Jarman-Bell: kcal per point of vegetation scales with (mass / 50 kg) to this power
  GRAZE_MIN_VEG: 6, // grazers cannot crop a tile below this density
  BROWSE_SHARE: 0.5, // share of a browser's food that comes from tree leaves on a wooded tile
  BROWSE_KCAL_PER_TILE_DAY: 500, // leaves and twigs a wooded tile gives browsers per day (grow back daily)
  DUNG_CHANCE_PER_KG: 0.0004, // chance per grazing hour per kg that dung raises the tile fertility by 1
  COLONY_RANGE: 6, // colony animals graze this far from the burrow
  BURROW_RADIUS: 3.5, // within this distance of the burrow a fleeing colony animal hides
  MIGRATION_TILES_PER_HOUR: 1.5, // a migrating herd leader's home moves this far per hour on the way
  MIGRATION_RANGE: 25, // tiles between a migrating herd's summer range and its winter range (toward the equator)
  WATER_DAYS: 1, // game days an animal lasts between drinks on bare ground
  GREEN_VEG: 55, // grazers on land at least this green need no drinking water (they get it from the plants)
  GRAZE_SEARCH: 6, // tiles a lone grazer or herd leader looks around for better grazing, plus half its running speed
  DRINK_REACH: 12, // water this close counts as drunk each hour (the short trip is not simulated)
  THIRSTY_GRAZE: 0.6, // below this water level grazers pick pasture within reach of water
  ANIMAL_WATER_SEARCH: 30, // tiles an animal searches for water
  WATER_WAYPOINT_TILES: 3, // a thirsty animal walks to water in legs this long along a walkable path
  HUNT_RESERVE: 0.9, // predators hunt below this reserve
  YOUNG_HIDDEN_CHANCE: 0.7, // chance a hunter overlooks a hidden fawn or calf farther than 3 tiles
  SEARCH_IMAGE_MUL: 3, // a prey species' share of all prey on the map, times this, caps its local share (hunters seldom chase a rare species)
  PREY_SWITCH_SHARE: 0.3, // prey switching: a species making share s of the prey in sight weighs (s / (s + this))^2, so a rare one is mostly passed over
  PREY_KG_RATIO: 1.5, // a predator (or pack) takes prey up to this many times its mass
  HUNT_ODDS: 0.45, // chance a sprint ends in a kill against healthy prey of equal speed and mass, before weakness, pack, speed and cover
  HUNT_CATCH_RANGE: 6, // a won chase still ends in the kill if the hunter is this close when its stamina runs out
  FOREST_COVER: 0.5, // hunt odds share when herd prey runs among trees (deer escape into the forest)
  FLEE_TICKS: 50, // ticks an animal keeps running after a scare
  PREDATOR_WARY: 1.0, // grazing within this many fear radii of a predator is worth less, hunting or not (herds drift away)
  PREDATOR_AVOID: 0.6, // how much less: share of a spot's grazing value lost right next to the predator, fading with distance
  PREDATOR_CALM_SHARE: 0.45, // ...and this share of that distance from one that rests or eats (a sated hunter is tolerated closer)
  ALARM_RADIUS: 8, // herd members this close bolt when one of them flees
  NOTICE_CHANCE: 0.1, // chance per AI step that an animal notices a stalking hunter inside its fear radius
  HABITUATION_PER_HOUR: 0.004, // habituation gained per hour near people that do not hunt (habituating species)
  DISPERSAL_SEARCH: 40, // tiles a lone wolf, fox or lion searches for a pack or mate to join
  DISPERSAL_CHANCE: 0.15, // daily chance that a male below the top ranks leaves his group
  PROVISION_RANGE: 10, // tiles within which an adult hunter feeds the grown young of its pack
  GUT_SHARE: 0.2, // a predator gorges up to this share of its body mass in meat, digested at need over the next days
  MEAT_SHARE: 0.55, // edible share of body mass
  MEAT_KCAL_PER_KG: 1900, // kcal per kg of a wild carcass eaten with organs and fat
  SMALL_PREY_KG: 10, // prey lighter than this is eaten almost whole
  SMALL_PREY_MEAT_SHARE: 0.8, // edible share of small prey
  MEAT_HALF_LIFE_HOURS: 6, // meat on a corpse halves this fast (a game hour is about 15 real hours)
  SCENT_RANGE_MUL: 1.5, // hunters smell carrion this many times farther than they see prey
  CORPSE_MIN_KCAL: 400, // scavengers look for corpses with at least this much meat
  BONE_DAYS: 12, // game days bones lie before they return to the soil
  BONE_FERTILITY_PER_KG: 0.05, // fertility added to the tile per kg of the animal when the bones go
  FISH_CELL: 16, // fish stock areas are this many tiles across
  FISH_CELL_KCAL: 400000, // kcal a full fish stock area yields before it is empty
  FISH_REGROWTH: 0.08, // logistic regrowth of fish stocks per day
  RAT_STORE_PER_PERSON: 3000, // rats find camps whose store holds more than this per person
  RAT_STORE_PER_RAT: 10000, // camp rats breed only while the store holds this much food for each rat already there
  RATS_PER_PERSON: 0.5, // ...and there are at most this many for everybody living there: with the full granaries of a long history one town had bred five thousand
  RAT_ARRIVAL_CHANCE: 0.05, // daily chance that rats move into such a camp
  SEED_GRAZER_SHARE: 0.12, // share of the plant growth on its land that the groups of one grazing species placed at world creation eat
  SEED_PREDATOR_SHARE: 0.012, // the same for hunters (prey turn plants into meat with about a tenth efficiency)
  GROUP_FULL_MUL: 2, // a colony, pack or pride this many times its usual top size stops breeding; a herd splits
  HOMELESS_HAZARD_PER_DAY: 0.25, // daily death chance of a colony animal without a burrow (birds of prey, stoats, cold nights)
  HOMELESS_GRAZER_HAZARD_PER_DAY: 0.06, // the same for big grazers of a herd without a range (deer, sheep, goats, boars)
  TRESPASS_HAZARD_PER_DAY: 0.15, // daily death chance of an adult hunter without a territory (fights with residents)
  TERRITORY_TILES: 10, // a colony or pack needs this much space between its home and the next one
  STALK_HOURS: 3, // a predator stalks this long before giving up
  TIRED_SPEED: 0.7, // speed share of a winded animal
  SEED_MIN_HUNTER_GROUPS: 7, // fewest packs or prides of a hunter placed when its land has room for them
  SEED_MAX_GROUPS: 600, // most groups of one species placed at world creation
  SUBSPECIES_DISTANCE: 0.04, // RMS allele distance from the founding mean that makes a new subspecies
  NO_INTERBREED_DISTANCE: 0.12, // subspecies this far apart cannot interbreed
  SPECIATION_MIN_POP: 20, // smallest population that can become a subspecies
  SPECIATION_CELL: 16, // tiles per cell when splitting a subspecies into populations
  SPECIATION_LINK: 2, // cells within this distance belong to one population
  HUNT_HOURS: 4, // hours a hunter stalks before giving up
  HUNT_THROW_RANGE: 3, // tiles from which a hunter can throw or shoot
  HUNT_BASE_CHANCE: 0.3, // chance per throw before skill, weapon and dog
  HUNT_CARRY_KCAL: 40000, // most meat a hunter carries home from one kill
  HUNT_INJURY_CHANCE: 0.08, // chance a missed throw at a boar, bear, aurochs or elk ends with the hunter hurt

  // ---- Terrain tools and UI (sections 20 and 22) ----
  BRUSH_MIN: 1, // spec section 20: brush sizes 1-20
  BRUSH_MAX: 20, // spec section 20
  BRUSH_DEFAULT: 4, // starting brush size
  UNDO_STEPS: 10, // spec section 20: undo for the last 10 terrain edits
  CLOUD_STAMP_SPACING: 8, // tiles between clouds laid by dragging a cloud tool
  TOOL_REPEAT_MS: 60, // a held brush re-applies at this interval (raise and lower keep working while held)
  RAISE_STEP: 3, // height units added at the brush center per application
  ISLAND_RADIUS: [6, 14, 28], // small, medium and large island stamps
  MOUNTAIN_HEIGHT: 70, // height units a mountain stamp adds at its peak
  VOLCANO_RADIUS: 7, // volcano stamp cone radius
  RIVER_DEPTH: 2, // water depth of a drawn river
  LAKE_DEPTH: 3, // water depth of a drawn lake
  LONG_PRESS_MS: 500, // spec section 1: long-press to inspect on touch
  TAP_SLOP_PX: 8, // movement that still counts as a press, not a drag
  FEED_MAX: 60, // event feed lines kept
  AUTOSAVE_MINUTES: 5, // spec section 23: autosave every 5 real minutes
  SAVE_FORMAT_VERSION: 3, // spec section 23: every save stores a format version (2: phase 2 tile fields and world state; 3: rocks people can break up)
  THUMBNAIL_PX: 96, // save slot minimap thumbnail size

  // ---- kingdoms, territory, armies and war (src/kingdoms.js) ----
  LAND_CELL: 4, // the land is held in squares of this many tiles, drawn with wavy edges
  LAND_WAVES: 2.6, // tiles the drawn border strays from the squares
  LAND_BASE: 14, // squares every town can hold
  LAND_PER_PERSON: 1.9, // ...more for every person
  LAND_PER_STAGE: 12, // ...and for every stage it has grown
  LAND_EXPAND_MUL: 1.45, // ...times this in a kingdom told to expand
  LAND_START: 14, // squares a town begins with
  LAND_QUIET_SHARE: 0.55, // share of what it can hold that a town takes by itself; the rest is won by explorers
  LAND_STEPS: 0.35, // squares a day a town grows by, times the root of its people, plus two
  LAND_FAR: 0.16, // how much less a square is worth for every square it lies further from the plaza
  LAND_CLAIMS_HOUR: 1, // squares an hour a town takes in of what its explorers claimed
  LAND_TRAIL_MAX: 14, // the most footprints that count on a square
  LAND_TRAIL_FADES: 0.9, // share of the footprints left the next day
  EXPLORER_SHARE: 0.05, // share of a town's adults who go exploring, the most adventurous ones
  EXPLORERS_MAX: 5, // ...and the most of them
  EXPLORER_FROM: 7, // adults a town must have before one of them goes
  SCOUT_MIN: 16, // tiles from the plaza a timid explorer goes at most
  SCOUT_MAX: 62, // ...and the boldest
  SCOUT_LOOKS: 40, // places an explorer thinks of before setting out
  SCOUT_REST_DAYS: 0.8, // days between two expeditions
  SCOUT_SCORE: 38, // how much a rested explorer wants to set out
  SCOUT_NEWS: 42, // an expedition this many tiles from home makes the news; nearer ones only the first of somebody, or with gold, gems or magic metal
  FLAG_DAYS: 14, // days an explorer's flag stands
  SCOUT_DAYS: 4, // days after which an expedition that got nowhere is given up
  SETTLERS_FROM: 16, // people a town must have to send settlers when the player asks
  SETTLERS_RANGE: 120, // tiles they go at most
  FREE_COLONY_TOWNS: 2, // a country with this many towns may see its next colony become a country of its own
  FREE_COLONY_FROM: 24, // ...if it lies at least this many tiles from the nearest of them
  FREE_COLONY: 0.55, // ...with this chance
  CONTACT_RANGE: 90, // countries whose towns are this many tiles apart know each other
  POWER_PER_ERA: 0.3, // each age makes a people this much stronger in the eyes of the others
  GRUDGE_DAYS: 45, // days until an old war is forgotten
  WAR_AT: -14, // a country that thinks less than this of another looks for a quarrel, the worse the sooner
  ALLY_AT: 24, // two countries that both think more than this of each other may become allies
  ALLY_ENDS: -4, // ...and part when one thinks less than this
  ALLY_CHANCE: 0.07, // chance per day that friends seal an alliance
  CALL_DEFEND: 0.85, // chance that an ally comes to help when a country is attacked
  CALL_ATTACK: 0.45, // ...and when it attacks
  MOOD_FADES: 0.985, // share of a gift or an insult still felt the next day
  NUDGE: 30, // how much one gift, one insult or one whisper of the player changes an opinion
  POLICY_DAYS: 14, // days a ruler keeps to a policy before thinking again
  EXPAND_DAYS: 8, // days a country told to expand holds and explores more
  EXPAND_PUSH: 7, // squares each of its towns takes at once
  REBEL_TOWNS: 4, // a country with at least this many towns may break apart
  REBEL_CHANCE: 0.006, // chance per day that its furthest town rebels, at 50 tiles from the capital
  KINGDOM_JOIN_RADIUS: 70, // a newly settled town joins the kingdom of a settled town of its culture this close (its mother town)
  WAR_MIN_PEOPLE: 30, // a kingdom smaller than this does not go to war
  WAR_CHANCE_PER_DAY: 0.1, // chance a day that a country strikes one it hates with all its heart and matches in strength
  WAR_BORDER_FULL: 25, // border tiles at which that chance is full
  WAR_MIN_DAYS: 12, // a war lasts at least this many days (half a year: long enough for a battle and the answer to it)
  PEACE_CHANCE_PER_DAY: 0.08, // chance a day after that it ends in peace
  TRUCE_DAYS: 16, // days of peace before the same pair can fight again
  ARMY_MIN_AGE: 16, // youngest man who can be drafted
  ARMY_MAX_AGE: 55, // oldest
  LEVY: { conquer: 0.95, expand: 0.9, balanced: 0.9, build: 0.85, peace: 0.75 }, // share of the men who can fight that every town of a country at war sends to the army, by what its ruler is after: twice the men, twice the army
  ARMY_RATION_DAYS: 2, // days of food a soldier at the front carries from his town's store
  ARMY_REACH: 90, // a town marches only on enemy towns this close
  ARMY_SIGHT: 7, // tiles a soldier sees enemies at
  LEVY_HOME: 0.97, // ...and this share in a town the enemy is marching on
  HELP_REACH: 340, // towns this far from a front still send their men to it
  FRONT_MAX: 400, // most men one side brings to one front: more than any country has, only there so the game stays smooth
  AGE_EDGE: 0.45, // what every age of better arms adds to the strength of an army in the eyes of the generals
  FRONTS_PER_WAR: 2, // most fronts of one war at once; the second only between countries of three towns and more
  SECOND_ARMY: 40, // ...and only with this many men to spare: better one big army than two small ones
  RELIEF_UNDER: 0.7, // defenders to each attacker under which a country calls off its own attacks elsewhere and brings the men home
  AWAY_COUNTS: 0.6, // what soldiers of the enemy who fight elsewhere count for with those who mean to attack him: they will come back
  FRONT_REST_HOURS: 24, // hours after a battle before the next army gathers
  ATTACK_MIN: 8, // fewer men than this do not march
  WAY_CAP: 40000, // tiles searched for the way of an army or of a town that flees; everyone walks along the one that is found
  MUSTER_HOURS: 12, // hours an army gathers outside its town at least
  MUSTER_MAX: 30, // ...and at most, for those who come from other towns
  ATTACK_ODDS: 0.65, // an army weaker than this next to the one before it does not march: the other side comes
  MARCH_PACE: 0.12, // tiles per tick an army moves on the march; whoever falls behind walks faster and catches up
  LINE_WIDE: 72, // widest line, in tiles
  LINE_ROUND: 1.75, // how far round a town a line can bend, in radians to each side: a little more than half way
  STRETCH: 8, // tiles of line that give way or hold together
  BEND: 1.6, // tiles one of them can be ahead of the next before both are drawn along
  FIELD_ODDS: 0.6, // an army at least this strong next to the attackers meets them in the open...
  FIELD_DEEP: 20, // ...this many tiles before the first houses at most
  STREET_GAP: 6, // tiles between two lines that shoot at each other among houses
  FIRE_PUSH: 0.3, // share of that by which a line already gives way under fire alone, before anybody goes over
  PUSH: 1.7, // tiles an hour a stretch of the line gives way when there is hardly anybody left to hold it, less the better the two sides are matched
  WOUND_PUSH: 2.2, // what one wound dealt there in the last hours weighs in that, next to one man standing there
  EDGE_HOLDS: 1.35, // what a man is worth who defends the first houses of his town, next to one in the open...
  STREET_HOLDS: 1.5, // ...further in, street by street...
  WALL_HOLDS: 3.4, // ...and on a town wall without a hole or a ladder
  LINE_REFORM_HOURS: 5, // the gaps the dead leave are closed this often
  BARRAGE_HOURS: { assault: 10, flank: 12, siege: 26 }, // hours the lines fire at each other before the attackers go over, by the general's plan
  CHARGE_HOURS: 14, // hours an assault lasts before it is called off
  STUCK_HOURS: 5, // ...or when it has not gained a step for this long
  WAVE_HOURS: 2.4, // hours between two waves out of the trenches
  VOLLEY_HOURS: 5, // hours a line of musketeers fires from close by before it goes in with the bayonet
  REGROUP_HOURS: 8, // hours both sides catch their breath after one
  THROWN_BACK: 14, // tiles a counter-attack must drive the attackers back before they give up
  WITHDRAW_HOURS: 9, // hours a beaten army falls back step by step, before it turns and marches home
  TAKE_HOURS: 26, // hours an army tries to hold the plaza of a town whose last line is broken
  RUN: 1.4, // people run this much faster than they walk: in an assault, and from one
  BACKWARDS: 0.7, // ...and walk this much slower when they give ground with their faces to the enemy
  RIDERS_STAY: 1.6, // hours horsemen fight on where they broke in
  RIDERS_REST: 3, // hours they rest their horses before the next charge
  HORSE_SHOCK: 2.2, // weight of the first blow of a horseman at full gallop
  MORALE_START: 72, // courage of an army when it sets out, 0 to 100; the general adds up to 20
  MORALE_DEAD: 2, // losing a man costs a side this many times his share of the army
  MORALE_REST: 1.6, // courage won back per hour in the line
  WEARY_DAYS: 5, // days of fighting an army stands without growing tired of it...
  WEARY: 0.012, // ...and the courage it loses per hour for every hour beyond; those who defend their homes half as much
  MORALE_LOST: 1.4, // ...but never above 96 less this for every man in a hundred who has fallen, left the line wounded or run
  MORALE_BREAK: 38, // under this an assault is called off, and single men begin to run
  MORALE_ROUT: 18, // under this an army gives up the battle and falls back
  DESERT: 0.05, // chance an hour that a man makes off when his side has no courage left at all
  SHY_DAYS: 3, // days before someone who made off can be sent into a line again
  HURT_HEALTH: 50, // a soldier in worse health than this leaves the line and walks home to heal
  REST_HEALTH: 72, // ...and one in worse health than this stands in the rear ranks
  DIG_HOURS: 4, // hours a man stands in the line before he has dug himself in
  COVER: { wall: 0.35, barricade: 0.5, stakes: 0.85, gabion: 0.5, trench: 0.3, sandbag: 0.42, hid: 0.6 }, // share of the shots that still hit a man behind it
  LADDER_FALLS: 0.08, // chance an hour that a ladder against a wall is pushed down
  WORK_DAYS: 7, // days until a trench, a row of stakes or a sandbag wall is overgrown
  WORKS_MAX: 700, // most of them on the map
  SCAR_DAYS: 5, // days a crater or a heap of rubble can be seen
  SCARS_MAX: 260, // most of them
  BODY_HOURS: 20, // hours the fallen lie on the field before they are buried
  FRONT_REACH: 1.35, // a line shoots at the line across from it from this much further than a hunter at his prey
  SHOT_AIM: 0.12, // chance a bullet at that distance hits, next to a blow with the sword...
  BOW_AIM: 0.36, // ...and an arrow or a bolt, which wounds less
  POINT_BLANK: 2.4, // ...times this at two steps
  IN_THE_OPEN: 1.5, // a bullet finds someone who comes running over open ground this much more often than one who stands in his line
  BATTLE_HIT: 0.07, // chance an hour that a soldier wounds the enemy he is fighting hand to hand
  BATTLE_KILL: 0.07, // chance a wound kills outright, times the weight of the blow; most who are hit walk home
  BATTLE_KILL_MOST: 0.14, // ...but never more than this
  ENGINE_PER: 10, // men to each catapult, cannon or tank of an attacking army
  ENGINE_GUARD: 14, // ...and of a defending one
  ENGINES_MAX: 16, // most of them on one side
  AIR_MAX: 12, // most aircraft of one kind on one side
  FALL_TICKS: 34, // ticks from the moment one is hit until it strikes the ground
  FLY_HIGH: 34, // pixels they fly above their shadow
  AGE_HITS: 0.7, // how much more often arms hit for every age they are ahead of those of the enemy; the older ones hit less, half as much
  KEEP_AWAY: 4, // tiles at which men with guns stop before men with swords and spears
  BLAST_HIT: 0.22, // chance that somebody standing where a stone, a ball or a shell comes down is hurt by it
  GUN_SPREAD: 0.25, // tiles a shot of theirs lands beside its aim...
  GUN_SPREAD_TILE: 0.035, // ...and this much more for each tile of the way
  ENGINE_PACE: 0.8, // an army that pulls them marches this much slower
  TOWER_REACH: 9, // tiles from which the watchtowers and the castle of a town shoot at an enemy
  TOWER_TICKS: 45, // ticks between two of their shots
  BLOW_HOUSE: 0.0022, // what a blow or a shell of weight 1 does to a building, next to 1, which fells a wooden house (damage in town.js)
  AIM_HOUSES: 0.35, // share of the shots of besieging guns that are meant for the houses, not for the line before them
  SHELL_FIRE: 0.2, // how often what sets fires (ENGINES, fire) does so when it hits a house: battles go on for days, and something of the town must be left
  TORCH_CHANCE: 0.12, // chance per blow that a soldier with no enemy near sets the enemy house beside him on fire
  WALL_STANDS: 70, // what a piece of town wall stands
  SIEGE_RADIUS: 8, // the plaza area that must be held
  SIEGE_MIN_SOLDIERS: 3, // attackers needed to hold it
  SIEGE_ODDS: 2, // attackers must outnumber the defenders on the plaza this many times
  SIEGE_HOURS: 6, // hours the plaza is held so before the town falls
  SIEGE_EMPTY_HOURS: 3, // ...or this many when nobody is left to defend it
  SIEGE_REST_DAYS: 4, // days a taken town cannot change hands again
  GARRISON: 8, // soldiers who stay in a town that was found empty, and live there from then on
  // ---- those who do not fight (src/refuge.js) ----
  WARN_HOURS: 3, // hours until the news that an army is gathering against it empties a town; one with a watchtower knows in half the time
  DANGER_RADIUS: 2, // a town this many tiles beyond its last houses from the fighting is not safe either
  DANGER_ZONE: 22, // tiles from the middle of a battle line inside which nobody of the two countries goes to work
  PACK_HOURS: 5, // hours over which its households set out, one after another
  ALL_CLEAR_HOURS: 12, // hours without an enemy near before they go back
  REFUGE_RANGE: 130, // tiles they walk at most
  REFUGE_FAR: 34, // a town at least this far from the fighting is safe
  REFUGE_ROAD: 9, // tiles they keep away from the road the enemy comes by
  REFUGE_SHY: -25, // a country that thinks less of theirs than this does not let them in
  REFUGE_STAY: 25, // people any town can take in for good when theirs is lost; a bigger town takes as many as it has itself, the others go home
  FLEE_SIGHT: 8, // tiles at which people run from an enemy soldier, or from where a shell came down
  CAMP_OUT: [40, 28], // tiles from their town where those go whom no town will have
  CAMP_OUT_GAP: 20, // and at least this far from every other place
  CAMP_OUT_WATER: 9, // tiles from fresh water at most
  CAMP_OUT_COLD: -12, // nights colder than this nobody lives through in a tent
  CAMP_OUT_TREES: 6, // trees each of them fells on getting there, the nearest first, to make room for the tents
  REFUGE_FOOD_SHARE: 0.7, // share of the town's store they carry along
  // ---- Items (section 13) ----
  SMITH_SHARE: 0.04, // share of a town's adults who work at its smithy or factory (one at least)
  GUARD_SHARE: 0.06, // share of its adults who walk the streets in arms (a WorldBox town has its warriors too)
  FORGE_SCORE: 34, // how much a smith wants to be at the anvil while something is lacking, and anyone without a smith to make the tool or weapon they lack: more than building
  PATROL_SCORE: 26, // how much a guard wants to walk his rounds: less than food work in a shortage
  FORGE_HOURS: 2.5, // hours of one shift at the anvil
  FORGE_XP: 6, // practice a smith gets from one shift (hours of ordinary work): a master in about two years
  FORGE_ITEMS: 8, // things a smith makes in one shift
  FACTORY_ITEMS: 40, // ...and a worker in a factory
  METAL_PEDDLER: 0.06, // metal per person and day a town gets from peddlers, so one without ore can arm itself too
  METAL_MARKET: 0.05, // ...more with a market; the rest comes out of the rocks (mining.js)
  LEGEND_SHARE: 0.04, // share of masterly arms and jewels that turn out legendary (three times as many from an inspired maker)
  LEGEND_FAME: 15, // a weapon earns a name with this many animals killed
  FAME_PERSON: 3, // ...an enemy killed counts as this many
  ARMORY_SPARE: 0.1, // arms, shields, helmets and armour a town keeps ready for its soldiers, per person
  ARMORY_MAX: 0.6, // things kept in the town's store per person; the poorest are melted down first
  ITEM_USES: 60, // times a stone tool or weapon can be used before it breaks; better materials last longer
  BLOW_NORM: 1.2, // the blow of a stone spear: BATTLE_HIT and BATTLE_KILL are given for it
  FIST: 0.6, // ...and the blow of bare hands
  GUARD_MAX: 0.8, // most of a blow that shield and armour can stop
  HUNT_SCORE: 18, // how much a hunter wants to go after game when the store is full
  HUNT_ARMS: 0.25, // a weapon as good as a stone spear adds this share to a hunter's odds, the best twice as much
  HUNT_SHOT_RANGE: 5, // tiles from which a hunter shoots with a bow or a gun
  SHOT_TICKS: 7, // ticks an arrow or a bullet is seen in flight
  // ---- Trade (sections 13, 17-19) ----
  PRICE_SWING: 0.5, // how a price follows need: (wanted / there is) to this power
  PRICE_LOW: 0.4, // the least a thing sells for, as a share of its worth
  PRICE_HIGH: 3, // ...and the most
  TRADE_KEEP: 0.7, // of what it wants of something a town keeps this share for itself, the rest may be sold
  TRADE_KEEP_OWN: 0.35, // ...and this share when it helps out another town of its own country
  TRADE_MARGIN: 1.25, // goods travel only to where they are worth this many times as much
  TRADE_WORTH: 8, // gold a voyage must be good for, or nobody sets out
  DEAL_GOLD: 40, // gold a town spends on one bargain at most
  DEAL_SHARE: 0.06, // ...and this share of what it has
  TRADE_AT_HOME: 0.6, // a bargain with a town of one's own country counts this much: they share a good deal anyway
  TRADE_REFUSED: -45, // countries that think less of each other than this do not trade
  TRADE_TEACHES: 0.0015, // share of the knowledge of an age a bargain with a more advanced country brings the other
  TRADE_FADES: 0.93, // share of the trade between two countries still felt a day later
  TRADE_PER_POINT: 45, // gold's worth of recent trade that make two countries think one point better of each other
  TRADE_FRIENDS: 18, // points at most
  EMBARGO_MOOD: 14, // what an embargo costs in friendship, and a trade agreement brings
  FOOD_KEEP_DAYS: 14, // days of food a town wants in its granary
  FOOD_KEEP_WINTER: 1.7, // ...this many times as many in autumn and winter
  WARES_PER_PERSON: 0.5, // pots, cloth, tools, furniture and later radios a town wants in its market, per person
  WARES_MAX: 3, // ...and the most its craftsmen make for the storehouse
  GEMS_PER_PERSON: 0.1, // gems its jewellers want
  MARKET_WARES: 3, // wares sold in a merchant's shift at the market, at most
  MARKET_SHARE: 0.08, // ...and no more than this share of what lies there
  TAX: 0.06, // share of the gold in people's pockets that comes back to the treasury in a day
  RICH_GOLD: 12, // gold per person at which a town is as rich as makes a difference; miners look for gold until there is this much
  RICH_TASTE: 3, // a rich town wants this many times more wares, silver and gems
  RICH_PAYS: 0.5, // ...pays this share more for everything, so goods flow to it
  RICH_REACH: 0.6, // ...and merchants come this share further to it
  RICH_GROWS: 5, // ...and grows by newcomers to this many times more people, faster, as far as its age has room for them: half more than in a poor town (TOWN_HOLDS)
  WAGE: 0.4, // gold a builder is paid per hour by a town that can
  WAGE_FROM: 3, // gold per person the treasury keeps back
  WAGE_WORK: 1.35, // how much faster paid builders work
  ICE_STOPS: 40, // ice thicker than this holds ships with sails and oars
  ICE_BREAKS: 45, // ...and this much more is broken by steamers, twice as much by freighters
  LANE_COLD: 1, // seas colder than this on average freeze in winter: ships rather go round
  LANE_NODES: 90000, // tiles looked at for a way over the sea or land, at most
  LANES_AN_HOUR: 2, // ways searched for in an hour of the game
  LANE_AGAIN_DAYS: 6, // where there was no way they look again after this many days
  PORT_TICKS: 60, // ticks a ship rests between two voyages
  LOAD_TICKS: 45, // ticks it takes to load
  DEAL_TICKS: 70, // ticks in the other port
  FISH_TICKS: 80, // ticks a boat fishes
  FISH_REACH: 9, // tiles it goes out, and a little more
  CATCH_KCAL: 9000, // what it brings home: two or three trips a day feed about eight people
  PIER_CATCH: 0.35, // share of a catch that is caught from the pier when no boat can go out
  HELD_TICKS: 120, // ticks a ship waits when something is in the way before it looks for another
  HELD_MAX: 90, // times it waits before the ice has crushed it: longer than any winter but in the far north
  SINK_TICKS: 90, // ticks one sees it go down
  ROUTE_SHOWS_DAYS: 10, // days a trade route stays on the map after the last ship went that way
  SHIP_DOT_SCALE: 2.2, // under this many screen px per tile a ship is a small square in its country's colour
  STORM_SINKS: 0.02, // chance per hour in a storm that a raft goes down; the better the ship, the less
  PRIZE_RANGE: 2.6, // tiles at which enemies at sea come to blows, and soldiers stop a cart
  IDLE_SOLD: 60, // times a merchantman finds nowhere to go before it is broken up, if there is no other port on its water
  TWO_SHIPS_STAGE: 4, // from a city on every dock has two merchantmen
  CARTS_MAX: 3, // carts of a town at most
  SHIP_SALVAGE: 0.4, // share of its timber and metal one gets back from an old ship
  DEALS_KEPT: 6, // bargains a town remembers for its window
  TERRITORY_FILL_ALPHA: 0.5, // how strongly a kingdom's land is washed in its colour
  TERRITORY_NEAR_ALPHA: 0.12, // ...and close up, where the grass, roads and houses matter more
  TERRITORY_REDRAW_MS: 350, // the drawn borders follow the land at most this often
  TERRITORY_EDGE_ALPHA: 0.75, // its border line
};
