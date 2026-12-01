// Genetics (section 5): every being carries a diploid genome. Children get one allele per locus
// from each parent; loci on one chromosome travel together unless a crossover falls between them;
// alleles mutate rarely (more with old fathers); dominance, recessive hidden conditions, albinism
// overriding pigment (epistasis) and X-linked loci give realistic family patterns. The phenotype is
// genes plus environment: body.js and mind.js add childhood food, illness and upbringing.
import { CONFIG } from './config.js';
import { LOCI } from './data.js';

export const NL = LOCI.length;
export const LOCUS = Object.fromEntries(LOCI.map((l, i) => [l.id, i]));
const NONE = -1; // the missing second X allele of a male
const CHROMS = (() => { // loci grouped by chromosome, ordered by position
  const m = new Map();
  LOCI.forEach((l, i) => { if (!m.has(l.chrom)) m.set(l.chrom, []); m.get(l.chrom).push(i); });
  for (const list of m.values()) list.sort((a, b) => LOCI[a].pos - LOCI[b].pos);
  return [...m.entries()];
})();

// Genome layout: [allele A of locus 0..NL-1, allele B of locus 0..NL-1]; A from the mother, B from the father.
export function randomGenome(rng, sex, race = null) {
  const g = new Float32Array(NL * 2);
  for (let i = 0; i < NL; i++) {
    const l = LOCI[i], mean = race?.alleleMeans?.[l.id] ?? 0.5;
    for (const k of [0, 1]) {
      if (l.mode === 'add') g[i + k * NL] = clamp01(rng.gauss(mean, CONFIG.ALLELE_SD));
      else g[i + k * NL] = rng.chance(l.freq) ? 1 : 0;
    }
    if (l.mode === 'x' && sex === 'M') g[i + NL] = NONE;
  }
  return g;
}

// One gamete: walk each chromosome, switching strand at crossovers (chance grows with distance).
function gamete(rng, g, parentSex, childSex) {
  const out = new Float32Array(NL);
  for (const [chrom, loci] of CHROMS) {
    if (chrom === 0 && parentSex === 'M') { // the father gives his X to daughters and his Y to sons
      for (const i of loci) out[i] = childSex === 'F' ? g[i] : NONE;
      continue;
    }
    let strand = rng.chance(0.5) ? 1 : 0, pos = 0;
    for (const i of loci) {
      if (rng.chance((LOCI[i].pos - pos) * CONFIG.CROSSOVER_PER_CHROMOSOME)) strand ^= 1;
      pos = LOCI[i].pos;
      out[i] = g[i + strand * NL];
    }
  }
  return out;
}

// A child's genome from both parents. fatherAge raises the mutation rate (section 5).
export function childGenome(rng, mother, father, childSex, fatherAge = 30, mutationMul = 1) {
  const a = gamete(rng, mother, 'F', childSex), b = gamete(rng, father, 'M', childSex);
  const g = new Float32Array(NL * 2);
  g.set(a, 0); g.set(b, NL);
  const rate = CONFIG.MUTATION_RATE * mutationMul * (1 + Math.max(0, fatherAge - 30) * CONFIG.MUTATION_PER_FATHER_YEAR);
  for (let k = 0; k < NL * 2; k++) {
    if (g[k] === NONE || !rng.chance(rate)) continue;
    const l = LOCI[k % NL];
    if (l.mode === 'add') g[k] = clamp01(g[k] + rng.gauss(0, rng.chance(CONFIG.MUTATION_BIG_SHARE) ? 0.3 : 0.05));
    else g[k] = 1 - g[k];
  }
  return g;
}

// Expressed value of a locus: additive 0-1, discrete 0 or 1 (inc: 0, 0.5, 1).
export function expr(g, id) {
  const i = LOCUS[id], a = g[i], b = g[i + NL], l = LOCI[i];
  if (b === NONE) return a; // male X: one copy decides
  switch (l.mode) {
    case 'add': case 'inc': return (a + b) / 2;
    case 'dom': return a || b ? 1 : 0;
    case 'rec': case 'x': return a && b ? 1 : 0;
    default: return 0;
  }
}
export const carrier = (g, id) => { const i = LOCUS[id]; return g[i + NL] !== NONE && (g[i] ? 1 : 0) + (g[i + NL] ? 1 : 0) === 1; };

// Standardized genetic value of a polygenic trait: mean of all alleles of the loci, as a z-score.
export function geneZ(g, ids) {
  let s = 0, n = 0;
  for (const id of ids) { const i = LOCUS[id]; s += g[i]; n++; if (g[i + NL] !== NONE) { s += g[i + NL]; n++; } }
  return (s / n - 0.5) / (CONFIG.ALLELE_SD / Math.sqrt(n));
}

// Adult height potential (cm): about 80% of the variance from genes (section 5), the rest from a
// birth-time developmental draw; childhood hunger and illness stunt it later (body.js).
const HEIGHT_LOCI = ['height1', 'height2', 'height3', 'height4', 'height5'];
export function heightPotential(g, sex, race, devZ) {
  const [mean, sd] = sex === 'M' ? race.heightM : race.heightF;
  return mean + sd * (Math.sqrt(CONFIG.HEIGHT_HERITABILITY) * geneZ(g, HEIGHT_LOCI) + Math.sqrt(1 - CONFIG.HEIGHT_HERITABILITY) * devZ);
}

// Looks (section 5): skin 3 additive loci; hair dark/light by dominance, red recessive; eyes brown >
// green > blue; albinism (recessive) overrides all pigment (epistasis); hair type incomplete dominance.
export function looks(g) {
  const albino = expr(g, 'albinism') === 1;
  const skin = albino ? 0 : (expr(g, 'skin1') + expr(g, 'skin2') + expr(g, 'skin3')) / 3;
  const hair = albino ? 'white' : expr(g, 'hairRed') ? 'red' : expr(g, 'hairDark') ? (skin > 0.55 ? 'black' : 'brown') : 'blond';
  const eyes = albino ? 'pink' : expr(g, 'eyeBrown') ? 'brown' : expr(g, 'eyeGreen') ? 'green' : 'blue';
  const t = expr(g, 'hairType');
  return { albino, skin, hair, eyes, hairType: t < 0.25 ? 'straight' : t < 0.75 ? 'wavy' : 'curly', beard: expr(g, 'beard'), gray: expr(g, 'earlyGray'), bald: expr(g, 'balding') === 1 };
}

// Hidden conditions that show (two copies, or one on a man's X).
export const CONDITIONS = ['brittleBones', 'weakHeart', 'blindness', 'deafness', 'infertility', 'colorBlind'];
export const conditions = (g) => CONDITIONS.filter((c) => expr(g, c) === 1);

// Sapience (section 5): intelligence and communication genes above the threshold.
export const sapient = (g) => (expr(g, 'intelligence1') + expr(g, 'intelligence2') + expr(g, 'intelligenceComm')) / 3 >= CONFIG.SAPIENCE_THRESHOLD;

// Kinship coefficient f(a, b) from the family tree (probability that alleles drawn from a and b
// are identical by descent); a child's inbreeding coefficient is f(mother, father).
// parentsOf(id) -> [motherId, fatherId] (null when unknown); birthOf(id) orders generations.
export function kinship(a, b, parentsOf, birthOf, depth = CONFIG.KINSHIP_DEPTH, memo = new Map()) {
  if (a == null || b == null || depth < 0) return 0;
  const key = a < b ? `${a}:${b}:${depth}` : `${b}:${a}:${depth}`;
  if (memo.has(key)) return memo.get(key);
  let f;
  if (a === b) {
    const [m, d] = parentsOf(a);
    f = 0.5 * (1 + kinship(m, d, parentsOf, birthOf, depth - 1, memo));
  } else {
    // recurse through the younger one's parents
    const younger = birthOf(a) >= birthOf(b) ? a : b, other = younger === a ? b : a;
    const [m, d] = parentsOf(younger);
    f = 0.5 * (kinship(m, other, parentsOf, birthOf, depth - 1, memo) + kinship(d, other, parentsOf, birthOf, depth - 1, memo));
  }
  memo.set(key, f);
  return f;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const genomeToArray = (g) => Array.from(g); // float32 values are exact in JSON numbers
export const arrayToGenome = (a) => Float32Array.from(a);
