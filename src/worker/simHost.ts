import { BALANCE } from '../config/balance.ts';
import { perform } from '../sim/actions.ts';
import { SAVES } from '../config/view.ts';
import { copyCity, createCity } from '../sim/city.ts';
import { cityHallReport } from '../sim/cityHall.ts';
import { describePerson, describePlace } from '../sim/describe.ts';
import { LawPreviews } from '../sim/laws.ts';
import { dilemmaView } from '../sim/dilemmas.ts';
import { goalView } from '../sim/goals.ts';
import { budgetReport, moodReport, newsReport, overlay, type OverlayKind } from '../sim/reports.ts';
import { makeSave, readSave, type SaveInfo, type SaveRecord } from '../sim/save.ts';
import { fillCity } from '../sim/stress.ts';
import { foundTown, layOutTown } from '../sim/town.ts';
import { TripLog } from '../sim/trips.ts';
import { World } from '../sim/world.ts';
import type { Claim, Release } from './cityLock.ts';
import type { FromSim, PanelRequest, PlaceChanges, ToSim } from './protocol.ts';
import type { SaveStore } from './saveStore.ts';

/** How long to wait for another tab to let go of a city. After a reload, the old page needs a moment. */
const PATIENCE = 1500;

const STEPS_PER_SECOND = (24 * 60) / BALANCE.time.minutesPerStep / BALANCE.time.secondsPerDay;

/**
 * Runs the simulation, answers the page, and keeps the city saved. It knows
 * nothing about being in a worker, so tests can run it directly.
 */
export class SimHost {
  world!: World;
  private readonly post: (message: FromSim) => void;
  private readonly openStore: () => Promise<SaveStore>;
  private readonly claim: Claim;
  /** Gives up this tab's hold on the open city. */
  private release: Release | null = null;
  /** Null when this browser will not let us save, or in a stress test. */
  private store: SaveStore | null = null;
  private cityKey = 0;

  private speed = 0;
  /** Part of a step that has not happened yet. */
  private owed = 0;
  private panel: PanelRequest | null = null;
  private sincePanel = 0;
  private overlay: OverlayKind | null = null;
  private sinceOverlay = 0;
  /** Elections already shown to the player. */
  private electionsShown = 0;
  private goalShown = false;
  private newsShown = 0;
  private previews!: LawPreviews;
  private sinceSave = 0;
  private turningPointsSaved = 0;

  /** Where the open city autosaves. */
  private autosaveId = '';
  private changed = false;
  /** A copy made because another tab has the city. It is not saved until the player does something with it. */
  private isUntouchedCopy = false;
  /** True until old autosaves have been cleared out to make room for a newly opened city. */
  private needsTidying = false;
  private autosaving: Promise<void> | null = null;
  private lastSavedAt = 0;

  private queue: Promise<void> = Promise.resolve();

  constructor(post: (message: FromSim) => void, openStore: () => Promise<SaveStore>, claim: Claim = () => Promise.resolve(() => {})) {
    this.post = post;
    this.openStore = openStore;
    this.claim = claim;
  }

  /** Handles messages strictly in order. */
  receive(message: ToSim): Promise<void> {
    this.queue = this.queue.then(() => this.handle(message)).catch((error: unknown) => {
      this.post({ type: 'notice', tone: 'bad', text: error instanceof Error ? error.message : String(error) });
    });
    return this.queue;
  }

  /** Resolves when every change so far is stored. */
  async settled(): Promise<void> {
    await this.queue;
    while (this.autosaving) await this.autosaving;
  }

  /** Call often, with the real time since the last call. Runs as many steps as are due. */
  elapse(seconds: number): void {
    if (!this.world) return;
    this.sincePanel += seconds;
    if (this.speed > 0) {
      // If the computer cannot keep up, the city slows down instead of falling further behind.
      this.owed = Math.min(this.owed + seconds * STEPS_PER_SECOND * this.speed, 4);
      const steps = Math.floor(this.owed);
      this.owed -= steps;
      for (let i = 0; i < steps; i++) this.world.advance();
      if (steps > 0) {
        this.tick();
        this.announce();
      }
      this.sinceSave += seconds;
      if (this.sinceSave >= SAVES.autosaveSeconds) this.autosave();
    }
    if (this.sincePanel >= 0.25) this.sendPanel();
    this.sinceOverlay += seconds;
    if (this.sinceOverlay >= 1) this.sendOverlay();
  }

  private async handle(message: ToSim): Promise<void> {
    switch (message.type) {
      case 'start':
        return this.start(message.newSeed, message.stress);
      case 'new-city':
        return this.openNew(foundTown(message.seed, message.name), true);
      case 'speed':
        this.speed = message.speed;
        return;
      case 'stroke': {
        if (message.cityKey !== this.cityKey) return;
        const outcome = this.world.apply(message.stroke);
        if (outcome.ok) this.tilesChanged(outcome.tiles);
        else if (outcome.reason === 'money') this.post({ type: 'refused', reason: 'money', shortBy: outcome.shortBy });
        else if (outcome.reason === 'locked') this.post({ type: 'refused', reason: 'locked', shortBy: outcome.needs });
        else if (outcome.reason === 'blocked') this.post({ type: 'refused', reason: 'blocked', shortBy: 0 });
        return;
      }
      case 'undo': {
        if (message.cityKey !== this.cityKey) return;
        const tiles = this.world.undo();
        if (tiles) this.tilesChanged(tiles);
        return;
      }
      case 'act': {
        if (message.cityKey !== this.cityKey) return;
        const problem = perform(this.world, message.action);
        if (problem) this.post({ type: 'notice', tone: 'bad', text: problem });
        this.tick();
        this.announce();
        this.sendPanel();
        return this.autosave();
      }
      case 'panel':
        this.panel = message.panel;
        if (message.panel) this.sawPanel(message.panel.kind);
        return this.sendPanel();
      case 'overlay':
        this.overlay = message.kind;
        return this.sendOverlay();
      case 'save': {
        const name = message.name.trim() || this.world.city.name;
        await this.storeOrThrow().put(this.record('manual', newId('manual'), name));
        this.post({ type: 'notice', tone: 'good', text: `Saved "${name}".` });
        return this.listSaves();
      }
      case 'save-now':
        // Only looking at a copy should not add it to the list of cities.
        return this.isUntouchedCopy ? undefined : this.autosave();
      case 'list-saves':
        return this.listSaves();
      case 'load': {
        await this.openSaved(this.storeOrThrow(), message.id);
        return this.listSaves();
      }
      case 'delete-save': {
        if (message.id === this.autosaveId) throw new Error('This is the city you are playing, so it cannot be deleted.');
        const release = await this.claim(message.id, 100);
        if (!release) throw new Error('That city is open in another tab, so it cannot be deleted.');
        await this.storeOrThrow().delete(message.id);
        release();
        return this.listSaves();
      }
    }
  }

  private async start(newSeed: number, stress: 'people' | 'map' | null): Promise<void> {
    if (stress) {
      let world: World;
      if (stress === 'people') {
        world = layOutTown(3, 5000);
      } else {
        const city = createCity(newSeed, 'Full map');
        fillCity(city);
        world = new World(city);
      }
      this.open(world, '', false);
      return;
    }
    try {
      this.store = await this.openStore();
      const latest = (await this.store.list()).find((save) => save.kind === 'auto');
      if (latest) return await this.openSaved(this.store, latest.id);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      this.post({ type: 'notice', tone: 'bad', text: `Could not open your last city. ${why}` });
    }
    await this.openNew(foundTown(newSeed), true);
  }

  /** Starts a new autosave for this city, and a new hold on it. */
  private async openNew(world: World, isNew: boolean, isCopy = false): Promise<void> {
    const id = newAutosaveId();
    const release = await this.claim(id, PATIENCE);
    await this.finishAutosave();
    this.hold(release);
    this.open(world, id, isNew, isCopy);
  }

  /** Opens a save. If another tab is playing the same city, this tab gets a copy of its own. */
  private async openSaved(store: SaveStore, id: string): Promise<void> {
    if (id === this.autosaveId) await this.finishAutosave();
    const isMine = id === this.autosaveId && this.release !== null;
    // Claimed before it is read, so another tab cannot change it in between.
    const release = isMine ? this.release : await this.claim(id, PATIENCE);
    let kept = isMine;
    try {
      const record = await store.get(id);
      if (!record) throw new Error('That save no longer exists.');
      const world = readSave(record);
      // A named save is a snapshot: playing on from it gets its own autosave, so the snapshot stays as it was.
      if (record.kind === 'manual') return await this.openNew(world, false);
      if (release) {
        await this.finishAutosave();
        if (!isMine) this.hold(release);
        kept = true;
        return this.open(world, id, false);
      }
      world.city.name = `${world.city.name.replace(/ \(copy\)$/, '')} (copy)`;
      await this.openNew(world, false, true);
      this.post({ type: 'notice', tone: 'good', text: 'This city is open in another tab, so this tab has its own copy. Changes here stay in the copy.' });
    } finally {
      if (!kept) release?.();
    }
  }

  private hold(release: Release | null): void {
    this.release?.();
    this.release = release;
  }

  private open(world: World, autosaveId: string, isNew: boolean, isCopy = false): void {
    this.world = world;
    this.isUntouchedCopy = isCopy;
    world.trips = new TripLog();
    this.autosaveId = autosaveId;
    this.cityKey++;
    this.needsTidying = true;
    this.owed = 0;
    this.panel = null;
    this.overlay = null;
    this.electionsShown = world.state.elections.length;
    this.goalShown = world.state.reachedGoal;
    this.newsShown = world.state.newsCount;
    this.turningPointsSaved = this.turningPoints();
    this.previews = new LawPreviews(world);
    world.changedPlaces.clear();
    const all = [...world.places.level.keys()].filter((tile) => world.places.level[tile] > 0);
    this.post({ type: 'city', cityKey: this.cityKey, city: copyCity(world.city), places: this.placeChanges(all), step: world.step, isNew });
    this.tick();
    // A city that was lost shows its results again. Bankruptcy is told by the tick.
    if (world.state.over === 'voted out') this.post({ type: 'election', result: world.state.elections.at(-1)! });
    if (!isCopy) this.autosave();
  }

  private tilesChanged(tiles: number[]): void {
    const { city } = this.world;
    this.post({
      type: 'tiles',
      tiles,
      terrain: Uint8Array.from(tiles, (tile) => city.terrain[tile]),
      built: Uint8Array.from(tiles, (tile) => city.built[tile]),
    });
    this.tick();
    this.autosave();
  }

  private tick(): void {
    const { world } = this;
    const changed = [...world.changedPlaces];
    world.changedPlaces.clear();
    this.post({
      type: 'tick',
      step: world.step,
      money: world.city.money,
      population: world.people.count,
      peak: world.state.peak,
      over: world.state.over,
      happiness: world.mood.happiness,
      poll: world.state.polls.at(-1)?.share ?? null,
      undoCount: world.undoCount,
      fires: world.state.fires.filter(({ began }) => began <= world.step).map(({ tile }) => tile),
      protests: world.state.protests.map(({ tiles }) => tiles[0]),
      dilemma: dilemmaView(world),
      goal: goalView(world),
      paper: world.state.editions.at(-1)?.day ?? null,
      lamps: Math.min(1, world.state.money.funding.roads),
      trips: world.trips?.take() ?? null,
      places: changed.length > 0 ? this.placeChanges(changed) : null,
    });
  }

  /** Election results and milestones, each told once. */
  private announce(): void {
    const { elections, reachedGoal, news, newsCount } = this.world.state;
    if (newsCount > this.newsShown) this.post({ type: 'news', items: news.filter(({ id }) => id > this.newsShown) });
    this.newsShown = newsCount;
    while (this.electionsShown < elections.length) this.post({ type: 'election', result: elections[this.electionsShown++] });
    if (reachedGoal && !this.goalShown) this.post({ type: 'goal' });
    this.goalShown = reachedGoal;
    // Saved at once, so that reloading the page cannot undo a lost election.
    if (this.turningPoints() !== this.turningPointsSaved) this.autosave();
    this.turningPointsSaved = this.turningPoints();
  }

  /** Counts the moments that change everything: elections, reaching the goal, and the end of the game. */
  private turningPoints(): number {
    const { elections, reachedGoal, over } = this.world.state;
    return elections.length + Number(reachedGoal) + Number(over !== null);
  }

  /** Some tutorial goals are about finding the right screen. */
  private sawPanel(kind: PanelRequest['kind']): void {
    const { seen } = this.world.state;
    if (seen.includes(kind)) return;
    seen.push(kind);
    this.tick();
  }

  private sendOverlay(): void {
    this.sinceOverlay = 0;
    if (this.overlay) this.post({ type: 'overlay', kind: this.overlay, values: overlay(this.world, this.overlay) });
  }

  private placeChanges(tiles: number[]): PlaceChanges {
    const { places } = this.world;
    return {
      tiles: Uint16Array.from(tiles),
      kind: Uint8Array.from(tiles, (tile) => places.kind[tile]),
      level: Uint8Array.from(tiles, (tile) => places.level[tile]),
    };
  }

  private sendPanel(): void {
    this.sincePanel = 0;
    const { panel, world } = this;
    if (!panel) return;
    if (panel.kind === 'budget') return this.post({ type: 'panel', data: { kind: 'budget', budget: budgetReport(world) } });
    if (panel.kind === 'hall') return this.post({ type: 'panel', data: { kind: 'hall', hall: cityHallReport(world, this.previews) } });
    if (panel.kind === 'news') return this.post({ type: 'panel', data: { kind: 'news', news: newsReport(world) } });
    if (panel.kind === 'mood') return this.post({ type: 'panel', data: { kind: 'mood', mood: moodReport(world) } });
    if (panel.kind === 'person') {
      if (world.people.alive[panel.id]) return this.post({ type: 'panel', data: { kind: 'person', person: describePerson(world, panel.id) } });
      this.panel = null;
      this.post({ type: 'panel-gone', text: 'They no longer live here.' });
    } else {
      this.post({ type: 'panel', data: { kind: 'place', place: describePlace(world, panel.tile) } });
    }
  }

  private async listSaves(): Promise<void> {
    this.post({ type: 'saves', saves: this.store ? await this.store.list() : [], openId: this.autosaveId });
  }

  /**
   * Saves right away. Changes made while a save is being written are caught by
   * one more save afterward, so writes never pile up.
   */
  private autosave(): void {
    this.changed = true;
    this.isUntouchedCopy = false;
    this.sinceSave = 0;
    if (this.autosaving) return;
    if (!this.store) {
      this.post({ type: 'autosave', state: 'off' });
      return;
    }
    this.autosaving = this.writeAutosaves(this.store);
  }

  private async writeAutosaves(store: SaveStore): Promise<void> {
    try {
      this.post({ type: 'autosave', state: 'saving' });
      while (this.changed || this.needsTidying) {
        if (this.changed) {
          this.changed = false;
          await store.put(this.record('auto', this.autosaveId, this.world.city.name));
        } else {
          this.needsTidying = false;
          await this.deleteOldAutosaves(store);
        }
      }
      this.post({ type: 'autosave', state: 'saved' });
    } catch {
      this.post({ type: 'autosave', state: 'failed' });
    }
    // Cleared in the same step as the last look at `changed`, so an edit cannot slip in between.
    this.autosaving = null;
  }

  private async deleteOldAutosaves(store: SaveStore): Promise<void> {
    const others = (await store.list()).filter((save) => save.kind === 'auto' && save.id !== this.autosaveId);
    for (const old of others.slice(SAVES.maxAutosaves - 1)) {
      // A city that is open in another tab is kept, however old its last save is.
      const release = await this.claim(old.id, 100);
      if (!release) continue;
      await store.delete(old.id);
      release();
    }
  }

  private async finishAutosave(): Promise<void> {
    while (this.autosaving) await this.autosaving;
  }

  private record(kind: SaveInfo['kind'], id: string, name: string): SaveRecord {
    // Always later than the last save, so "newest" is never a tie.
    this.lastSavedAt = Math.max(Date.now(), this.lastSavedAt + 1);
    return makeSave(this.world, { id, kind, name, savedAt: this.lastSavedAt });
  }

  private storeOrThrow(): SaveStore {
    if (!this.store) throw new Error('Saving is not available here.');
    return this.store;
  }
}

function newId(kind: SaveInfo['kind']): string {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function newAutosaveId(): string {
  return newId('auto');
}
