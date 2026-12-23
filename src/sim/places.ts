import { BALANCE } from '../config/balance.ts';
import type { City } from './city.ts';
import { Built } from './tiles.ts';

/** Every building, one per tile, stored as one list per fact. A tile with level 0 has no building. */
export class Places {
  /** 0 is empty, then 1 to 3 for small, medium, and tall. */
  readonly level: Uint8Array;
  /** What was built here, so a change of zone can be noticed. */
  readonly kind: Uint8Array;
  readonly builtOn: Int32Array;
  /** Households living here. */
  readonly homesUsed: Uint8Array;
  /** Jobs on offer, and how many are filled. For schools: seats taken. */
  readonly jobs: Uint8Array;
  readonly workers: Uint8Array;

  /** Homes: daily rent for one family. */
  readonly rent: Float32Array;
  /** Businesses: money in the bank, recent daily profit, and today's sales and wages so far. */
  readonly cash: Float32Array;
  readonly profit: Float32Array;
  readonly sales: Float32Array;
  readonly bill: Float32Array;

  private readonly city: City;
  private lists: number[][] | null = null;

  constructor(city: City) {
    this.city = city;
    const tiles = city.size * city.size;
    this.level = new Uint8Array(tiles);
    this.kind = new Uint8Array(tiles);
    this.builtOn = new Int32Array(tiles);
    this.homesUsed = new Uint8Array(tiles);
    this.jobs = new Uint8Array(tiles);
    this.workers = new Uint8Array(tiles);
    this.rent = new Float32Array(tiles);
    this.cash = new Float32Array(tiles);
    this.profit = new Float32Array(tiles);
    this.sales = new Float32Array(tiles);
    this.bill = new Float32Array(tiles);
  }

  /** All finished buildings of one kind, in map order. */
  of(kind: number): number[] {
    if (!this.lists) {
      this.lists = Array.from({ length: 11 }, () => []);
      for (let tile = 0; tile < this.level.length; tile++) if (this.level[tile] > 0) this.lists[this.kind[tile]].push(tile);
    }
    return this.lists[kind];
  }

  changed(): void {
    this.lists = null;
  }

  put(tile: number, level: number, day: number): void {
    for (const list of Object.values(this)) if (ArrayBuffer.isView(list)) (list as Int32Array)[tile] = 0;
    const kind = this.city.built[tile];
    this.kind[tile] = kind;
    this.level[tile] = level;
    this.builtOn[tile] = day;
    if (kind === Built.Shops) this.jobs[tile] = BALANCE.buildings.shopStartJobs;
    if (kind === Built.Industry) this.jobs[tile] = BALANCE.buildings.factoryStartJobs;
    if (kind === Built.Shops || kind === Built.Industry) this.cash[tile] = BALANCE.economy.startCash;
    if (kind === Built.School) this.jobs[tile] = BALANCE.buildings.schoolSeats;
    this.changed();
  }

  clear(tile: number): void {
    for (const list of Object.values(this)) if (ArrayBuffer.isView(list)) (list as Int32Array)[tile] = 0;
    this.changed();
  }

  /** Everything known about one building, by name. */
  facts(tile: number): Record<string, number> {
    return Object.fromEntries(
      Object.entries(this).flatMap(([name, list]) => (ArrayBuffer.isView(list) ? [[name, (list as Int32Array)[tile]]] : [])),
    );
  }

  /** Puts a building back exactly as it was, but empty of people. */
  setFacts(tile: number, facts: Record<string, number>): void {
    for (const [name, list] of Object.entries(this)) if (ArrayBuffer.isView(list)) (list as Int32Array)[tile] = facts[name] ?? 0;
    this.homesUsed[tile] = this.workers[tile] = 0;
    this.changed();
  }

  /** Households this building is meant for. */
  units(tile: number): number {
    return this.kind[tile] === Built.Homes && this.level[tile] > 0 ? BALANCE.buildings.homeUnits[this.level[tile] - 1] : 0;
  }

  openHomes(tile: number): number {
    return this.units(tile) - this.homesUsed[tile];
  }

  openJobs(tile: number): number {
    return this.jobs[tile] - this.workers[tile];
  }

  maxJobs(tile: number): number {
    const { shopJobs, factoryJobs } = BALANCE.buildings;
    const list = this.kind[tile] === Built.Shops ? shopJobs : this.kind[tile] === Built.Industry ? factoryJobs : null;
    return list && this.level[tile] > 0 ? list[this.level[tile] - 1] : 0;
  }
}
