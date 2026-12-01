// Pixel art for buildings and town nameplates (section 21). A building is drawn in sprite pixels
// (8 per tile) over its footprint; while it is being built only scaffolding and a part of the walls
// show. Fields change colour from bare furrows to green rows to gold before the harvest.
import { CONFIG } from './config.js';
import { BUILDINGS, STAGES, stageOf } from './town.js';
import { t } from './i18n.js';

const FLAT = { hut: '#8a6a40', house: '#a0633c', storage_pit: '#5a4630', field: '#9a7a3a', well: '#8a8a90', granary: '#7a5a30', shrine: '#b8b0a0', market: '#c0803a' };

export function drawBuildings(ctx, w, camera, tx0, ty0, tx1, ty1) {
  const list = w.state.buildings;
  if (!list || !list.length) return;
  const scale = camera.scale(), px = scale / CONFIG.TILE_PX;
  for (const b of list) {
    const d = BUILDINGS[b.type];
    if (b.x + d.w < tx0 - 1 || b.x > tx1 + 1 || b.y + d.h < ty0 - 1 || b.y > ty1 + 1) continue;
    const [sx, sy] = camera.tileToScreen(b.x, b.y);
    if (scale < CONFIG.PERSON_DOT_SCALE) { // far away: one flat colour
      ctx.fillStyle = b.built ? FLAT[b.type] : '#6a5a48';
      ctx.fillRect(Math.floor(sx), Math.floor(sy), Math.max(1, Math.ceil(d.w * scale)), Math.max(1, Math.ceil(d.h * scale)));
      continue;
    }
    const R = (x, y, ww, hh, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(sx + x * px), Math.floor(sy + y * px), Math.ceil(ww * px), Math.ceil(hh * px)); };
    const W = d.w * 8, H = d.h * 8;
    if (b.type === 'field') { drawField(R, b, W, H); continue; }
    if (!b.built) { drawSite(R, b, d, W, H); continue; }
    if (b.ruin) ctx.globalAlpha = 0.55;
    DRAW[b.type](R, W, H);
    ctx.globalAlpha = 1;
  }
}

function drawField(R, b, W, H) {
  const ripe = b.grow / CONFIG.CROP_GROW_DAYS;
  R(0, 0, W, H, b.built ? '#6e5032' : '#7d6a50');
  if (!b.built) { for (let y = 2; y < H; y += 6) R(1, y, Math.round((W - 2) * b.work / BUILDINGS.field.work), 1, '#5a4028'); return; }
  const row = !b.sown ? '#5a3e24' : ripe < 0.3 ? '#6f8a3a' : ripe < 0.75 ? '#4f9a36' : '#d8b44a';
  for (let y = 1; y < H; y += 3) R(1, y, W - 2, 1, row);
  if (b.sown && ripe >= 0.75) for (let x = 2; x < W - 1; x += 3) R(x, 0, 1, H, '#c49a34');
  R(0, 0, W, 1, '#8a6a40'); R(0, H - 1, W, 1, '#8a6a40'); R(0, 0, 1, H, '#8a6a40'); R(W - 1, 0, 1, H, '#8a6a40'); // low fence of stones
}

// Scaffolding poles at the corners, planks across and the walls rising with the work done.
function drawSite(R, b, d, W, H) {
  const k = Math.min(1, b.work / d.work), wall = Math.max(1, Math.round((H - 2) * k));
  R(1, H - 1 - wall, W - 2, wall, '#9c7a52');
  R(0, 0, 1, H, '#c8a878'); R(W - 1, 0, 1, H, '#c8a878');
  for (let y = 2; y < H; y += 4) R(0, y, W, 1, '#b89868');
}

const DRAW = {
  hut(R) {
    R(1, 4, 6, 4, '#7a5a38'); R(2, 2, 4, 2, '#b89858'); R(3, 0, 2, 2, '#c8a868'); R(0, 4, 8, 1, '#a88848');
    R(3, 6, 2, 2, '#2a1a10');
  },
  house(R) {
    R(1, 7, 14, 9, '#c8a878'); R(1, 7, 14, 1, '#a88858'); // walls
    R(0, 3, 16, 4, '#9a4a2c'); R(2, 1, 12, 2, '#aa5634'); R(4, 0, 8, 1, '#b8603a'); // roof
    R(11, 0, 2, 3, '#6a6a6a'); // chimney
    R(6, 11, 3, 5, '#4a2e1a'); R(2, 10, 3, 3, '#ffd88a'); R(11, 10, 3, 3, '#ffd88a'); // door, lit windows
  },
  storage_pit(R) { R(1, 2, 6, 5, '#3a2c1e'); R(0, 2, 8, 1, '#6a5038'); R(2, 1, 4, 1, '#8a6a48'); },
  well(R) { R(1, 3, 6, 5, '#8a8a90'); R(2, 4, 4, 3, '#3a6aa0'); R(1, 0, 1, 4, '#6a4a2a'); R(6, 0, 1, 4, '#6a4a2a'); R(0, 0, 8, 1, '#8a5a34'); },
  granary(R) {
    for (let x = 2; x < 23; x += 5) R(x, 18, 2, 6, '#5a3e24'); // stilts against mice and damp
    R(1, 9, 22, 9, '#a07a48'); R(1, 9, 22, 1, '#806038');
    R(0, 3, 24, 6, '#c8a858'); R(3, 1, 18, 2, '#d8b868'); R(7, 0, 10, 1, '#e0c070'); // thatch
    R(10, 12, 4, 6, '#3a2616');
  },
  shrine(R) { R(1, 12, 14, 4, '#8a8478'); R(3, 3, 3, 9, '#b8b0a0'); R(10, 3, 3, 9, '#b8b0a0'); R(2, 1, 12, 2, '#a8a090'); R(7, 8, 2, 3, '#ffcc66'); },
  market(R) {
    const awn = ['#c04a3a', '#3a7ac0', '#d8b040', '#4a9a4a'];
    for (let k = 0; k < 4; k++) {
      const x = (k % 2) * 12 + 1, y = Math.floor(k / 2) * 12 + 1;
      R(x, y + 4, 10, 5, '#8a6a40'); R(x - 1, y, 12, 4, awn[k]); for (let s = 0; s < 12; s += 4) R(x - 1 + s, y, 2, 4, '#f0e8d8');
      R(x + 2, y + 5, 2, 2, '#d8a040'); R(x + 6, y + 5, 2, 2, '#a84a3a');
    }
  },
};

// Town nameplates: name, population and stage over the plaza.
export function drawNameplates(ctx, w, camera) {
  const scale = camera.scale();
  ctx.font = `bold ${scale < CONFIG.PERSON_DOT_SCALE ? 10 : 12}px sans-serif`; ctx.textAlign = 'center';
  for (const b of w.state.bands) {
    if (!b.settled) continue;
    const [sx, sy] = camera.tileToScreen(b.campX + 0.5, b.campY - 1.5);
    const label = `${b.name} · ${b.members.length} · ${t(`stage.${STAGES[stageOf(w, b)]}`)}`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(20,16,12,0.7)'; ctx.fillRect(Math.floor(sx - tw / 2 - 4), Math.floor(sy - 12), Math.ceil(tw + 8), 16);
    ctx.fillStyle = '#f4e8c8'; ctx.fillText(label, sx, sy);
  }
}
