// Seeds falling from the sky when the player plants trees, bushes, crops or flowers (WorldBox
// style). Purely visual: the plants are already placed by the power; the seeds land over the next
// half second and leave a small puff.
const COLOR = { plant_trees: '#8a5a2e', plant_bushes: '#d8303a', plant_crops: '#e8c048', plant_flowers: '#f07ab0', fertilize: '#ffe066' };
const seeds = [];
const MAX = 400;

export const isSeedTool = (tool) => tool in COLOR;

// A handful of seeds over the brush circle at tile (x, y).
export function dropSeeds(tool, x, y, radius, now = performance.now()) {
  const n = Math.min(14, 2 + Math.round(radius * 1.5));
  for (let k = 0; k < n && seeds.length < MAX; k++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * radius;
    seeds.push({ x: x + 0.5 + Math.cos(a) * r, y: y + 0.5 + Math.sin(a) * r, t0: now + Math.random() * 250, dur: 420 + Math.random() * 260, c: COLOR[tool], drift: (Math.random() - 0.5) * 0.6 });
  }
}

export function drawSeeds(ctx, camera, now) {
  if (!seeds.length) return;
  const px = Math.max(2, Math.round(camera.scale() / 4));
  for (let k = seeds.length - 1; k >= 0; k--) {
    const s = seeds[k], f = (now - s.t0) / s.dur;
    if (f < 0) continue;
    if (f > 1.35) { seeds.splice(k, 1); continue; }
    const [sx, sy] = camera.tileToScreen(s.x, s.y);
    if (f <= 1) { // falling: eased in, a little sideways sway
      const e = f * f, fall = (1 - e) * 140, sway = Math.sin(f * 9) * 4 + s.drift * (1 - f) * 20;
      ctx.fillStyle = '#1a140f'; ctx.fillRect(Math.round(sx + sway) - 1, Math.round(sy - fall) - 1, px + 2, px + 2);
      ctx.fillStyle = s.c; ctx.fillRect(Math.round(sx + sway), Math.round(sy - fall), px, px);
    } else { // landed: a puff of dust spreading out
      const g = (f - 1) / 0.35, r = px * (1 + g * 2);
      ctx.fillStyle = `rgba(235, 225, 200, ${0.6 * (1 - g)})`;
      ctx.fillRect(Math.round(sx - r), Math.round(sy - px / 2), Math.round(px), Math.round(px));
      ctx.fillRect(Math.round(sx + r - px), Math.round(sy - px / 2), Math.round(px), Math.round(px));
    }
  }
}
