// Sky and effects drawn every frame over the cached map (section 21): pixel clouds with their
// shadows and rain, snow, hail or locust swarms; flickering flames, smoke and lava glow; lightning
// bolts and flashes; the day and night tint with dawn and dusk colours, moonlight and the glow of
// fires and lava at night; comets, meteors, eclipses and earthquake shake.
import { CONFIG } from './config.js';
import { CLOUD_TYPES } from './data.js';
import { hash2 } from './rng.js';
import { TICKS_PER_HOUR } from './world.js';
import { latitude } from './worldgen.js';
import { sun, moonPhase, ageOf } from './climate.js';

const TYPE = Object.fromEntries(CLOUD_TYPES.map((c) => [c.id, c]));
const PRECIP = { rain: 'rain', storm: 'rain', hail: 'hail', snow: 'snow', life_rain: 'life', acid_rain: 'acid', blood_rain: 'blood', dry_storm: null, fog: null };
const PRECIP_COLOR = { rain: 'rgba(170,200,235,0.7)', hail: 'rgba(240,248,255,0.9)', snow: 'rgba(255,255,255,0.9)', life: 'rgba(140,255,170,0.8)', acid: 'rgba(200,230,60,0.8)', blood: 'rgba(200,30,40,0.8)' };

export class Sky {
  constructor(renderer) { this.r = renderer; this.reset(); }

  reset() { this.flashes = []; this.shakeUntil = 0; this.sprites = new Map(); }

  lightning(e) { this.flashes.push({ x: e.x, y: e.y, t: performance.now(), seed: (e.x * 31 + e.y * 17) | 0 }); }
  quake() { this.shakeUntil = performance.now() + CONFIG.QUAKE_SHAKE_MS; }
  shake(now) {
    if (now > this.shakeUntil) return null;
    const k = (this.shakeUntil - now) / CONFIG.QUAKE_SHAKE_MS * CONFIG.QUAKE_SHAKE_PX;
    return [Math.sin(now * 0.09) * k, Math.cos(now * 0.13) * k];
  }

  draw(ctx, camera, now, tx0, ty0, tx1, ty1) {
    const w = this.r.world, scale = camera.scale();
    const inView = (x, y, m = 2) => x >= tx0 - m && y >= ty0 - m && x <= tx1 + m && y <= ty1 + m;
    const lights = [];
    // ---- flames, smoke and lava glow (from the active lists, so the cost follows the fires) ----
    const step = Math.floor(now / 120);
    for (const i of w.state.fires) {
      const x = i % w.size, y = (i / w.size) | 0;
      if (!inView(x, y)) continue;
      lights.push([x, y, 1]);
      if (scale < 3) continue;
      const [sx, sy] = camera.tileToScreen(x, y), px = scale / CONFIG.TILE_PX;
      for (let k = 0; k < 4; k++) {
        const h = hash2(i, step, k);
        ctx.fillStyle = k % 2 ? '#ffd23f' : '#ff6b1a';
        ctx.fillRect(sx + (h % 7) * px, sy + ((h >>> 4) % 5 + 2) * px - ((step + k) % 3) * px, px * 1.5, px * 2);
      }
      ctx.fillStyle = 'rgba(80,80,80,0.35)';
      const s = hash2(i, step >> 2, 9);
      ctx.fillRect(sx + (s % 6) * px, sy - ((step % 8) + 2) * px, px * 2, px * 2);
    }
    for (const i of w.state.lava) {
      const x = i % w.size, y = (i / w.size) | 0;
      if (!inView(x, y)) continue;
      lights.push([x, y, 1.3]);
      const [sx, sy] = camera.tileToScreen(x, y);
      ctx.fillStyle = `rgba(255,150,40,${0.12 + 0.1 * Math.sin(now / 300 + i)})`;
      ctx.fillRect(sx, sy, scale, scale);
    }
    for (const v of w.volcanoes) if (inView(v.x, v.y)) lights.push([v.x, v.y, 0.8]);
    // ---- clouds: shadows, then bodies, then what falls from them ----
    const c = w.state.climate, hours = (w.tick % CONFIG.WEATHER_EVERY_TICKS) / TICKS_PER_HOUR; // smooth drift between weather steps
    const dx = Math.cos(c.windDir) * c.windSpeed * hours, dy = Math.sin(c.windDir) * c.windSpeed * hours;
    const clouds = w.state.clouds.filter((cl) => inView(cl.x + dx, cl.y + dy, cl.r + 2));
    const thin = Math.max(0.3, Math.min(1, 1 - (scale - 14) / 26)); // close up clouds thin out, so you see the town under them
    for (const pass of ['shadow', 'body', 'precip']) {
      for (const cl of clouds) {
        const ct = TYPE[cl.type], x = cl.x + dx, y = cl.y + dy;
        const fade = Math.max(0, Math.min(1, cl.age, cl.life - cl.age));
        if (cl.type === 'locusts') { if (pass === 'precip') this.swarm(ctx, camera, cl, x, y, now); continue; }
        if (pass === 'precip') { if (PRECIP[cl.type] && scale >= 2) this.precip(ctx, camera, cl, x, y, now, PRECIP[cl.type]); continue; }
        if (pass === 'shadow' && cl.type === 'fog') continue;
        const sprite = this.sprite(cl, ct);
        const off = pass === 'shadow' ? CONFIG.CLOUD_SHADOW_TILES : 0;
        const [sx, sy] = camera.tileToScreen(x - cl.r - 1 + off, y - cl.r - 1 + off);
        ctx.globalAlpha = (pass === 'shadow' ? 0.22 : cl.type === 'fog' ? 0.5 : 0.82) * fade * thin;
        ctx.drawImage(pass === 'shadow' ? sprite.shadow : sprite.body, Math.floor(sx), Math.floor(sy), Math.ceil((cl.r * 2 + 3) * scale), Math.ceil((cl.r * 2 + 3) * scale));
        ctx.globalAlpha = 1;
      }
    }
    // ---- lightning ----
    this.flashes = this.flashes.filter((f) => now - f.t < CONFIG.LIGHTNING_MS);
    for (const f of this.flashes) {
      if (!inView(f.x, f.y, 4)) continue;
      const a = 1 - (now - f.t) / CONFIG.LIGHTNING_MS;
      // the bolt only: no white flash over the whole screen
      ctx.strokeStyle = `rgba(255,255,230,${a})`;
      ctx.lineWidth = Math.max(1.5, scale / 4);
      ctx.beginPath();
      let [bx, by] = camera.tileToScreen(f.x + 0.5, f.y - 14);
      const [ex, ey] = camera.tileToScreen(f.x + 0.5, f.y + 0.5);
      ctx.moveTo(bx, by);
      for (let k = 1; k <= 8; k++) {
        const h = hash2(f.seed, k, 3);
        bx = bx + (ex - bx) / (9 - k) + ((h % 21) - 10) * scale * 0.12;
        by = by + (ey - by) / (9 - k);
        ctx.lineTo(k === 8 ? ex : bx, k === 8 ? ey : by);
      }
      ctx.stroke();
    }
    // ---- day and night ----
    const midLat = latitude(Math.max(0, Math.min(w.size - 1, Math.round(camera.y))), w.size);
    const s = sun(w, midLat, w.tick), age = ageOf(w);
    const moon = 1 - Math.abs(moonPhase(w.tick) - 0.5) * 2; // 1 at full moon
    let dark = (1 - s.light) * CONFIG.NIGHT_DARKNESS * (1 - CONFIG.MOONLIGHT * moon) / age.nightLight;
    if (w.state.timers.solar_eclipse > w.tick) dark = Math.max(dark, CONFIG.ECLIPSE_DARKNESS);
    dark = CONFIG.ALWAYS_DAY ? 0 : Math.min(0.88, dark); // the map is always shown in daylight (the clock still runs)
    if (!CONFIG.ALWAYS_DAY && (s.phase === 'dawn' || s.phase === 'dusk')) {
      ctx.fillStyle = `rgba(255,130,60,${0.16 * (1 - Math.abs(s.light - 0.5) * 2)})`;
      ctx.fillRect(0, 0, camera.viewW, camera.viewH);
    }
    if (dark > 0.01) {
      ctx.fillStyle = `rgba(6,10,34,${dark})`;
      ctx.fillRect(0, 0, camera.viewW, camera.viewH);
      if (dark > 0.12 && lights.length) {
        // one glow per 3x3-tile cell, so a big fire glows like a fire and not like the sun
        const cells = new Map();
        for (const l of lights) { const key = ((l[1] / 3) | 0) * 100000 + ((l[0] / 3) | 0); if (!cells.has(key)) cells.set(key, l); }
        ctx.globalCompositeOperation = 'lighter';
        const R = Math.max(6, scale * 3);
        for (const [x, y, k] of [...cells.values()].slice(0, CONFIG.MAX_NIGHT_LIGHTS)) {
          const [lx, ly] = camera.tileToScreen(x + 0.5, y + 0.5);
          const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, R * k);
          g.addColorStop(0, `rgba(255,140,50,${CONFIG.NIGHT_GLOW * dark})`);
          g.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = g;
          ctx.fillRect(lx - R * k, ly - R * k, R * k * 2, R * k * 2);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    // ---- comet (an omen in the night sky) and meteors ----
    if (w.state.timers.comet > w.tick && dark > 0.2) {
      const hx = camera.viewW * 0.72, hy = camera.viewH * 0.2;
      const g = ctx.createLinearGradient(hx, hy, hx - 220, hy - 90);
      g.addColorStop(0, 'rgba(230,245,255,0.9)'); g.addColorStop(1, 'rgba(230,245,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - 220, hy - 90); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(hx - 3, hy - 3, 6, 6);
    }
    if (w.state.timers.meteor > w.tick && w.state.lastMeteor) {
      const [mx, my] = camera.tileToScreen(w.state.lastMeteor[0] + 0.5, w.state.lastMeteor[1] + 0.5);
      ctx.strokeStyle = 'rgba(255,200,120,0.9)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(mx - 160, my - 200); ctx.lineTo(mx, my); ctx.stroke();
    }
  }

  // Pixel cloud: union of a few discs on a grid of half tiles, cached per type, size and shape.
  sprite(cl, ct) {
    const key = `${cl.type}:${cl.r}:${cl.seed % 6}`;
    let sp = this.sprites.get(key);
    if (sp) return sp;
    const cells = (cl.r * 2 + 3) * 2, mid = cells / 2, R = cl.r * 2;
    // puffs spread along an elongated band, smaller toward the ends: cumulus-like, not a ball
    const blobs = [];
    for (let k = 0; k < 10; k++) {
      const h = hash2(cl.seed % 6, cl.r, k);
      const along = (((h % 1000) / 1000) * 2 - 1) * R * 0.75, across = ((((h >>> 10) % 1000) / 1000) * 2 - 1) * R * 0.3;
      const size = R * (0.22 + ((h >>> 20) % 30) / 100) * (1 - Math.abs(along) / (R * 1.2));
      blobs.push([mid + along, mid + across, size]);
    }
    const make = (color) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = cells;
      const g = cv.getContext('2d');
      for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
        let inside = 0;
        for (const [bx, by, br] of blobs) inside = Math.max(inside, 1 - Math.hypot(x - bx, y - by) / br);
        if (inside <= 0) continue;
        const top = (mid - y) / cells * 0.3; // lighter tops, darker bellies
        g.fillStyle = color(Math.min(1, inside * 2.2), top);
        g.fillRect(x, y, 1, 1);
      }
      return cv;
    };
    const base = ct.color, rr = parseInt(base.slice(1, 3), 16), gg = parseInt(base.slice(3, 5), 16), bb = parseInt(base.slice(5, 7), 16);
    sp = {
      body: make((inside, top) => { const k = 1 + top - ct.dark * 0.3 * (1 - inside); return `rgba(${Math.min(255, rr * k) | 0},${Math.min(255, gg * k) | 0},${Math.min(255, bb * k) | 0},${inside > 0.15 ? 1 : 0.6})`; }),
      shadow: make((inside) => `rgba(0,0,0,${inside > 0.15 ? 1 : 0.5})`),
    };
    this.sprites.set(key, sp);
    return sp;
  }

  precip(ctx, camera, cl, x, y, now, kind) {
    const n = Math.min(CONFIG.MAX_DROPS_PER_CLOUD, Math.round(cl.r * cl.r * 0.35));
    const scale = camera.scale(), fall = kind === 'snow' ? 1600 : kind === 'hail' ? 500 : 420;
    ctx.strokeStyle = ctx.fillStyle = PRECIP_COLOR[kind];
    ctx.lineWidth = 1;
    for (let k = 0; k < n; k++) {
      const h = hash2(cl.id, k, 77);
      const a = (h % 628) / 100, d = Math.sqrt(((h >>> 10) % 1000) / 1000) * cl.r;
      const phase = ((now / fall) + ((h >>> 20) % 100) / 100) % 1;
      const [sx, sy] = camera.tileToScreen(x + Math.cos(a) * d, y + Math.sin(a) * d - 2 + phase * 2);
      if (kind === 'snow' || kind === 'hail' || kind === 'life') ctx.fillRect(sx, sy, kind === 'hail' ? 3 : 2, kind === 'hail' ? 3 : 2);
      else { ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 2, sy + Math.max(4, scale * 0.6)); ctx.stroke(); }
    }
  }

  swarm(ctx, camera, cl, x, y, now) {
    const n = Math.min(CONFIG.MAX_DROPS_PER_CLOUD * 2, Math.round(cl.r * cl.r * 0.8));
    ctx.fillStyle = 'rgba(40,36,20,0.85)';
    const t = now / 200;
    for (let k = 0; k < n; k++) {
      const h = hash2(cl.id, k, 55);
      const a = (h % 628) / 100 + t * (k % 2 ? 0.3 : -0.3), d = Math.sqrt(((h >>> 10) % 1000) / 1000) * cl.r;
      const [sx, sy] = camera.tileToScreen(x + Math.cos(a) * d, y + Math.sin(a) * d);
      ctx.fillRect(sx, sy, 2, 2);
    }
  }
}
