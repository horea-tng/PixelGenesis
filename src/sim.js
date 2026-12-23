// Simulation core: fixed-timestep ticks, per-system cadences, timing per system and error safety.
// Rendering never lives here, so the same code runs in the browser and headless in Node (section 1).
//
// A system is { name, every, init(world), tick(world, dt), serialize(), deserialize(data) }.
// "every" is its cadence in ticks (section 23 table); dt is the game seconds since its last run.
import { CONFIG } from './config.js';
import { calendarSystem, visualKey } from './world.js';
import { climateSystem } from './climate.js';
import { dailyTileSystem } from './plants.js';
import { weatherSystem } from './weather.js';
import { fireSystem, lavaSystem } from './fire.js';
import { floodSystem } from './water.js';
import { eventsSystem } from './events.js';
import { disasterSystem } from './disasters.js';
import { peopleSystems } from './ai.js';
import { animalSystem } from './animals.js';
import { kingdomSystems } from './kingdoms.js';
import { townSystem } from './town.js';
import { tradeSystems } from './trade.js';

export class Sim {
  constructor(world, bus) {
    this.world = world;
    this.bus = bus;
    this.systems = [];
    this.error = null; // { system, message } once a system throws; the sim stays paused until cleared
    this.timing = {}; // system name -> smoothed ms per run (F3 overlay)
  }

  add(system) {
    this.systems.push(system);
    this.timing[system.name] = 0;
    system.init(this.world, this.bus);
    return this;
  }

  // Advance exactly one tick. Returns false (and does nothing) while a system error is pending.
  step() {
    if (this.error) return false;
    const w = this.world;
    w.tick++;
    for (const s of this.systems) {
      if (w.tick % s.every !== 0) continue;
      const t0 = performance.now();
      try {
        s.tick(w, s.every / CONFIG.TICKS_PER_SECOND);
      } catch (e) {
        // Spec section 1: log, pause and show a message; never freeze the page or corrupt a save.
        this.error = { system: s.name, message: String(e && e.message ? e.message : e) };
        console.error(`[sim] ${s.name} failed at tick ${w.tick}`, e);
        this.bus.emit('systemError', this.error);
        return false;
      }
      this.timing[s.name] += (performance.now() - t0 - this.timing[s.name]) * 0.05;
    }
    return true;
  }

  run(ticks) {
    for (let i = 0; i < ticks; i++) if (!this.step()) return false;
    return true;
  }

  clearError() { this.error = null; }

  serialize() {
    return Object.fromEntries(this.systems.map((s) => [s.name, s.serialize()]));
  }

  deserialize(data) {
    for (const s of this.systems) if (data && s.name in data) s.deserialize(data[s.name]);
  }
}

// The systems that make up the simulation, in run order. Browser and headless both build it here,
// so the checks in section 26 always test the same simulation the player runs.
export function createSim(world, bus) {
  for (let i = 0; i < world.n; i++) world.vis[i] = visualKey(world, i); // baked look as it is now
  const sim = new Sim(world, bus);
  const systems = [calendarSystem(), climateSystem(), dailyTileSystem(), weatherSystem(), fireSystem(), lavaSystem(), floodSystem(), eventsSystem(), disasterSystem(), ...peopleSystems(), townSystem(), ...kingdomSystems(), ...tradeSystems(), animalSystem()];
  for (const system of systems) sim.add(system);
  return sim;
}
