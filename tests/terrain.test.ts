import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance.ts';
import { createCity } from '../src/sim/city.ts';
import { parseSeed } from '../src/sim/rng.ts';
import { patches } from '../src/sim/terrain.ts';
import { Terrain, canBuildOn } from '../src/sim/tiles.ts';

/** Made once and shared, because making maps is the slow part. */
const CITIES = Array.from({ length: 60 }, (_, i) => createCity(i * 7919 + 1));

describe('map generation', () => {
  it('gives the same map for the same seed', () => {
    expect(createCity(42)).toEqual(createCity(42));
  });

  it('gives different maps for different seeds', () => {
    expect(createCity(42).terrain).not.toEqual(createCity(43).terrain);
  });

  it('has water, trees, and hills on every seed, in roughly the planned amounts', () => {
    for (const { terrain } of CITIES) {
      const share = (kind: number) => terrain.filter((t) => t === kind).length / terrain.length;
      expect(Math.abs(share(Terrain.Water) - BALANCE.map.waterShare)).toBeLessThan(0.02);
      expect(Math.abs(share(Terrain.Hill) - BALANCE.map.hillShare)).toBeLessThan(0.02);
      expect(share(Terrain.Trees)).toBeGreaterThan(0.12);
    }
  });

  it('always leaves open land in the center and one large connected area to build on', () => {
    for (const { terrain, size, seed } of CITIES) {
      const middle = size / 2;
      const blocked: string[] = [];
      for (let z = middle - 8; z < middle + 8; z++) {
        for (let x = middle - 8; x < middle + 8; x++) if (!canBuildOn(terrain[z * size + x])) blocked.push(`${x},${z}`);
      }
      expect(blocked, `seed ${seed}`).toEqual([]);
      const start = middle * size + middle;
      const home = patches(size, (i) => canBuildOn(terrain[i])).find((patch) => patch.includes(start))!;
      expect(home.length / terrain.length).toBeGreaterThan(0.5);
    }
  });

  it('reads typed seeds, both numbers and words', () => {
    expect(parseSeed(' 42 ')).toBe(42);
    expect(parseSeed('springfield')).toBe(parseSeed('springfield'));
    expect(parseSeed('springfield')).not.toBe(parseSeed('shelbyville'));
  });
});
