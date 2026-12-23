/**
 * Seeded randomness. Only integer math and basic arithmetic are used, so the
 * same seed gives the same result in every browser and in Node.
 */

/** The simulation's own dice. `state` is saved with the city, so a loaded city carries on the same way. */
export class Dice {
  state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** From 0 (included) to 1 (not included). */
  roll(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  chance(probability: number): boolean {
    return this.roll() < probability;
  }

  /** A whole number from 0 up to, but not including, `limit`. */
  below(limit: number): number {
    return Math.floor(this.roll() * limit);
  }

  between(low: number, high: number): number {
    return low + this.roll() * (high - low);
  }

  pick<T>(items: ArrayLike<T>): T {
    return items[this.below(items.length)];
  }

  /** Rounds up or down at random so the average comes out right: 2.3 is 3 about 30% of the time. */
  round(value: number): number {
    const whole = Math.floor(value);
    return whole + (this.roll() < value - whole ? 1 : 0);
  }
}

/** A repeatable stream of numbers from 0 (included) to 1 (not included). */
export function createRng(seed: number): () => number {
  const dice = new Dice(seed);
  return () => dice.roll();
}

/** A repeatable number from 0 to 1 for one grid point. */
export function hash2(seed: number, x: number, y: number): number {
  let h = seed ^ Math.imul(x + 0x9e37, 0x27d4eb2d) ^ Math.imul(y + 0x79b9, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(seed: number, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const top = hash2(seed, x0, y0) * (1 - u) + hash2(seed, x0 + 1, y0) * u;
  const bottom = hash2(seed, x0, y0 + 1) * (1 - u) + hash2(seed, x0 + 1, y0 + 1) * u;
  return top * (1 - v) + bottom * v;
}

/** Smooth noise with detail at several scales. `scale` is the size of the largest shapes, in tiles. */
export function layeredNoise(seed: number, x: number, y: number, scale: number, octaves: number): number {
  let sum = 0;
  let weight = 0;
  let amplitude = 1;
  let frequency = 1 / scale;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise((seed + i * 1013) | 0, x * frequency, y * frequency) * amplitude;
    weight += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return sum / weight;
}

/** Turns what a player typed into a seed. Whole numbers are used as they are, other text is hashed. */
export function parseSeed(text: string): number {
  const trimmed = text.trim();
  if (/^\d{1,10}$/.test(trimmed) && Number(trimmed) <= 0xffffffff) return Number(trimmed);
  let h = 0x811c9dc5;
  for (let i = 0; i < trimmed.length; i++) h = Math.imul(h ^ trimmed.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
