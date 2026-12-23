export const Terrain = { Grass: 0, Water: 1, Trees: 2, Hill: 3 } as const;
export const Built = {
  None: 0,
  Road: 1,
  Homes: 2,
  Shops: 3,
  Industry: 4,
  Park: 5,
  FireStation: 6,
  PoliceStation: 7,
  Clinic: 8,
  School: 9,
  BusStop: 10,
} as const;

export const TERRAIN_COUNT = 4;
export const BUILT_COUNT = 11;

export function canBuildOn(terrain: number): boolean {
  return terrain === Terrain.Grass || terrain === Terrain.Trees;
}

/** Land where other people decide what to build. */
export function isZone(built: number): boolean {
  return built >= Built.Homes && built <= Built.Industry;
}

/** Things the city builds itself, finished right away. */
export function isService(built: number): boolean {
  return built >= Built.Park;
}
