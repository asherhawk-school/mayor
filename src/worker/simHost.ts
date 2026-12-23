import { SAVES } from '../config/view.ts';
import { createCity, copyCity, type City } from '../sim/city.ts';
import { CitySim } from '../sim/citySim.ts';
import { makeSave, readSave, type SaveRecord } from '../sim/save.ts';
import { fillCity } from '../sim/stress.ts';
import type { FromSim, ToSim } from './protocol.ts';
import type { SaveStore } from './saveStore.ts';

/**
 * Runs the simulation, answers the page, and keeps the city saved. It knows
 * nothing about being in a worker, so tests can run it directly.
 */
export class SimHost {
  private readonly post: (message: FromSim) => void;
  private readonly openStore: () => Promise<SaveStore>;
  /** Null when this browser will not let us save, or in a stress test. */
  private store: SaveStore | null = null;
  private sim!: CitySim;
  private cityKey = 0;

  /** Where the open city autosaves. */
  private autosaveId = '';
  private changed = false;
  /** True until old autosaves have been cleared out to make room for a newly opened city. */
  private needsTidying = false;
  private autosaving: Promise<void> | null = null;
  private lastSavedAt = 0;

  private queue: Promise<void> = Promise.resolve();

  constructor(post: (message: FromSim) => void, openStore: () => Promise<SaveStore>) {
    this.post = post;
    this.openStore = openStore;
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

  private async handle(message: ToSim): Promise<void> {
    switch (message.type) {
      case 'start':
        return this.start(message.newSeed, message.stress);
      case 'new-city':
        await this.finishAutosave();
        return this.open(createCity(message.seed, message.name), newAutosaveId(), true);
      case 'stroke': {
        if (message.cityKey !== this.cityKey) return;
        const outcome = this.sim.apply(message.stroke);
        if (outcome.ok) this.tilesChanged(outcome.tiles);
        else if (outcome.reason === 'money') this.post({ type: 'refused', reason: 'money', shortBy: outcome.shortBy });
        else if (outcome.reason === 'blocked') this.post({ type: 'refused', reason: 'blocked', shortBy: 0 });
        return;
      }
      case 'undo': {
        if (message.cityKey !== this.cityKey) return;
        const tiles = this.sim.undo();
        if (tiles) this.tilesChanged(tiles);
        return;
      }
      case 'save': {
        const name = message.name.trim() || this.sim.city.name;
        await this.storeOrThrow().put(this.record('manual', newId('manual'), name));
        this.post({ type: 'notice', tone: 'good', text: `Saved "${name}".` });
        return this.listSaves();
      }
      case 'list-saves':
        return this.listSaves();
      case 'load': {
        const record = await this.storeOrThrow().get(message.id);
        if (!record) throw new Error('That save no longer exists.');
        const city = readSave(record);
        await this.finishAutosave();
        // A named save is a snapshot: playing on from it gets its own autosave, so the snapshot stays as it was.
        this.open(city, record.kind === 'auto' ? record.id : newAutosaveId(), false);
        return this.listSaves();
      }
      case 'delete-save':
        if (message.id === this.autosaveId) throw new Error('This is the city you are playing, so it cannot be deleted.');
        await this.storeOrThrow().delete(message.id);
        return this.listSaves();
    }
  }

  private async start(newSeed: number, stress: boolean): Promise<void> {
    if (stress) {
      const city = createCity(newSeed, 'Speed test');
      fillCity(city);
      this.open(city, '', false);
      this.post({ type: 'autosave', state: 'off' });
      return;
    }
    try {
      this.store = await this.openStore();
      const latest = (await this.store.list()).find((save) => save.kind === 'auto');
      if (latest) {
        const record = await this.store.get(latest.id);
        if (record) return this.open(readSave(record), record.id, false);
      }
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      this.post({ type: 'notice', tone: 'bad', text: `Could not open your last city. ${why}` });
    }
    this.open(createCity(newSeed), newAutosaveId(), true);
  }

  private open(city: City, autosaveId: string, isNew: boolean): void {
    this.sim = new CitySim(city);
    this.autosaveId = autosaveId;
    this.cityKey++;
    this.needsTidying = true;
    this.post({ type: 'city', cityKey: this.cityKey, city: copyCity(city), isNew });
    this.autosave();
  }

  private tilesChanged(tiles: number[]): void {
    const { city, undoCount } = this.sim;
    this.post({
      type: 'tiles',
      tiles,
      terrain: Uint8Array.from(tiles, (tile) => city.terrain[tile]),
      built: Uint8Array.from(tiles, (tile) => city.built[tile]),
      money: city.money,
      undoCount,
    });
    this.autosave();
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
          await store.put(this.record('auto', this.autosaveId, this.sim.city.name));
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
    for (const old of others.slice(SAVES.maxAutosaves - 1)) await store.delete(old.id);
  }

  private async finishAutosave(): Promise<void> {
    while (this.autosaving) await this.autosaving;
  }

  private record(kind: SaveRecord['kind'], id: string, name: string): SaveRecord {
    // Always later than the last save, so "newest" is never a tie.
    this.lastSavedAt = Math.max(Date.now(), this.lastSavedAt + 1);
    return makeSave(this.sim.city, { id, kind, name, savedAt: this.lastSavedAt });
  }

  private storeOrThrow(): SaveStore {
    if (!this.store) throw new Error('Saving is not available here.');
    return this.store;
  }
}

function newId(kind: SaveRecord['kind']): string {
  return `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function newAutosaveId(): string {
  return newId('auto');
}
