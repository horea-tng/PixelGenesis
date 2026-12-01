// Seeded randomness. The simulation never calls Math.random or Date.now (spec section 1):
// every random draw goes through an Rng passed explicitly, so a seed always gives the same world.

// sfc32: small, fast, 128-bit state, passes PractRand. State is 4 uint32 so it saves as plain JSON.
export class Rng {
  constructor(seed) {
    const h = seedToInts(seed);
    this.s = [h[0], h[1], h[2], h[3]];
    for (let i = 0; i < 15; i++) this.u32(); // warm up so similar seeds diverge
  }
  u32() {
    const s = this.s;
    const t = (((s[0] + s[1]) >>> 0) + s[3]) >>> 0;
    s[3] = (s[3] + 1) >>> 0;
    s[0] = (s[1] ^ (s[1] >>> 9)) >>> 0;
    s[1] = (s[2] + (s[2] << 3)) >>> 0;
    s[2] = (((s[2] << 21) | (s[2] >>> 11)) + t) >>> 0; // keep every word unsigned so saves round-trip
    return t;
  }
  float() { return this.u32() / 4294967296; } // [0, 1)
  range(a, b) { return a + (b - a) * this.float(); }
  int(a, b) { return a + Math.floor(this.float() * (b - a + 1)); } // inclusive
  chance(p) { return this.float() < p; }
  gauss(mean = 0, sd = 1) { // Box-Muller
    const u = 1 - this.float(), v = this.float();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  pick(arr) { return arr[Math.floor(this.float() * arr.length)]; }
  getState() { return this.s.slice(); }
  setState(s) { this.s = s.map((v) => v >>> 0); }
}

// Seeds can be numbers or text typed by the player; both hash to four uint32 (cyrb128).
export function seedToInts(seed) {
  const str = String(seed);
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

// Stateless integer hash for per-tile and per-pixel variation (rendering, noise lattices).
export function hash2(x, y, salt = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
export const hash01 = (x, y, salt) => hash2(x, y, salt) / 4294967296;

// FNV-1a over byte arrays: the world hash used by the determinism and save checks (section 26).
export function fnv1a(bytesList, h = 2166136261) {
  for (const bytes of bytesList) {
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619);
  }
  return h >>> 0;
}
