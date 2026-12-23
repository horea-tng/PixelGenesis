// What flies, drawn (section 21): biplanes, jets, helicopters and drones seen from above, turned to sixteen sides, each
// with its shadow on the ground under it; the turning rotor, the trail of a jet, the puffs of the guns that shoot at
// them, and the fire and smoke of one that comes down. All of it is read from air.js, nothing here changes it.
import { CONFIG } from './config.js';
import { AIRCRAFT } from './data.js';
import { hash01 } from './rng.js';
import { flagRamp } from './building_art.js';
import { baked } from './sprites_town.js';
import { flightAt } from './air.js';
import { ageOfSide } from './line.js';
import { frontOf } from './front.js';

const T = CONFIG.TILE_PX, SIDES = 16, css = (c) => `rgb(${c.map(Math.round).join(',')})`;
// Nose to the right. q: the colour of the country, a: glass, o: the glow of an engine.
const COL = { u: '#5f6b45', U: '#7f8c5c', j: '#414a31', w: '#a89468', W: '#cdb98a', n: '#3c424c', C: '#8b939c', c: '#5b646e', D: '#aeb6bd', x: '#1c1a18', a: '#8fd0f0', o: '#ff9a3a', p: '#f2ece0' };
const both = (half) => [...half, ...half.slice(0, -1).reverse()]; // the other wing is the mirror of this one
const ABOVE = {
  biplane: both(['.......WW......', '.......WWw.....', '.......wWW.....', '.......qqw.....', '.......qqW.....', '.......wWW.....', '.W.....WWw.....', '.WW.uuuuUUun...', '.qWuuUUxUUUnnC.']),
  jet: both(['...c...............', '...cC..............', '....cC...c.........', '....ccC..cC........', '.....ccC.ccC.......', '..c...ccCqqCC......', '..cCccccCqqCCCCc...', 'oocCCCCCCCCCCaaCCDD']),
  helicopter: both(['...........uUUu.....', '..u......uuUUUUuu...', '..uu.....uUUqqUUaa..', '..uuuuuuuuUUqqUUUaa.']),
  drone: ['C...C', '.n.n.', '..q..', '.n.n.', 'C...C'],
};
// One of them, turned to one of the sixteen sides; dark: only its shadow.
export function above(kind, color, k, dark = false) {
  const rows = ABOVE[kind], W = Math.max(...rows.map((r) => r.length)), H = rows.length, D = Math.ceil(Math.hypot(W, H)) + 3;
  return baked(`air|${kind}|${dark ? '' : color}|${k}|${dark}`, D, D, (R) => {
    const a = k / SIDES * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), F = flagRamp(color), at = (x, y) => { const dx = x + 0.5 - D / 2, dy = y + 0.5 - D / 2, ch = rows[Math.floor(-dx * s + dy * c + H / 2)]?.[Math.floor(dx * c + dy * s + W / 2)]; return ch && ch !== '.' ? ch : null; };
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) { const ch = at(x, y); if (dark) { if (ch) R(x, y, 1, 1, 'rgba(18,14,10,1)'); } else if (ch) R(x, y, 1, 1, ch === 'q' ? css(F[3]) : COL[ch]); else if (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1)) R(x, y, 1, 1, 'rgba(26,20,16,0.85)'); }
  });
}
const sideOf = (a) => ((Math.round(a / (Math.PI * 2) * SIDES) % SIDES) + SIDES) % SIDES;
function drawFlight(v, a) {
  const [x, y, head, h, falls] = flightAt(a, v.tick), A = AIRCRAFT[a.k], z = h * CONFIG.FLY_HIGH * (A.dives ? 0.45 : A.hover ? 0.7 : 1), X = x * T, Y = y * T, K = (v.w.state.kingdoms || []).find((k) => k.id === a.q)?.color || '#c8a060';
  if (x < v.x0 - 8 || x > v.x1 + 8 || y < v.y0 - 8 || y > v.y1 + 14) return;
  if (v.far) { v.box(X - 5, Y - 5, 10, 10, 'rgba(20,14,10,0.9)'); v.box(X - 3.5, Y - 3.5, 7, 7, K); return; }
  const k = sideOf(head), cv = above(a.k, K, k), sh = above(a.k, K, k, true), n = cv.width; v.ctx.globalAlpha = 0.3; v.blit(sh, X - n / 2 + z * 0.25, Y - n / 2 + 2, 0, 0, n, n); v.ctx.globalAlpha = 1;
  if (a.k === 'jet' && !falls) for (let q = 2; q < 16; q++) { const [p, r, , g] = flightAt(a, v.tick - q * 0.5); if (v.tick - q * 0.5 < a.t0) break; v.box(p * T - 1, r * T - g * CONFIG.FLY_HIGH - 1, 2, 2, `rgba(240,244,248,${(0.5 - q * 0.03).toFixed(2)})`); }
  if (falls) for (let q = 1; q < 16; q++) { const [p, r, , g] = flightAt(a, Math.max(a.down, v.tick - q * 1.6)), s = 2 + q * 0.55, c = 40 + q * 6; v.box(p * T - s / 2 + hash01(q, a.id, 3) * 3, r * T - g * CONFIG.FLY_HIGH - s / 2 - q * 0.6, s, s, q < 4 ? ['#fff3b0', '#ffb63a', '#ee5a1a'][q - 1] : `rgba(${c},${c},${c},${(0.7 - q * 0.04).toFixed(2)})`); }
  v.blit(cv, X - n / 2, Y - z - n / 2, 0, 0, n, n);
  if (A.hover && !falls) { const r = 10; for (const t of [v.now / 38, v.now / 38 + Math.PI / 2]) for (let q = -r; q <= r; q++) v.box(X + Math.cos(t) * q - 0.5, Y - z + Math.sin(t) * q - 0.5, 1, 1, 'rgba(28,26,24,0.62)'); } else if (a.k === 'drone') for (const [p, q] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) if ((Math.floor(v.now / 45) + p + q) & 1) v.box(X + p - 1.5, Y - z + q - 0.5, 3, 1, 'rgba(210,216,222,0.75)');
  // whoever can shoot up there does: black puffs about it
  const f = frontOf(v.w, a.f); if (falls || A.dives || !f || ageOfSide(v.w, f, a.q === f.a ? 'd' : 'a') < 7 || Math.hypot(x - a.x1, y - a.y1) > 15) return;
  for (let q = 0; q < 4; q++) { const t = Math.floor(v.tick / 9) - q, s = hash01(t, a.id, 21), g = (v.tick / 9 - t) / 4; if (s > 0.62) continue; const [p, r] = flightAt(a, t * 9 + 4), r2 = 2 + g * 4; v.box(p * T + (hash01(t, a.id, 22) - 0.5) * 30 - r2 / 2, r * T - z + (hash01(t, a.id, 23) - 0.5) * 26 - r2 / 2, r2, r2, g < 0.12 ? '#ffe9a0' : `rgba(44,42,40,${(0.75 * (1 - g)).toFixed(2)})`); }
}
export function addFlights(v) { for (const a of v.w.state.flights || []) v.over.push(() => drawFlight(v, a)); }
// One that came down: a black skeleton with a broken wing.
export const wreck = (kind) => { const cv = above(kind, '#5a5048', 3), n = cv.width; return baked(`airwreck|${kind}`, n, n, (R, g) => { g.drawImage(cv, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(24,19,16,0.72)'; g.fillRect(0, 0, n, n); g.clearRect(n * 0.55, 0, 3, n * 0.4); }); };
