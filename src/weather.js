// Clouds (section 2): moving weather entities. They form over wet land and sea, drift with the
// wind and act on the tiles under them: rain fills the soil (and runs off as floods when the soil
// is full or bare), snow falls in the cold, storms throw lightning that starts fires on dry land,
// hail damages plants, fog lingers, and the god rains (life, acid, blood) do their work.
// Locust swarms move the same way and strip vegetation.
import { CONFIG } from './config.js';
import { CLOUD_TYPES } from './data.js';
import { TICKS_PER_HOUR, touch } from './world.js';
import { ageOf, dayTemp, sun } from './climate.js';
import { latitude } from './worldgen.js';
import { ignite } from './fire.js';
import { addFlood } from './water.js';

const TYPE = Object.fromEntries(CLOUD_TYPES.map((c) => [c.id, c]));
const SEA = CONFIG.SEA_LEVEL;

// Create a cloud of a type at tile (x, y). Used by the weather itself, powers and disasters.
export function spawnCloud(w, type, x, y, bus) {
  const ct = TYPE[type], r = w.rng;
  const cloud = {
    id: w.state.nextCloudId++, type, x, y,
    r: Math.round(r.range(ct.radius[0], ct.radius[1])),
    life: r.range(ct.life[0], ct.life[1]), age: 0, seed: r.u32() % 997,
  };
  w.state.clouds.push(cloud);
  if (bus && (type === 'hail' || type === 'blood_rain')) bus.emit(type === 'hail' ? 'hail' : 'bloodRain', cloud); // hooks: crops (phase 6), fear (phase 4)
  return cloud;
}

export function weatherSystem() {
  let bus = null;
  return {
    name: 'weather',
    every: CONFIG.WEATHER_EVERY_TICKS,
    init(w, b) { bus = b; w.state.clouds ||= []; },
    tick(w, dt) {
      const st = w.state, c = st.climate, age = ageOf(w), r = w.rng, size = w.size;
      const hours = dt * CONFIG.TICKS_PER_SECOND / TICKS_PER_HOUR;
      // ---- formation ----
      const target = CONFIG.CLOUDS_PER_512 * (size / 512) ** 2 * age.rain;
      if (st.clouds.length < Math.min(target, CONFIG.CLOUD_MAX) && r.chance(CONFIG.CLOUD_SPAWN_CHANCE)) {
        for (let tries = 0; tries < 8; tries++) {
          const x = r.int(0, size - 1), y = r.int(0, size - 1), i = y * size + x;
          const sea = w.tiles.height[i] < SEA;
          const wet = sea ? CONFIG.SEA_CLOUD_CHANCE : (w.tiles.moisture[i] + age.moistShift + c.anomalyM) / 100;
          if (!r.chance(Math.max(0.02, wet))) continue;
          spawnCloud(w, pickType(w, i, r, age), x, y, bus);
          break;
        }
      }
      // ---- movement and effects ----
      const vx = Math.cos(c.windDir) * c.windSpeed * hours, vy = Math.sin(c.windDir) * c.windSpeed * hours;
      st.clouds = st.clouds.filter((cl) => {
        const ct = TYPE[cl.type];
        cl.x += vx * (cl.type === 'locusts' ? 0.6 : 1);
        cl.y += vy * (cl.type === 'locusts' ? 0.6 : 1);
        cl.age += hours;
        if (cl.age > cl.life || cl.x < -cl.r || cl.y < -cl.r || cl.x > size + cl.r || cl.y > size + cl.r) return false;
        rainOn(w, cl, ct, hours, age);
        if (ct.lightning && r.chance(ct.lightning * age.storm)) {
          const a = r.range(0, Math.PI * 2), d = r.range(0, cl.r);
          const lx = Math.round(cl.x + Math.cos(a) * d), ly = Math.round(cl.y + Math.sin(a) * d);
          if (lx >= 0 && ly >= 0 && lx < size && ly < size) {
            const i = ly * size + lx;
            const dry = w.tiles.soilWater[i] < CONFIG.LIGHTNING_DRY_SOIL;
            const lit = dry && ignite(w, i);
            if (bus) bus.emit('lightning', { x: lx, y: ly, fire: lit });
          }
        }
        return true;
      });
    },
    serialize() { return null; }, // clouds live in world.state.clouds
    deserialize() {},
  };
}

function pickType(w, i, r, age) {
  const temp = dayTemp(w, i, w.tick);
  if (temp < 0) return 'snow';
  const size = w.size, y = (i / size) | 0;
  const hour = sun(w, latitude(y, size), w.tick).hour;
  const m = w.tiles.moisture[i];
  if (hour > 3 && hour < 9 && m > 55 && temp < 18 && r.chance(CONFIG.FOG_CHANCE)) return 'fog';
  const stormy = CONFIG.STORM_CHANCE * age.storm * (temp > 15 ? 1.5 : 0.5);
  if (r.chance(stormy)) {
    if (m < 40 && temp > 18) return 'dry_storm'; // dry season thunderstorms: the wildfire starters
    return temp > 15 && r.chance(CONFIG.HAIL_SHARE) ? 'hail' : 'storm';
  }
  if (age.magic > 1 && r.chance(CONFIG.MAGIC_RAIN_CHANCE * (age.magic - 1))) return 'life_rain'; // Age of Wonder
  return 'rain';
}

// Apply a cloud to the tiles under it for `hours` game hours (heavier at the center).
function rainOn(w, cl, ct, hours, age) {
  const t = w.tiles, size = w.size, R = cl.r;
  const cx = Math.round(cl.x), cy = Math.round(cl.y);
  const fade = Math.min(1, cl.age, cl.life - cl.age); // clouds build up and thin out
  for (let dy = -R; dy <= R; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= size) continue;
    for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= size || dx * dx + dy * dy > R * R) continue;
      const i = y * size + x;
      if (t.height[i] < SEA) continue;
      const k = (1 - (dx * dx + dy * dy) / (R * R + 1)) * hours * fade;
      if (ct.extinguish && t.fire[i]) { t.fire[i] = 0; touch(w, i); }
      if (ct.water) {
        const rain = ct.water * k * age.rain;
        const bare = 1 - t.vegDensity[i] / 100;
        let runoff = t.soilWater[i] > CONFIG.RUNOFF_SATURATION ? rain * bare * CONFIG.BARE_RUNOFF : 0;
        const room = 100 - t.soilWater[i];
        const soak = Math.min(room, rain - runoff);
        t.soilWater[i] = Math.min(100, Math.round(t.soilWater[i] + soak));
        runoff += rain - runoff - soak;
        if (runoff >= 1) addFlood(w, i, runoff * CONFIG.FLOOD_UNITS_PER_HEIGHT * CONFIG.RUNOFF_TO_FLOOD);
        // erosion: heavy rain on bare slopes moves fertile soil downhill (forests prevent it)
        if (ct.water >= 10 && bare > 0.8) erode(w, i, x, y);
      }
      if (ct.snow && dayTemp(w, i, w.tick) < 1) t.snow[i] = Math.min(255, t.snow[i] + Math.round(ct.snow * k));
      if (ct.growth) t.vegDensity[i] = Math.max(0, Math.min(100, Math.round(t.vegDensity[i] + ct.growth * k)));
      if (ct.fertility) t.fertility[i] = Math.max(0, Math.min(100, Math.round(t.fertility[i] + ct.fertility * k)));
      touch(w, i);
    }
  }
}

function erode(w, i, x, y) {
  const t = w.tiles, size = w.size;
  let low = -1, lowH = t.height[i] - CONFIG.EROSION_MIN_DROP;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
    const j = yy * size + xx;
    if (t.height[j] <= lowH) { lowH = t.height[j]; low = j; }
  }
  if (low < 0 || t.fertility[i] === 0) return;
  t.fertility[i]--;
  if (t.height[low] >= SEA) t.fertility[low] = Math.min(100, t.fertility[low] + 1);
}
