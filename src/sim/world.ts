import { BALANCE } from '../config/balance.ts';
import type { City } from './city.ts';
import { CitySim, type StrokeResult } from './citySim.ts';
import { Households, MAX_PEOPLE, People } from './people.ts';
import { Places } from './places.ts';
import { assignHome, findWork, loseWork, meetSomeone, takeWork } from './population.ts';
import { Roads } from './roads.ts';
import { STEPS_PER_DAY, act, leaveBuilding } from './routine.ts';
import { Dice } from './rng.ts';
import type { Stroke } from './stroke.ts';
import { Built, isService } from './tiles.ts';
import type { TripLog } from './trips.ts';

/** Saved with the city exactly as it is, so it can hold only plain values, lists, and objects. */
export interface WorldState {
  [key: string]: unknown;
}

interface Demolished {
  tile: number;
  facts: Record<string, number>;
  households: number[];
  workers: number[];
}

/** A whole running city: the map, everyone in it, and the clock. It has no graphics and no timers. */
export class World {
  readonly city: City;
  readonly people = new People();
  readonly households = new Households();
  readonly places: Places;
  readonly roads: Roads;
  readonly dice: Dice;
  /** Steps of 10 game minutes since the city began. */
  step = 0;
  /** New trips are recorded here when someone is watching. Left empty in headless runs. */
  trips: TripLog | null = null;
  /** Tiles whose building changed since the page last asked. */
  readonly changedPlaces = new Set<number>();
  /** Everything else worth saving, as plain values only. */
  readonly state: WorldState = {};
  populationLimit = MAX_PEOPLE - 200;
  onRemove: ((r: number) => void) | null = null;

  private readonly builder: CitySim;
  private lastEditStep = 0;
  /** What each edit knocked down, so undo can bring it back. Lines up with the builder's own list. */
  private readonly knockedDown: Demolished[][] = [];
  private openingsList: number[] = [];
  private openingsStep = -1;

  constructor(city: City) {
    this.city = city;
    this.dice = new Dice(city.seed ^ 0x2f6e2b1);
    this.places = new Places(city);
    this.roads = new Roads(city);
    this.builder = new CitySim(city);
  }

  get day(): number {
    return Math.floor(this.step / STEPS_PER_DAY);
  }

  get stepOfDay(): number {
    return this.step % STEPS_PER_DAY;
  }

  get undoCount(): number {
    this.forgetOldEdits();
    return this.builder.undoCount;
  }

  /** Moves the city forward 10 minutes. */
  advance(): void {
    this.step++;
    const time = this.stepOfDay;
    const { people } = this;
    this.roads.step(STEPS_PER_DAY);
    if (time === 0) this.roads.newDay();
    for (let r = 0; r < people.top; r++) if (people.alive[r] && people.next[r] <= this.step) act(this, r);
    // Once a day per person, spread evenly over the day.
    for (let r = time; r < people.top; r += STEPS_PER_DAY) if (people.alive[r]) this.tend(r);
  }

  /** Things a person does about their life once a day. */
  private tend(r: number): void {
    const { people, dice } = this;
    if (people.work[r] === -1) findWork(this, r);
    if (dice.chance(0.3)) meetSomeone(this, r);
  }

  /** Rebuilds what is worked out from saved data rather than saved itself. */
  afterLoad(): void {
    this.places.changed();
    this.roads.roadsChanged([]);
  }

  // ---- Building ----

  apply(stroke: Stroke): StrokeResult {
    this.forgetOldEdits();
    const result = this.builder.apply(stroke);
    if (result.ok) {
      this.lastEditStep = this.step;
      this.knockedDown.push(this.tilesChanged(result.tiles));
      if (this.knockedDown.length > this.builder.undoCount) this.knockedDown.shift();
    }
    return result;
  }

  undo(): number[] | null {
    this.forgetOldEdits();
    const tiles = this.builder.undo();
    if (!tiles) return null;
    this.tilesChanged(tiles);
    for (const building of this.knockedDown.pop() ?? []) this.restore(building);
    return tiles;
  }

  /** Undo works for one game day. After that people have settled in around the change. */
  private forgetOldEdits(): void {
    if (this.step - this.lastEditStep <= STEPS_PER_DAY) return;
    this.builder.forget();
    this.knockedDown.length = 0;
  }

  /** Brings buildings, homes, jobs, and routes in line with what is now on these tiles. */
  private tilesChanged(tiles: number[]): Demolished[] {
    const { places, city } = this;
    const gone: Demolished[] = [];
    for (const tile of tiles) {
      const now = city.built[tile];
      if (places.level[tile] > 0 && places.kind[tile] !== now) gone.push(this.demolish(tile));
      if (places.level[tile] === 0 && isService(now)) this.construct(tile, 1);
    }
    this.roads.roadsChanged(tiles);
    return gone;
  }

  construct(tile: number, level: number): void {
    this.places.put(tile, level, this.day);
    this.changedPlaces.add(tile);
  }

  /** Takes a building down. People who lived there are homeless, and people who worked there need a new job. */
  demolish(tile: number): Demolished {
    const { people, households, places } = this;
    const gone: Demolished = { tile, facts: places.facts(tile), households: [], workers: [] };
    for (let h = 0; h < households.top; h++) {
      if (!households.alive[h] || households.home[h] !== tile) continue;
      gone.households.push(h);
      assignHome(this, h, -1);
    }
    for (let r = 0; r < people.top; r++) {
      if (!people.alive[r] || people.work[r] !== tile) continue;
      gone.workers.push(r);
      loseWork(this, r);
    }
    places.clear(tile);
    this.changedPlaces.add(tile);
    leaveBuilding(this, tile);
    return gone;
  }

  /** Puts a knocked-down building back, with everyone who has not found somewhere else since. */
  private restore({ tile, facts, households, workers }: Demolished): void {
    if (this.places.level[tile] > 0 || this.city.built[tile] !== facts.kind) return;
    this.places.setFacts(tile, facts);
    this.changedPlaces.add(tile);
    for (const h of households) if (this.households.alive[h] && this.households.home[h] === -1) assignHome(this, h, tile);
    for (const r of workers) if (this.people.alive[r] && this.people.work[r] === -1) takeWork(this, r, tile);
  }

  // ---- Looking around ----

  isOpen(tile: number): boolean {
    return this.places.level[tile] > 0;
  }

  distance(a: number, b: number): number {
    const { size } = this.city;
    const ax = a % size;
    const bx = b % size;
    return Math.abs(ax - bx) + Math.abs((a - ax) / size - (b - bx) / size);
  }

  /** The closest of a few randomly chosen places that a road leads to, or -1. */
  nearby(list: number[], from: number, samples: number, wanted?: (tile: number) => boolean): number {
    if (list.length === 0) return -1;
    const { roads, dice } = this;
    const network = roads.network(roads.access(from));
    if (network === 0) return -1;
    let best = -1;
    let bestDistance = Infinity;
    const look = (tile: number) => {
      const distance = this.distance(from, tile);
      if (distance >= bestDistance || roads.network(roads.access(tile)) !== network || (wanted && !wanted(tile))) return;
      best = tile;
      bestDistance = distance;
    };
    if (samples >= list.length) for (const tile of list) look(tile);
    else for (let i = 0; i < samples; i++) look(dice.pick(list));
    return best;
  }

  /** Shops and factories that are hiring. Looked up at most once per step. */
  openings(): number[] {
    if (this.openingsStep !== this.step) {
      this.openingsStep = this.step;
      const { places } = this;
      this.openingsList = [...places.of(Built.Shops), ...places.of(Built.Industry)].filter((tile) => places.openJobs(tile) > 0);
    }
    return this.openingsList;
  }

  /** Where people with no home sleep. */
  get shelter(): number {
    return this.places.of(Built.Park)[0] ?? this.roads.tiles[0] ?? 0;
  }
}

export const DAYS_PER_YEAR = BALANCE.time.daysPerYear;
