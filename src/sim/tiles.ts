export const Terrain = { Grass: 0, Water: 1, Trees: 2, Hill: 3 } as const;
export const Built = { None: 0, Road: 1, Homes: 2, Shops: 3, Industry: 4 } as const;

export const TERRAIN_COUNT = 4;
export const BUILT_COUNT = 5;

export function canBuildOn(terrain: number): boolean {
  return terrain === Terrain.Grass || terrain === Terrain.Trees;
}

export function isZone(built: number): boolean {
  return built >= Built.Homes;
}
