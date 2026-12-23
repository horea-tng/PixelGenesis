// Natural disasters and the Destruction tab (section 20): what the pointer does with a disaster, a bomb or something
// poured. A bomb falls from the sky where you click and goes off when it lands, dragging drops a row of them; a quake,
// a wave or a tornado starts where you click; fire, lava, acid, frost, water and the plague are poured with the brush,
// and the ray burns, for as long as the button is held. The harm itself is in disasters.js, the picture in fx.js.
import { CONFIG } from './config.js';
import { DESTRUCTION_TOOLS, BLASTS } from './data.js';
import { spawnCloud } from './weather.js';
import { blackHole, blast, lightning, meteorShower, pour, quake, ray, strikeWorld, tornado, tsunami } from './disasters.js';
import { drop, setBeam } from './fx.js';
import { t } from './i18n.js';

const TOOL = new Map(DESTRUCTION_TOOLS.map((x) => [x.id, x]));
export const isDisasterTool = (id) => TOOL.has(id) && TOOL.get(id).kind !== 'action';
export const strikes = (id) => TOOL.get(id)?.kind === 'action';

export class DisasterHand {
  constructor(game) { this.g = game; this.at = null; }
  pours(id) { return TOOL.get(id).kind === 'brush'; }
  // The circle around the pointer: what the blast will reach.
  radius(id) { const d = TOOL.get(id); return d.r ?? (d.blast ? BLASTS[d.blast].r : d.cloud ? 8 : 1); }

  start(id, x, y) { this.tool = TOOL.get(id); this.at = [x, y]; this.last = 0; this.once(x, y); this.hold(performance.now(), x, y); }
  move(x, y) {
    const d = this.tool; if (!this.at || !d) return;
    const far = Math.hypot(x - this.at[0], y - this.at[1]);
    if (d.kind === 'brush' || d.kind === 'beam') this.hold(performance.now(), x, y);
    else if (d.gap || d.cloud) { if (far >= (d.gap || CONFIG.CLOUD_STAMP_SPACING)) { this.at = [x, y]; this.once(x, y); } }
  }
  end() { this.at = null; setBeam(null); }

  // Once per click, and once more every so far along a drag.
  once(x, y) {
    const { g, tool: d } = this, w = g.world, bus = g.bus, here = (fn) => () => { if (g.world === w) fn(); };
    if (d.cloud) return spawnCloud(w, d.cloud, x, y, bus, true);
    if (d.split) { // it opens in the air
      return drop({ art: d.id, x, y, ms: d.fall, high: 16, land: here(() => { for (let k = 0; k < d.split; k++) { const a = k * 2.4, r = d.r * Math.sqrt((k + 0.5) / d.split), bx = Math.round(x + Math.cos(a) * r), by = Math.round(y + Math.sin(a) * r); drop({ art: 'bomb', x: bx, y: by, ms: 130 + k * 45, high: 3, land: here(() => blast(w, bx, by, d.blast, bus)) }); } }) });
    }
    if (d.blast) return drop({ art: d.id, x, y, ms: d.fall, high: d.blast.endsWith('_bomb') ? 26 : 16, slant: d.id === 'meteor' ? 0.7 : 0, land: here(() => blast(w, x, y, d.blast, bus)) });
    if (d.id === 'quake') { quake(w, x, y, d.r, bus); if (w.tiles.height[y * w.size + x] < CONFIG.SEA_LEVEL) tsunami(w, x, y, bus); } // under the sea it lifts a wave
    else if (d.id === 'tsunami') { if (!tsunami(w, x, y, bus)) g.ui.toast(t('toast.noSea')); }
    else if (d.id === 'tornado') tornado(w, x, y);
    else if (d.id === 'lightning') lightning(w, x, y, bus, true);
    else if (d.id === 'meteor_shower') meteorShower(w, x, y, d.r, 14);
    else if (d.id === 'black_hole') blackHole(w, x, y);
  }
  // For as long as the button is down.
  hold(now, x, y) {
    const { g, tool: d } = this; if (!this.at || !d || (d.kind !== 'brush' && d.kind !== 'beam')) return;
    if (d.kind === 'beam') setBeam({ x, y });
    if (now - this.last < CONFIG.TOOL_REPEAT_MS) return;
    this.last = now;
    if (d.kind === 'beam') return ray(g.world, x, y, g.bus);
    const tiles = []; g.tools.brush(x, y, g.brush.size, g.brush.shape, (i) => tiles.push(i));
    pour(g.world, d.id, x, y, g.brush.size, tiles, g.bus);
  }
  // Drought, heat wave, harsh winter: the whole world at once.
  strike(id) { strikeWorld(this.g.world, id, this.g.bus); this.g.bus.emit('disaster', { id, at: null }); }
}
