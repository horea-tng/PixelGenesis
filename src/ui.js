// DOM interface (section 22): top bar, event feed, inspector, toolbar with tabs and brush,
// minimap, menus, dialogs and the F3 overlay. All text goes through i18n.js.
import { CONFIG } from './config.js';
import { BIOMES, PLANTS, MINERALS, TERRAIN_TOOLS, NATURE_TOOLS, INFO_TOOLS, MAP_MODES, MAP_TYPES, AGES, LIFE_TOOLS, SPECIES } from './data.js';
import { renderAnimal, renderPhylogeny } from './inspector_animal.js';
import { renderPerson } from './inspector_person.js';
import { TABS } from './tabs.js';
import { animalSprite } from './sprite_art.js';
import { BUILDINGS, indoors } from './town.js';

// A creature button shows the animal's own sprite (sprite_art.js), like WorldBox.
const creatureIcon = (k) => {
  const sp = SPECIES[k], [body, dark, light] = sp.look;
  const cv = animalSprite(sp.id, { body, dark, light }, 0, { horns: !!(sp.antlers || sp.horns), mane: sp.id === 'horse' || sp.shape === 'cat', lying: false });
  return Object.assign(document.createElement('img'), { src: cv.toDataURL(), className: 'pxi creature', alt: '', draggable: false });
};
import { iconImg, iconURL, frameURL } from './icons.js';
import { airTemp, moonPhase, ageOf } from './climate.js';
import { t, name, LANGUAGES, getLanguage } from './i18n.js';
import { dateOf, elevKm, depthKm } from './world.js';
import { latitude } from './worldgen.js';
import { listSlots } from './save.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export class UI {
  constructor(game) {
    this.game = game;
    this.feed = []; // { key, params, tick, at: [x, y] | null }
    this.tab = 'main'; // WorldBox: the home panel until a tab is picked
    this.lastTop = 0;
    this.buildStatic();
    this.applyLanguage();
  }

  // ---------- language ----------
  applyLanguage() {
    document.documentElement.lang = getLanguage();
    for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n);
    for (const e of document.querySelectorAll('[data-i18n-title]')) e.title = t(e.dataset.i18nTitle);
    this.buildSpeeds();
    this.buildTabs();
    this.buildTools();
    this.buildNewWorldOptions();
    this.renderFeed();
    this.renderInspector();
    this.updateTop(true);
  }

  buildStatic() {
    const g = this.game;
    // pixel icons for the fixed buttons, and the menu hand cursor as a CSS image
    for (const [id, icon] of [['shapeRound', 'round'], ['shapeSquare', 'square'], ['btnUndo', 'undo']]) $(id).replaceChildren(iconImg(icon, 1));
    for (const [id, icon] of [['btnSave', 'save'], ['btnMenu', 'menu'], ['btnInspect', 'inspect'], ['btnLog', 'wb_log'], ['btnPhylo', 'phylogeny'], ['btnBack', 'wb_back'], ['btnSpeed', 'wb_speed'], ['selClear', 'wb_x'], ['feedClose', 'wb_x'], ['inspClose', 'wb_x']]) $(id).replaceChildren(iconImg(icon, 3));
    $('btnSpeed').append(el('span', { className: 'spd' }));
    $('btnBack').addEventListener('click', () => { this.tab = 'main'; this.buildTabs(); this.buildTools(); });
    $('btnPause').addEventListener('click', () => g.setSpeed(g.speedIndex ? 0 : g.lastSpeed || 1));
    $('btnSpeed').addEventListener('click', () => g.setSpeed(g.speedIndex >= CONFIG.SPEEDS.length - 1 || !g.speedIndex ? 1 : g.speedIndex + 1));
    $('btnInspect').addEventListener('click', () => { this.tab = 'other'; g.selectTool('inspect'); this.buildTabs(); });
    $('btnLog').addEventListener('click', () => $('feed').classList.toggle('hidden'));
    $('btnPhylo').addEventListener('click', () => this.openPhylogeny());
    $('feedClose').addEventListener('click', () => $('feed').classList.add('hidden'));
    $('inspClose').addEventListener('click', () => this.clearInspector());
    $('selClear').addEventListener('click', () => g.selectTool('inspect'));
    document.documentElement.style.setProperty('--hand', `url(${iconURL('hand', 2)})`);
    document.documentElement.style.setProperty('--frame-img', `url(${frameURL(2)})`);
    document.documentElement.style.setProperty('--chev', `url(${iconURL('chev', 1)})`);
    document.documentElement.style.setProperty('--check', `url(${iconURL('check', 1)})`);
    // side windows stop above the dock, whatever its height
    new ResizeObserver(() => requestAnimationFrame(() => document.documentElement.style.setProperty('--dock', `${$('toolbar').offsetHeight}px`))).observe($('toolbar'));
    // the minimap fits the dock's content height (no empty band under a short tool row)
    const left = document.querySelector('.bar');
    new ResizeObserver(() => requestAnimationFrame(() => { const ui = this.game.settings?.uiScale ?? 1, h = Math.max(CONFIG.MINIMAP_MIN_PX * ui, Math.min((innerWidth <= CONFIG.NARROW_PX ? CONFIG.MINIMAP_MIN_PX : CONFIG.MINIMAP_PX) * ui, left.offsetHeight)); const px = `${Math.round(h)}px`; if ($('minimap').style.height !== px) $('minimap').style.width = $('minimap').style.height = px; })).observe(left);
    $('brushSize').min = CONFIG.BRUSH_MIN; $('brushSize').max = CONFIG.BRUSH_MAX;
    $('brushSize').addEventListener('input', (e) => g.setBrush(+e.target.value, g.brush.shape));
    $('shapeRound').addEventListener('click', () => g.setBrush(g.brush.size, 'round'));
    $('shapeSquare').addEventListener('click', () => g.setBrush(g.brush.size, 'square'));
    $('btnUndo').addEventListener('click', () => g.undo());
    $('btnSave').addEventListener('click', () => g.quickSave());
    $('btnMenu').addEventListener('click', () => this.showMenu());
    // main menu
    $('mContinue').addEventListener('click', () => this.closeAll());
    $('mNew').addEventListener('click', () => this.openNewWorld());
    $('mLoad').addEventListener('click', () => this.openLoad());
    $('mSettings').addEventListener('click', () => this.openSettings());
    $('mCredits').addEventListener('click', () => this.open('creditsDialog'));
    for (const b of document.querySelectorAll('.modal .cancel')) b.addEventListener('click', () => this.back());
    // new world
    $('nwRandom').addEventListener('click', () => { $('nwSeed').value = randomSeed(); });
    $('newForm').addEventListener('submit', (e) => {
      e.preventDefault();
      g.newWorld({
        name: $('nwName').value.trim() || t('new.defaultName'), seed: $('nwSeed').value.trim() || randomSeed(), size: +$('nwSize').value,
        settings: { mapType: $('nwType').value, sea: +$('nwSea').value, temperature: +$('nwTemp').value, moisture: +$('nwMoist').value, naturalDisasters: $('nwDisasters').checked, animals: false }, // the player places animals (Creatures tab)
      });
    });
    $('saveForm').addEventListener('submit', (e) => { e.preventDefault(); this.closeAll(); g.save($('saveSlot').value.trim()); });
    // settings apply live
    const s = $('settingsForm');
    s.addEventListener('input', () => g.updateSettings({
      lang: $('setLang').value, uiScale: +$('setScale').value / 100, edgePan: $('setEdge').checked,
      autosave: Math.max(0, +$('setAutosave').value || 0), budget: Math.max(2, Math.min(30, +$('setBudget').value || CONFIG.FRAME_SIM_BUDGET_MS)),
    }));
    $('setLang').append(...LANGUAGES.map((l) => el('option', { value: l.id, textContent: l.name })));
    $('errorResume').addEventListener('click', () => { this.close('errorDialog'); g.resumeAfterError(); });
    // minimap: click or drag to move the camera
    const mm = $('minimap');
    const jump = (e) => { const r = mm.getBoundingClientRect(); g.camera.centerOn((e.clientX - r.left) / r.width * g.world.size, (e.clientY - r.top) / r.height * g.world.size); };
    mm.addEventListener('pointerdown', (e) => { if (!g.world) return; mm.setPointerCapture(e.pointerId); jump(e); mm.onpointermove = jump; });
    mm.addEventListener('pointerup', () => { mm.onpointermove = null; });
    $('feedList').addEventListener('click', (e) => {
      const li = e.target.closest('li[data-x]');
      if (li) g.camera.centerOn(+li.dataset.x + 0.5, +li.dataset.y + 0.5);
    });
  }

  buildSpeeds() {
    const box = $('speeds');
    box.replaceChildren(...CONFIG.SPEEDS.map((sp, k) => {
      const b = el('button', { textContent: k ? `${sp}×` : '', title: k ? t('top.speed', { n: sp }) : t('top.pause'), className: k ? '' : 'pause' });
      if (!k) b.append(el('span', { className: 'pausebars' }));
      b.addEventListener('click', () => this.game.setSpeed(k));
      return b;
    }));
    this.markSpeed();
  }
  markSpeed() {
    const g = this.game;
    [...$('speeds').children].forEach((b, k) => b.classList.toggle('active', k === g.speedIndex));
    $('btnPause').replaceChildren(iconImg(g.speedIndex ? 'wb_pause' : 'wb_play', 3));
    $('btnPause').classList.toggle('active', !g.speedIndex);
    $('btnSpeed').querySelector('.spd').textContent = `${CONFIG.SPEEDS[g.speedIndex || g.lastSpeed || 1]}×`;
    $('btnSpeed').title = t('top.speed', { n: CONFIG.SPEEDS[g.speedIndex || g.lastSpeed || 1] });
  }

  buildTabs() {
    $('btnBack').classList.toggle('hidden', this.tab === 'main');
    $('mainPanel').classList.toggle('hidden', this.tab !== 'main');
    $('tabs').replaceChildren(...TABS.map(({ id }) => {
      const b = el('button', { className: this.tab === id ? 'active' : '', role: 'tab', title: t(`tab.${id}`), 'aria-label': t(`tab.${id}`) }, iconImg(`tab_${id}`, 2), el('span', { textContent: t(`tab.${id}`) }));
      b.setAttribute('aria-selected', this.tab === id);
      b.addEventListener('mouseenter', () => this.showTip(t(`tab.${id}`), t(`tab.${id}.desc`)));
      b.addEventListener('mouseleave', () => this.showTip());
      b.addEventListener('click', () => { this.tab = this.tab === id ? 'main' : id; this.buildTabs(); this.buildTools(); });
      return b;
    }));
  }

  buildTools() {
    const g = this.game;
    const tab = TABS.find((x) => x.id === this.tab), list = tab ? tab.tools : [];
    const button = (tool) => {
      // creature buttons are named after their species
      const sp = tool.species !== undefined ? name('species', SPECIES[tool.species].id) : null;
      const b = el('button', { title: sp ? t('tool.spawn_creature.desc', { species: sp }) : t(`tool.${tool.id}.desc`), className: g.tool === tool.id ? 'active' : '' },
        sp ? creatureIcon(tool.species) : iconImg(tool.id, 2), el('span', { className: 'lbl', textContent: sp || t(`tool.${tool.id}`) }));
      // WorldBox-style: icon-only squares; the name and description show in the window over the bar
      const label = sp || t(`tool.${tool.id}`), desc = b.title;
      b.setAttribute('aria-label', label); b.removeAttribute('title');
      b.addEventListener('mouseenter', () => this.showTip(label, desc));
      b.addEventListener('mouseleave', () => this.showTip());
      if (g.tool === tool.id) this.activeTip = [label, desc];
      // actions happen at once; everything else becomes the active tool
      b.addEventListener('click', () => (tool.kind === 'action' ? g.natureAction(tool.id) : g.selectTool(tool.id)));
      return b;
    };
    // groups side by side, two buttons high, a divider between them (WorldBox)
    $('tools').classList.toggle('hidden', !tab);
    $('tools').replaceChildren(...(tab ? tab.groups : []).map((grp) => el('div', { className: 'grp' }, ...grp.map(button))));
    // the selected power, bottom left, with a cross to drop it
    const all = TABS.flatMap((x) => x.tools), cur = all.find((x) => x.id === g.tool && x.id !== 'inspect');
    $('selPower').classList.toggle('hidden', !cur);
    if (cur) $('selIcon').replaceChildren(iconImg(cur.id, 3));
    // picker row for the selected tool: biome, mineral, world age or species
    const tool = list.find((x) => x.id === g.tool);
    if (!tool) this.activeTip = null;
    this.showTip();
    const picker = tool && tool.picker;
    $('pickRow').classList.toggle('hidden', !picker);
    if (picker) {
      const items = picker === 'biome' ? BIOMES.map((b, k) => [k, name('biome', b.id), b.palette[2]])
        : picker === 'mineral' ? MINERALS.map((m, k) => [k, name('mineral', m.id), m.color])
          : picker === 'species' ? SPECIES.map((sp, k) => [k, name('species', sp.id), sp.look[0]]).filter(([k]) => !SPECIES[k].tame)
            : AGES.map((a, k) => [k, t(`age.${a.id}`), null]);
      $('pickRow').replaceChildren(...items.map(([k, label, color]) => {
        const current = picker === 'age' ? AGES[k].id === g.world?.state.age?.id : g.pick[picker] === k;
        const b = el('button', { className: current ? 'active small' : 'small', title: picker === 'age' ? t(`age.${AGES[k].id}.desc`) : label },
          color ? el('span', { className: 'swatch', style: `background:${color}` }) : '', label);
        b.addEventListener('click', () => {
          if (picker === 'age') g.natureAction('force_age', AGES[k].id); else g.pick[picker] = k;
          this.buildTools();
        });
        return b;
      }));
    }
    const brushTab = !!tool && (this.tab === 'drawing' ? tool.brush : tool.kind === 'brush');
    $('brushRow').classList.toggle('hidden', !brushTab);
    $('modeRow').classList.toggle('hidden', this.tab !== 'other');
    $('modes').replaceChildren(...MAP_MODES.map((m) => {
      const b = el('button', { textContent: t(`mode.${m}`), className: this.game.renderer.mode === m ? 'active small' : 'small' });
      b.addEventListener('click', () => { this.game.setMode(m); this.buildTools(); });
      return b;
    }));
    this.markBrush();
  }

  // The power window over the bar: the hovered power, else the selected one, else nothing.
  showTip(name = null, desc = '') {
    const [n, d] = name ? [name, desc] : this.activeTip || [null, ''];
    $('powerTip').classList.toggle('hidden', !n);
    $('tipName').textContent = n || ''; $('tipDesc').textContent = d || '';
    clearTimeout(this.tipTimer); // the picked power's tip shows for a moment, then gets out of the way of the map
    if (n && !name) this.tipTimer = setTimeout(() => $('powerTip').classList.add('hidden'), CONFIG.POWER_TIP_MS);
  }

  markBrush() {
    const { size, shape } = this.game.brush;
    $('brushSize').value = size;
    $('brushOut').textContent = size;
    $('shapeRound').classList.toggle('active', shape === 'round');
    $('shapeSquare').classList.toggle('active', shape === 'square');
  }

  // ---------- top bar ----------
  updateTop(force = false) {
    const g = this.game, now = performance.now();
    if (!force && now - this.lastTop < 250) return; // DOM updates 4 times a second are enough
    this.lastTop = now;
    if (!g.world) return;
    const d = dateOf(g.world.tick);
    $('worldName').textContent = g.world.name;
    $('date').textContent = t('date.format', { day: d.day, month: t(`month.${d.month}`), year: d.year });
    $('date').title = t(`season.${d.season}`);
    const want = CONFIG.SPEEDS[g.speedIndex];
    $('effective').textContent = want && g.effectiveSpeed < want * CONFIG.SLOW_WARNING_SHARE ? t('top.effective', { n: g.effectiveSpeed.toFixed(g.effectiveSpeed < 10 ? 1 : 0) }) : '';
    const n = g.world.people ? g.world.people.length : 0;
    if ($('pop').dataset.n !== String(n)) { $('pop').dataset.n = n; $('pop').title = t('top.pop', { n }); $('pop').textContent = n.toLocaleString(getLanguage()); }
    if ((this.personId || this.animalId) && now - (this.lastPerson || 0) > 1000 && !$('inspector').matches(':active')) { this.lastPerson = now; this.renderInspector(); } // not while a button in it is held down
    const w = g.world;
    $('statBeasts').textContent = (w.animals ? w.animals.filter((a) => a.alive !== false).length : 0).toLocaleString(getLanguage());
    if (!this.lastDeaths || now - this.lastDeaths > 2000) { // counting the dead walks the registry: every 2 s is plenty
      this.lastDeaths = now;
      let dead = 0; if (w.byId) for (const p of w.byId.values()) if (!p.alive) dead++;
      for (const v of w.adeaths?.values() || []) dead += v;
      $('statDeaths').textContent = dead.toLocaleString(getLanguage());
      $('statHouses').textContent = (w.state.buildings || []).filter((b) => b.built && BUILDINGS[b.type]?.home).length.toLocaleString(getLanguage());
    }
    const age = g.world.state.age;
    if (age) {
      $('age').textContent = t(`age.${age.id}`);
      $('age').title = `${t(`age.${age.id}.desc`)}\n${t('age.left', { n: Math.max(0, age.years - (d.year - age.start)) })}`;
    }
    const mp = moonPhase(g.world.tick);
    const phase = Math.round(mp * 8) % 8;
    if ($('moon').dataset.phase !== String(phase)) { $('moon').dataset.phase = phase; $('moon').replaceChildren(iconImg(`moon${phase}`, 1)); }
    $('moon').title = t(`moon.${Math.round(mp * 8) % 8}`);
  }

  // ---------- event feed ----------
  log(key, params = {}, at = null) {
    this.feed.unshift({ key, params, tick: this.game.world ? this.game.world.tick : 0, at });
    this.feed.length = Math.min(this.feed.length, CONFIG.FEED_MAX);
    this.renderFeed();
  }
  renderFeed() {
    $('feedList').replaceChildren(...this.feed.map((f) => {
      const d = dateOf(f.tick);
      const li = el('li', {}, el('time', { textContent: t('date.format', { day: d.day, month: t(`month.${d.month}`), year: d.year }) }), t(f.key, localizeParams(f.params)));
      if (f.at) { li.dataset.x = f.at[0]; li.dataset.y = f.at[1]; li.className = 'click'; }
      return li;
    }));
  }

  // ---------- inspector ----------
  // A click picks the nearest person or animal it touches, else the tile. People are drawn a good tile tall above
  // their feet; who is inside a house is not seen, so anyone outside comes first.
  inspect(x, y, fx = x + 0.5, fy = y + 0.5) {
    const w = this.game.world;
    let best = null, bestD = 1.4;
    for (const p of w?.people || []) { const d = Math.hypot(p.x - fx, p.y - 0.55 - fy) + (p.ai.carriedBy ? 0.5 : 0) + (indoors(w, p) ? 0.8 : 0); if (d < bestD) { bestD = d; best = p; } }
    if (best) return this.selectPerson(best.id);
    for (const a of w?.animals || []) { const d = Math.hypot(a.x - fx, a.y - 0.3 - fy); if (a.alive && a.st !== 'hide' && d < bestD) { bestD = d; best = a; } }
    if (best) return this.selectAnimal(best.id);
    this.personId = null; this.game.renderer.selectedId = null; this.animalId = null; this.game.renderer.selectedAnimalId = null;
    this.inspected = [x, y]; this.renderInspector();
  }
  selectAnimal(id) {
    this.personId = null; this.game.renderer.selectedId = null;
    this.animalId = id; this.game.renderer.selectedAnimalId = id;
    this.renderInspector();
  }
  selectPerson(id, center = false) {
    this.animalId = null; this.game.renderer.selectedAnimalId = null;
    this.personId = id; this.game.renderer.selectedId = id;
    const p = this.game.world.byId.get(id);
    if (center && p) this.game.camera.centerOn(p.x, p.y);
    this.renderInspector();
  }
  clearInspector() {
    this.personId = null; this.animalId = null; this.inspected = null;
    this.game.renderer.selectedId = null; this.game.renderer.selectedAnimalId = null;
    this.renderInspector();
  }
  renderInspector() {
    const g = this.game, body = $('inspectorBody');
    // WorldBox: the window shows only while something is inspected
    $('inspector').classList.toggle('hidden', !g.world || !(this.personId || this.animalId || this.inspected));
    if (g.world && this.personId && renderPerson(this, body, this.personId)) return;
    if (g.world && this.animalId && renderAnimal(this, body, this.animalId)) return;
    if (!g.world || !this.inspected) { body.replaceChildren(el('p', { textContent: t('inspector.empty') })); return; }
    const [x, y] = this.inspected, w = g.world, i = y * w.size + x, tl = w.tiles;
    if (x < 0 || y < 0 || x >= w.size || y >= w.size) return;
    const h = tl.height[i], land = h >= CONFIG.SEA_LEVEL, b = BIOMES[tl.biome[i]];
    const rows = [
      [t('tile.biome'), el('span', {}, el('span', { className: 'swatch', style: `background:${b.palette[2]}` }), name('biome', b.id))],
      land ? [t('tile.elevation'), t('unit.m', { n: Math.round(elevKm(h) * 1000) })] : [t('tile.depth'), t('unit.m', { n: Math.round(depthKm(h) * 1000) })],
      [t('tile.height'), h],
      [t('tile.latitude'), t('unit.deg', { n: latitude(y, w.size).toFixed(1) })],
      [t('tile.temperature'), t('unit.c', { n: tl.temperature[i] })],
      [t('tile.moisture'), t('unit.pct', { n: tl.moisture[i] })],
    ];
    if (land) rows.push([t('tile.fertility'), t('unit.pct', { n: tl.fertility[i] })], [t('tile.groundwater'), t('unit.pct', { n: tl.groundwater[i] })]);
    rows.push([t('tile.water'), t(`water.${tl.waterType[i]}`)]);
    if (tl.waterType[i] === 1) rows.push([t('tile.flow'), t(`dir.${tl.waterFlow[i]}`)]);
    if (tl.vegSpecies[i] !== 255) rows.push([t('tile.vegetation'), `${name('plant', PLANTS[tl.vegSpecies[i]].id)}, ${t('unit.pct', { n: tl.vegDensity[i] })}`]);
    if (tl.resource[i]) rows.push([t('tile.resource'), `${name('mineral', MINERALS[tl.resource[i] - 1].id)}, ${t('unit.units', { n: tl.resourceAmount[i] })}`]);
    rows.push([t('tile.airTemp'), t('unit.c', { n: airTemp(w, i, w.tick).toFixed(1) })]);
    if (land) rows.push([t('tile.soilWater'), t('unit.pct', { n: tl.soilWater[i] })]);
    if (tl.treeAge[i]) rows.push([t('tile.treeAge'), t('unit.years', { n: tl.treeAge[i] })]);
    if (tl.snow[i]) rows.push([t('tile.snow'), t('unit.cm', { n: tl.snow[i] })]);
    if (tl.ice[i] > 40) rows.push([t('tile.ice'), t('common.yes')]);
    if (tl.flood[i]) rows.push([t('tile.flood'), t('unit.m', { n: Math.round(tl.flood[i] / CONFIG.FLOOD_UNITS_PER_HEIGHT * 1000 * CONFIG.MAX_ELEVATION_KM / (255 - CONFIG.SEA_LEVEL)) })]);
    if (tl.fire[i]) rows.push([t('tile.fire'), t('common.yes')]);
    if (tl.lava[i]) rows.push([t('tile.lava'), t('common.yes')]);
    if (tl.corruption[i]) rows.push([t('tile.corruption'), t('unit.pct', { n: Math.round(tl.corruption[i] / 2.55) })]);
    body.replaceChildren(el('h4', { textContent: t('tile.title', { x, y }) }), el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', {}, typeof v === 'object' ? v : String(v))])));
  }

  // ---------- dialogs ----------
  open(id) { $(id).classList.remove('hidden'); this.game.onModal(); }
  close(id) { $(id).classList.add('hidden'); this.game.onModal(); }
  closeAll() { for (const m of document.querySelectorAll('.modal')) if (m.id !== 'loading') m.classList.add('hidden'); this.game.onModal(); }
  anyOpen() { return [...document.querySelectorAll('.modal')].some((m) => !m.classList.contains('hidden')); }
  // Cancel/close: back to the main menu when no world exists yet, otherwise back to the game.
  back() { this.closeAll(); if (!this.game.world) this.showMenu(); }
  showMenu() {
    this.closeAll();
    $('mContinue').classList.toggle('hidden', !this.game.world);
    this.open('menu');
  }

  buildNewWorldOptions() {
    const sel = $('nwSize'), type = $('nwType');
    const keepSize = sel.value || String(CONFIG.DEFAULT_MAP_SIZE), keepType = type.value || 'continents';
    sel.replaceChildren(...CONFIG.MAP_SIZES.map((s) => el('option', { value: s, textContent: t(`size.${s}`) })));
    type.replaceChildren(...MAP_TYPES.map((m) => el('option', { value: m.id, textContent: t(`mapType.${m.id}`) })));
    sel.value = keepSize; type.value = keepType;
  }

  openNewWorld() {
    this.closeAll();
    $('nwName').value = t('new.defaultName');
    $('nwSeed').value = randomSeed();
    $('nwSea').value = CONFIG.SEA_SLIDER_DEFAULT;
    this.open('newWorld');
  }

  async openLoad() {
    this.closeAll();
    const list = $('slotList');
    let slots = [];
    try { slots = await listSlots(); } catch (e) { console.error(e); }
    list.replaceChildren(...(slots.length ? slots.map(({ slot, meta }) => {
      const b = el('button', { textContent: t('load.load'), className: 'primary' });
      b.addEventListener('click', () => { this.closeAll(); this.game.load(slot); });
      return el('li', {}, el('img', { src: meta.thumbnail, alt: '' }),
        el('div', { className: 'meta' }, el('b', { textContent: slot }), el('small', { textContent: t('load.info', { year: meta.year, size: meta.size, when: new Date(meta.savedAt).toLocaleString(getLanguage()) }) })), b);
    }) : [el('li', { textContent: t('load.empty') })]));
    this.open('loadDialog');
  }

  openPhylogeny() {
    this.closeAll();
    renderPhylogeny(this.game.world, $('phyloList'));
    this.open('phyloDialog');
  }

  openSave() {
    this.closeAll();
    $('saveSlot').value = this.game.slot || this.game.world.name;
    this.open('saveDialog');
    $('saveSlot').select();
  }

  openSettings() {
    this.closeAll();
    const s = this.game.settings;
    $('setLang').value = s.lang; $('setScale').value = Math.round(s.uiScale * 100); $('setScaleOut').textContent = `${Math.round(s.uiScale * 100)}%`;
    $('setEdge').checked = s.edgePan; $('setAutosave').value = s.autosave; $('setBudget').value = s.budget;
    this.open('settingsDialog');
  }

  showError(err) {
    $('errorText').textContent = t('error.text', err);
    this.open('errorDialog');
  }

  loading(key) {
    if (key) { $('loadingText').textContent = t(key); $('loading').classList.remove('hidden'); } else $('loading').classList.add('hidden');
  }

  toast(text) {
    const e = $('toast');
    e.textContent = text;
    e.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => e.classList.add('hidden'), 1800);
  }

  // ---------- F3 overlay ----------
  debug(show, info) {
    const e = $('debug');
    e.classList.toggle('hidden', !show);
    if (!show) return;
    const sys = Object.entries(info.timing).map(([k, v]) => `  ${k.padEnd(10)} ${v.toFixed(3)}`).join('\n');
    e.textContent = `${t('debug.fps')} ${info.fps.toFixed(0)}   ${t('debug.frame')} ${info.frameMs.toFixed(1)} ms   ${t('debug.sim')} ${info.simMs.toFixed(2)} ms\n`
      + `${t('debug.ticks')} ${info.ticks}   ${t('debug.speed')} ${info.effective.toFixed(1)}x / ${info.want}x\n`
      + `${t('debug.chunks')} ${info.chunks}   ${t('debug.entities')} ${this.game.world?.people?.length || 0}   seed ${info.seed}   tick ${info.tick}\n`
      + `zoom ${info.zoom.toFixed(2)}   tile ${info.tile}\n${t('debug.systems')}:\n${sys}`;
  }
}


// Seeds typed by people read better as words; UI randomness is not simulation randomness.
function randomSeed() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0] % 1000000);
}

// Feed entries keep raw keys (season index...) so they re-translate when the language changes.
function localizeParams(p) {
  const out = { ...p };
  if ('season' in p) out.season = t(`season.${p.season}`);
  if ('cause' in p) out.cause = t(`cause.${p.cause}`);
  if ('stage' in p) out.stage = t(`stage.${p.stage}`);
  if ('what' in p) out.what = t(`building.${p.what}`);
  if ('tool' in p) out.tool = t(`tool.${p.tool}`);
  if ('age' in p) out.age = t(`age.${p.age}`);
  if ('name' in p && 'age' in p) out.name = t(`ageName.${p.age}.${p.name}`);
  return out;
}
