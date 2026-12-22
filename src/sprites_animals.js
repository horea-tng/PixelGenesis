// Animals and corpses on the map (section 21): the sprites are in sprite_art.js; the
// colours come from the species, shifted by the subspecies tint and the animal's own coat gene.
// The young are drawn smaller, resting and hibernating animals lie down. At low zoom: dots.
import { CONFIG } from './config.js';
import { SPECIES } from './data.js';
import { ex, isAdult } from './animals.js';
import { animalSprite, blit } from './sprite_art.js';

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

// a soft oval shadow under a creature, as every WorldBox unit has
function shadow(ctx, x, y, wdt) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)'; ctx.beginPath(); ctx.ellipse(Math.round(x), Math.round(y), Math.max(2, wdt * 0.38), Math.max(1, wdt * 0.13), 0, 0, Math.PI * 2); ctx.fill();
}
const KG_SCALE = (kg) => Math.max(0.7, Math.min(1.05, 0.62 + Math.log10(kg + 1) * 0.16));

// v: the view (render.js); every animal in it goes into the scene's sorted list.
export function addAnimals(items, v) {
  const { ctx, w, now, scale, px, x0: tx0, y0: ty0, x1: tx1, y1: ty1, animal: selectedId } = v;
  if (!w.animals) return;
  // the dead, WorldBox style: the body tipped on its side, fading as it is eaten; no blood, no bones
  if (scale >= CONFIG.GRAVE_MIN_SCALE) {
    for (const c of w.state.corpses) {
      if (c.x < tx0 - 1 || c.x > tx1 + 1 || c.y < ty0 - 1 || c.y > ty1 + 1) continue;
      const csp = SPECIES[c.sp]; if (!csp) continue;
      const [sx, sy] = v.at(c.x, c.y);
      const left = Math.max(0.15, Math.min(1, c.meat / Math.max(1, c.kg * CONFIG.MEAT_KCAL_PER_KG * 0.5)));
      const [b0, d0, l0] = csp.look, cv = animalSprite(csp.id, { body: b0, dark: d0, light: l0 }, 0, { horns: false, mane: false, lying: true });
      items.push({ y: c.y, draw: () => { ctx.globalAlpha = 0.35 + left * 0.5; shadow(ctx, sx, sy, cv.width * px * KG_SCALE(csp.kg) * 0.72); blit(ctx, cv, sx, sy, px * KG_SCALE(csp.kg) * 0.72, (c.id & 1) === 1, true); ctx.globalAlpha = 1; } });
    }
  }
  for (const a of w.animals) {
    if (!a.alive || a.x < tx0 - 1 || a.x > tx1 + 1 || a.y < ty0 - 1 || a.y > ty1 + 1) continue;
    if (a.st === 'hide') continue; // down the burrow: out of sight
    const [sx, sy] = v.at(a.x, a.y), sp = SPECIES[a.sp], c = colours(w, a);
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
    const hw = cv.width * k / scale / 2;
    items.push({ y: a.y, draw: () => { shadow(ctx, sx + dx, sy, cv.width * k); blit(ctx, cv, sx + dx, sy + dy, k, a.dir < 0); }, x0: a.x - hw, y0: a.y - cv.height * k / scale, x1: a.x + hw, y1: a.y, a: CONFIG.TREE_FRONT_ALPHA });
    if (a.id === selectedId) v.over.push(() => { ctx.strokeStyle = '#ffff66'; ctx.lineWidth = 1; ctx.strokeRect(sx - cv.width * k / 2 - k, sy - (cv.height + 1) * k, cv.width * k, cv.height * k); });
  }
}
