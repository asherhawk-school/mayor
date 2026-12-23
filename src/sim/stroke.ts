import { BALANCE } from '../config/balance.ts';
import type { CityMap } from './city.ts';
import { Built, Terrain, canBuildOn, isZone } from './tiles.ts';

export type Tool = 'road' | 'homes' | 'shops' | 'industry' | 'remove';

export interface TilePoint {
  x: number;
  z: number;
}

/** One drag of the mouse with a tool. */
export interface Stroke {
  tool: Tool;
  from: TilePoint;
  to: TilePoint;
  /** For roads that turn a corner: which direction to go first. Defaults to the longer side. */
  bend?: 'x' | 'z';
}

/** What a stroke would do. The preview and the real edit both use this, so they cannot disagree. */
export interface StrokePlan {
  /** Tiles that will change. */
  tiles: number[];
  /** Tiles under the drag that cannot be used. */
  blocked: number[];
  cost: number;
  /** Tiles where trees must be cleared. Their cost is included in `cost`. */
  treesCleared: number;
  /** Money missing. 0 means it can be paid for. */
  shortBy: number;
}

const BUILDS: Record<Tool, number> = {
  road: Built.Road,
  homes: Built.Homes,
  shops: Built.Shops,
  industry: Built.Industry,
  remove: Built.None,
};

export function builtBy(tool: Tool): number {
  return BUILDS[tool];
}

export function planStroke(city: CityMap, stroke: Stroke): StrokePlan {
  const target = builtBy(stroke.tool);
  const plan: StrokePlan = { tiles: [], blocked: [], cost: 0, treesCleared: 0, shortBy: 0 };

  const covered = stroke.tool === 'road' ? roadPath(city, stroke) : { open: rectangle(city.size, stroke), blocked: [] };
  plan.blocked.push(...covered.blocked);

  for (const tile of covered.open) {
    const now = city.built[tile];
    if (stroke.tool === 'remove') {
      if (now === Built.None) continue;
      plan.cost += now === Built.Road ? BALANCE.build.removeRoad : BALANCE.build.removeZone;
    } else {
      if (!canBuildOn(city.terrain[tile])) {
        plan.blocked.push(tile);
        continue;
      }
      if (now === target) continue;
      // Zoning around a road leaves the road alone. Drawing a road over a zone replaces the zone.
      if (isZone(target) && now === Built.Road) continue;
      plan.cost += target === Built.Road ? BALANCE.build.road : BALANCE.build.zone;
      if (city.terrain[tile] === Terrain.Trees) {
        plan.cost += BALANCE.build.clearTrees;
        plan.treesCleared++;
      }
    }
    plan.tiles.push(tile);
  }

  plan.shortBy = Math.max(0, plan.cost - city.money);
  return plan;
}

function rectangle(size: number, { from, to }: Stroke): number[] {
  const tiles: number[] = [];
  const x1 = Math.max(0, Math.min(from.x, to.x));
  const x2 = Math.min(size - 1, Math.max(from.x, to.x));
  const z1 = Math.max(0, Math.min(from.z, to.z));
  const z2 = Math.min(size - 1, Math.max(from.z, to.z));
  for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) tiles.push(z * size + x);
  return tiles;
}

/**
 * A road runs straight or turns one corner. If the first way around hits water
 * or a hill and the other way is clear, it takes the other way. If both are
 * blocked, the road stops at the obstacle.
 */
function roadPath(city: CityMap, stroke: Stroke): { open: number[]; blocked: number[] } {
  const { from, to } = stroke;
  const longer = Math.abs(to.x - from.x) >= Math.abs(to.z - from.z) ? 'x' : 'z';
  const first = stroke.bend ?? longer;
  const path = corner(city.size, from, to, first);
  const stop = firstBlocked(city, path);
  if (stop === -1) return { open: path, blocked: [] };

  const other = corner(city.size, from, to, first === 'x' ? 'z' : 'x');
  if (firstBlocked(city, other) === -1) return { open: other, blocked: [] };
  return { open: path.slice(0, stop), blocked: path.slice(stop) };
}

function firstBlocked(city: CityMap, path: number[]): number {
  return path.findIndex((tile) => !canBuildOn(city.terrain[tile]));
}

function corner(size: number, from: TilePoint, to: TilePoint, first: 'x' | 'z'): number[] {
  const path: number[] = [];
  let { x, z } = from;
  const add = () => {
    if (x >= 0 && z >= 0 && x < size && z < size) path.push(z * size + x);
  };
  const walkX = () => {
    while (x !== to.x) {
      x += Math.sign(to.x - x);
      add();
    }
  };
  const walkZ = () => {
    while (z !== to.z) {
      z += Math.sign(to.z - z);
      add();
    }
  };
  add();
  if (first === 'x') {
    walkX();
    walkZ();
  } else {
    walkZ();
    walkX();
  }
  return path;
}
