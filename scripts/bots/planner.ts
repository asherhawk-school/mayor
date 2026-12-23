import type { Stroke, Tool } from '../../src/sim/stroke.ts';
import { Built, canBuildOn } from '../../src/sim/tiles.ts';
import type { World } from '../../src/sim/world.ts';

/** Blocks line up with the starter village: a road every 9 tiles across and every 3 tiles down. */
const WIDE = 9;
const TALL = 3;

interface Block {
  i: number;
  j: number;
  x: number;
  z: number;
}

/** Lays out neat city blocks. Every bot builds with this, so bots differ only in what they decide. */
export class Planner {
  private readonly w: World;
  private readonly used = new Map<string, Tool>();

  constructor(w: World) {
    this.w = w;
    this.used.set('-1,0', 'homes').set('-1,-1', 'homes').set('0,-1', 'shops').set('0,0', 'industry');
  }

  /** Land already zoned for this use, touching a road, with nothing on it yet. */
  emptyLots(kind: number): number {
    const { city, places, roads } = this.w;
    let count = 0;
    for (let tile = 0; tile < city.built.length; tile++) {
      if (city.built[tile] === kind && places.level[tile] === 0 && roads.access(tile) !== -1) count++;
    }
    return count;
  }

  /** Adds one block of land next to the town. Returns false when there is no room or no money. */
  expand(tool: 'homes' | 'shops' | 'industry', reserve = 0): boolean {
    const block = this.bestBlock(tool);
    if (!block) return false;
    const { x, z } = block;
    const before = this.w.city.money;
    if (before - reserve < 2_600) return false;
    this.draw('road', x, z, x + WIDE, z);
    this.draw('road', x, z + TALL, x + WIDE, z + TALL);
    this.draw('road', x, z, x, z + TALL);
    this.draw('road', x + WIDE, z, x + WIDE, z + TALL);
    this.draw(tool, x + 1, z + 1, x + WIDE - 1, z + TALL - 1);
    this.used.set(`${block.i},${block.j}`, tool);
    return true;
  }

  /** Puts one building on a lot near the middle of the homes it should serve, away from others of its kind. */
  place(tool: 'park' | 'fire' | 'police' | 'clinic' | 'school' | 'bus', reach: number): boolean {
    const { w } = this;
    const { places, city, roads } = w;
    const kind = { park: Built.Park, fire: Built.FireStation, police: Built.PoliceStation, clinic: Built.Clinic, school: Built.School, bus: Built.BusStop }[tool];
    const others = places.of(kind);
    const inUse = places.of(Built.Homes).filter((home) => places.homesUsed[home] > 0);
    // A bus only helps when it also stops near the jobs.
    if (tool === 'bus') inUse.push(...places.of(Built.Industry), ...places.of(Built.Shops));
    const homes = inUse.filter((home) => others.every((other) => w.distance(home, other) > reach));
    if (homes.length === 0) return false;
    let best = -1;
    let bestScore = -Infinity;
    for (let tile = 0; tile < city.built.length; tile++) {
      const isFree = (city.built[tile] === Built.None && canBuildOn(city.terrain[tile])) || (city.built[tile] === Built.Homes && places.level[tile] === 0);
      if (!isFree || roads.access(tile) === -1) continue;
      let score = city.built[tile] === Built.None ? 0.5 : 0;
      for (let i = 0; i < homes.length; i += Math.ceil(homes.length / 60)) if (w.distance(tile, homes[i]) <= reach) score++;
      if (score > bestScore) {
        best = tile;
        bestScore = score;
      }
    }
    if (best === -1 || bestScore < 1) return false;
    const at = { x: best % city.size, z: Math.floor(best / city.size) };
    return w.apply({ tool, from: at, to: at }).ok;
  }

  private draw(tool: Tool, x1: number, z1: number, x2: number, z2: number): void {
    this.w.apply({ tool, from: { x: x1, z: z1 }, to: { x: x2, z: z2 } } satisfies Stroke);
  }

  private bestBlock(tool: Tool): Block | null {
    let best: Block | null = null;
    let bestScore = Infinity;
    for (const key of this.used.keys()) {
      const [i, j] = key.split(',').map(Number);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const block = this.at(i + di, j + dj);
        if (this.used.has(`${block.i},${block.j}`) || !this.fits(block)) continue;
        // Factories to the east, homes to the west, shops in the middle.
        const lean = tool === 'industry' ? -block.i * 9 : tool === 'homes' ? block.i * 5 : 0;
        const score = Math.abs(block.i * WIDE + 4) + Math.abs(block.j * TALL) + lean;
        if (score < bestScore) {
          best = block;
          bestScore = score;
        }
      }
    }
    return best;
  }

  private at(i: number, j: number): Block {
    const middle = this.w.city.size / 2;
    return { i, j, x: middle + i * WIDE, z: middle + j * TALL };
  }

  private fits({ x, z }: Block): boolean {
    const { city } = this.w;
    if (x < 1 || z < 1 || x + WIDE >= city.size - 1 || z + TALL >= city.size - 1) return false;
    let lots = 0;
    for (let dz = 0; dz <= TALL; dz++) {
      for (let dx = 0; dx <= WIDE; dx++) {
        const isOpen = canBuildOn(city.terrain[(z + dz) * city.size + x + dx]);
        const isEdge = dz === 0 || dz === TALL || dx === 0 || dx === WIDE;
        if (isEdge && !isOpen) return false;
        if (!isEdge && isOpen) lots++;
      }
    }
    return lots >= 10;
  }
}

/** Keeps enough land ready for whatever the town is short of. */
export function zoneAsNeeded(w: World, planner: Planner, reserve: number): void {
  const totals = w.totals;
  if (!totals) return;
  const spare = 5 + w.people.count / 90;
  const labor = totals.workers + totals.jobless;
  if (totals.openJobs < labor * 0.08 + 3 && planner.emptyLots(Built.Industry) < spare * 0.6) planner.expand('industry', reserve);
  if (totals.wantedSales > totals.shopRoom * 0.95 && planner.emptyLots(Built.Shops) < 3) planner.expand('shops', reserve);
  if (planner.emptyLots(Built.Homes) < spare) planner.expand('homes', reserve);
}
