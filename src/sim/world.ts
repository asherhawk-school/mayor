import { BALANCE } from '../config/balance.ts';
import type { City } from './city.ts';
import { CitySim, type Edit, type StrokeResult } from './citySim.ts';
import { clamp, closeDay, countUp, note, type Totals } from './economy.ts';
import { newRival, politics } from './elections.ts';
import { growDay } from './growth.ts';
import { LawBook } from './laws.ts';
import { live } from './lives.ts';
import { Maps } from './maps.ts';
import { forget, remember } from './memories.ts';
import { cityMood, feel, judge, type Mood } from './mood.ts';
import { Households, MAX_PEOPLE, People } from './people.ts';
import { Places } from './places.ts';
import { assignHome, findWork, loseWork, meetSomeone, takeWork } from './population.ts';
import { checkPromises } from './promises.ts';
import { Roads } from './roads.ts';
import { STEPS_PER_DAY, act, favorite, leaveBuilding } from './routine.ts';
import { Dice } from './rng.ts';
import type { Stroke } from './stroke.ts';
import { Built, isService } from './tiles.ts';
import { newState, type NewsItem, type Tone, type WorldState } from './state.ts';
import { dilemmaDay } from './dilemmas.ts';
import { placeName } from './describe.ts';
import { paperDay, takeNotes } from './paper.ts';
import { restoreProtests, troubleDay, troubleStep } from './trouble.ts';
import type { TripLog } from './trips.ts';

const OVER: StrokeResult = { ok: false, reason: 'over' };

export interface Demolished {
  tile: number;
  facts: Record<string, number>;
  households: number[];
  workers: number[];
}

/** What undo needs, as plain data. The two lists line up. */
export interface UndoHistory {
  lastEditStep: number;
  edits: Edit[];
  knockedDown: Demolished[][];
}

/** A whole running city: the map, everyone in it, and the clock. It has no graphics and no timers. */
export class World {
  readonly city: City;
  readonly people = new People();
  readonly households = new Households();
  readonly places: Places;
  readonly roads: Roads;
  readonly maps: Maps;
  readonly laws: LawBook;
  readonly dice: Dice;
  /** Steps of 10 game minutes since the city began. */
  step = 0;
  /** New trips are recorded here when someone is watching. Left empty in headless runs. */
  trips: TripLog | null = null;
  /** Tiles whose building changed since the page last asked. */
  readonly changedPlaces = new Set<number>();
  /** Everything else worth saving, as plain values only. */
  readonly state: WorldState;
  /** Yesterday's count of the city. */
  totals: Totals | null = null;
  mood: Mood = { happiness: 0, support: 0, needs: [0, 0, 0, 0, 0, 0], worst: 0 };
  /** Families that have given up on the city since the page last asked. */
  left = 0;
  /** Businesses that have shut since the page last asked. */
  closures = 0;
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
    this.state = newState(city.money);
    this.maps = new Maps(this);
    this.laws = new LawBook(this);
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

  /** Undo is saved with the city, so it still works after a reload. */
  get undoHistory(): UndoHistory {
    this.forgetOldEdits();
    return { lastEditStep: this.lastEditStep, edits: [...this.builder.history], knockedDown: [...this.knockedDown] };
  }

  recallUndo({ lastEditStep, edits, knockedDown }: UndoHistory): void {
    if (edits.length !== knockedDown.length) return;
    this.lastEditStep = lastEditStep;
    this.builder.recall(edits);
    this.knockedDown.splice(0, Infinity, ...knockedDown);
  }

  /** Moves the city forward 10 minutes. */
  advance(): void {
    if (this.state.over) return;
    this.step++;
    const time = this.stepOfDay;
    const { people } = this;
    this.roads.step(STEPS_PER_DAY);
    if (time === 0) this.midnight();
    else if (time <= Maps.parts) this.maps.refreshPart(time - 1);
    if (this.state.over) return;
    if (this.state.fires.length > 0 || this.state.protests.length > 0) troubleStep(this);
    for (let r = 0; r < people.top; r++) if (people.alive[r] && people.next[r] <= this.step) act(this, r);
    // Once a day per person, spread evenly over the day.
    for (let r = time; r < people.top; r += STEPS_PER_DAY) if (people.alive[r]) this.tend(r);
  }

  private midnight(): void {
    this.roads.newDay();
    this.mood = cityMood(this);
    closeDay(this);
    growDay(this);
    checkPromises(this);
    troubleDay(this);
    dilemmaDay(this);
    politics(this);
    paperDay(this);
  }

  /** Things a person does about their life once a day. */
  private tend(r: number): void {
    const { people, dice } = this;
    live(this, r);
    if (!people.alive[r]) return;
    if (people.favoriteShop[r] === -1) favorite(this, r, people.favoriteShop, Built.Shops);
    if (people.work[r] === -1) findWork(this, r);
    if (dice.chance(0.3)) meetSomeone(this, r);
    feel(this, r);
    if (people.isAdult(r)) judge(this, r);
  }

  /** Tells the player something. The newspaper keeps the last few dozen. */
  tell(text: string, tone: Tone = 'plain', tile?: number): void {
    const { state } = this;
    state.news.push({ id: ++state.newsCount, day: this.day, text, tone, ...(tile === undefined ? {} : { tile }) });
    if (state.news.length > 80) state.news.shift();
  }

  /** Something went wrong. Always says what caused it and when there was a warning. */
  report(kind: NewsItem['kind'], text: string, tile: number | undefined, why: string[], warnedOn: number): void {
    this.tell(text, 'bad', tile);
    Object.assign(this.state.news.at(-1)!, { kind, why, warnedOn });
  }

  nameOf(tile: number): string {
    const name = placeName(this, tile);
    return this.city.built[tile] === Built.Homes ? { House: 'a house', Apartments: 'an apartment building', Tower: 'a tower' }[name] ?? name : name;
  }

  /** Rebuilds what is worked out from saved data rather than saved itself. */
  afterLoad(): void {
    this.places.changed();
    this.roads.roadsChanged([]);
    this.laws.refresh();
    this.maps.refresh();
    this.totals = countUp(this);
    this.mood = cityMood(this);
    this.state.rival ??= newRival(this);
    this.state.paperNotes ??= takeNotes(this);
    restoreProtests(this);
  }

  // ---- Building ----

  apply(stroke: Stroke): StrokeResult {
    this.forgetOldEdits();
    const before = this.city.money;
    const result = this.state.over ? OVER : this.builder.apply(stroke, this.state.peak);
    note(this, 'building', this.city.money - before);
    if (result.ok) {
      this.lastEditStep = this.step;
      this.state.lastActed = this.day;
      const gone = this.tilesChanged(result.tiles);
      this.knockedDown.push(gone);
      this.reactToBuilding(result.tiles, gone);
      if (this.knockedDown.length > this.builder.undoCount) this.knockedDown.shift();
    }
    return result;
  }

  undo(): number[] | null {
    this.forgetOldEdits();
    const before = this.city.money;
    const tiles = this.builder.undo();
    note(this, 'building', this.city.money - before);
    if (!tiles) return null;
    this.tilesChanged(tiles);
    for (const tile of tiles) for (const kind of ['newPark', 'newStation'] as const) forget(this, kind, tile);
    for (const building of this.knockedDown.pop() ?? []) {
      this.restore(building);
      forget(this, 'lostHome', building.tile);
    }
    return tiles;
  }

  /** People near a new park or station are glad. People whose home was torn down are not. */
  private reactToBuilding(tiles: number[], gone: Demolished[]): void {
    const { people, households, city } = this;
    const { opinion } = BALANCE;
    for (const { tile, households: families } of gone) {
      for (const h of families) for (let i = 0; i < households.size[h]; i++) remember(this, households.member(h, i), 'lostHome', opinion.homeTornDown, tile);
    }
    for (const tile of tiles) {
      const kind = city.built[tile];
      if (!isService(kind)) continue;
      const isPark = kind === Built.Park;
      for (let r = 0; r < people.top; r++) {
        if (!people.alive[r]) continue;
        const home = households.home[people.household[r]];
        if (home === -1 || this.distance(home, tile) > opinion.newPlaceReach) continue;
        // Dragging out a big park is one happy event, not twenty.
        remember(this, r, isPark ? 'newPark' : 'newStation', isPark ? opinion.newPark / tiles.length : opinion.newStation, isPark ? tiles[0] : tile);
      }
    }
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

  /** Replaces a building with a bigger one. Nobody has to move out. */
  raise(tile: number): void {
    const { places } = this;
    places.level[tile]++;
    places.builtOn[tile] = this.day;
    this.changedPlaces.add(tile);
  }

  rehome(h: number, tile: number): void {
    assignHome(this, h, tile);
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

  /** How much families elsewhere want to move here, 0 to about 1. */
  appeal(totals: Totals): number {
    const jobs = totals.openJobs / Math.max(4, (totals.workers + totals.jobless) * 0.04);
    const mood = clamp((this.mood.happiness - BALANCE.growth.leaveBelow) / 26, 0.02, 1.3);
    return clamp(jobs, 0.08, 1) * clamp(1.4 - totals.unemployment * 5, 0.1, 1) * mood;
  }

  /** 0 for a village that expects little, 1 for a town that expects everything. */
  get cityPhase(): number {
    const { villageSize, townSize } = BALANCE.mood;
    return clamp((this.people.count - villageSize) / (townSize - villageSize), 0, 1);
  }

  /** Rent for this building compared with the city's usual rent. */
  quality(tile: number): number {
    return [1, 0.86, 0.8][this.places.level[tile] - 1] ?? 1;
  }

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
