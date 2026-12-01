// Event bus (spec section 1): systems talk through named events instead of calling each other.
// Phase 1 events: worldCreated, worldLoaded, worldSaved, newHour, newDay, newMonth, newSeason,
// newYear, systemError, terrainEdited, undo, settingsChanged, languageChanged.
export class EventBus {
  constructor() { this.handlers = new Map(); }
  on(name, fn) {
    if (!this.handlers.has(name)) this.handlers.set(name, []);
    this.handlers.get(name).push(fn);
    return () => this.off(name, fn);
  }
  off(name, fn) {
    const list = this.handlers.get(name);
    if (list) list.splice(list.indexOf(fn) >>> 0, 1);
  }
  emit(name, payload) {
    const list = this.handlers.get(name);
    if (list) for (const fn of list.slice()) fn(payload);
  }
}
