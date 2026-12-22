// People on the map (section 21): who wears what, and what they are seen doing. Clothes follow the era,
// the job and the kingdom's colour; weapons, shields, helmets and armour are the ones they own
// (items.js); the pose follows the work: walking with a stride that matches the ground covered,
// swinging axes, picks and hammers, bending over the crops, carrying the load home, sitting down to eat, talking face to face, swimming, sleeping on a mat. People inside a house are not
// drawn. Between two steps of the simulation everyone is moved smoothly. Zoomed far out people are dots.
import { CONFIG } from './config.js';
import { TICKS_PER_DAY, WATER } from './world.js';
import { MATERIALS, ITEM_TYPES } from './data.js';
import { hash01 } from './rng.js';
import { indoors, building, townColor } from './town.js';
import { flagRamp, roofRamp } from './building_art.js';
import { peopleSheet, drawBody, drawThing, drawArms, drawShot, drawBubble, POSE } from './people_art.js';

const SKIN = [[247, 224, 205], [232, 196, 160], [205, 160, 115], [160, 112, 72], [110, 72, 45], [70, 45, 30]];
const HAIR = { blond: '#d8b86a', brown: '#5a3a22', black: '#231a15', red: '#a8462a', white: '#eeeeee', gray: '#b4b2ae' };
const css = (c) => `rgb(${c.map(Math.round).join(',')})`;
function skinColor(v) { const k = Math.min(SKIN.length - 1.001, v * (SKIN.length - 1)), i = Math.floor(k), f = k - i; return css(SKIN[i].map((c, q) => c + (SKIN[i + 1][q] - c) * f)); }

// Everyday clothes and trousers of each era.
const CLOTHES = [
  ['#8a6a48', '#9a7a52', '#6f5a40', '#a88a60', '#7c5236'], ['#c9b48a', '#b08a5a', '#a8563c', '#7d8a55', '#9c7a4a'], ['#d8cba8', '#b5653c', '#7f8f52', '#6a7f96', '#a8894e'],
  ['#ece4cf', '#dcd0b4', '#c4704a', '#8a9a5c', '#6e86a4'], ['#7a4a3a', '#55704c', '#5e648c', '#94723e', '#74506e', '#a89068'], ['#8e323e', '#305f80', '#42704e', '#ac7c30', '#5e4070', '#d2c4a2'],
  ['#4e4e58', '#70563f', '#44566a', '#80705a', '#8e5a44', '#b0a690'], ['#cc4e3e', '#3e7ec8', '#e2e2dc', '#4e9e5e', '#e2b244', '#62626c', '#e58a4a'], ['#ececec', '#35353d', '#38bab2', '#f27e5e', '#8e7ee2', '#9ed04e', '#f2c84e'],
];
const LEGS = [null, null, null, null, '#4e3d30', '#3e3a3a', '#38373d', '#3e5478', '#34394a'];
const HELMET = { cap: 'furcap', helmet: 'helmet', great_helm: 'fullhelm', shako: 'shako', steel_helmet: 'steel' };

// What one person looks like: everything the sprite sheet depends on.
function dress(p, era, color, king) {
  const h = (k) => hash01(p.id, k, 71), child = p.age < 13, F = p.sex === 'F', war = !!p.soldier || p.job === 'guard', { helmet, armor } = p.gear, own = flagRamp(color), R = roofRamp(color), gray = p.age > 45 + (1 - p.looks.gray) * 15;
  const L = CLOTHES[era], inColours = war || king || h(1) < 0.42, worker = ['builder', 'miner', 'farmer', 'woodcutter', 'toolmaker', 'smith'].includes(p.job);
  const look = {
    child, hair: p.sex === 'M' && p.looks.bald && p.age > 35 ? 'bald' : p.looks.hairType === 'curly' && (!F || h(2) < 0.5) ? 'curly' : !F ? 'short' : era >= 4 && !child && h(3) < 0.55 ? 'bun' : 'long',
    skirt: !war && (F ? era < 7 || h(4) < 0.4 : era === 0), beard: !F && p.age >= 20 && p.looks.beard > (era >= 7 ? 0.7 : 0.45), hat: '', cloak: king || (war && era >= 2 && era <= 4), apron: false, robe: !F && !war && (era === 3 || (era < 6 && p.job === 'healer')), sleeve: era >= 4 || (era >= 2 && h(5) < 0.4),
    skin: skinColor(p.looks.skin), hairColor: gray ? HAIR.gray : HAIR[p.looks.hair] || HAIR.brown, cloth: inColours ? css(era >= 7 && war ? [96, 108, 70] : R[3]) : L[Math.floor(h(6) * L.length)], trim: css(own[inColours ? 4 : 3]),
    legs: LEGS[era] || (era >= 2 && h(7) < 0.4 ? '#6e5a44' : skinColor(p.looks.skin)), feet: era < 2 ? '#7a5636' : '#33241a', hatColor: '#d8b45a', hatTrim: css(own[3]), apronColor: css(R[2]),
  };
  if (armor?.type === 'vest') look.cloth = '#4a5044'; else if (armor && armor.type !== 'uniform') { const c = MATERIALS[armor.mat].c; look.cloth = c[armor.type === 'mail' ? 1 : 0]; look.sleeve = true; if (armor.type === 'plate') look.legs = c[1]; }
  if (king) { look.hat = 'crown'; look.hatTrim = '#f4cc4a'; } else if (helmet) {
    look.hat = helmet.type === 'helmet' && (era === 2 || era === 3) ? 'plumed' : HELMET[helmet.type]; look.hatColor = helmet.type === 'steel_helmet' ? '#5c6844' : helmet.type === 'shako' ? '#2e323a' : MATERIALS[helmet.mat].c[0];
    if (helmet.type === 'cap') look.hatTrim = '#e8e0cc';
  } else if (war) look.hat = 'band'; else if (!child) {
    const j = p.job;
    if (j === 'leader') { look.hat = era < 6 ? 'band' : 'tophat'; look.hatColor = '#2c2a30'; look.hatTrim = '#f0c84a'; } else if (j === 'farmer' || (j === 'fisher' && h(8) < 0.6)) { look.hat = era >= 7 ? 'cap' : era ? 'straw' : ''; if (era >= 7) look.hatColor = j === 'farmer' ? '#4e8a3e' : '#3e6e9e'; } else if (j === 'miner' && era) { look.hat = 'miner'; look.hatColor = era >= 6 ? '#e8c040' : '#8a7a66'; look.hatTrim = '#ffe88a'; } else if (j === 'builder' && era >= 7) { look.hat = 'hard'; look.hatColor = '#f2b830'; } else if (j === 'hunter' && era < 6) { look.hat = 'hood'; look.hatColor = '#5e7040'; } else if (j === 'healer' && era >= 3) { look.hat = 'hood'; look.hatColor = '#e8e4d8'; } else if (worker && era >= 4 && h(9) < 0.7) { look.hat = 'cap'; look.hatColor = L[Math.floor(h(10) * L.length)]; } else if (era === 5 && h(9) < 0.35) { look.hat = 'beret'; look.hatColor = css(R[2]); } else if (era === 6 && !F && h(9) < 0.3) { look.hat = 'tophat'; look.hatColor = '#2c2a30'; } else if (era === 4 && h(9) < 0.2) { look.hat = 'hood'; look.hatColor = look.cloth; }
    if (j === 'toolmaker' || j === 'smith' || (F && era >= 4 && era <= 6 && h(11) < 0.4)) { look.apron = true; look.apronColor = j === 'toolmaker' || j === 'smith' ? '#7a5434' : '#ece6d6'; }
  }
  return look;
}

// The person as the window shows them, seen from the front with all they wear and hold; gives back their colour.
export function drawPortrait(ctx, w, p, x, y, px) {
  const band = w.state.bands.find((b) => b.id === p.bandId), color = band ? townColor(band) : '#b09468', king = !!band && p.id === band.chiefId && (w.state.kingdoms || []).some((k) => k.capital === band.id), flag = css(flagRamp(color)[3]);
  drawBody(ctx, peopleSheet(dress(p, band?.era || 0, color, king)), POSE.f_stand, false, x, y, px);
  if (p.age >= 13) drawArms(ctx, p.gear, flag, false, x, y, px, 0, 0);
  return flag;
}

// How each person is shown between the steps of the simulation; forgotten with them.
const seen = new WeakMap();
function visual(p, v, band) {
  let s = seen.get(p);
  if (!s) seen.set(p, (s = { x: p.x, y: p.y, way: 0, view: 0, left: p.dir < 0, moving: 0, key: '', look: null, sheet: null, flag: null, frame: v.frame }));
  if (v.frame - s.frame > 3 || Math.hypot(p.x - s.x, p.y - s.y) > 4) { s.x = p.x; s.y = p.y; }
  const dx = (p.x - s.x) * v.ease, dy = (p.y - s.y) * v.ease, d = Math.hypot(dx, dy);
  s.frame = v.frame; s.x += dx; s.y += dy; s.way += d;
  const going = p.ai.path?.length > 0;
  if (d > 0.002) { if (Math.abs(dx) > Math.abs(dy) * 0.7) { s.view = 0; if (Math.abs(dx) > 0.001) s.left = dx < 0; } else s.view = dy > 0 ? 1 : 2; }
  s.moving = going || d > 0.01 ? 6 : Math.max(0, s.moving - 1);
  const era = band ? band.era || 0 : 0, color = band ? townColor(band) : '#b09468', king = !!band && p.id === band.chiefId && v.capitals.has(band.id), key = `${p.age < 13 ? 0 : p.age < 45 ? 1 : p.age | 0}|${era}|${color}|${p.job}|${p.soldier ? 1 : 0}|${king ? 1 : 0}|${p.gear.helmet?.id || 0}|${p.gear.armor?.id || 0}`;
  if (s.key !== key) { s.key = key; s.look = dress(p, era, color, king); s.sheet = peopleSheet(s.look); s.flag = css(flagRamp(color)[3]); }
  return s;
}

const LOAD = { forage: 'basket', fish: 'basket', hunt: 'sack', firewood: 'log', chop: 'log', mine: 'sack' };
const TOOL = { chop: 'axe', firewood: 'axe', mine: 'pick', build: 'hammer', build_shelter: 'hammer', toolmaking: 'hammer', forge: 'hammer' };
const CHIP = { axe: '#d0a05a', pick: '#b8b6b0', hammer: '#d8c49a' };
const HEAD = ['stone', 'bronze', 'iron', 'iron', 'steel', 'steel', 'steel', 'steel', 'steel']; // of a tool borrowed for the job
const SIT = new Set(['eat', 'toolmaking', 'make_art', 'warm', 'sulk']);

function drawPerson(v, p, s, band) {
  const { ctx, px, now } = v, [sx, sy] = v.at(s.x, s.y), w = v.w, i = (p.y | 0) * w.size + (p.x | 0), t = p.ai.task, L = s.look, era = band ? band.era || 0 : 0, id = p.id;
  if (p.health < CONFIG.DOWNED_HEALTH || (p.body.asleep && !s.moving)) { drawLying(v, s, sx, sy, p.health >= CONFIG.DOWNED_HEALTH); return; }
  const wet = w.tiles.waterType[i] !== WATER.NONE && !w.tiles.road[i] && w.tiles.ice[i] <= 20, walk = s.moving > 0, beat = Math.floor(now / 230 + id * 0.7), work = !walk && t?.phase === 'work' ? t.id : null;
  const arms = p.gear.weapon, far = !!(arms && ITEM_TYPES[arms.type].shot), fight = p.soldier?.fight > w.tick - TICKS_PER_DAY / 24 || (far && p.shot && w.tick - p.shot[0] < CONFIG.SHOT_TICKS * 2);
  let pose = POSE.stand, left = fight ? p.dir < 0 : s.left, lift = 0, tool = null, chip = null;
  if (fight) pose = beat & 1 && !far ? POSE.up : POSE.reach; else if (walk) {
    const step = Math.floor(s.way / (L.child ? 0.16 : 0.24)) & 3;
    pose = s.view === 0 ? POSE.w0 + step : step & 1 ? (s.view === 1 ? POSE.f_stand : POSE.b_stand) : (s.view === 1 ? POSE.f_w0 : POSE.b_w0) + (step >> 1);
    if (!p.soldier && s.view === 0 && t) tool = t.phase === 'back' ? LOAD[t.id] : t.id === 'build' && (id & 1) ? (building(w, t.site)?.type === 'field' ? 'hoe_up' : era >= 3 && id & 2 ? 'block' : 'plank') : t.id === 'fish' ? 'rod' : t.id === 'mine' ? 'pick_up' : t.id === 'chop' ? 'axe_up' : null;
  } else if (work) {
    const site = t.site ? building(w, t.site) : null, other = t.target ? w.byId.get(t.target) : null;
    if (other && other.x !== undefined && Math.abs(other.x - p.x) > 0.2) left = other.x < p.x; else if (site) left = p.x > site.x + 1.5; 
    if (site?.type === 'field') { const up = beat % 3 === 0; pose = up ? POSE.up : POSE.bend; tool = era ? (up ? 'hoe_up' : 'hoe_down') : null; } else if (TOOL[work] && !(work === 'firewood' && t.scrub)) {
      const up = beat % 2 === 0, kind = TOOL[work]; pose = SIT.has(work) ? POSE.sit : up ? POSE.up : POSE.down; tool = SIT.has(work) ? (up ? 'hammer_up' : null) : `${kind}_${up ? 'up' : 'down'}`; if (!up && !SIT.has(work)) chip = work === 'forge' ? '#ffc040' : CHIP[kind];
    } else if (work === 'forage' || work === 'firewood' || work === 'care_sick') pose = beat % 7 < 5 ? POSE.bend : POSE.reach;
    else if (work === 'drink' || work === 'bathe') pose = beat % 5 < 3 ? POSE.bend : POSE.stand;
    else if (work === 'fish') { pose = POSE.reach; tool = 'rod'; } else if (work === 'eat') { pose = POSE.sit; tool = beat % 4 < 2 ? 'bowl' : null; } else if (SIT.has(work)) pose = POSE.sit;
    else if (work === 'play' && p.gear.tool?.type === 'toy' && id & 1) { pose = POSE.sit; tool = 'toy'; } else if (work === 'play') { lift = Math.abs(Math.sin(now / 170 + id)) > 0.55 ? 2 : 0; if (beat % 9 < 4) left = !left; } else if (work === 'learn' || work === 'teach') { pose = beat % 6 < 2 ? POSE.reach : POSE.stand; tool = era >= 3 ? 'book' : null; } else if (work === 'socialize') pose = beat % 5 === 0 ? POSE.reach : POSE.stand;
  }
  if (!walk && !fight && pose === POSE.stand && !tool) { // standing about: they turn round now and then, some sit down
    const mood = Math.floor(now / 2600 + id * 0.37), r = hash01(id, mood, 19);
    if (work === 'idle' && r < 0.3) pose = POSE.sit; else if (!t?.target) { if (r < 0.62) pose = POSE.f_stand; else if (r > 0.92) pose = POSE.b_stand; left = hash01(id, mood, 23) < 0.5; }
  }
  if (wet) { // swimming: head and shoulders, and a ripple
    ctx.save(); ctx.beginPath(); ctx.rect(sx - px * 7, sy - px * 14, px * 14, px * 12.4); ctx.clip(); drawBody(ctx, s.sheet, pose, left, sx, sy + px * 3, px); ctx.restore();
    const r = Math.floor(now / 260 + id) & 1; ctx.fillStyle = 'rgba(225,242,252,0.75)'; ctx.fillRect(Math.round(sx - px * (3 + r)), Math.round(sy - px * 2), Math.round(px * (6 + r * 2)), Math.max(1, Math.round(px * 0.8)));
    return;
  }
  const behind = tool === 'basket' || tool === 'sack';
  if (behind) drawThing(ctx, tool, left, sx, sy, px, lift);
  drawBody(ctx, s.sheet, pose, left, sx, sy, px, lift);
  if (work === 'forge') drawThing(ctx, 'anvil', left, sx, sy, px, 0);
  if (tool && !behind) { const own = p.gear.tool; drawThing(ctx, tool, left, sx, sy, px, lift, tool === 'toy' ? own.mat : /^(axe|pick|hammer|hoe)/.test(tool) ? (own && !['wood', 'bone', 'cloth', 'leather'].includes(own.mat) ? own.mat : HEAD[era]) : null); }
  if (fight || (!tool && !L.child && pose !== POSE.sit && pose !== POSE.bend && (era < 7 || p.soldier || p.job === 'guard' || p.job === 'hunter'))) drawArms(ctx, p.gear, s.flag, left, sx, sy, px, fight ? (beat & 1 && !far ? 1 : 2) : 0, lift);
  if (!arms && p.age > 66 && !tool && !walk) drawThing(ctx, 'cane', left, sx, sy, px, 0);
  if (w.tick - p.hurt < 9) { const f = (w.tick - p.hurt) / 9; ctx.fillStyle = '#d8281e'; for (const [a, b] of [[-3, 6], [2, 7], [0, 4]]) ctx.fillRect(Math.round(sx + a * (1 + f) * px), Math.round(sy - (b + Math.sin(f * 3.1) * 3) * px), Math.ceil(px), Math.ceil(px)); }
  if (chip) { const f = (now / 230 + id * 0.7) % 1, d = left ? -1 : 1; ctx.fillStyle = chip; for (const [a, b] of [[5, 5], [6, 3]]) ctx.fillRect(Math.round(sx + d * (a + f * 3) * px), Math.round(sy - (b + Math.sin(f * 3.1) * 3) * px), Math.ceil(px), Math.ceil(px)); }
}
// Asleep on a mat under a blanket, or lying hurt on the ground.
function drawLying(v, s, sx, sy, mat) {
  const { ctx, px } = v, L = s.look, d = s.left ? -1 : 1, n = L.child ? 5 : 7, R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(sx + (d > 0 ? x : -x - w) * px), Math.round(sy + y * px), Math.ceil(w * px), Math.ceil(h * px)); };
  R(-n / 2 - 1, -4, n + 4, 5, 'rgba(24,16,12,0.7)');
  if (mat) { R(-n / 2, -3, n + 2, 3, '#b8955a'); R(-n / 2, 0, n + 2, 1, 'rgba(20,16,10,0.25)'); }
  R(-n / 2, -4, n - 1, 3, L.cloth); R(-n / 2, -4, n - 1, 1, L.trim); R(n / 2 - 1, -4, 3, 3, L.skin); R(n / 2, -4, 2, 1, L.hairColor); R(n / 2 + 1, -3, 1, 2, L.hairColor);
}

// Everyone in view goes into the scene's list; speech and the selection frame are drawn last.
export function addPeople(items, v) {
  const w = v.w;
  addGround(items, v);
  if (!w.people?.length) return;
  const { px, ctx } = v, babies = new Map();
  for (const p of w.people) if (p.ai.carriedBy) babies.set(p.ai.carriedBy, p);
  for (const p of w.people) {
    if (p.x < v.x0 - 1 || p.x > v.x1 + 1 || p.y < v.y0 - 1 || p.y > v.y1 + 2 || p.ai.carriedBy) continue;
    const band = v.bands.get(p.bandId);
    if (v.far) { const [sx, sy] = v.at(p.x, p.y), n = Math.max(2, Math.round(v.scale * 0.45)); ctx.fillStyle = p.id === v.person ? '#ffff66' : visual(p, v, band).look.trim; ctx.fillRect(Math.round(sx - n / 2), Math.round(sy - n / 2), n, n); continue; }
    const s = visual(p, v, band);
    if (indoors(w, p) && p.id !== v.person) continue;
    items.push({ y: s.y, draw: () => {
      drawPerson(v, p, s, band);
      const baby = babies.get(p.id); if (baby) { const [sx, sy] = v.at(s.x, s.y), q = px, d = s.left ? -1 : 1; ctx.fillStyle = '#efe6d4'; ctx.fillRect(Math.round(sx + (d > 0 ? 0 : -3) * q), Math.round(sy - 6 * q), Math.ceil(3 * q), Math.ceil(2 * q)); ctx.fillStyle = skinColor(baby.looks.skin); ctx.fillRect(Math.round(sx + (d > 0 ? 2 : -3) * q), Math.round(sy - 6 * q), Math.ceil(q), Math.ceil(2 * q)); }
    }, x0: s.x - 0.5, y0: s.y - 1.3, x1: s.x + 0.5, y1: s.y, a: CONFIG.TREE_FRONT_ALPHA });
    const say = p.emote ? p.emote.id : p.bubble && hash01(p.id, w.tick + p.bubble.t, 5) < CONFIG.BUBBLE_SHARE * Math.min(1, CONFIG.BUBBLE_CROWD / (band?.members.length || 1)) ? p.bubble.icon : null; // tick + time left names this very remark
    if (say && v.scale >= CONFIG.ICON_MIN_SCALE) v.over.push(() => { const [sx, sy] = v.at(s.x, s.y); drawBubble(ctx, say, sx, sy - (s.look.child ? 8 : 11) * px, Math.max(1, px * 0.8)); });
    if (p.shot && w.tick - p.shot[0] <= CONFIG.SHOT_TICKS) v.over.push(() => { const [x0, y0] = v.at(s.x, s.y), [x1, y1] = v.at(p.shot[1], p.shot[2]); drawShot(ctx, p.shot[3], x0, y0 - 6 * px, x1, y1 - 4 * px, (w.tick - p.shot[0]) / CONFIG.SHOT_TICKS, px); });
    if (p.id === v.person) v.over.push(() => { const [sx, sy] = v.at(s.x, s.y); ctx.strokeStyle = '#ffff66'; ctx.lineWidth = 1; ctx.strokeRect(Math.floor(sx - px * 4) + 0.5, Math.floor(sy - px * 11) + 0.5, Math.ceil(px * 8), Math.ceil(px * 12)); });
  }
}

// Graves, felled trees and the fires of people who have not settled yet.
function addGround(items, v) {
  const w = v.w, H = TICKS_PER_DAY / 24, out = (x, y) => x < v.x0 - 2 || x > v.x1 + 2 || y < v.y0 - 2 || y > v.y1 + 2, T = CONFIG.TILE_PX;
  if (v.far) { for (const b of w.state.bands || []) if (!b.settled) v.box(b.campX * T, b.campY * T, T, T, b.fire ? '#ff9a2a' : '#665544'); return; }
  if (v.scale >= CONFIG.GRAVE_MIN_SCALE) for (const g of w.state.graves || []) if (!out(g.x, g.y) && w.tick - g.tick < CONFIG.GRAVE_DAYS * TICKS_PER_DAY && w.tiles.building[g.y * w.size + g.x] === -1 && !w.tiles.road[g.y * w.size + g.x]) items.push({ y: g.y + 0.7, draw: () => { const x = g.x * T + 2, y = g.y * T + 6; v.box(x - 1, y - 1, 7, 2, '#5e4a32'); v.box(x, y - 5, 4, 5, '#4a4b4e'); v.box(x + 1, y - 6, 2, 1, '#4a4b4e'); v.box(x, y - 5, 3, 4, '#9a9c9b'); v.box(x + 1, y - 5, 1, 3, '#6a6c6e'); v.box(x, y - 4, 3, 1, '#6a6c6e'); } });
  for (const f of w.state.felled || []) { // the tree lies there for a few hours, the stump for two days
    const age = w.tick - f.tick; if (age > TICKS_PER_DAY * 2 || out(f.x, f.y)) continue;
    items.push({ y: f.y + 0.7, draw: () => {
      const x = Math.floor(f.x) * T, y = Math.floor(f.y) * T; v.box(x + 2, y + 3, 4, 4, '#4a3020'); v.box(x + 2, y + 2, 4, 2, '#d8b47a'); v.box(x + 3, y + 2, 2, 1, '#b8945c');
      if (age < H * 4) { v.box(x + 6, y + 4, 9, 3, '#4a3020'); v.box(x + 6, y + 4, 9, 1, '#8a6040'); v.box(x + 13, y + 1, 7, 7, '#2f6b2a'); v.box(x + 14, y + 1, 5, 4, '#4a8f34'); v.box(x + 15, y + 1, 2, 2, '#6fb042'); }
    } });
  }
  for (const b of w.state.bands || []) { // a town has its own bonfire
    if (b.settled || out(b.campX, b.campY)) continue;
    items.push({ y: b.campY + 0.8, draw: () => {
      const x = b.campX * T + 4, y = b.campY * T + 5, f = Math.floor(v.now / 130) % 3;
      for (let k = 0; k < (b.shelter || 0) * 3; k++) { const a = (k / (b.shelter * 3)) * Math.PI * 2, hx = Math.round(x + Math.cos(a) * 17), hy = Math.round(y + Math.sin(a) * 12); for (let r = 0; r < 6; r++) v.box(hx - r, hy - 6 + r, r * 2 + 1, 1, r === 5 ? '#5c4026' : r % 2 ? '#8e6c44' : '#a8854f'); v.box(hx - 1, hy - 3, 2, 3, '#241811'); }
      v.box(x - 4, y - 1, 8, 3, '#6d6a64'); v.box(x - 3, y - 1, 6, 2, '#3a2a1c');
      if (b.fire) { v.box(x - 2, y - 4 - (f & 1), 4, 4 + (f & 1), '#ff7a1c'); v.box(x - 1, y - 6 + (f === 2 ? 1 : 0), 2, 4, '#ffd04a'); }
    } });
  }
}
