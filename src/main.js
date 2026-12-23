// Entry point: wires world, simulation, renderer, camera, input, tools, saves and UI, and runs the
// frame loop: fixed-timestep simulation inside a per-frame budget, rendering every frame (section 1).
import { CONFIG } from './config.js';
import { TERRAIN_TOOLS, NATURE_TOOLS, SPECIES } from './data.js';
import { EventBus } from './bus.js';
import { createSim } from './sim.js';
import { generateWorld } from './worldgen.js';
import { Renderer } from './render.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Powers, PAINTING_TOOLS } from './powers.js';
import { SPAWN_TOOLS, PICK_TOOLS } from './tabs.js';
import { dropSeeds, isSeedTool } from './seeds.js';
import { spawnPerson, spawnTribe } from './entities.js';
import { chooseCamp } from './settlement.js';
import { spawnGroup } from './animals.js';
import { subspeciesName } from './inspector_animal.js';
import { itemName } from './inspector_items.js';
import { spawnCloud } from './weather.js';
import { startAge } from './events.js';
import { sun } from './climate.js';
import { latitude } from './worldgen.js';
import { UI } from './ui.js';
import { DisasterHand, isDisasterTool, strikes } from './disaster_tools.js';
import { burst, dust, shake } from './fx.js';
import { countryClick, landStroke, isCountryTool, LAND_BRUSHES, ARROW, eventsOfCountries } from './country_tools.js';
import { setLanguage, t, name } from './i18n.js';
import { encodeWorld, decodeWorld, putSlot, getSlot } from './save.js';
import { dateOf, TICKS_PER_HOUR } from './world.js';

const SETTINGS_KEY = 'pixel-genesis-settings';
const CLOUD_TOOLS = Object.fromEntries(NATURE_TOOLS.filter((x) => x.kind === 'cloud').map((x) => [x.id, x.cloud]));
const PAN_KEYS = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], arrowup: [0, -1], arrowleft: [-1, 0], arrowdown: [0, 1], arrowright: [1, 0] };

class Game {
  constructor() {
    this.bus = new EventBus();
    this.world = null; this.sim = null; this.tools = null;
    this.slot = null; // save slot of the current world
    this.speedIndex = 1; this.lastSpeed = 1; this.effectiveSpeed = 0;
    this.tool = 'inspect'; // no power picked yet (WorldBox)
    this.brush = { size: CONFIG.BRUSH_DEFAULT, shape: 'round' };
    this.hand = new DisasterHand(this);
    this.settings = { lang: navigator.language?.startsWith('ro') ? 'ro' : 'en', uiScale: 1, edgePan: false, autosave: CONFIG.AUTOSAVE_MINUTES, budget: CONFIG.FRAME_SIM_BUDGET_MS };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* storage may be blocked */ }
    setLanguage(this.settings.lang);
    document.documentElement.style.setProperty('--ui', this.settings.uiScale);

    this.canvas = document.getElementById('map');
    this.camera = new Camera();
    this.renderer = new Renderer(this.canvas, document.getElementById('minimap'));
    this.ui = new UI(this);
    this.input = new Input(this.canvas, this.camera, this.inputHandlers());
    this.keys = new Set();
    this.showDebug = false;
    this.acc = 0; this.last = performance.now(); this.lastApply = 0; this.cursor = null;
    this.perf = { fps: 60, frameMs: 0, simMs: 0, ticks: 0 };

    this.bus.on('terrainEdited', ({ x0, y0, x1, y1 }) => {
      this.renderer.markDirty(x0, y0, x1, y1);
      const ins = this.ui.inspected;
      if (ins && ins[0] >= x0 && ins[0] <= x1 && ins[1] >= y0 && ins[1] <= y1) this.ui.renderInspector();
    });
    this.bus.on('newYear', (d) => this.ui.log('event.newYear', { year: d.year }));
    this.bus.on('lightning', (e) => this.renderer.sky.lightning(e));
    this.bus.on('disaster', (e) => { this.ui.log(`disaster.${e.id}`, {}, e.at); this.ui.alert(e.id, e.at); });
    this.bus.on('blast', burst); this.bus.on('shake', shake);
    this.bus.on('wrecked', (e) => { dust(e); if (e.cause !== 'war') this.ui.toll(e.cause, [e.x, e.y], 'houses'); }); // what a battle destroyed is told at its end
    this.bus.on('worldEvent', (e) => this.ui.log(`worldEvent.${e.id}`, {}, e.at));
    this.bus.on('ageStarted', (a) => { this.ui.log('event.ageStarted', { age: a.id }); this.ui.updateTop(true); if (this.ui.tab === 'ages') this.ui.buildTools(); });
    this.bus.on('ageEnded', (a) => this.ui.log('event.ageEnded', { age: a.id, name: a.name, start: a.start, end: a.end }));
    this.bus.on('newSeason', (d) => this.ui.log('event.newSeason', { season: d.season }));
    // people (phases 4 and 5): the feed names them; clicking an entry jumps to the place
    const who = (id) => { const p = this.world?.byId.get(id); return p ? `${p.name.first} ${p.name.last}` : '?'; };
    this.bus.on('birth', (e) => this.ui.log('event.birth', { child: who(e.id), mother: who(e.mother) }, [e.x, e.y]));
    this.bus.on('death', (e) => { if (e.cause === 'battle' ? this.world?.byId.get(e.id)?.job !== 'leader' : this.ui.toll(e.cause, [e.x, e.y], 'dead')) return; this.ui.log('event.death', { who: who(e.id), cause: e.cause }, [e.x, e.y]); }); // the fallen of a battle are told of together at its end
    this.bus.on('marriage', (e) => this.ui.log('event.marriage', { a: who(e.a), b: who(e.b) }, [e.x, e.y]));
    this.bus.on('newChief', (e) => this.ui.log('event.newChief', { who: who(e.id) }));
    this.bus.on('bandMoved', (e) => this.ui.log('event.bandMoved', { band: this.world.state.bands.find((b) => b.id === e.band)?.name || '' }, [e.x, e.y]));
    this.bus.on('settled', (e) => this.ui.log('event.settled', { band: this.world.state.bands.find((b) => b.id === e.band)?.name || '' }, [e.x, e.y]));
    this.bus.on('townGrew', (e) => this.ui.log('event.townGrew', { band: this.world.state.bands.find((b) => b.id === e.band)?.name || '', stage: t(`stage.${e.stage}`) }, [e.x, e.y]));
    this.bus.on('townEra', (e) => this.ui.log('event.townEra', { band: this.world.state.bands.find((b) => b.id === e.band)?.name || '', era: t(`era.${e.era}`) }, [e.x, e.y]));
    this.bus.on('legend', (e) => this.ui.log('event.legend', { who: who(e.by), item: itemName(e.item) }, [e.x, e.y]));
    // kingdoms and war
    const kname = (id) => this.world.state.kingdoms?.find((k) => k.id === id)?.name || '';
    const tname = (id) => this.world.state.bands.find((b) => b.id === id)?.name || '';
    this.bus.on('kingdomFounded', (e) => this.ui.log('event.kingdomFounded', { kingdom: kname(e.kingdom) }, [e.x, e.y]));
    eventsOfCountries(this, kname, tname, who, name);
    this.bus.on('peace', (e) => this.ui.log('event.peace', { a: kname(e.a), b: kname(e.b) }));
    this.bus.on('townCaptured', (e) => this.ui.log('event.townCaptured', { to: kname(e.to), from: kname(e.from), town: tname(e.town) }, [e.x, e.y]));
    this.bus.on('kingdomFell', (e) => this.ui.log('event.kingdomFell', { kingdom: kname(e.kingdom) }));
    this.bus.on('bandSplit', (e) => this.ui.log('event.bandSplit', { band: this.world.state.bands.find((b) => b.id === e.to)?.name || '' }, [e.x, e.y]));
    this.bus.on('strangerJoined', (e) => this.ui.log('event.stranger', { who: who(e.id) }, [e.x, e.y]));
    // animals (phase 3)
    const subName = (id) => subspeciesName(this.world, this.world.state.subs.find((s) => s.id === id));
    this.bus.on('newSubspecies', (e) => this.ui.log('event.newSubspecies', { name: subName(e.sub) }, [e.x, e.y]));
    this.bus.on('subExtinct', (e) => { if (this.world.state.subs.find((s) => s.id === e.sub)?.parent !== null) this.ui.log('event.subExtinct', { name: subName(e.sub) }); });
    this.bus.on('extinction', (e) => this.ui.log('event.extinction', { species: name('species', e.sp) }));
    this.bus.on('dogTamed', (e) => this.ui.log('event.dogTamed', { who: who(e.owner) }, [e.x, e.y]));
    this.bus.on('petDied', (e) => this.ui.log('event.petDied', { who: who(e.owner) }));
    this.bus.on('systemError', (err) => { this.ui.log('event.systemError', err); this.ui.showError(err); });
    window.addEventListener('error', (e) => console.error('[ui]', e.error || e.message));
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    this.resize();
    this.scheduleAutosave();
    this.ui.showMenu();
    setTimeout(() => this.startDemo(), 60); // a small live world behind the main menu (WorldBox)
    requestAnimationFrame((now) => this.frame(now));
  }

  // ---------- world lifecycle ----------
  newWorld(opts) {
    this.ui.closeAll();
    this.ui.loading('loading.generating');
    // let the overlay paint before the (blocking) generation starts
    setTimeout(() => {
      const world = generateWorld(opts);
      this.setWorld(world, null);
      this.slot = null;
      this.ui.loading(null);
      this.ui.log('event.worldCreated', { name: world.name, seed: world.seed });
      this.bus.emit('worldCreated', world);
    }, 30);
  }

  // The title screen: a small generated world with its animals and a tribe building its first village
  // runs behind the menu while the camera drifts over it. It is never saved; New world or Load replaces it.
  startDemo() {
    if (this.world || this.demo) return;
    const w = generateWorld({ seed: String((Math.random() * 1e6) | 0), size: CONFIG.DEMO_WORLD_SIZE });
    this.demo = { world: w, sim: createSim(w, new EventBus()), t: 0, acc: 0 };
    const at = chooseCamp(w, w.size / 2, w.size / 2, w.size * 0.3, w.rng);
    if (at) spawnTribe(w, w.rng, at[0], at[1]);
    this.demo.at = at || [w.size / 2, w.size / 2];
    this.renderer.setWorld(w);
    this.camera.frame(w.size, 0, 0);
    this.camera.zoom = this.camera.targetZoom = CONFIG.DEMO_ZOOM;
  }
  demoFrame(dt) {
    const d = this.demo;
    d.t += dt; d.acc += dt * CONFIG.DEMO_SPEED * CONFIG.TICKS_PER_SECOND;
    const t0 = performance.now();
    while (d.acc >= 1 && performance.now() - t0 < 8) { d.sim.step(); d.acc--; }
    d.acc = Math.min(d.acc, 2);
    const r = CONFIG.DEMO_DRIFT, a = d.t * 0.05, aside = (d.at[0] > d.world.size / 2 ? -0.27 : 0.27) * this.camera.viewW / this.camera.scale(); // the village beside the menu, on the side where the map goes on behind it
    this.camera.centerOn(d.at[0] + aside + Math.sin(a) * r, d.at[1] + Math.sin(a * 0.7) * r * 0.6);
  }

  setWorld(world, systemsData) {
    this.demo = null; this.hand.end();
    document.body.classList.remove('no-world');
    this.world = world;
    this.sim = createSim(world, this.bus);
    if (systemsData) this.sim.deserialize(systemsData);
    this.tools = new Powers(world, this.bus);
    this.renderer.setWorld(world);
    this.camera.frame(world.size, document.getElementById('topbar').offsetHeight, document.getElementById('toolbar').offsetHeight);
    this.ui.inspected = null;
    this.ui.renderInspector();
    this.ui.updateTop(true);
    this.acc = 0;
    this.effectiveSpeed = CONFIG.SPEEDS[this.speedIndex];
  }

  async save(slot) {
    if (!this.world || !slot) return;
    try {
      const data = await encodeWorld(this.world, this.sim.serialize());
      const d = dateOf(this.world.tick);
      await putSlot(slot, { name: this.world.name, year: d.year, size: this.world.size, savedAt: Date.now(), thumbnail: this.renderer.thumbnail() }, data);
      if (slot !== 'autosave') { this.slot = slot; this.ui.log('event.saved', { slot }); this.ui.toast(t('event.saved', { slot })); } else this.ui.log('event.autosaved');
      this.bus.emit('worldSaved', { slot });
    } catch (e) {
      console.error(e);
      this.ui.log('event.saveFailed', { error: e.message || String(e) });
    }
  }

  quickSave() { if (!this.world) return; if (this.slot) this.save(this.slot); else this.ui.openSave(); }

  async load(slot) {
    this.ui.loading('loading.loading');
    try {
      const rec = await getSlot(slot);
      if (!rec) throw new Error('slot is empty');
      const { world, systems } = await decodeWorld(rec.data);
      this.setWorld(world, systems);
      this.slot = slot === 'autosave' ? null : slot;
      this.ui.log('event.loaded', { slot });
      this.bus.emit('worldLoaded', world);
    } catch (e) {
      console.error(e);
      this.ui.log('event.loadFailed', { slot, error: e.message || String(e) });
      if (!this.world) this.ui.showMenu();
    } finally { this.ui.loading(null); }
  }

  scheduleAutosave() {
    clearInterval(this.autosaveTimer);
    if (this.settings.autosave > 0) this.autosaveTimer = setInterval(() => { if (this.world && !this.tools.stroke) this.save('autosave'); }, this.settings.autosave * 60000);
  }

  updateSettings(s) {
    const langChanged = s.lang !== this.settings.lang, autosaveChanged = s.autosave !== this.settings.autosave;
    Object.assign(this.settings, s);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
    document.documentElement.style.setProperty('--ui', s.uiScale);
    document.getElementById('setScaleOut').textContent = `${Math.round(this.settings.uiScale * 100)}%`;
    if (langChanged) { setLanguage(s.lang); this.ui.applyLanguage(); this.bus.emit('languageChanged', s.lang); }
    if (autosaveChanged) this.scheduleAutosave();
    this.bus.emit('settingsChanged', this.settings);
  }

  resumeAfterError() { if (this.sim) this.sim.clearError(); }
  onModal() { this.acc = 0; } // time stands still while a dialog is open

  // ---------- controls ----------
  setSpeed(k) {
    if (k > 0) this.lastSpeed = k;
    this.speedIndex = k;
    this.effectiveSpeed = CONFIG.SPEEDS[k]; // restart the measurement at the requested speed
    this.effTicks = 0; this.effTime = 0;
    this.ui.markSpeed();
  }
  selectTool(id) { this.tool = id; this.pickA = null; this.ui.buildTools(); }

  // Powers that happen at once (section 20): weather control over the visible area, skip to day or night (the
  // simulation runs through the hours), start or lock a world age, droughts and cold, the law of natural disasters.
  action({ id, age }) {
    const w = this.world;
    if (!w) return;
    const [x0, y0] = this.camera.screenToTile(0, 0), [x1, y1] = this.camera.screenToTile(this.camera.viewW, this.camera.viewH);
    const vx0 = Math.max(0, x0), vy0 = Math.max(0, y0), vx1 = Math.min(w.size, x1), vy1 = Math.min(w.size, y1);
    if (id === 'weather_clear') {
      w.state.clouds = w.state.clouds.filter((c) => c.type === 'locusts' || c.x < vx0 || c.x > vx1 || c.y < vy0 || c.y > vy1);
    } else if (id === 'weather_rain' || id === 'weather_storm' || id === 'weather_snow') {
      const type = id.slice(8), n = Math.max(3, Math.min(12, Math.round((vx1 - vx0) * (vy1 - vy0) / 600)));
      for (let k = 0; k < n; k++) spawnCloud(w, type, w.rng.range(vx0, vx1), w.rng.range(vy0, vy1), this.bus, true);
    } else if (id === 'skip_day' || id === 'skip_night') {
      const lat = latitude(Math.max(0, Math.min(w.size - 1, Math.round(this.camera.y))), w.size);
      const want = id === 'skip_day' ? 'day' : 'night';
      for (let h = 0; h < 30 && sun(w, lat, w.tick).phase !== want; h++) this.sim.run(TICKS_PER_HOUR);
      if (id === 'skip_day') this.sim.run(TICKS_PER_HOUR); // into the morning
    } else if (id === 'phylogeny') {
      this.ui.openPhylogeny(); return;
    } else if (id === 'trade_routes') { this.setMode(this.renderer.shown === 'trade' ? 'normal' : 'trade'); this.ui.buildTools();
    } else if (id === 'countries') {
      this.ui.showCountries(); return;
    } else if (age) startAge(w, age, this.bus);
    else if (id === 'age_lock' || id === 'law_disasters') {
      const on = id === 'age_lock' ? (w.state.ageLocked = !w.state.ageLocked) : (w.state.laws.naturalDisasters = !w.state.laws.naturalDisasters);
      this.ui.toast(t(`toast.${id}.${on ? 'on' : 'off'}`)); this.ui.buildTools();
    } else if (strikes(id)) this.hand.strike(id);
    this.ui.updateTop(true);
  }
  // WorldBox-style: one click places one of the race or species, a drag places more along the way.
  spawn(tool, x, y, quiet = false) {
    const w = this.world, rng = w.rng, def = SPAWN_TOOLS.get(tool);
    if (def && def.race) {
      const p = spawnPerson(w, rng, x, y, { race: def.race });
      if (!p) { if (!quiet) this.ui.toast(t('event.spawnFailed')); return; }
      if (!quiet) this.ui.log('event.spawned', { n: 1, tool }, [x, y]); // no inspector: you keep placing (WorldBox)
      this.ui.updateTop(true);
      return;
    }
    if (def && def.species !== undefined) { // a newcomer joins a group of its species close by
      const sp = def.species, near = w.animals?.find((a) => a.alive !== false && a.sp === sp && Math.hypot(a.x - x, a.y - y) < CONFIG.SPAWN_JOIN_RADIUS);
      const made = spawnGroup(w, rng, sp, x, y, 1, { adults: true, grp: near?.grp, home: near?.home });
      if (!made.length) { if (!quiet) this.ui.toast(t('event.spawnFailed')); return; }
      if (quiet) return;
      this.ui.log('event.animalsSpawned', { n: made.length, species: name('species', SPECIES[sp].id) }, [x, y]);
    }
  }
  setBrush(size, shape) { this.brush = { size: Math.max(CONFIG.BRUSH_MIN, Math.min(CONFIG.BRUSH_MAX, size)), shape }; this.ui.markBrush(); }
  setMode(m) { this.renderer.setMode(m); }
  undo() {
    if (!this.tools) return;
    const tool = this.tools.undo();
    this.ui.log(tool ? 'event.undo' : 'event.nothingToUndo', tool ? { tool } : {});
  }

  inputHandlers() {
    const inside = (x, y) => this.world && x >= 0 && y >= 0 && x < this.world.size && y < this.world.size;
    return {
      paints: () => (PAINTING_TOOLS.has(this.tool) || PICK_TOOLS.has(this.tool) || isDisasterTool(this.tool) || this.tool in CLOUD_TOOLS || SPAWN_TOOLS.has(this.tool) || LAND_BRUSHES.has(this.tool)) && !!this.world,
      start: (x, y, shift) => {
        if (!inside(x, y)) return;
        if (this.tool in CLOUD_TOOLS) { this.cloudAt = [x, y]; spawnCloud(this.world, CLOUD_TOOLS[this.tool], x, y, this.bus, true); return; }
        if (isDisasterTool(this.tool)) { this.cursor = [x, y]; this.hand.start(this.tool, x, y); return; }
        if (SPAWN_TOOLS.has(this.tool)) { this.spawnAt = [x, y]; this.spawn(this.tool, x, y); return; }
        if (LAND_BRUSHES.has(this.tool)) { this.landAt = true; landStroke(this, x, y, true); return; }
        const kind = PICK_TOOLS.get(this.tool); // a biome or a mineral: one brush, its own colour
        this.tools.begin(kind ? kind.brushTool : this.tool, x, y, { ...this.brush, pick: kind ? kind.pick : 0 });
        if (isSeedTool(this.tool)) { dropSeeds(this.tool, x, y, this.brush.size); this.seedAt = [x, y]; }
        this.strokeStart = [x, y]; this.lastApply = performance.now(); this.cursor = [x, y];
        if (shift) this.shiftLine = true;
      },
      move: (x, y, shift) => {
        this.cursor = [x, y];
        if (SPAWN_TOOLS.has(this.tool)) { // dragging places more along the way
          if (this.spawnAt && Math.hypot(x - this.spawnAt[0], y - this.spawnAt[1]) >= CONFIG.SPAWN_DRAG_SPACING && inside(x, y)) { this.spawnAt = [x, y]; this.spawn(this.tool, x, y, true); }
          return;
        }
        if (LAND_BRUSHES.has(this.tool)) { if (this.landAt && inside(x, y)) landStroke(this, x, y, false); return; }
        if (isDisasterTool(this.tool)) { if (inside(x, y)) this.hand.move(x, y); return; }
        if (this.tool in CLOUD_TOOLS) { // dragging lays a line of clouds
          if (this.cloudAt && Math.hypot(x - this.cloudAt[0], y - this.cloudAt[1]) >= CONFIG.CLOUD_STAMP_SPACING && inside(x, y)) { this.cloudAt = [x, y]; spawnCloud(this.world, CLOUD_TOOLS[this.tool], x, y, this.bus, true); }
          return;
        }
        if (shift || this.shiftLine) { this.shiftLine = true; return; } // straight line: applied on release
        if (!this.tools.stroke) return;
        this.lastApply = performance.now();
        this.tools.apply(x, y);
        if (isSeedTool(this.tool) && (!this.seedAt || Math.hypot(x - this.seedAt[0], y - this.seedAt[1]) >= this.brush.size)) { dropSeeds(this.tool, x, y, this.brush.size); this.seedAt = [x, y]; }
      },
      end: (x, y) => {
        this.cloudAt = null; this.spawnAt = null; this.landAt = false; this.hand.end();
        if (!this.tools.stroke) return;
        if (this.shiftLine) this.tools.line(this.strokeStart[0], this.strokeStart[1], x, y);
        this.tools.end();
        this.shiftLine = false;
        if (this.renderer.hover) this.renderer.hover.line = null;
      },
      cancel: () => { if (this.tools?.stroke) this.tools.end(); this.shiftLine = false; this.hand.end(); },
      inspect: (x, y, fx, fy) => { if (!inside(x, y)) return; if (SPAWN_TOOLS.has(this.tool)) this.spawn(this.tool, x, y); else if (isCountryTool(this.tool)) countryClick(this, this.tool, x, y); else this.ui.inspect(x, y, fx, fy); },
      hover: (x, y, shift) => {
        if (x == null || !this.world) { this.renderer.hover = null; return; }
        this.cursor = [x, y];
        const tool = TERRAIN_TOOLS.find((tl) => tl.id === this.tool), strike = isDisasterTool(this.tool), brush = (tool && tool.brush) || (strike && this.hand.pours(this.tool)) || LAND_BRUSHES.has(this.tool) || PICK_TOOLS.has(this.tool) || (PAINTING_TOOLS.has(this.tool) && !tool);
        const radius = brush ? (this.tool === 'river' ? Math.max(0.5, this.brush.size / 4) : this.brush.size)
          : this.tool in CLOUD_TOOLS ? 8 : strike ? this.hand.radius(this.tool) : !tool ? 0
          : this.tool === 'volcano' ? CONFIG.VOLCANO_RADIUS : CONFIG.ISLAND_RADIUS[['island_small', 'island_medium', 'island_large'].indexOf(this.tool)];
        this.renderer.hover = { x, y, radius, shape: brush ? this.brush.shape : 'round', line: (shift || this.shiftLine) && this.tools?.stroke ? this.strokeStart : null, from: this.pickA && { ...this.pickA, color: ARROW[this.pickA.tool] } };
      },
    };
  }

  key(e) {
    const k = e.key.toLowerCase();
    const typing = /input|select|textarea/i.test(document.activeElement?.tagName || '');
    if (k === 'escape') { e.preventDefault(); if (this.ui.anyOpen()) { if (this.world) this.ui.closeAll(); } else this.ui.showMenu(); return; }
    if (typing || this.ui.anyOpen()) return;
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); this.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); this.quickSave(); return; }
    if (k === ' ') { e.preventDefault(); this.setSpeed(this.speedIndex ? 0 : this.lastSpeed); return; }
    if (k >= '1' && k <= '5') { this.setSpeed(+k); return; }
    if (k === 'f3') { e.preventDefault(); this.showDebug = !this.showDebug; return; }
    if (k === 'h') { document.body.classList.toggle('hide-ui'); return; }
    if (k === 'i') { this.ui.tab = 'other'; this.selectTool('inspect'); this.ui.buildTabs(); return; }
    if (k === '[' || k === ']') { this.setBrush(this.brush.size + (k === ']' ? 1 : -1), this.brush.shape); return; }
    if (k === '+' || k === '=' || k === '-') { this.camera.zoomAt(k === '-' ? 1 / CONFIG.ZOOM_STEP : CONFIG.ZOOM_STEP, this.camera.viewW / 2, this.camera.viewH / 2); return; }
    if (PAN_KEYS[k]) { e.preventDefault(); this.keys.add(k); }
  }

  resize() {
    const dpr = window.devicePixelRatio || 1, w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.camera.resize(w, h, dpr);
    const mm = document.getElementById('minimap'), r = mm.getBoundingClientRect();
    mm.width = Math.max(64, Math.round(r.width * dpr)); mm.height = Math.max(64, Math.round(r.height * dpr));
  }

  // ---------- frame loop ----------
  frame(now) {
    const dt = Math.min((now - this.last) / 1000, CONFIG.MAX_FRAME_DT_S);
    this.last = now;
    const p = this.perf;
    p.fps += (1 / Math.max(dt, 1e-3) - p.fps) * 0.05;
    let ticks = 0, simMs = 0;
    if (this.world && !this.ui.anyOpen()) {
      // fixed timestep: speed multiplies ticks, never dt; stop when the frame budget is spent
      const want = CONFIG.SPEEDS[this.speedIndex];
      this.acc += dt * want * CONFIG.TICKS_PER_SECOND;
      const t0 = performance.now();
      while (this.acc >= 1) {
        if (!this.sim.step()) { this.acc = 0; break; }
        this.acc--; ticks++;
        if (performance.now() - t0 > this.settings.budget) { this.acc = Math.min(this.acc, 1); break; } // drop the backlog
      }
      simMs = performance.now() - t0;
      // effective speed over half-second windows (ticks come in whole numbers per frame)
      this.effTicks = (this.effTicks || 0) + ticks; this.effTime = (this.effTime || 0) + dt;
      if (this.effTime >= CONFIG.EFFECTIVE_SPEED_WINDOW_S) {
        this.effectiveSpeed = this.effTicks / (this.effTime * CONFIG.TICKS_PER_SECOND);
        this.effTicks = 0; this.effTime = 0;
      }
      this.panByKeysAndEdges(dt);
      // a held brush keeps working (raise, lower, mountain) even without mouse movement
      if (this.tools.stroke && !this.shiftLine && this.cursor && now - this.lastApply > CONFIG.TOOL_REPEAT_MS) {
        this.lastApply = now;
        this.tools.apply(this.cursor[0], this.cursor[1]);
      }
      if (this.hand.at && this.cursor) this.hand.hold(now, this.cursor[0], this.cursor[1]);
    }
    else if (this.demo) this.demoFrame(dt);
    this.camera.update();
    const r0 = performance.now();
    this.renderer.frame(this.camera, now, this.world ? this.acc : 0);
    this.renderer.drawMinimap(this.camera);
    p.frameMs += (performance.now() - r0 + simMs - p.frameMs) * 0.1;
    p.simMs += (simMs - p.simMs) * 0.1;
    p.ticks = ticks;
    this.ui.updateTop();
    if (this.showDebug && this.world) {
      this.ui.debug(true, { ...p, effective: this.effectiveSpeed, want: CONFIG.SPEEDS[this.speedIndex], chunks: this.renderer.stats.cached,
        seed: this.world.seed, tick: this.world.tick, zoom: this.camera.zoom, tile: this.cursor ? this.cursor.join(', ') : '-', timing: this.sim.timing });
    } else this.ui.debug(false);
    requestAnimationFrame((n) => this.frame(n));
  }

  panByKeysAndEdges(dt) {
    let dx = 0, dy = 0;
    for (const k of this.keys) { dx += PAN_KEYS[k][0]; dy += PAN_KEYS[k][1]; }
    const m = this.input.mouse, E = CONFIG.EDGE_PAN_PX;
    if (this.settings.edgePan && m && !this.input.strokeActive()) {
      if (m[0] < E) dx--; else if (m[0] > this.camera.viewW - E) dx++;
      if (m[1] < E) dy--; else if (m[1] > this.camera.viewH - E) dy++;
    }
    if (!dx && !dy) return;
    const speed = CONFIG.PAN_SPEED_TILES_PER_S * dt / this.camera.zoom;
    this.camera.centerOn(this.camera.x + dx * speed, this.camera.y + dy * speed);
  }
}

window.game = new Game(); // exposed for debugging in the browser console
