import { BALANCE } from '../config/balance.ts';
import type { City } from './city.ts';
import { Terrain } from './tiles.ts';
import { builtBy, planStroke, unlocksAt, type Stroke } from './stroke.ts';

/** Enough to put back exactly what an edit changed. */
export interface Edit {
  tiles: number[];
  builtBefore: Uint8Array;
  terrainBefore: Uint8Array;
  cost: number;
}

export type StrokeResult =
  | { ok: true; tiles: number[]; cost: number }
  | { ok: false; reason: 'nothing-to-do' | 'blocked' }
  | { ok: false; reason: 'over' }
  /** The city has not reached the size this tool needs. */
  | { ok: false; reason: 'locked'; needs: number }
  | { ok: false; reason: 'money'; shortBy: number };

/** Owns one city and is the only thing allowed to change it. */
export class CitySim {
  readonly city: City;
  private readonly edits: Edit[] = [];

  constructor(city: City) {
    this.city = city;
  }

  get undoCount(): number {
    return this.edits.length;
  }

  /** `peak` is the most people the city has had, which decides what is unlocked. */
  apply(stroke: Stroke, peak = Infinity): StrokeResult {
    const { city } = this;
    const needs = unlocksAt(stroke.tool);
    if (peak < needs) return { ok: false, reason: 'locked', needs };
    const plan = planStroke(city, stroke);
    if (plan.tiles.length === 0) return { ok: false, reason: plan.blocked.length > 0 ? 'blocked' : 'nothing-to-do' };
    if (plan.shortBy > 0) return { ok: false, reason: 'money', shortBy: plan.shortBy };

    this.edits.push({
      tiles: plan.tiles,
      builtBefore: Uint8Array.from(plan.tiles, (tile) => city.built[tile]),
      terrainBefore: Uint8Array.from(plan.tiles, (tile) => city.terrain[tile]),
      cost: plan.cost,
    });
    if (this.edits.length > BALANCE.undoLimit) this.edits.shift();

    const target = builtBy(stroke.tool);
    for (const tile of plan.tiles) {
      city.built[tile] = target;
      if (city.terrain[tile] === Terrain.Trees) city.terrain[tile] = Terrain.Grass;
    }
    city.money -= plan.cost;
    return { ok: true, tiles: plan.tiles, cost: plan.cost };
  }

  /** Every edit that can still be undone, oldest first. */
  get history(): readonly Edit[] {
    return this.edits;
  }

  /** Brings back the edits of a saved city. */
  recall(edits: Edit[]): void {
    this.edits.splice(0, Infinity, ...edits);
  }

  /** After this, nothing before now can be undone. */
  forget(): void {
    this.edits.length = 0;
  }

  /** Reverses the last edit and gives its cost back. Returns the tiles that changed. */
  undo(): number[] | null {
    const edit = this.edits.pop();
    if (!edit) return null;
    edit.tiles.forEach((tile, i) => {
      this.city.built[tile] = edit.builtBefore[i];
      this.city.terrain[tile] = edit.terrainBefore[i];
    });
    this.city.money += edit.cost;
    return edit.tiles;
  }
}
