// Seeded 2D gradient noise, fBm and ridged noise for world generation (section 2).
// Lattice gradients come from an integer hash (no tables, no trigonometry), so results are
// identical for a given seed on every run of the same JS engine.
import { hash2 } from './rng.js';

const GX = [1, -1, 1, -1, 1, -1, 0, 0];
const GY = [1, 1, -1, -1, 0, 0, 1, -1];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// Perlin-style gradient noise, output roughly in [-1, 1].
export function noise2(x, y, salt) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const g = (ix, iy, dx, dy) => {
    const h = hash2(ix, iy, salt) & 7;
    return GX[h] * dx + GY[h] * dy;
  };
  const u = fade(fx), v = fade(fy);
  const a = g(x0, y0, fx, fy), b = g(x0 + 1, y0, fx - 1, fy);
  const c = g(x0, y0 + 1, fx, fy - 1), d = g(x0 + 1, y0 + 1, fx - 1, fy - 1);
  const ab = a + (b - a) * u, cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 1.4;
}

// Fractal Brownian motion: octaves of noise, normalized to about [-1, 1].
export function fbm(x, y, salt, octaves, lacunarity, gain) {
  let sum = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(x * f, y * f, salt + o * 7919);
    norm += amp;
    amp *= gain;
    f *= lacunarity;
  }
  return sum / norm;
}

// Ridged multifractal: sharp crests where noise crosses zero, used for mountain ranges. Output [0, 1].
export function ridged(x, y, salt, octaves, lacunarity, gain) {
  let sum = 0, amp = 1, norm = 0, f = 1, weight = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(noise2(x * f, y * f, salt + o * 104729));
    n *= n * weight;
    weight = Math.min(1, n * 2);
    sum += n * amp;
    norm += amp;
    amp *= gain;
    f *= lacunarity;
  }
  return sum / norm;
}
