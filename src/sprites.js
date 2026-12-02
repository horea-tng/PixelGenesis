// Layered pixel sprites for people, camps and graves (section 21). A person is drawn from layers
// (legs, clothes, skin, hair, beard) coloured by genes and culture and scaled by body height, with a
// walking bob, a sleeping pose and emote and speech icons. At low zoom people become dots.
import { CONFIG } from './config.js';
import { TICKS_PER_DAY } from './world.js';
import { cultureOf } from './culture.js';
import { drawBuildings, drawNameplates } from './sprites_town.js';
import { personSprite, blit } from './sprite_art.js';

const SKIN = [[247, 224, 205], [232, 196, 160], [205, 160, 115], [160, 112, 72], [110, 72, 45], [70, 45, 30]];
const HAIR = { blond: '#d8b86a', brown: '#5a3a22', black: '#1c1612', red: '#a8462a', white: '#eeeeee', gray: '#a8a8a8' };
const EMOTE = { joy: '😊', love: '❤', grief: '😢', fear: '😨', anger: '💢', loneliness: '…', pride: '★', awe: '!', disgust: '🤢', shame: '😳', guilt: '😔', jealousy: '😒', boredom: 'z', gratitude: '🙏' };

function skinColor(v) {
  const k = Math.min(SKIN.length - 1.001, v * (SKIN.length - 1)), i = Math.floor(k), f = k - i, a = SKIN[i], b = SKIN[i + 1];
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

// Colours of one person, cached on them (genes and culture do not change).
function palette(w, p) {
  if (p._pal && p._pal.gray === (p.age > 45 + (1 - p.looks.gray) * 15)) return p._pal;
  const c = cultureOf(w, p.cultureId);
  const gray = p.age > 45 + (1 - p.looks.gray) * 15;
  p._pal = {
    skin: skinColor(p.looks.skin), hair: gray ? HAIR.gray : HAIR[p.looks.hair] || HAIR.brown, gray,
    cloth: c?.clothes?.[p.id % c.clothes.length] || '#8a6a48', legs: '#4a3a2a',
  };
  return p._pal;
}

export function drawPeople(ctx, w, camera, now, tx0, ty0, tx1, ty1, selectedId) {
  drawBuildings(ctx, w, camera, tx0, ty0, tx1, ty1, now); // ruins stay after the people are gone
  if (!w.people || !w.people.length) return;
  const scale = camera.scale(), px = scale / CONFIG.TILE_PX;
  for (const b of w.state.bands) if (!b.settled) drawCamp(ctx, camera, b, now, px, scale); // a town's fire is its bonfire building
  if (scale >= CONFIG.GRAVE_MIN_SCALE) for (const g of w.state.graves) {
    if (g.x < tx0 - 1 || g.x > tx1 + 1 || g.y < ty0 - 1 || g.y > ty1 + 1) continue;
    const [sx, sy] = camera.tileToScreen(g.x + 0.3, g.y + 0.2);
    ctx.fillStyle = '#7d7468'; ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.ceil(px * 3), Math.ceil(px * 4));
    ctx.fillStyle = '#5c544a'; ctx.fillRect(Math.floor(sx + px), Math.floor(sy + px), Math.ceil(px), Math.ceil(px * 2));
  }
  if (scale >= CONFIG.PERSON_DOT_SCALE) drawFelled(ctx, w, camera, px, tx0, ty0, tx1, ty1);
  for (const p of w.people) {
    if (p.x < tx0 - 1 || p.x > tx1 + 1 || p.y < ty0 - 1 || p.y > ty1 + 1) continue;
    if (p.ai.carriedBy) continue; // drawn in the carrier's arms
    const [sx, sy] = camera.tileToScreen(p.x, p.y);
    if (scale < CONFIG.PERSON_DOT_SCALE) {
      ctx.fillStyle = p.id === selectedId ? '#ffff66' : palette(w, p).cloth;
      ctx.fillRect(Math.floor(sx - 1), Math.floor(sy - 1), 2, 2);
      continue;
    }
    drawPerson(ctx, w, p, sx, sy, px, now);
    const baby = p.ai.carrying || w.people.find((b) => b.ai.carriedBy === p.id);
    if (baby && typeof baby === 'object') drawPerson(ctx, w, baby, sx + px * 2, sy - px * 2, px * 0.6, now);
    if (p.id === selectedId) { ctx.strokeStyle = '#ffff66'; ctx.lineWidth = 1; ctx.strokeRect(Math.floor(sx - px * 3), Math.floor(sy - px * 9), Math.ceil(px * 6), Math.ceil(px * 10)); }
    if (scale >= CONFIG.ICON_MIN_SCALE) {
      const icon = p.emote ? EMOTE[p.emote.id] : p.bubble ? p.bubble.icon : p.body.asleep ? 'z' : null;
      if (icon) { ctx.font = `${Math.round(px * 3.5)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(icon, sx, sy - px * 9); }
    }
  }
}

export { drawNameplates };
// A person stands with feet at (sx, sy). Sprite pixels: 5 wide, up to 8 tall for an adult.
function drawPerson(ctx, w, p, sx, sy, px, now) {
  // authored, outlined sprite (sprite_art.js) scaled by body height; two walking frames; asleep or
  // downed people lie on their side
  const pal = palette(w, p), k = px * 0.72 * Math.max(0.45, Math.min(1.12, p.body.height / 170));
  const moving = p.ai.path && p.ai.path.length, frame = moving && Math.floor(now / 150 + p.id) % 2 ? 1 : 0;
  blit(ctx, personSprite(p, pal, frame), sx, sy, k, p.dir < 0, p.body.asleep || p.health < CONFIG.DOWNED_HEALTH);
  const t = p.ai.task;
  if (t && t.phase === 'work' && TOOLS[t.id] && !p.body.asleep) drawTool(ctx, w, p, t, sx, sy, k, now);
}

// Work you can see: an axe at a tree, a pick at a deposit, a hammer on a building site, each swung
// up and down, with chips flying off.
const TOOLS = { chop: 'axe', firewood: 'axe', mine: 'pick', build: 'hammer', build_shelter: 'hammer' };
function drawTool(ctx, w, p, t, sx, sy, k, now) {
  const up = Math.floor(now / 220 + p.id) % 2 === 0, d = p.dir < 0 ? -1 : 1, kind = TOOLS[t.id];
  const R = (x, y, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + (d > 0 ? x : -x - ww) * k), Math.floor(sy + y * k), Math.ceil(ww * k), Math.ceil(hh * k)); };
  if (kind === 'hammer' && w.state.buildings?.find((b) => b.id === t.site)?.built) return; // farming, not building
  if (up) { R(2, -12, 1, 5, '#6a4224'); kind === 'axe' ? (R(3, -13, 2, 2, '#c8ccd2'), R(3, -11, 1, 1, '#8a9098')) : kind === 'pick' ? R(1, -13, 4, 1, '#9aa0a8') : R(2, -14, 2, 2, '#8a9098'); }
  else { R(3, -6, 4, 1, '#6a4224'); kind === 'axe' ? (R(6, -8, 2, 3, '#c8ccd2')) : kind === 'pick' ? R(6, -8, 1, 4, '#9aa0a8') : R(6, -7, 2, 2, '#8a9098'); }
  if (!up) { // chips
    const c = kind === 'axe' ? '#c8964a' : kind === 'pick' ? '#a8a49c' : '#c8b088', f = (now / 220 + p.id) % 1;
    R(8 + f * 3, -6 - f * 4, 1, 1, c); R(7 + f * 2, -4 - f * 6, 1, 1, c);
  }
}

// A felled tree lies on the ground for a few hours, then a stump stays a couple of days.
function drawFelled(ctx, w, camera, px, tx0, ty0, tx1, ty1) {
  const H = TICKS_PER_DAY / 24;
  for (const f of w.state.felled || []) {
    if (f.x < tx0 - 2 || f.x > tx1 + 2 || f.y < ty0 - 2 || f.y > ty1 + 2) continue;
    const age = w.tick - f.tick;
    if (age > TICKS_PER_DAY * 2) continue;
    const [sx, sy] = camera.tileToScreen(f.x, f.y);
    const R = (x, y, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + x * px), Math.floor(sy + y * px), Math.ceil(ww * px), Math.ceil(hh * px)); };
    R(2, 4, 4, 3, '#6a4224'); R(2, 4, 4, 1, '#d8b47a'); R(3, 5, 2, 1, '#b8945c'); // the stump
    if (age < H * 4) { R(6, 5, 9, 2, '#7a4e2a'); R(6, 5, 9, 1, '#9a6a3a'); R(14, 2, 6, 6, '#2c7a2c'); R(15, 3, 4, 3, '#4caa3c'); R(16, 3, 2, 1, '#86d462'); } // the trunk and crown
  }
}

function drawCamp(ctx, camera, b, now, px, scale) {
  const [sx, sy] = camera.tileToScreen(b.campX + 0.5, b.campY + 0.5);
  if (scale < CONFIG.PERSON_DOT_SCALE) { ctx.fillStyle = b.fire ? '#ff9a2a' : '#665544'; ctx.fillRect(Math.floor(sx - 1.5), Math.floor(sy - 1.5), 3, 3); return; }
  const R = (x, y, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + x * px), Math.floor(sy + y * px), Math.ceil(ww * px), Math.ceil(hh * px)); };
  // shelters around the fire: windbreaks, then huts
  for (let k = 0; k < b.shelter * 3; k++) {
    const a = (k / (b.shelter * 3)) * Math.PI * 2, hx = Math.cos(a) * 14, hy = Math.sin(a) * 10;
    R(hx - 3, hy - 4, 7, 4, '#7a5a38'); R(hx - 2, hy - 6, 5, 2, '#8e6c44'); R(hx - 1, hy - 7, 3, 1, '#a07c50');
    if (b.shelter > 1) R(hx, hy - 2, 1, 2, '#2a1a10');
  }
  R(-3, -1, 6, 2, '#5a4a3a'); // logs
  if (b.fire) {
    const f = Math.floor(now / 120) % 3;
    R(-2, -3 - f % 2, 4, 2 + f % 2, '#ff7a1c'); R(-1, -5 + (f === 2 ? 1 : 0), 2, 2, '#ffd04a');
  }
}
