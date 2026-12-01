// Camera (section 21): top-down view, smooth zoom around the cursor, drag pan, clamped to the map.
// Positions are in tiles; scale() is CSS pixels per tile (TILE_PX at zoom 1).
import { CONFIG } from './config.js';

export class Camera {
  constructor() {
    this.x = 0; this.y = 0; // tile at the screen center
    this.zoom = 1; this.targetZoom = 1;
    this.anchor = null; // screen point that stays fixed while zooming
    this.viewW = 1; this.viewH = 1; this.dpr = 1;
    this.worldSize = 0;
  }

  resize(w, h, dpr) { this.viewW = w; this.viewH = h; this.dpr = dpr; this.clamp(); }

  // Fit the whole map between the top bar and the toolbar (padTop/padBottom in CSS px).
  frame(worldSize, padTop = 0, padBottom = 0) {
    this.worldSize = worldSize;
    const fit = Math.min(this.viewW, this.viewH - padTop - padBottom) / (worldSize * CONFIG.TILE_PX);
    this.zoom = this.targetZoom = Math.max(CONFIG.ZOOM_MIN, Math.min(CONFIG.ZOOM_MAX, fit * 0.95));
    this.x = worldSize / 2;
    this.y = worldSize / 2 + (padBottom - padTop) / 2 / this.scale();
  }

  scale() { return CONFIG.TILE_PX * this.zoom; }
  screenToTile(sx, sy) { const s = this.scale(); return [this.x + (sx - this.viewW / 2) / s, this.y + (sy - this.viewH / 2) / s]; }
  tileToScreen(tx, ty) { const s = this.scale(); return [(tx - this.x) * s + this.viewW / 2, (ty - this.y) * s + this.viewH / 2]; }

  zoomAt(factor, sx, sy) {
    this.targetZoom = Math.max(CONFIG.ZOOM_MIN, Math.min(CONFIG.ZOOM_MAX, this.targetZoom * factor));
    this.anchor = [sx, sy];
  }

  // Pinch zoom sets the zoom directly (fingers expect no lag).
  zoomNow(factor, sx, sy) {
    const [ax, ay] = this.screenToTile(sx, sy);
    this.zoom = this.targetZoom = Math.max(CONFIG.ZOOM_MIN, Math.min(CONFIG.ZOOM_MAX, this.zoom * factor));
    const [bx, by] = this.screenToTile(sx, sy);
    this.x += ax - bx; this.y += ay - by;
    this.clamp();
  }

  panScreen(dx, dy) { const s = this.scale(); this.x -= dx / s; this.y -= dy / s; this.clamp(); }
  centerOn(tx, ty) { this.x = tx; this.y = ty; this.clamp(); }

  update() {
    if (Math.abs(this.targetZoom - this.zoom) < 1e-3) { this.zoom = this.targetZoom; return; }
    const [sx, sy] = this.anchor || [this.viewW / 2, this.viewH / 2];
    const [ax, ay] = this.screenToTile(sx, sy);
    this.zoom += (this.targetZoom - this.zoom) * CONFIG.ZOOM_LERP;
    const [bx, by] = this.screenToTile(sx, sy);
    this.x += ax - bx; this.y += ay - by; // keep the point under the cursor still
    this.clamp();
  }

  clamp() {
    if (!this.worldSize) return;
    this.x = Math.max(0, Math.min(this.worldSize, this.x));
    this.y = Math.max(0, Math.min(this.worldSize, this.y));
  }
}
