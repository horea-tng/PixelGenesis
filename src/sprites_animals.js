// Pixel sprites for animals, corpses and bones (section 21). Each species row picks a shape; the
// colours come from the species, shifted by the subspecies tint and the animal's own coat gene.
// The young are drawn smaller, resting and hibernating animals lie down. At low zoom: dots.
import { CONFIG } from './config.js';
import { SPECIES } from './data.js';
import { ex, isAdult } from './animals.js';
import { animalSprite, blit } from './sprite_art.js';
import { TICKS_PER_HOUR } from './world.js';

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const shade = (c, f) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * f)))).join(',')})`;
const LOOK = SPECIES.map((s) => s.look.map(rgb));

// Colours of one animal, cached (genes and subspecies do not change).
function colours(w, a) {
  if (a._col && a._col.sp === a.sp) return a._col;
  const sub = w.state.subs.find((s) => s.id === a.sub);
  const f = 1 + (sub ? sub.hue / 200 : 0) - (ex(a, 'hue') - 0.5) * 0.9; // dark coat gene: darker
  const L = LOOK[a.sp];
  a._col = { sp: a.sp, body: shade(L[0], f), dark: shade(L[1], f), light: shade(L[2], Math.min(1.1, f)) };
  return a._col;
}

// Shapes: pixel grids facing right, feet on the bottom row. b body, d dark, l light, a antler or
// horn (light, males only for antlers), m mane (male lions). The last `legs` rows are legs: a lying
// animal is drawn without them.
const GRIDS = {
  small: { legs: 1, rows: ['...bb.', '...bb.', '.bbbbd', 'lbbbb.', '.d..d.'] },
  rat: { legs: 1, rows: ['....d.', '.bbbbb', 'dbbbb.', '.d..d.'] },
  deer: { legs: 2, rows: ['......a.a', '......aa.', '.......bb', '......bbd', 'lbbbbbbb.', '.bbbbbbb.', '.d.d..d.d', '.d.d..d.d'] },
  sheep: { legs: 1, rows: ['.......a', '......dd', 'lllllldd', 'lllllll.', '.llllll.', '.d.d.d.d'] },
  big: { legs: 2, rows: ['........ab', '........bb', '.......bbd', 'bbbbbbbbb.', 'bbbbbbbbb.', 'dbbbbbbbb.', '.d.d...d.d', '.d.d...d.d'] },
  boar: { legs: 1, rows: ['.ddddd...', 'dbbbbbbbb', 'dbbbbbbbl', '.d.d..d.d'] },
  dog: { legs: 1, rows: ['......d.', '......bb', 'd.....bbd', 'dbbbbbb.', '.blllbb.', '.d.d.d.d'] },
  fox: { legs: 1, rows: ['......d.', '......bb', 'b.....bbd', 'lbbbbbb.', '.blllbb.', '.d.d.d.d'] },
  bear: { legs: 1, rows: ['......d..', '.....bbb.', '.bbbbbbbd', 'bbbbbbbb.', 'bbbbbbbb.', 'dd.dd.dd.'] },
  cat: { legs: 1, rows: ['.......mm.', '......mbb.', 'd.....mbbd', 'bbbbbbbbb.', '.bbbbbbbb.', '.d.d...d.d'] },
};
const shapeOf = (sp) => (sp.id === 'rat' ? 'rat' : sp.id === 'fox' ? 'fox' : sp.shape);

const KILL_FX_TICKS = TICKS_PER_HOUR * 3; // blood flies for the first game hours after a kill
// A pixel exclamation mark over an animal: red for a chase, orange for stalking, white for fleeing.
function badge(ctx, x, y, px, col) {
  const u = Math.max(2, Math.round(px)), X = Math.round(x - u / 2), Y = Math.round(y - u * 5);
  ctx.fillStyle = '#1b1410'; ctx.fillRect(X - u, Y - u, u * 3, u * 6);
  ctx.fillStyle = col; ctx.fillRect(X, Y, u, u * 3); ctx.fillRect(X, Y + u * 4, u, u);
}
const KG_SCALE = (kg) => Math.max(0.55, Math.min(1.25, 0.5 + Math.log10(kg + 1) * 0.28));

export function drawAnimals(ctx, w, camera, now, tx0, ty0, tx1, ty1, selectedId) {
  if (!w.animals) return;
  const scale = camera.scale(), px = scale / CONFIG.TILE_PX;
  // corpses under the living: the dead animal on its side, darker, in a pool of blood that dries
  // as the meat is eaten; a fresh kill sprays blood for the first game hours
  if (scale >= CONFIG.GRAVE_MIN_SCALE) {
    for (const c of w.state.corpses) {
      if (c.x < tx0 - 1 || c.x > tx1 + 1 || c.y < ty0 - 1 || c.y > ty1 + 1) continue;
      const [sx, sy] = camera.tileToScreen(c.x, c.y), csp = SPECIES[c.sp], age = w.tick - c.t;
      const left = Math.max(0.15, Math.min(1, c.meat / Math.max(1, c.kg * CONFIG.MEAT_KCAL_PER_KG * 0.5)));
      const r = px * Math.max(2.5, Math.min(7, Math.log2(c.kg + 1) * 1.3)) * (0.6 + left * 0.4);
      ctx.fillStyle = 'rgba(120, 18, 16, 0.75)'; ctx.beginPath(); ctx.ellipse(sx + px, sy, r, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      if (csp) {
        const [b0, d0, l0] = csp.look, dim = (h) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.62)).join(',')})`;
        // on its back, legs up
        const cv = animalSprite(csp.id, { body: dim(b0), dark: dim(d0), light: dim(l0) }, 0, { horns: false, mane: false, lying: false }), kk = px * KG_SCALE(c.kg) * 0.72;
        const ww = Math.round(cv.width * kk), hh = Math.round(cv.height * kk);
        ctx.save(); ctx.imageSmoothingEnabled = false; ctx.translate(Math.round(sx), Math.round(sy - hh + kk * 2)); ctx.scale((c.id & 1) ? -1 : 1, -1);
        ctx.drawImage(cv, Math.round(-ww / 2), -hh, ww, hh); ctx.restore();
      }
      if (age < KILL_FX_TICKS) { // a fresh kill: drops fly out and fall
        const f = age / KILL_FX_TICKS;
        ctx.fillStyle = '#b8201a';
        for (let k = 0; k < 9; k++) {
          const ang = (k / 9) * Math.PI * 2 + c.id, d = px * (2 + f * 7) * (0.6 + ((c.id * 7 + k * 13) % 5) / 8);
          ctx.fillRect(Math.round(sx + Math.cos(ang) * d), Math.round(sy - px * 2 * (1 - f) + Math.sin(ang) * d * 0.5 - Math.sin(f * Math.PI) * px * 3), Math.ceil(px), Math.ceil(px));
        }
      }
    }
    for (const b of w.state.bones) {
      if (b.x < tx0 - 1 || b.x > tx1 + 1 || b.y < ty0 - 1 || b.y > ty1 + 1) continue;
      const [sx, sy] = camera.tileToScreen(b.x + 0.5, b.y + 0.5);
      ctx.fillStyle = '#e6dfd2'; ctx.fillRect(Math.floor(sx - px * 1.5), Math.floor(sy), Math.ceil(px * 3), Math.ceil(px)); ctx.fillRect(Math.floor(sx), Math.floor(sy - px), Math.ceil(px), Math.ceil(px * 3));
    }
  }
  for (const a of w.animals) {
    if (!a.alive || a.x < tx0 - 1 || a.x > tx1 + 1 || a.y < ty0 - 1 || a.y > ty1 + 1) continue;
    if (a.st === 'hide') { // down the burrow: the hole, and now and then the ears peeking out
      if (scale >= CONFIG.GRAVE_MIN_SCALE) {
        const [hx, hy] = camera.tileToScreen(a.home[0] + 0.5, a.home[1] + 0.5), u = Math.ceil(px);
        ctx.fillStyle = '#3a2a1c'; ctx.beginPath(); ctx.ellipse(hx, hy, u * 3, u * 1.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#120c08'; ctx.beginPath(); ctx.ellipse(hx, hy, u * 2, u, 0, 0, Math.PI * 2); ctx.fill();
        if (Math.sin(now / 500 + a.id) > 0.5) { ctx.fillStyle = colours(w, a).body; ctx.fillRect(hx - u, hy - u * 3, u, u * 2); ctx.fillRect(hx + u * 0.5, hy - u * 3, u, u * 2); }
      }
      continue;
    }
    const [sx, sy] = camera.tileToScreen(a.x, a.y), sp = SPECIES[a.sp], c = colours(w, a);
    if (scale < CONFIG.PERSON_DOT_SCALE) {
      ctx.fillStyle = a.id === selectedId ? '#ffff66' : c.body;
      ctx.fillRect(Math.floor(sx), Math.floor(sy), sp.kg > 50 ? 2 : 1, sp.kg > 50 ? 2 : 1);
      continue;
    }
    // authored sprite (sprite_art.js): outlined, two walking frames, lying animals fold their legs;
    // hunters and fleeing animals run with faster strides
    const young = !isAdult(w, a), k = px * KG_SCALE(sp.kg) * 0.72 * (young ? 0.65 : 1), male = a.sex === 'M' && !young;
    const running = a.st === 'flee' || (a.st === 'hunt' && a.sprint);
    const lying = a.st === 'rest' || a.st === 'hibernate', frame = a.mv && (Math.floor(now / (running ? 70 : 140) + a.id) & 1) ? 1 : 0;
    const cv = animalSprite(sp.id, c, frame, { horns: sp.antlers ? male : !!sp.horns && !young, mane: sp.id === 'horse' || (male && sp.shape === 'cat'), lying });
    let dx = 0, dy = 0;
    const prey = a.st === 'hunt' ? w.abyId?.get(a.tgt) : null;
    if (prey && Math.hypot(prey.x - a.x, prey.y - a.y) < 1.6) { // lunging at the prey
      const l = Math.sin(now / 60 + a.id) > 0 ? 1 : 0, ang = Math.atan2(prey.y - a.y, prey.x - a.x);
      dx = Math.cos(ang) * l * px * 2; dy = Math.sin(ang) * l * px * 2 - l * px;
    }
    if (a.st === 'eat' && Math.abs(Math.sin(now / 180 + a.id)) > 0.6) dy += px; // head down, tearing
    const nod = (a.st === 'graze' || a.st === 'drink') && Math.sin(now / 420 + a.id * 1.7) > -0.2; // head down to the grass or the water
    if (nod) dy += px;
    if (a.st === 'idle' && !a.mv && Math.sin(now / 900 + a.id * 2.3) > 0.85) dy -= px; // looks up and around
    if (running && a.mv) { // dust kicked up behind
      ctx.fillStyle = 'rgba(225, 210, 180, 0.7)';
      for (let j = 0; j < 2; j++) { const t = ((now / 90 + a.id + j * 3) % 6) / 6; ctx.fillRect(Math.round(sx - (a.dir < 0 ? -1 : 1) * px * (4 + t * 6)), Math.round(sy - px * (1 + t * 2) - j * px), Math.ceil(px * (1.5 - t)), Math.ceil(px * (1.5 - t))); }
    }
    blit(ctx, cv, sx + dx, sy + dy, k, a.dir < 0);
    const ox = sx - (cv.width * k) / 2, oy = sy - cv.height * k, wdt = cv.width - 2, rows = { length: cv.height - 2 };
    if (scale >= CONFIG.GRAVE_MIN_SCALE) { // from a middle zoom, like the corpses
      if (a.st === 'hunt') badge(ctx, sx, oy - px * 2, px, a.sprint ? '#e8382c' : '#c87a2a'); // stalking, then the chase
      else if (a.st === 'flee') badge(ctx, sx, oy - px * 2, px, '#ffffff');
      const fx = sx + (a.dir < 0 ? -1 : 1) * cv.width * k * 0.42, fy = sy - px; // in front of the muzzle
      if (a.st === 'graze' && nod && (Math.floor(now / 260 + a.id) % 3) === 0) { ctx.fillStyle = '#7cc84a'; ctx.fillRect(Math.round(fx), Math.round(fy - px * 2), Math.ceil(px), Math.ceil(px)); ctx.fillRect(Math.round(fx + px * 2), Math.round(fy - px), Math.ceil(px), Math.ceil(px)); }
      if (a.st === 'drink' && nod) { const r = px * (1 + ((now / 120 + a.id) % 8) / 2); ctx.strokeStyle = 'rgba(200, 235, 255, 0.8)'; ctx.lineWidth = Math.max(1, px * 0.6); ctx.beginPath(); ctx.ellipse(fx, fy + px, r, r * 0.45, 0, 0, Math.PI * 2); ctx.stroke(); }
      if ((a.st === 'rest' || a.st === 'hibernate') && (Math.floor(now / 700 + a.id) % 4) === 0) { ctx.fillStyle = '#ffffff'; ctx.font = `bold ${Math.round(px * 3)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('z', sx + px * 3, oy - px * (1 + ((now / 700) % 1) * 2)); }
      if (a.st === 'eat' && (Math.floor(now / 200 + a.id) % 3) === 0) { ctx.fillStyle = '#b8201a'; ctx.fillRect(Math.round(sx + (a.dir < 0 ? -1 : 1) * px * 4), Math.round(sy - px * 3), Math.ceil(px), Math.ceil(px)); }
    }
    if (a.id === selectedId) { ctx.strokeStyle = '#ffff66'; ctx.lineWidth = 1; ctx.strokeRect(ox - k, oy - k, (wdt + 2) * k, (rows.length + 2) * k); }
  }
}
