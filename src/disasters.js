// Disasters and weapons (sections 2 and 20): what they do to the land, the houses and the living. The sky
// throws them by itself (events.js), the player through the Nature and Destruction tabs (disaster_tools.js); both call the
// same functions here, so a natural earthquake and yours are the same earthquake. What takes time (a quake, a
// wave, a whirlwind, rocks in the air, a volcano) is a row of world.state.hazards or of world.volcanoes that the
// system below moves on every tick, so it is saved with the world and always runs the same way from one seed.
// What it looks like is in fx.js and disaster_art.js.
import { CONFIG } from './config.js';
import { BLASTS, BIOMES, MINERAL } from './data.js';
import { WATER, DECAL, PAINT, DIRS, TICKS_PER_DAY, around, reshaped, touch, markChunk } from './world.js';
import { alive, kill } from './entities.js';
import { hurt, infect, healthOf } from './body.js';
import { runFrom } from './ai.js';
import { addMoodlet, emote } from './mind.js';
import { killAnimal } from './animals.js';
import { ignite, addLava } from './fire.js';
import { addFlood } from './water.js';
import { spawnCloud } from './weather.js';
import { walkable } from './path.js';
import { buildingsNear, damage, setAlight, standing, tearUp } from './town.js';
import { hitShips, fleet, lose } from './trade.js';

const SEA = CONFIG.SEA_LEVEL, TAU = Math.PI * 2;
const inside = (w, x, y) => x >= 0 && y >= 0 && x < w.size && y < w.size;
const at = (w, x, y) => (y | 0) * w.size + (x | 0);
const dry = (w, i) => w.tiles.height[i] >= SEA && w.tiles.waterType[i] !== WATER.FRESH;

// ---------- the living ----------
// Everyone within r tiles of (x, y), the nearest hit hardest: fn(person, animal, closeness 0..1), one of the two null.
function living(w, x, y, r, fn) {
  for (let k = (w.people?.length || 0) - 1; k >= 0; k--) { const p = w.people[k]; if (!p) continue; const d = Math.hypot(p.x - x - 0.5, p.y - y - 0.5); if (d <= r) fn(p, null, 1 - d / r); }
  for (const a of w.animals || []) { if (!a.alive) continue; const d = Math.hypot(a.x - x - 0.5, a.y - y - 0.5); if (d <= r) fn(null, a, 1 - d / r); }
}
// Strike them: `deadly` is the chance to die right at the centre; who lives through it is wounded.
function strike(w, x, y, r, deadly, cause, bus, type = 'burn') {
  const rng = w.rng;
  living(w, x, y, r, (p, a, k) => {
    const dies = rng.float() < deadly * Math.min(1, k * 1.7);
    if (a) { if (dies || rng.float() < deadly * k * 0.5) killAnimal(w, a, cause, bus); return; }
    if (dies) kill(w, p, cause, null, bus); else hurt(w, p, 15 + 75 * k * rng.range(0.6, 1.2), type, cause, bus);
  });
}
// Something that hurts for as long as you stand in it (acid, frost, poured fire): one wound every few ticks at most.
export function scald(w, x, y, r, chance, sev, type, cause, bus) {
  living(w, x, y, r, (p, a) => {
    if (w.rng.float() > chance) return;
    if (a) { if (w.rng.float() < 0.4) killAnimal(w, a, cause, bus); } else if (w.tick - p.hurt > CONFIG.SCALD_TICKS) hurt(w, p, w.rng.range(...sev), type, cause, bus);
  });
}
// Everyone near drops everything and runs.
export function panic(w, x, y, r) {
  for (const p of w.people || []) if (p.age >= 3 && !p.ai.carriedBy && Math.hypot(p.x - x, p.y - y) <= r && healthOf(p) > CONFIG.DOWNED_HEALTH) runFrom(w, p, x, y, 12, 'saw_disaster');
}

// ---------- the ground ----------
// Burnt bare: what grew here is gone.
function scorch(w, i, decal = DECAL.ASH) {
  const t = w.tiles;
  if (t.height[i] < SEA) return;
  t.vegDensity[i] = 0; t.treeAge[i] = 0; t.snow[i] = 0; t.flood[i] = 0; t.decals[i] |= decal;
  touch(w, i);
}
const fell = (w, i, veg = 30) => { const t = w.tiles; if (t.treeAge[i]) { t.treeAge[i] = 0; t.vegDensity[i] = Math.min(t.vegDensity[i], veg); touch(w, i); } };
// Steep ground slides toward its lowest neighbour.
function slump(w, i) {
  const t = w.tiles, s = w.size, x = i % s, y = (i / s) | 0;
  if (x < 1 || y < 1 || x >= s - 1 || y >= s - 1) return;
  let low = i;
  for (let d = 1; d <= 8; d++) { const j = i + DIRS[d][1] * s + DIRS[d][0]; if (t.height[j] < t.height[low]) low = j; }
  const drop = t.height[i] - t.height[low];
  if (drop <= CONFIG.QUAKE_SLIDE_DROP || t.building[i] !== -1 || t.building[low] !== -1) return;
  const move = Math.min(3, drop >> 2);
  t.height[i] -= move; t.height[low] += move;
  fell(w, i, 10); markChunk(w, i); markChunk(w, low);
}
// The nearest tile to (x, y) that passes the test, ring by ring.
function nearest(w, x, y, R, test) {
  for (let r = 0; r <= R; r++) {
    let best = null, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : Math.max(1, 2 * r)) {
      const xx = x + dx, yy = y + dy;
      if (!inside(w, xx, yy) || !test(yy * w.size + xx)) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = [xx, yy]; }
    }
    if (best) return best;
  }
  return null;
}

// ---------- blasts ----------
// Something goes off at (x, y): a row of BLASTS. A crater, fire around it, houses down, whoever is near dead or hurt.
export function blast(w, x, y, kind, bus) {
  const b = BLASTS[kind], t = w.tiles, rng = w.rng, R = b.r, reach = R * (1 + (b.shock || 0.25)), box = Math.ceil(reach) + 1;
  if (!inside(w, x, y)) return;
  const atSea = t.height[at(w, x, y)] < SEA;
  // houses first, while the ground still stands as it was
  buildingsNear(w, x, y, reach, (q, d) => {
    const k = 1 - d / (reach + 0.5);
    if (!damage(w, q, b.power * k * k * rng.range(0.8, 1.25), b.cause === 'fire' ? 'fire' : b.cause === 'lava' ? 'lava' : 'rubble', bus) && rng.float() < b.fire * k * 1.4) setAlight(w, q);
  });
  strike(w, x, y, R * 1.15, b.deadly, b.cause, bus, b.cause === 'blast' ? 'cut' : 'burn'); hitShips(w, x, y, reach + 1, 'bomb', bus);
  around(w, x, y, box, (i, d) => {
    if (t.height[i] < SEA) return;
    const k = 1 - d / (R + 0.5);
    if (k > 0) {
      if (b.dig) {
        t.height[i] = Math.max(b.deep ? 0 : SEA, t.height[i] - Math.round(b.dig * k ** 1.4));
        if (k > 0.12) { scorch(w, i); if (!t.waterType[i]) t.paint[i] = PAINT.CRATER; }
        if (k > 0.2) tearUp(w, i);
        if (k > 0.5 && b.dig > 5) { t.resource[i] = 0; t.resourceAmount[i] = 0; if (t.waterType[i] === WATER.FRESH && b.dig > 8) { t.waterType[i] = WATER.NONE; t.waterDepth[i] = 0; t.waterFlow[i] = 0; } }
      }
      if (b.fuel && rng.float() < b.fire * (b.dig ? 0.6 : 1)) ignite(w, i, b.fuel);
      if (b.lava && d < 1) addLava(w, i, b.lava);
    } else {
      if (b.dig && d <= R + 1.5 && t.building[i] === -1) t.height[i] = Math.min(255, t.height[i] + 1); // the rim
      if (b.shock && rng.float() < 0.75 * (1 - (d - R) / (reach - R + 1))) fell(w, i); // trees lie flat
    }
    if (d > R * 0.5) { t.soilWater[i] = Math.min(t.soilWater[i], CONFIG.HEAT_DRIES_TO); if (rng.float() < b.fire * 0.5) ignite(w, i); }
    if (b.fallout) t.radiation[i] = Math.max(t.radiation[i], Math.round(b.fallout * Math.max(0, 1 - (d / (R * 1.25)) ** 2)));
  });
  if (b.metal && t.height[at(w, x, y)] >= SEA && rng.chance(b.metal)) { const i = at(w, x, y); t.resource[i] = rng.chance(0.2) ? MINERAL.mythril : MINERAL.iron; t.resourceAmount[i] = CONFIG.ORE_AMOUNT_MAX; }
  if (b.dig) reshaped(w, x - box, y - box, x + box, y + box);
  if (R > 3) panic(w, x, y, R * 2 + 8);
  if (bus) bus.emit('blast', { x, y, r: R, kind });
  if (atSea && b.fallout) tsunami(w, x, y, bus, 0.8); // an atom bomb at sea lifts a wave
}

// A bolt at (x, y). sure: the player's, which always burns; those of a storm mostly hit nothing and light dry land only.
export function lightning(w, x, y, bus, sure = false) {
  const t = w.tiles, i = at(w, x, y), rng = w.rng, lit = (sure || t.soilWater[i] < CONFIG.LIGHTNING_DRY_SOIL) && ignite(w, i, sure ? 40 : 0);
  hitShips(w, x, y, 1.6, 'lightning', bus, sure ? 1 : 0.25);
  if (bus) bus.emit('lightning', { x, y, fire: lit });
  const b = standing(w, i);
  if (b && (sure || rng.chance(CONFIG.BOLT_HOUSE)) && !damage(w, b, sure ? 0.4 : 0.1, 'lightning', bus)) setAlight(w, b);
  if (sure) { strike(w, x, y, 1.6, 0.8, 'lightning', bus); fell(w, i); around(w, x, y, 1.5, (j) => { if (rng.chance(0.5)) ignite(w, j, 20); }); panic(w, x, y, 6); }
  else if (rng.chance(CONFIG.BOLT_LIVING)) strike(w, x, y, 1, 0.5, 'lightning', bus);
}

// ---------- what falls from the clouds, and what the player pours ----------
// Acid eats what grows, then the soil, then the houses.
export function corrode(w, i, k, bus) {
  const t = w.tiles;
  if (t.height[i] < SEA) return;
  t.vegDensity[i] = Math.max(0, t.vegDensity[i] - 60 * k); t.fertility[i] = Math.max(0, t.fertility[i] - 12 * k);
  if (t.vegDensity[i] < 30) t.treeAge[i] = 0;
  if (t.waterType[i] !== WATER.FRESH) t.decals[i] = (t.decals[i] | DECAL.ACID) & ~DECAL.ASH;
  if (t.building[i] === -1 && t.waterType[i] === WATER.NONE && t.height[i] > SEA + 1 && w.rng.chance(CONFIG.ACID_DIGS * k)) { t.height[i]--; markChunk(w, i); }
  const b = standing(w, i);
  if (b) damage(w, b, CONFIG.ACID_HOUSE * k, 'acid', bus);
  touch(w, i);
}
// Cold that stops everything: snow, ice, no fire, no harvest.
export function freeze(w, i) {
  const t = w.tiles, b = standing(w, i);
  t.fire[i] = 0; t.lava[i] = Math.max(0, t.lava[i] - 60);
  if (t.waterType[i] !== WATER.NONE) t.ice[i] = 255; else { t.snow[i] = Math.max(t.snow[i], 160); t.vegDensity[i] = Math.max(0, t.vegDensity[i] - 4); }
  if (b?.type === 'field') { b.sown = false; b.grow = 0; }
  touch(w, i);
}
// The hands of the clouds (CLOUD_TYPES falls), once every weather step.
export function cloudFalls(w, cl, falls, bus) {
  const rng = w.rng, t = w.tiles, spot = () => { const a = rng.range(0, TAU), d = cl.r * Math.sqrt(rng.float()), x = Math.round(cl.x + Math.cos(a) * d), y = Math.round(cl.y + Math.sin(a) * d); return inside(w, x, y) ? [x, y] : null; };
  const drops = (n, fn) => { for (let k = 0; k < n; k++) { const p = spot(); if (p) fn(at(w, ...p), ...p); } }, area = cl.r * cl.r * 3.14;
  switch (falls) {
    case 'acid':
      drops(area * 0.2, (i) => corrode(w, i, 1, bus));
      scald(w, cl.x, cl.y, cl.r, 0.3, [30, 75], 'burn', 'acid', bus);
      if (rng.chance(0.3)) panic(w, cl.x, cl.y, cl.r);
      break;
    case 'fire':
      drops(area * 0.045 + 1, (i, x, y) => { ignite(w, i, 45); strike(w, x, y, 1, 0.25, 'fire', bus); });
      if (rng.chance(0.3)) panic(w, cl.x, cl.y, cl.r);
      break;
    case 'lava':
      drops(area * 0.012 + 1, (i, x, y) => { addLava(w, i, rng.int(22, 44)); strike(w, x, y, 1, 0.6, 'lava', bus); });
      if (rng.chance(0.3)) panic(w, cl.x, cl.y, cl.r);
      break;
    case 'ash':
      drops(area * 0.05, (i) => { if (t.height[i] >= SEA) { t.decals[i] |= DECAL.ASH; t.vegDensity[i] = Math.max(0, t.vegDensity[i] - 3); touch(w, i); } });
      break;
    case 'blood': // it stains the ground and frightens people
      drops(area * 0.05, (i) => { if (dry(w, i)) { t.decals[i] |= DECAL.BLOOD; touch(w, i); } });
      living(w, cl.x, cl.y, cl.r, (p) => { if (p && rng.chance(0.08)) { emote(p, 'fear'); addMoodlet(w, p, 'saw_disaster'); p.mind.needs.safety = 0; } });
      break;
    case 'life': // it heals: wounds close, the sick get up, animals eat and drink their fill
      living(w, cl.x, cl.y, cl.r, (p, a) => {
        if (a) { a.res = Math.min(1, a.res + 0.05); a.thirst = 1; return; }
        for (const x of p.body.injuries) { x.sev -= 6; x.bandaged = true; }
        p.body.injuries = p.body.injuries.filter((x) => x.sev > 0);
        p.body.blood = Math.min(100, p.body.blood + 5);
        if (rng.chance(0.15)) p.body.ill = [];
        p.health = healthOf(p);
      });
      drops(area * 0.05, (i) => { t.decals[i] &= ~(DECAL.ACID | DECAL.BLOOD); t.radiation[i] = Math.max(0, t.radiation[i] - 60); touch(w, i); });
      break;
    case 'hail':
      drops(area * 0.03, (i) => { const b = standing(w, i); if (b?.type === 'field') { b.sown = false; b.grow = 0; } });
      scald(w, cl.x, cl.y, cl.r, 0.02, [5, 18], 'bruise', 'wounds', bus);
      break;
    case 'locusts':
      drops(area * 0.05, (i) => { const b = standing(w, i); if (b?.type === 'field' && b.sown) { b.sown = false; b.grow = 0; } });
      break;
    default:
  }
}
// The brushes of the Destruction tab: one touch of the brush on every tile under it (tiles: [index, x, y]).
export function pour(w, what, x, y, r, tiles, bus) {
  const rng = w.rng, t = w.tiles;
  for (const i of tiles) {
    if (what === 'fire') ignite(w, i, 25);
    else if (what === 'lava') { if (rng.chance(0.3)) addLava(w, i, 26); }
    else if (what === 'acid') { if (rng.chance(0.35)) corrode(w, i, 1, bus); }
    else if (what === 'frost') freeze(w, i);
    else if (what === 'flood') { if (dry(w, i) && t.flood[i] < 200) addFlood(w, i, 45); }
  }
  if (what === 'fire') scald(w, x, y, r, 0.5, [20, 50], 'burn', 'fire', bus);
  else if (what === 'lava') scald(w, x, y, r, 0.6, [60, 100], 'burn', 'lava', bus);
  else if (what === 'acid') scald(w, x, y, r, 0.6, [25, 60], 'burn', 'acid', bus);
  else if (what === 'frost') { scald(w, x, y, r, 0.35, [15, 40], 'frostbite', 'hypothermia', bus); living(w, x, y, r, (p) => { if (p) p.body.warmth = Math.min(p.body.warmth, 12); }); }
  else if (what === 'plague') living(w, x, y, r, (p) => { if (p && rng.chance(0.4)) infect(w, p, 'plague', bus); });
  if (what !== 'plague' && what !== 'flood') panic(w, x, y, r + 5);
}
// The ray from the sky burns while the button is held; where it stays the rock melts.
export function ray(w, x, y, bus) {
  const i = at(w, x, y), t = w.tiles;
  strike(w, x, y, 1.8, 0.7, 'ray', bus);
  buildingsNear(w, x, y, 1, (b) => { if (!damage(w, b, 0.35, 'fire', bus)) setAlight(w, b); }); hitShips(w, x, y, 1.8, 'ray', bus);
  around(w, x, y, 1.5, (j) => { scorch(w, j); if (w.rng.chance(0.5)) ignite(w, j, 30); });
  if (t.height[i] >= SEA && w.rng.chance(0.4)) addLava(w, i, 30);
  panic(w, x, y, 9);
}

// ---------- hazards that take their time ----------
const start = (w, type, x, y, dur, more) => { const h = { id: (w.state.nextHazardId = (w.state.nextHazardId || 0) + 1), type, x, y, t: 0, dur, ...more }; w.state.hazards.push(h); return h; };

// An earthquake: the ground opens along a crooked line through (x, y) and everything within r shakes for a few seconds.
export function quake(w, x, y, r, bus) {
  const rng = w.rng, turn = rng.range(0, Math.PI), line = [];
  for (const side of [0, Math.PI]) {
    let a = turn + side, px = x, py = y;
    for (let k = 0; k < r * 0.9; k++) { if (inside(w, px, py)) line.push([at(w, px, py), k]); a += rng.range(-0.55, 0.55); a += (turn + side - a) * 0.25; px += Math.cos(a); py += Math.sin(a); }
  }
  if (bus) bus.emit('shake', { ms: CONFIG.QUAKE_TICKS / CONFIG.TICKS_PER_SECOND * 1000, px: CONFIG.QUAKE_SHAKE_PX, x, y });
  return start(w, 'quake', x, y, CONFIG.QUAKE_TICKS, { r, line: line.sort((a, b) => a[1] - b[1]) });
}
function quakeStep(w, h, bus) {
  const rng = w.rng, t = w.tiles, s = w.size, front = h.t / h.dur * h.r;
  while (h.line.length && h.line[0][1] <= front) { // the crack runs outward
    const i = h.line.shift()[0];
    if (t.height[i] < SEA) continue;
    const b = standing(w, i);
    if (b) damage(w, b, CONFIG.CRACK_HOUSE, 'quake', bus);
    if (t.waterType[i] !== WATER.NONE) continue;
    scorch(w, i, DECAL.CRACK); tearUp(w, i); markChunk(w, i);
    strike(w, i % s, (i / s) | 0, 1, 0.6, 'quake', bus, 'fracture');
  }
  if (h.t === CONFIG.QUAKE_SURPRISE) panic(w, h.x, h.y, h.r);
  if (h.t % CONFIG.QUAKE_EVERY) return;
  for (let k = 0; k < h.r * 2; k++) {
    const a = rng.range(0, TAU), d = h.r * Math.sqrt(rng.float()), x = Math.round(h.x + Math.cos(a) * d), y = Math.round(h.y + Math.sin(a) * d);
    if (!inside(w, x, y)) continue;
    const i = y * s + x;
    slump(w, i);
    if (rng.chance(CONFIG.QUAKE_FELLS)) fell(w, i);
  }
  buildingsNear(w, h.x, h.y, h.r, (b, d) => { if (rng.chance(CONFIG.QUAKE_HITS * (1 - d / (h.r + 1)))) damage(w, b, rng.range(...CONFIG.QUAKE_BLOW), 'quake', bus); });
}

// A tsunami rolls from the sea toward the land by (x, y). It sweeps along what it meets, breaks houses and trees,
// climbs until the ground gets too high or its strength is gone, and leaves its water behind.
export function tsunami(w, x, y, bus, force = 1) {
  const t = w.tiles, wet = (i) => t.height[i] < SEA, click = wet(at(w, x, y));
  const land = click ? nearest(w, x, y, CONFIG.TSUNAMI_SEARCH, (i) => !wet(i)) : [x, y];
  let from = click ? [x, y] : nearest(w, x, y, CONFIG.TSUNAMI_SEARCH, wet);
  if (!land || !from) return null;
  let dx = land[0] - from[0], dy = land[1] - from[1];
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  let run = 0; // it rises further out at sea, so you see it come
  while (run < CONFIG.TSUNAMI_RUNUP - (click ? l : 0) && inside(w, from[0] - dx * (run + 1), from[1] - dy * (run + 1)) && wet(at(w, from[0] - dx * (run + 1), from[1] - dy * (run + 1)))) run++;
  from = [from[0] - dx * run, from[1] - dy * run];
  const n = Math.round(CONFIG.TSUNAMI_WIDTH / CONFIG.TSUNAMI_STEP);
  return start(w, 'tsunami', from[0], from[1], 9999, { dx, dy, at: 0, done: 0, e: new Array(n * 2 + 1).fill(Math.round(100 * force)), hit: null, goal: land });
}
// Where column c of the wave stands: the middle runs ahead, the ends trail behind.
export const waveSpot = (h, c, along) => { const n = (h.e.length - 1) / 2, o = (c - n) * CONFIG.TSUNAMI_STEP, back = (c / n - 1) ** 2 * CONFIG.TSUNAMI_BOW; return [h.x + h.dx * (along - back) - h.dy * o, h.y + h.dy * (along - back) + h.dx * o]; };
function tsunamiStep(w, h, bus) {
  const t = w.tiles, rng = w.rng, step = CONFIG.TSUNAMI_STEP;
  h.at += CONFIG.TSUNAMI_SPEED;
  while (h.done + step <= h.at) {
    h.done += step;
    let left = 0;
    for (let c = 0; c < h.e.length; c++) {
      if (h.e[c] <= 0) continue;
      const [px, py] = waveSpot(h, c, h.done), x = Math.round(px), y = Math.round(py);
      if (!inside(w, x, y)) { h.e[c] = 0; continue; }
      const i = y * w.size + x, rise = t.height[i] - SEA;
      if (rise < 0) { left++; continue; } // open sea
      h.land = 1;
      if (rise > h.e[c] * CONFIG.TSUNAMI_CLIMB) { h.e[c] = 0; continue; }
      h.e[c] -= (CONFIG.TSUNAMI_TIRES + rise * CONFIG.TSUNAMI_SLOPE) * step;
      const e = Math.max(0, h.e[c]);
      t.fire[i] = 0; t.lava[i] = 0; t.snow[i] = 0;
      if (rng.float() < e / 90) fell(w, i, 20); else t.vegDensity[i] = Math.max(0, t.vegDensity[i] - 12);
      const b = standing(w, i);
      if (b) damage(w, b, e / 100 * CONFIG.TSUNAMI_HOUSE * step, 'wave', bus);
      if (!t.waterType[i]) addFlood(w, i, 18 + e * 0.7);
      touch(w, i); left++;
    }
    // whoever stands in its way is swept along, or drowns
    living(w, h.x + h.dx * h.done, h.y + h.dy * h.done, CONFIG.TSUNAMI_WIDTH + 2, (p, a) => {
      const o = p || a, ox = o.x - h.x, oy = o.y - h.y, n = (h.e.length - 1) / 2, c = Math.round((-ox * h.dy + oy * h.dx) / step + n);
      if (c < 0 || c >= h.e.length || h.e[c] <= 5) return;
      const along = ox * h.dx + oy * h.dy + (c / n - 1) ** 2 * CONFIG.TSUNAMI_BOW - h.done;
      if (Math.abs(along) > 0.9 || t.height[at(w, o.x, o.y)] < SEA) return;
      const deadly = h.e[c] / 100 * CONFIG.TSUNAMI_DEADLY;
      if (a) { if (rng.float() < deadly) killAnimal(w, a, 'drowned', bus); return; }
      if (rng.float() < deadly) return kill(w, p, 'wave', null, bus);
      const nx = p.x + h.dx * 2.5, ny = p.y + h.dy * 2.5;
      if (inside(w, nx, ny) && walkable(w, at(w, nx, ny))) { p.x = nx; p.y = ny; p.ai.path = null; }
      if (w.tick - p.hurt > CONFIG.SCALD_TICKS) hurt(w, p, rng.range(10, 45), 'bruise', 'wave', bus);
    });
    for (const s of fleet(w)) { // ships ride it out or go down
      const ox = s.x - h.x, oy = s.y - h.y, n = (h.e.length - 1) / 2, c = Math.round((-ox * h.dy + oy * h.dx) / step + n);
      if (c >= 0 && c < h.e.length && h.e[c] > 5 && Math.abs(ox * h.dx + oy * h.dy + (c / n - 1) ** 2 * CONFIG.TSUNAMI_BOW - h.done) <= 0.9 && rng.float() < h.e[c] / 100 * CONFIG.TSUNAMI_SHIPS) lose(w, s, 'wave', bus);
    }
    if (!left || h.done > CONFIG.TSUNAMI_REACH) h.dur = 0;
  }
}

// A tornado wanders with the wind, tears up trees and houses and throws people about. Over fire it becomes a whirl of flames.
export function tornado(w, x, y) { return start(w, 'tornado', x + 0.5, y + 0.5, w.rng.int(...CONFIG.TORNADO_TICKS), { r: CONFIG.TORNADO_RADIUS, a: w.state.climate.windDir + w.rng.range(-0.8, 0.8), hot: 0 }); }
function tornadoStep(w, h, bus) {
  const rng = w.rng, t = w.tiles;
  h.a += rng.range(-0.16, 0.16) + Math.sin(w.tick * 0.021 + h.id) * 0.05;
  h.x += Math.cos(h.a) * CONFIG.TORNADO_SPEED; h.y += Math.sin(h.a) * CONFIG.TORNADO_SPEED;
  if (!inside(w, h.x, h.y)) { h.dur = 0; return; }
  if (h.t % CONFIG.TORNADO_EVERY) return;
  const cx = h.x | 0, cy = h.y | 0;
  around(w, cx, cy, h.r, (i, d) => {
    if (t.fire[i] || t.lava[i]) h.hot = CONFIG.TORNADO_BURNS;
    if (t.height[i] < SEA) return;
    const k = 1 - d / (h.r + 0.5);
    if (rng.float() < k * 0.7) fell(w, i, 15);
    if (rng.float() < k * 0.3) { t.vegDensity[i] = Math.max(0, t.vegDensity[i] - 15); touch(w, i); }
    if (h.hot > 0 && rng.float() < 0.12) ignite(w, i, 20);
  });
  h.hot = Math.max(0, h.hot - 1);
  buildingsNear(w, cx, cy, h.r, (b, d) => damage(w, b, CONFIG.TORNADO_BLOW * (1 - d / (h.r + 1)) * rng.range(0.5, 1.5), 'tornado', bus));
  hitShips(w, h.x, h.y, h.r, 'tornado', bus, 0.3);
  living(w, h.x, h.y, h.r + 0.5, (p, a, k) => {
    if (a) { if (rng.float() < 0.12 * k) killAnimal(w, a, 'tornado', bus); return; }
    if (rng.float() > 0.35) return;
    const g = rng.range(0, TAU), d = rng.range(1, 5), nx = p.x + Math.cos(g) * d, ny = p.y + Math.sin(g) * d; // carried off and dropped
    if (inside(w, nx, ny) && walkable(w, at(w, nx, ny))) { p.x = nx; p.y = ny; p.ai.path = null; }
    if (w.tick - p.hurt > CONFIG.SCALD_TICKS) hurt(w, p, rng.range(20, 70) * (0.5 + k), 'fracture', 'tornado', bus);
  });
  if (h.t % 20 === 0) panic(w, h.x, h.y, 9);
}

// A black hole pulls in the land and all that is on it, then closes with a blow.
export function blackHole(w, x, y) { return start(w, 'hole', x, y, CONFIG.HOLE_TICKS, { r: CONFIG.HOLE_RADIUS }); }
function holeStep(w, h, bus) {
  const f = h.t / h.dur, core = 1 + h.r * 0.45 * f, rng = w.rng, t = w.tiles;
  living(w, h.x, h.y, h.r * 1.7, (p, a) => { // pulled in, faster the nearer
    const o = p || a, dx = h.x + 0.5 - o.x, dy = h.y + 0.5 - o.y, d = Math.hypot(dx, dy) || 1, v = Math.min(d, 0.06 + 0.5 / d);
    o.x += dx / d * v; o.y += dy / d * v;
    if (p) { p.ai.path = null; p.ai.task = null; }
    if (d < core * 0.6) { if (p) kill(w, p, 'black_hole', null, bus); else killAnimal(w, a, 'black_hole', bus, false); }
  });
  if (h.t % CONFIG.HOLE_EVERY) return;
  buildingsNear(w, h.x, h.y, h.r * (0.4 + f * 0.7), (b, d) => damage(w, b, 0.16 * (1.3 - d / (h.r + 1)), 'black_hole', bus)); hitShips(w, h.x, h.y, h.r * (0.4 + f * 0.7), 'black_hole', bus);
  around(w, h.x, h.y, h.r * (0.4 + f * 0.6), (i, d) => { if (rng.float() < 0.25) { fell(w, i, 0); t.fire[i] = 0; t.lava[i] = 0; if (t.height[i] >= SEA && rng.float() < 0.4 * (1 - d / (h.r + 1))) { scorch(w, i, 0); tearUp(w, i); if (t.height[i] > SEA) { t.height[i]--; markChunk(w, i); } } } });
  if (h.t >= h.dur) blast(w, h.x, h.y, 'collapse', bus);
}

// Rocks that fall out of the sky (from: where they come from, for the eye).
export function meteorShower(w, x, y, r, n) { return start(w, 'shower', x, y, n * CONFIG.METEOR_EVERY + 1, { r }); }
const thrown = (w, kind, x, y, dur, from) => start(w, 'falling', x, y, dur, { kind, from });
function showerStep(w, h) {
  if (h.t % CONFIG.METEOR_EVERY) return;
  const a = w.rng.range(0, TAU), d = h.r * Math.sqrt(w.rng.float()), x = Math.round(h.x + Math.cos(a) * d), y = Math.round(h.y + Math.sin(a) * d);
  if (inside(w, x, y)) thrown(w, 'meteor', x, y, CONFIG.METEOR_TICKS, null);
}

// ---------- volcanoes ----------
// world.volcanoes: { x, y } and, once it stirs, until (the tick its eruption ends), next (when a volcano you made goes
// off again), count (how often it has), live (made by the player), vents (where lava wells up round its foot). They do not end up in hazards:
// a volcano stays.
export function erupt(w, v, bus, big = true) {
  const rng = w.rng, t = w.tiles;
  if (v.vents === undefined) buildingsNear(w, v.x, v.y, CONFIG.VOLCANIC_RADIUS, (b) => damage(w, b, 9, 'lava', bus)); // what stood where it rose
  v.until = w.tick + Math.round(rng.range(...CONFIG.ERUPTION_TICKS) * (big ? 1 : 0.45)); v.count = (v.count || 0) + 1;
  v.vents = [];
  for (let k = 0; k < (big ? 3 : 2); k++) { const a = rng.range(-0.25, Math.PI + 0.25); v.vents.push([Math.round(v.x + Math.cos(a) * CONFIG.VOLCANO_FOOT), Math.round(v.y + 1 + Math.sin(a) * CONFIG.VOLCANO_FOOT * 0.6)]); }
  around(w, v.x, v.y, CONFIG.VOLCANO_HEAT, (i) => { t.soilWater[i] = Math.min(t.soilWater[i], CONFIG.HEAT_DRIES_TO); t.snow[i] = 0; touch(w, i); }); // its heat dries the land, so what falls on it burns
  if (big) { const c = w.state.climate, cl = spawnCloud(w, 'ash_cloud', v.x + Math.cos(c.windDir) * 15, v.y - 6 + Math.sin(c.windDir) * 15, bus); cl.life = 16; panic(w, v.x, v.y, 14); }
  if (bus) bus.emit('shake', { ms: big ? 1600 : 700, px: big ? 5 : 3, x: v.x, y: v.y });
}
function volcanoStep(w, v, bus) {
  const rng = w.rng, now = w.tick;
  if (!(v.until > now)) {
    if (v.live && (v.until === undefined || now >= v.next)) erupt(w, v, bus, v.until === undefined || rng.chance(0.4));
    return;
  }
  if (v.live) v.next = v.until + Math.round(rng.int(...CONFIG.VOLCANO_REST) * (1 + (v.count - 1) * CONFIG.VOLCANO_CALMS));
  if (now % CONFIG.LAVA_EVERY_TICKS === 0) for (const [x, y] of v.vents) if (inside(w, x, y)) addLava(w, at(w, x, y), CONFIG.LAVA_SOURCE_RATE);
  if (now % CONFIG.VOLCANO_EVERY) return;
  if (rng.chance(CONFIG.LAVA_BOMB_CHANCE)) {
    const a = rng.range(0, TAU), d = CONFIG.VOLCANO_FOOT + Math.abs(rng.gauss(0, CONFIG.LAVA_BOMB_REACH)), x = Math.round(v.x + Math.cos(a) * d), y = Math.round(v.y + 1 + Math.sin(a) * d);
    if (inside(w, x, y)) thrown(w, 'lava_bomb', x, y, rng.int(...CONFIG.LAVA_BOMB_TICKS), [v.x, v.y]);
  }
  const a = w.state.climate.windDir + rng.gauss(0, 1), d = rng.range(4, CONFIG.ASH_RADIUS), i = at(w, v.x + Math.cos(a) * d, v.y + Math.sin(a) * d); // ash falls downwind
  if (inside(w, v.x + Math.cos(a) * d, v.y + Math.sin(a) * d) && w.tiles.height[i] >= SEA) { w.tiles.decals[i] |= DECAL.ASH; touch(w, i); }
}

// ---------- the whole world at once ----------
// Drought, heat wave, harsh winter: the climate leans that way until the timer ends (climate.js), and the first
// blow falls at once, so you see it.
export function strikeWorld(w, id, bus) {
  const t = w.tiles, rng = w.rng;
  w.state.timers[id] = w.tick + Math.round(rng.range(...CONFIG[id === 'drought' ? 'DROUGHT_DAYS' : id === 'heat_wave' ? 'HEAT_WAVE_DAYS' : 'HARSH_WINTER_DAYS']) * TICKS_PER_DAY);
  if (id === 'harsh_winter') delete w.state.timers.heat_wave; else delete w.state.timers.harsh_winter;
  for (let i = 0; i < w.n; i++) {
    if (t.height[i] < SEA) continue;
    if (id === 'harsh_winter') { if (t.temperature[i] < CONFIG.SNOW_LINE_C) t.snow[i] = Math.max(t.snow[i], Math.min(120, 20 + (CONFIG.SNOW_LINE_C - t.temperature[i]) * 8)); }
    else t.soilWater[i] = Math.max(0, t.soilWater[i] - (id === 'drought' ? CONFIG.DROUGHT_MOISTURE : CONFIG.HEAT_WAVE_DRIES));
    touch(w, i);
  }
  if (id === 'heat_wave') for (let k = 0; k < 2 + w.size / 128; k++) wildfire(w, bus);
}
// A fire that takes hold: the driest vegetation around, with a strip of dry ground for it to run in. Returns where.
export function wildfire(w, bus, near = null) {
  const t = w.tiles;
  let best = -1, score = -1;
  for (let k = 0; k < 300; k++) {
    const i = near ? at(w, Math.max(0, Math.min(w.size - 1, near[0] + w.rng.int(-24, 24))), Math.max(0, Math.min(w.size - 1, near[1] + w.rng.int(-24, 24)))) : w.rng.int(0, w.n - 1);
    if (t.height[i] < SEA || t.waterType[i] || t.snow[i] || t.vegDensity[i] < 35 || t.building[i] !== -1) continue;
    const s = BIOMES[t.biome[i]].flammability * 20 + 100 - t.soilWater[i] + t.vegDensity[i] / 4;
    if (s > score) { score = s; best = i; }
  }
  if (best < 0) return null;
  const x = best % w.size, y = (best / w.size) | 0;
  around(w, x, y, CONFIG.WILDFIRE_DRY, (i) => { t.soilWater[i] = Math.min(t.soilWater[i], 12); });
  around(w, x, y, 2.3, (i) => ignite(w, i, 30));
  if (bus) bus.emit('lightning', { x, y, fire: true });
  return [x, y];
}
// Plague breaks out in a crowded town: a few people fall ill, and it goes on by touch. Returns where.
export function plague(w) {
  const towns = w.state.bands.filter((b) => b.settled && b.members.length >= CONFIG.PLAGUE_TOWN);
  if (!towns.length) return null;
  const b = w.rng.pick(towns);
  for (let k = 0; k < 3 + b.members.length / 40; k++) { const p = alive(w, w.rng.pick(b.members)); if (p) infect(w, p, 'plague'); }
  return [b.campX, b.campY];
}

// ---------- the system ----------
const STEP = { quake: quakeStep, tsunami: tsunamiStep, tornado: tornadoStep, hole: holeStep, shower: showerStep, falling: (w, h, bus) => { if (h.t >= h.dur) blast(w, h.x, h.y, h.kind, bus); } };
export function disasterSystem() {
  let bus = null;
  return {
    name: 'disasters', every: 1,
    init(w, b) { bus = b; w.state.hazards ||= []; },
    tick(w) {
      if (w.tick % 20 === 0 && w.volcanoes.some((v) => w.tiles.height[at(w, v.x, v.y)] < SEA)) w.volcanoes = w.volcanoes.filter((v) => w.tiles.height[at(w, v.x, v.y)] >= SEA); // sunk under the sea
      for (const v of w.volcanoes) if (v.live || v.until > w.tick) volcanoStep(w, v, bus);
      if (!w.state.hazards.length) return;
      for (const h of w.state.hazards.slice()) { h.t++; STEP[h.type](w, h, bus); }
      w.state.hazards = w.state.hazards.filter((h) => h.t < h.dur);
    },
    serialize: () => null, // hazards live in world.state, volcanoes in the save's header
    deserialize() {},
  };
}
