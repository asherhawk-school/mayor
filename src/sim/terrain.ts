import { BALANCE } from '../config/balance.ts';
import { layeredNoise } from './rng.ts';
import { Terrain } from './tiles.ts';

/**
 * Builds a map from a seed. Low ground becomes lakes and high ground becomes
 * hills. The cutoffs are picked from the map's own heights, so every seed gets
 * the same amount of water and hills, and the center is always open land.
 */
export function generateTerrain(seed: number, size: number): Uint8Array {
  const { waterShare, hillShare, treeShare, startRadius, minFeatureTiles } = BALANCE.map;
  const count = size * size;
  const height = new Float64Array(count);
  const forest = new Float64Array(count);
  const openness = new Float64Array(count);
  const middle = (size - 1) / 2;

  for (let i = 0; i < count; i++) {
    const x = i % size;
    const z = Math.floor(i / size);
    height[i] = layeredNoise(seed, x, z, 30, 4);
    const distance = Math.sqrt((x - middle) ** 2 + (z - middle) ** 2);
    openness[i] = 1 - smoothstep(startRadius, startRadius * 2, distance);
    forest[i] = layeredNoise(seed ^ 0x5bd1e995, x, z, 17, 4) - openness[i] * 0.22;
  }

  // Flatten the center toward the middle height, so it is never water or hill.
  const typical = quantile(height, 0.5);
  for (let i = 0; i < count; i++) height[i] += (typical - height[i]) * openness[i];

  const waterLine = quantile(height, waterShare);
  const hillLine = quantile(height, 1 - hillShare);
  const terrain = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (height[i] < waterLine) terrain[i] = Terrain.Water;
    else if (height[i] > hillLine) terrain[i] = Terrain.Hill;
  }
  removeSpecks(terrain, size, minFeatureTiles);

  const treeLine = quantile(forest.filter((_, i) => terrain[i] === Terrain.Grass), 1 - treeShare);
  for (let i = 0; i < count; i++) {
    if (terrain[i] === Terrain.Grass && forest[i] > treeLine) terrain[i] = Terrain.Trees;
  }
  return terrain;
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function quantile(values: Float64Array, share: number): number {
  const sorted = values.slice().sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

/** Turns very small lakes and hills back into grass. */
function removeSpecks(terrain: Uint8Array, size: number, minTiles: number): void {
  for (const patch of patches(size, (i) => terrain[i])) {
    if (terrain[patch[0]] !== Terrain.Grass && patch.length < minTiles) {
      for (const i of patch) terrain[i] = Terrain.Grass;
    }
  }
}

/** Groups side-by-side tiles that share the same value. */
export function patches(size: number, valueAt: (tile: number) => number | boolean): number[][] {
  const seen = new Uint8Array(size * size);
  const result: number[][] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start]) continue;
    seen[start] = 1;
    const patch = [start];
    const value = valueAt(start);
    for (let n = 0; n < patch.length; n++) {
      forEachNeighbor(patch[n], size, (next) => {
        if (!seen[next] && valueAt(next) === value) {
          seen[next] = 1;
          patch.push(next);
        }
      });
    }
    result.push(patch);
  }
  return result;
}

/** Visits the tiles directly north, east, south, and west, skipping any off the map. */
export function forEachNeighbor(tile: number, size: number, visit: (tile: number, dx: number, dz: number) => void): void {
  const x = tile % size;
  const z = (tile - x) / size;
  if (z > 0) visit(tile - size, 0, -1);
  if (x < size - 1) visit(tile + 1, 1, 0);
  if (z < size - 1) visit(tile + size, 0, 1);
  if (x > 0) visit(tile - 1, -1, 0);
}
