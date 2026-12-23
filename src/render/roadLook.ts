import type { City } from '../sim/city.ts';
import { Built, Terrain } from '../sim/tiles.ts';

/** Sides are numbered 0 north, 1 east, 2 south, 3 west. */
export const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

export interface RoadLook {
  /** Sides where the road carries on. */
  joined: boolean[];
  /** Sides that the dashed middle line runs toward. Junctions have none. */
  dashes: boolean[];
  /** A solid line between this lane and the one to the east, and the one to the south. */
  solid: [boolean, boolean];
  /** Which way traffic mostly runs, or null at a junction. */
  runs: 'x' | 'z' | null;
  isBridge: boolean;
}

/** How far to look along a road, and the widest road that still gets lines. */
const SIGHT = 4;
const MAX_WIDTH = 4;
/** A change this many tiles away can change how a road tile looks. */
export const ROAD_REACH = SIGHT + 1;

/** Works out the lines on one road tile. Only looks at the map, so it can be tested without graphics. */
export function roadLook(city: City, tile: number): RoadLook {
  const { size, terrain } = city;
  const x = tile % size;
  const z = (tile - x) / size;
  const joined = SIDES.map(([dx, dz]) => isRoad(city, x + dx, z + dz));
  const wide = isWide(city, x, z);
  const runs = wide ? wayAlong(city, x, z) : joined.filter(Boolean).length > 2 ? null : joined[1] || joined[3] ? 'x' : 'z';
  const dashes = wide
    ? joined.map((isJoined, side) => isJoined && runs === (side % 2 === 1 ? 'x' : 'z'))
    : joined.map((isJoined) => isJoined && runs !== null);
  const sameLane = (nx: number, nz: number, way: 'x' | 'z') => wide && runs === way && isWide(city, nx, nz) && wayAlong(city, nx, nz) === way;
  return { joined, dashes, solid: [sameLane(x + 1, z, 'z'), sameLane(x, z + 1, 'x')], runs, isBridge: terrain[tile] === Terrain.Water };
}

function isRoad({ size, built }: City, x: number, z: number): boolean {
  return x >= 0 && z >= 0 && x < size && z < size && built[z * size + x] === Built.Road;
}

/** Part of a two-by-two square of road, so it is more than one lane wide here. */
function isWide(city: City, x: number, z: number): boolean {
  if (!isRoad(city, x, z)) return false;
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) if (isRoad(city, x + dx, z) && isRoad(city, x, z + dz) && isRoad(city, x + dx, z + dz)) return true;
  return false;
}

/** Side-by-side roads run the way they are longest. Where two wide roads cross, neither wins. */
function wayAlong(city: City, x: number, z: number): 'x' | 'z' | null {
  const reach = (dx: number, dz: number) => {
    let steps = 0;
    while (steps < SIGHT && isRoad(city, x + dx * (steps + 1), z + dz * (steps + 1))) steps++;
    return steps;
  };
  const across = reach(1, 0) + reach(-1, 0);
  const down = reach(0, 1) + reach(0, -1);
  if (across > down && down < MAX_WIDTH) return 'x';
  if (down > across && across < MAX_WIDTH) return 'z';
  return null;
}
