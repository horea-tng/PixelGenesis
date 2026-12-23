// Climate and seasons (sections 2 and 3): sun and day length by season and latitude, the moon,
// wind, slow climate anomalies (droughts, wet years, heat waves, cold snaps), the world age's
// climate shift, the air temperature of any tile at any hour, and each tile's daily weather:
// soil water, snow, frozen lakes and rivers, seasonal pack ice.
import { CONFIG } from './config.js';
import { AGES, BIOME } from './data.js';
import { addFlood } from './water.js';
import { noise2 } from './noise.js';
import { TICKS_PER_DAY, TICKS_PER_HOUR, dateOf, WATER, touch } from './world.js';
import { latitude } from './worldgen.js';

const DAYS_PER_YEAR = CONFIG.DAYS_PER_MONTH * CONFIG.MONTHS_PER_YEAR;
// Current world age row (cached: this is read for every tile every day).
export function ageOf(w) {
  const id = w.state.age?.id;
  if (w._ageId !== id) { w._ageId = id; w._age = AGES.find((a) => a.id === id) || AGES[0]; }
  return w._age;
}

// Fraction of the year at a tick (0 = first hour of the year, midwinter in the north).
export const yearFraction = (tick) => (tick / TICKS_PER_DAY) / DAYS_PER_YEAR % 1;

// Sun (section 2): declination swings +-23.44 degrees over the year, equinox in early spring.
// Returns daylight hours, sunrise hour and the light level 0 (night) to 1 (day) at that hour.
export function sun(w, latDeg, tick) {
  const f = yearFraction(tick);
  const decl = 23.44 * Math.sin(2 * Math.PI * (f - CONFIG.EQUINOX_YEAR_FRACTION)) * Math.PI / 180;
  const lat = latDeg * Math.PI / 180;
  const c = -Math.tan(lat) * Math.tan(decl);
  let daylight = c <= -1 ? 24 : c >= 1 ? 0 : (2 * Math.acos(c) / (2 * Math.PI)) * 24;
  daylight = Math.max(0, Math.min(24, daylight + ageOf(w).daylightShift));
  const hour = ((tick % TICKS_PER_DAY) / TICKS_PER_HOUR);
  const rise = 12 - daylight / 2, set = 12 + daylight / 2, ramp = CONFIG.TWILIGHT_HOURS;
  let light;
  if (daylight >= 24) light = 1;
  else if (daylight <= 0) light = 0;
  else if (hour < rise - ramp || hour > set + ramp) light = 0;
  else if (hour < rise + ramp) light = (hour - (rise - ramp)) / (2 * ramp);
  else if (hour > set - ramp) light = ((set + ramp) - hour) / (2 * ramp);
  else light = 1;
  const phase = light >= 1 ? 'day' : light <= 0 ? 'night' : hour < 12 ? 'dawn' : 'dusk';
  return { daylight, rise, set, light, phase, hour };
}

// Moon (section 2): one cycle per month. 0 = new, 0.5 = full.
export const moonPhase = (tick) => ((tick / TICKS_PER_DAY) / (CONFIG.DAYS_PER_MONTH * CONFIG.MOON_CYCLE_MONTHS)) % 1;

// Seasonal offset from the annual mean: small at the equator, large toward the poles, opposite
// in the two hemispheres, coldest a little after midwinter.
export function seasonOffset(w, latDeg, tick) {
  const amp = CONFIG.SEASON_AMP_EQUATOR_C + (CONFIG.SEASON_AMP_POLE_C - CONFIG.SEASON_AMP_EQUATOR_C) * Math.abs(Math.sin(latDeg * Math.PI / 180)) ** 1.2;
  const phase = 2 * Math.PI * (yearFraction(tick) - CONFIG.COLDEST_YEAR_FRACTION);
  return -amp * ageOf(w).seasonAmp * Math.cos(phase) * (latDeg >= 0 ? 1 : -1);
}

// Per-day cache (runtime only, a pure function of the day and the seed): the seasonal offset of
// every row, and the regional anomalies (slow noise in space and time: fronts, local droughts)
// sampled on a coarse grid. It turns per-tile trigonometry and noise into lookups.
const GRID = 8;
function dayCache(w, tick) {
  const day = Math.floor(tick / TICKS_PER_DAY);
  let c = w._dayCache;
  if (c && c.day === day && c.shift === ageOf(w).seasonAmp) return c;
  const size = w.size, g = Math.ceil(size / GRID) + 1;
  c = w._dayCache = { day, shift: ageOf(w).seasonAmp, g, rowSeason: new Float32Array(size), regT: new Float32Array(g * g), regM: new Float32Array(g * g) };
  const mid = day * TICKS_PER_DAY + TICKS_PER_DAY / 2;
  for (let y = 0; y < size; y++) c.rowSeason[y] = seasonOffset(w, latitude(y, size), mid);
  for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++) {
    const x = gx * GRID, y = gy * GRID;
    c.regT[gy * g + gx] = noise2(x / 90 + day * 0.013, y / 90 - day * 0.009, w.noiseSalt + 101);
    c.regM[gy * g + gx] = noise2(x / 90 + day * 0.013, y / 90 - day * 0.009, w.noiseSalt + 202);
  }
  return c;
}
function regional(c, field, x, y) {
  const fx = x / GRID, fy = y / GRID, x0 = fx | 0, y0 = fy | 0, u = fx - x0, v = fy - y0, g = c.g;
  const a = field[y0 * g + x0], b = field[y0 * g + x0 + 1], d = field[(y0 + 1) * g + x0], e = field[(y0 + 1) * g + x0 + 1];
  return (a + (b - a) * u) * (1 - v) + (d + (e - d) * u) * v;
}

// Mean air temperature of tile i for the day containing tick (no daily cycle).
export function dayTemp(w, i, tick) {
  const size = w.size, x = i % size, y = (i / size) | 0, dc = dayCache(w, tick);
  return w.tiles.temperature[i] + dc.rowSeason[y] + w.state.climate.anomalyT + w.state.climate.eventT + regional(dc, dc.regT, x, y) * CONFIG.REGIONAL_ANOMALY_C;
}

// Air temperature at the exact hour: day mean plus the daily cycle (dry places swing hardest).
export function airTemp(w, i, tick) {
  const hour = (tick % TICKS_PER_DAY) / TICKS_PER_HOUR;
  const dry = 1 - w.tiles.moisture[i] / 100;
  const amp = CONFIG.DAILY_SWING_WET_C + (CONFIG.DAILY_SWING_DRY_C - CONFIG.DAILY_SWING_WET_C) * dry;
  return dayTemp(w, i, tick) + amp * Math.cos(2 * Math.PI * (hour - CONFIG.WARMEST_HOUR) / 24);
}

// Today's soil water target: the climate's moisture, the season (mid-latitude summers dry the soil),
// the world age and the current anomaly. Rain from clouds adds on top of this.
export function soilTarget(w, i, tick) {
  const size = w.size, x = i % size, y = (i / size) | 0, c = w.state.climate, age = ageOf(w), dc = dayCache(w, tick);
  const summer = Math.max(0, dc.rowSeason[y]) * CONFIG.SUMMER_DRYING;
  const m = w.tiles.moisture[i] + c.moistShift + c.anomalyM + c.eventM + regional(dc, dc.regM, x, y) * CONFIG.REGIONAL_ANOMALY_M - summer;
  return Math.max(0, Math.min(100, m));
}

// Climate system (hourly): wind drifts, anomalies wander, droughts, heat waves and harsh winters set in and pass
// within a day, the long-term shift follows the world age.
export function climateSystem() {
  return {
    name: 'climate',
    every: TICKS_PER_HOUR,
    init(w) { w.state.climate.eventT ??= 0; w.state.climate.eventM ??= 0; },
    tick(w) {
      const c = w.state.climate, r = w.rng, age = ageOf(w);
      c.windDir += r.range(-CONFIG.WIND_DRIFT, CONFIG.WIND_DRIFT);
      c.windSpeed += (r.range(CONFIG.WIND_MIN, CONFIG.WIND_MAX) - c.windSpeed) * 0.05;
      // anomalies: mean-reverting random walks (dry and wet years emerge over months)
      c.anomalyT += -c.anomalyT * CONFIG.ANOMALY_REVERT + r.range(-1, 1) * CONFIG.ANOMALY_STEP_C;
      c.anomalyM += -c.anomalyM * CONFIG.ANOMALY_REVERT + r.range(-1, 1) * CONFIG.ANOMALY_STEP_M;
      const on = (id) => w.state.timers[id] > w.tick;
      c.eventT += ((on('harsh_winter') ? -CONFIG.HARSH_WINTER_C : on('heat_wave') ? CONFIG.HEAT_WAVE_C : 0) - c.eventT) * CONFIG.EVENT_ONSET;
      c.eventM += ((on('drought') ? -CONFIG.DROUGHT_MOISTURE : on('heat_wave') ? -CONFIG.HEAT_WAVE_DRIES : 0) - c.eventM) * CONFIG.EVENT_ONSET;
      // the long-term climate (used by biomes) moves toward the age's shift over years
      c.tempShift += (age.tempShift - c.tempShift) * CONFIG.CLIMATE_SHIFT_RATE;
      c.moistShift += (age.moistShift - c.moistShift) * CONFIG.CLIMATE_SHIFT_RATE;
    },
    serialize() { return null; }, // all state is in world.state.climate
    deserialize() {},
  };
}

// Daily weather of one tile (called once per game day per tile by the daily tile pass in plants.js).
export function updateTileClimate(w, i, tick) {
  const t = w.tiles, temp = dayTemp(w, i, tick), b = t.biome[i];
  if (t.height[i] < CONFIG.SEA_LEVEL) {
    // seasonal pack ice grows on cold seas and melts in summer
    const ice = t.ice[i];
    t.ice[i] = temp < CONFIG.SEA_FREEZE_C ? Math.min(255, ice + CONFIG.ICE_GROWTH) : Math.max(0, ice - CONFIG.ICE_MELT * Math.max(1, temp - CONFIG.SEA_FREEZE_C));
    t.snow[i] = 0;
    if ((ice > 40) !== (t.ice[i] > 40)) touch(w, i);
    return temp;
  }
  // soil water relaxes toward today's target; very dry days on bare ground are counted
  const target = soilTarget(w, i, tick);
  t.soilWater[i] = Math.round(t.soilWater[i] + (target - t.soilWater[i]) * CONFIG.SOIL_RELAX);
  // snow: precipitation falls as snow below freezing; melt by degree-days feeds the soil and floods
  const precip = (t.moisture[i] / 100) * ageOf(w).rain * CONFIG.SNOWFALL_PER_DAY;
  if (temp < 0 || b === BIOME.glacier) t.snow[i] = Math.min(255, t.snow[i] + Math.round(precip * (b === BIOME.glacier ? 2 : 1)));
  else if (t.snow[i]) {
    const melt = Math.min(t.snow[i], Math.round(temp * CONFIG.MELT_PER_DEGREE_DAY));
    t.snow[i] -= melt;
    const room = 100 - t.soilWater[i];
    t.soilWater[i] += Math.min(room, melt);
    if (melt > room) addFlood(w, i, melt - room); // spring melt flood
  }
  // fresh water freezes: lakes below -2 C, rivers only in hard winters
  if (t.waterType[i] === WATER.FRESH) {
    const freeze = t.waterFlow[i] ? CONFIG.RIVER_FREEZE_C : CONFIG.LAKE_FREEZE_C;
    t.ice[i] = temp < freeze ? Math.min(255, t.ice[i] + CONFIG.ICE_GROWTH) : Math.max(0, t.ice[i] - CONFIG.ICE_MELT * Math.max(1, temp - freeze));
  } else t.ice[i] = 0;
  return temp;
}


// Coldest air of the day containing tick (the hour opposite the warmest one).
export function nightTemp(w, i, tick) {
  return airTemp(w, i, tick - (tick % TICKS_PER_DAY) + ((CONFIG.WARMEST_HOUR + 12) % 24) * TICKS_PER_HOUR);
}
