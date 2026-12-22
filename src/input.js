// Input (section 1): mouse, keyboard-free pointer handling and touch. Mouse: left uses the active
// tool (or drags the map when the tool does not paint), right or middle drag pans, wheel zooms.
// Touch: one finger paints or pans, two fingers pinch-zoom and pan, a long press inspects.
// Keyboard shortcuts live in main.js, next to the actions they trigger.
import { CONFIG } from './config.js';

export class Input {
  // h: { paints(): bool, start(tx, ty, shift), move(tx, ty, shift), end(tx, ty, shift), cancel(),
  //      inspect(tx, ty, x, y), hover(tx, ty, shift) }
  constructor(canvas, camera, h) {
    this.canvas = canvas; this.camera = camera; this.h = h;
    this.pointers = new Map();
    this.mode = null; // 'tool' | 'pan' | 'pinch' | 'pending' (touch, waiting to see drag or long press)
    this.mouse = null; // last mouse position on the canvas, for edge pan and hover
    this.shift = false;
    this.longPress = null;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => this.up(e, true));
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.mouse = null; this.h.hover(null); } });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? CONFIG.ZOOM_STEP : 1 / CONFIG.ZOOM_STEP;
      this.camera.zoomAt(Math.abs(e.deltaY) > 200 ? f * f : f, e.offsetX, e.offsetY);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => { if (e.key === 'Shift') this.shift = true; });
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') this.shift = false; });
    window.addEventListener('blur', () => { this.shift = false; });
  }

  tile(e) { return this.camera.screenToTile(e.offsetX, e.offsetY).map(Math.floor); }
  exact(e) { const [fx, fy] = this.camera.screenToTile(e.offsetX, e.offsetY); return [Math.floor(fx), Math.floor(fy), fx, fy]; } // the tile, and the very point on it

  down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY, sx: e.offsetX, sy: e.offsetY });
    if (e.pointerType === 'touch') {
      if (this.pointers.size === 2) { // second finger: stop whatever one finger was doing, pinch
        if (this.mode === 'tool') this.h.cancel();
        clearTimeout(this.longPress);
        this.mode = 'pinch';
        this.pinch = this.pinchState();
      } else if (this.pointers.size === 1) {
        this.mode = 'pending';
        const at = this.exact(e);
        this.longPress = setTimeout(() => { if (this.mode === 'pending') { this.mode = null; this.h.inspect(...at); } }, CONFIG.LONG_PRESS_MS);
      }
      return;
    }
    if (e.button === 1 || e.button === 2 || (e.button === 0 && !this.h.paints())) { this.mode = 'pan'; return; }
    if (e.button === 0) {
      this.mode = 'tool';
      const [tx, ty] = this.tile(e);
      this.h.start(tx, ty, e.shiftKey);
    }
  }

  move(e) {
    if (e.pointerType === 'mouse') { this.mouse = [e.offsetX, e.offsetY]; const [tx, ty] = this.tile(e); this.h.hover(tx, ty, e.shiftKey); }
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
    p.x = e.offsetX; p.y = e.offsetY;
    if (this.mode === 'pending' && Math.hypot(p.x - p.sx, p.y - p.sy) > CONFIG.TAP_SLOP_PX) {
      clearTimeout(this.longPress);
      if (this.h.paints()) {
        this.mode = 'tool';
        const [sx, sy] = this.camera.screenToTile(p.sx, p.sy).map(Math.floor);
        this.h.start(sx, sy, false);
      } else this.mode = 'pan';
    }
    if (this.mode === 'pan') this.camera.panScreen(dx, dy);
    else if (this.mode === 'tool') { const [tx, ty] = this.tile(e); this.h.move(tx, ty, e.shiftKey); }
    else if (this.mode === 'pinch' && this.pointers.size === 2) {
      const now = this.pinchState();
      this.camera.panScreen(now.cx - this.pinch.cx, now.cy - this.pinch.cy);
      if (this.pinch.d > 0) this.camera.zoomNow(now.d / this.pinch.d, now.cx, now.cy);
      this.pinch = now;
    }
  }

  up(e, cancelled = false) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!p) return;
    clearTimeout(this.longPress);
    const [tx, ty] = this.tile(e);
    const tap = Math.hypot(p.x - p.sx, p.y - p.sy) <= CONFIG.TAP_SLOP_PX;
    if (this.mode === 'pending' && !cancelled) { // quick touch tap: one application of the tool
      if (this.h.paints()) { this.h.start(tx, ty, false); this.h.end(tx, ty, false); } else this.h.inspect(...this.exact(e));
    } else if (this.mode === 'tool') {
      if (cancelled) this.h.cancel(); else this.h.end(tx, ty, e.shiftKey);
    } else if (this.mode === 'pan' && tap && e.button === 0 && !cancelled) this.h.inspect(...this.exact(e));
    if (this.mode === 'pinch' && this.pointers.size === 1) { this.mode = 'pan'; return; } // lifting one finger keeps panning
    if (!this.pointers.size) this.mode = null;
  }

  pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  strokeActive() { return this.mode === 'tool'; }
}
