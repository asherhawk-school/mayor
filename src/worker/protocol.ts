import type { City } from '../sim/city.ts';
import type { SaveInfo } from '../sim/save.ts';
import type { Stroke } from '../sim/stroke.ts';

/** Messages from the page to the simulation. */
export type ToSim =
  /** Opens the most recent city, or starts a new one. `stress` opens a full map that is never saved. */
  | { type: 'start'; newSeed: number; stress: boolean }
  | { type: 'new-city'; seed: number; name: string }
  | { type: 'stroke'; cityKey: number; stroke: Stroke }
  | { type: 'undo'; cityKey: number }
  | { type: 'save'; name: string }
  | { type: 'list-saves' }
  | { type: 'load'; id: string }
  | { type: 'delete-save'; id: string };

/** Messages from the simulation to the page. */
export type FromSim =
  /** A different city is now open. `cityKey` goes back with edits, so a late edit cannot land in the wrong city. */
  | { type: 'city'; cityKey: number; city: City; isNew: boolean }
  /** Some tiles changed. The three lists line up. */
  | { type: 'tiles'; tiles: number[]; terrain: Uint8Array; built: Uint8Array; money: number; undoCount: number }
  | { type: 'refused'; reason: 'blocked' | 'money'; shortBy: number }
  /** `openId` is the autosave of the city being played. */
  | { type: 'saves'; saves: SaveInfo[]; openId: string }
  | { type: 'autosave'; state: 'saving' | 'saved' | 'failed' | 'off' }
  | { type: 'notice'; tone: 'good' | 'bad'; text: string };
