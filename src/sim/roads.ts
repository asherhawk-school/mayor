import { BALANCE } from '../config/balance.ts';
import type { City } from './city.ts';
import { forEachNeighbor } from './terrain.ts';
import { Built, Terrain } from './tiles.ts';

export const UNREACHABLE = 0xffff;

const { roadCapacity, flowKept, driveMinutesPerTile } = BALANCE.travel;

/**
 * Finds the way along roads and counts traffic. Routes are remembered and
 * shared: everyone going between the same two spots uses the same one, in
 * either direction.
 */
export class Roads {
  /** Cars on each tile lately. Fades every step. */
  readonly flow: Float32Array;
  /** The usual busiest traffic on each tile, updated daily. Routes avoid busy tiles. */
  readonly busy: Float32Array;
  readonly peak: Float32Array;
  /** Tiles shut by a protest: extra minutes to get past. */
  readonly delay: Uint8Array;
  /** New routes this step may still work out. */
  budget: number = BALANCE.travel.routesPerStep;

  private readonly city: City;
  private readonly routes = new Map<number, Uint16Array>();
  private roadTiles: number[] = [];
  private bridgeCount = 0;
  private readonly group: Int32Array;
  private stale = true;

  // Reused by every search, so searching makes no garbage.
  private readonly cost: Float32Array;
  private readonly seen: Int32Array;
  private readonly closed: Int32Array;
  private readonly parent: Int32Array;
  private readonly heap: Int32Array;
  private readonly rank: Float32Array;
  private search = 0;

  constructor(city: City) {
    this.city = city;
    const tiles = city.size * city.size;
    this.flow = new Float32Array(tiles);
    this.busy = new Float32Array(tiles);
    this.peak = new Float32Array(tiles);
    this.delay = new Uint8Array(tiles);
    this.group = new Int32Array(tiles);
    this.cost = new Float32Array(tiles);
    this.seen = new Int32Array(tiles);
    this.closed = new Int32Array(tiles);
    this.parent = new Int32Array(tiles);
    this.heap = new Int32Array(tiles * 4);
    this.rank = new Float32Array(tiles * 4);
  }

  get tiles(): number[] {
    this.refresh();
    return this.roadTiles;
  }

  /** How many road tiles are over water. */
  get bridges(): number {
    this.refresh();
    return this.bridgeCount;
  }

  get remembered(): number {
    return this.routes.size;
  }

  /** The road tile a building opens onto, or -1 if it touches no road. */
  access(tile: number): number {
    const { size, built } = this.city;
    if (built[tile] === Built.Road) return tile;
    const x = tile % size;
    if (tile >= size && built[tile - size] === Built.Road) return tile - size;
    if (x < size - 1 && built[tile + 1] === Built.Road) return tile + 1;
    if (tile < size * (size - 1) && built[tile + size] === Built.Road) return tile + size;
    if (x > 0 && built[tile - 1] === Built.Road) return tile - 1;
    return -1;
  }

  /** Can you drive from one road tile to the other? */
  connected(a: number, b: number): boolean {
    this.refresh();
    return a !== -1 && b !== -1 && this.group[a] === this.group[b] && this.group[a] > 0;
  }

  /** The number of the connected road network this tile is on. 0 is no road. */
  network(tile: number): number {
    this.refresh();
    return tile === -1 ? 0 : this.group[tile];
  }

  knows(a: number, b: number): boolean {
    return this.routes.has(this.key(a, b));
  }

  /** Road tiles between two road tiles, in order from the lower tile number to the higher one. Null if there is no way. */
  route(a: number, b: number): Uint16Array | null {
    if (!this.connected(a, b)) return null;
    const key = this.key(a, b);
    let route = this.routes.get(key);
    if (!route) {
      route = this.find(Math.min(a, b), Math.max(a, b));
      this.routes.set(key, route);
      this.budget--;
    }
    return route;
  }

  /** How much slower a tile is than when it is empty: 1 is normal. */
  slowdown(tile: number): number {
    const load = this.flow[tile] / roadCapacity;
    return 1 + Math.min(4, 0.5 * load * load);
  }

  /** Driving minutes along a route right now. */
  minutes(route: Uint16Array): number {
    let total = 0;
    for (let i = 0; i < route.length; i++) total += driveMinutesPerTile * this.slowdown(route[i]) + this.delay[route[i]];
    return total;
  }

  addTraffic(route: Uint16Array, cars: number): void {
    for (let i = 0; i < route.length; i++) this.flow[route[i]] += cars;
  }

  /** Every step: traffic thins out, and a few old routes are forgotten so they get planned again. */
  step(stepsPerDay: number): void {
    const tiles = this.tiles;
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      if (this.flow[tile] > this.peak[tile]) this.peak[tile] = this.flow[tile];
      this.flow[tile] *= flowKept;
    }
    this.budget = BALANCE.travel.routesPerStep;
    let forget = (this.routes.size * BALANCE.travel.replanPerDay) / stepsPerDay;
    if (forget < 1) forget = this.flowSeed() < forget ? 1 : 0;
    for (const key of this.routes.keys()) {
      if (forget-- < 1) break;
      this.routes.delete(key);
    }
  }

  newDay(): void {
    for (const tile of this.tiles) {
      this.busy[tile] = this.busy[tile] * 0.6 + this.peak[tile] * 0.4;
      this.peak[tile] = 0;
    }
  }

  /** Call when roads were added or removed. */
  roadsChanged(tiles: number[]): void {
    this.stale = true;
    const gone = new Set(tiles.filter((tile) => this.city.built[tile] !== Built.Road));
    for (const tile of gone) this.flow[tile] = this.busy[tile] = this.peak[tile] = this.delay[tile] = 0;
    // A small town learns about a new road at once. A big one hears about it over a few days.
    if (gone.size < tiles.length && this.routes.size < 1500) return this.routes.clear();
    if (gone.size > 0) this.forgetThrough((tile) => gone.has(tile));
  }

  forgetThrough(match: (tile: number) => boolean): void {
    for (const [key, route] of this.routes) if (route.some(match)) this.routes.delete(key);
  }

  /** How many road tiles away the nearest of these buildings is, for every road tile. */
  distanceFrom(buildings: number[]): Uint16Array {
    const distance = new Uint16Array(this.city.built.length).fill(UNREACHABLE);
    const queue: number[] = [];
    for (const building of buildings) {
      const road = this.access(building);
      if (road !== -1 && distance[road] !== 0) {
        distance[road] = 0;
        queue.push(road);
      }
    }
    const { size, built } = this.city;
    for (let i = 0; i < queue.length; i++) {
      forEachNeighbor(queue[i], size, (next) => {
        if (built[next] === Built.Road && distance[next] === UNREACHABLE) {
          distance[next] = distance[queue[i]] + 1;
          queue.push(next);
        }
      });
    }
    return distance;
  }

  private key(a: number, b: number): number {
    return a < b ? a * 65536 + b : b * 65536 + a;
  }

  private forgetCount = 0;
  /** Spreads "forget one route every N steps" evenly without using the city's dice. */
  private flowSeed(): number {
    this.forgetCount = (this.forgetCount + 0.618034) % 1;
    return this.forgetCount;
  }

  private refresh(): void {
    if (!this.stale) return;
    this.stale = false;
    const { size, built, terrain } = this.city;
    this.group.fill(0);
    this.roadTiles = [];
    this.bridgeCount = 0;
    let groups = 0;
    for (let start = 0; start < built.length; start++) {
      if (built[start] !== Built.Road) continue;
      this.roadTiles.push(start);
      if (terrain[start] === Terrain.Water) this.bridgeCount++;
      if (this.group[start] !== 0) continue;
      this.group[start] = ++groups;
      const queue = [start];
      for (let i = 0; i < queue.length; i++) {
        forEachNeighbor(queue[i], size, (next) => {
          if (built[next] === Built.Road && this.group[next] === 0) {
            this.group[next] = groups;
            queue.push(next);
          }
        });
      }
    }
  }

  /** A* search over road tiles. Busy tiles cost more, so drivers spread out. */
  private find(from: number, to: number): Uint16Array {
    const { size, built } = this.city;
    const search = ++this.search;
    const toX = to % size;
    const toZ = (to - toX) / size;
    const guess = (tile: number) => {
      const x = tile % size;
      return Math.abs(x - toX) + Math.abs((tile - x) / size - toZ);
    };
    let count = 0;
    const push = (tile: number, rank: number) => {
      let i = count++;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (this.rank[up] <= rank) break;
        this.heap[i] = this.heap[up];
        this.rank[i] = this.rank[up];
        i = up;
      }
      this.heap[i] = tile;
      this.rank[i] = rank;
    };
    const pop = () => {
      const best = this.heap[0];
      const tile = this.heap[--count];
      const rank = this.rank[count];
      let i = 0;
      for (;;) {
        let child = i * 2 + 1;
        if (child >= count) break;
        if (child + 1 < count && this.rank[child + 1] < this.rank[child]) child++;
        if (this.rank[child] >= rank) break;
        this.heap[i] = this.heap[child];
        this.rank[i] = this.rank[child];
        i = child;
      }
      this.heap[i] = tile;
      this.rank[i] = rank;
      return best;
    };

    this.cost[from] = 0;
    this.seen[from] = search;
    this.parent[from] = -1;
    push(from, guess(from));
    while (count > 0) {
      const tile = pop();
      if (tile === to) break;
      if (this.closed[tile] === search) continue;
      this.closed[tile] = search;
      const x = tile % size;
      for (let side = 0; side < 4; side++) {
        let next: number;
        if (side === 0) next = tile - size;
        else if (side === 1) next = x < size - 1 ? tile + 1 : -1;
        else if (side === 2) next = tile + size;
        else next = x > 0 ? tile - 1 : -1;
        if (next < 0 || next >= built.length || built[next] !== Built.Road) continue;
        const load = this.busy[next] / roadCapacity;
        const cost = this.cost[tile] + 1 + Math.min(4, 0.5 * load * load) + this.delay[next];
        if (this.seen[next] === search && this.cost[next] <= cost) continue;
        this.seen[next] = search;
        this.cost[next] = cost;
        this.parent[next] = tile;
        push(next, cost + guess(next));
      }
    }
    const path: number[] = [];
    for (let tile = to; tile !== -1; tile = this.parent[tile]) path.push(tile);
    return Uint16Array.from(path.reverse());
  }
}
