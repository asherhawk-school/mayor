import { BALANCE } from '../config/balance.ts';
import type { CityMap } from './city.ts';
import { Built, Terrain, canBuildOn, isService, isZone } from './tiles.ts';

export type Tool = 'road' | 'homes' | 'shops' | 'industry' | 'park' | 'fire' | 'police' | 'clinic' | 'school' | 'bus' | 'remove';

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
  /** Road tiles over water. Their cost is included in `cost`. */
  bridges: number;
  /** Money missing. 0 means it can be paid for. */
  shortBy: number;
}

const BUILDS: Record<Tool, number> = {
  road: Built.Road,
  homes: Built.Homes,
  shops: Built.Shops,
  industry: Built.Industry,
  park: Built.Park,
  fire: Built.FireStation,
  police: Built.PoliceStation,
  clinic: Built.Clinic,
  school: Built.School,
  bus: Built.BusStop,
  remove: Built.None,
};

const { build, unlockAt } = BALANCE;
const PRICES: Record<Tool, number> = {
  road: build.road,
  homes: build.zone,
  shops: build.zone,
  industry: build.zone,
  park: build.park,
  fire: build.fireStation,
  police: build.policeStation,
  clinic: build.clinic,
  school: build.school,
  bus: build.busStop,
  remove: 0,
};

/** Price for one tile. */
export function priceOf(tool: Tool): number {
  return PRICES[tool];
}

/** The population a city must have reached before this tool can be used. */
export function unlocksAt(tool: Tool): number {
  return (unlockAt as Partial<Record<Tool, number>>)[tool] ?? 0;
}

/** Big buildings go up one at a time, where the drag ends. */
function isSingle(tool: Tool): boolean {
  return isService(BUILDS[tool]) && tool !== 'park';
}

export function builtBy(tool: Tool): number {
  return BUILDS[tool];
}

export function planStroke(city: CityMap, stroke: Stroke): StrokePlan {
  const target = builtBy(stroke.tool);
  const plan: StrokePlan = { tiles: [], blocked: [], cost: 0, treesCleared: 0, bridges: 0, shortBy: 0 };

  const box = isSingle(stroke.tool) ? { ...stroke, from: stroke.to } : stroke;
  const covered = stroke.tool === 'road' ? roadPath(city, stroke) : { open: rectangle(city.size, box), blocked: [] };
  plan.blocked.push(...covered.blocked);

  for (const tile of covered.open) {
    const now = city.built[tile];
    if (stroke.tool === 'remove') {
      if (now === Built.None) continue;
      plan.cost += now === Built.Road ? BALANCE.build.removeRoad : BALANCE.build.removeZone;
    } else {
      const isBridge = target === Built.Road && city.terrain[tile] === Terrain.Water;
      if (!canBuildOn(city.terrain[tile]) && !isBridge) {
        plan.blocked.push(tile);
        continue;
      }
      if (now === target) continue;
      // Zoning around a road leaves the road alone. Drawing a road over a zone replaces the zone.
      if (target !== Built.Road && now === Built.Road) continue;
      if (isService(now)) {
        // Take a park or station out first. Nobody should lose one to a stray drag.
        if (!isZone(target)) plan.blocked.push(tile);
        continue;
      }
      plan.cost += isBridge ? BALANCE.build.bridge : priceOf(stroke.tool);
      if (isBridge) plan.bridges++;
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
 * A road runs straight or turns one corner. If the first way around meets water
 * or a hill and the other way is clear, it takes the other way. With no dry way
 * around, it crosses water on a bridge. If a hill blocks both, it stops there.
 */
function roadPath(city: CityMap, stroke: Stroke): { open: number[]; blocked: number[] } {
  const { from, to } = stroke;
  const longer = Math.abs(to.x - from.x) >= Math.abs(to.z - from.z) ? 'x' : 'z';
  const first = stroke.bend ?? longer;
  const path = corner(city.size, from, to, first);
  const other = corner(city.size, from, to, first === 'x' ? 'z' : 'x');
  const ways = [path, other];
  // Water already crossed by a bridge costs nothing more, so it counts as dry.
  const isDry = (tile: number) => city.terrain[tile] !== Terrain.Water || city.built[tile] === Built.Road;
  const clear = ways.filter((way) => firstBlocked(city, way) === -1);
  const best = clear.find((way) => way.every(isDry)) ?? clear[0];
  if (best) return { open: best, blocked: [] };

  const stop = firstBlocked(city, path);
  return { open: path.slice(0, stop), blocked: path.slice(stop) };
}

/** Where something a road cannot pass begins, or -1. */
function firstBlocked(city: CityMap, path: number[]): number {
  return path.findIndex((tile) => city.terrain[tile] === Terrain.Hill || isService(city.built[tile]));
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
