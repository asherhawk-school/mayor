import type { Action } from '../sim/actions.ts';
import type { City } from '../sim/city.ts';
import type { CityHallReport } from '../sim/cityHall.ts';
import type { DilemmaView } from '../sim/dilemmas.ts';
import type { GoalView } from '../sim/goals.ts';
import type { PersonDetail, PlaceDetail } from '../sim/describe.ts';
import type { ElectionResult } from '../sim/elections.ts';
import type { BudgetReport, MoodReport, NewsReport, OverlayKind } from '../sim/reports.ts';
import type { SaveInfo } from '../sim/save.ts';
import type { NewsItem, WorldState } from '../sim/state.ts';
import type { Stroke } from '../sim/stroke.ts';
import type { TripBatch } from '../sim/trips.ts';

/** What the side panel is showing. The simulation keeps sending fresh details while it is open. */
export type PanelRequest = { kind: 'person'; id: number } | { kind: 'place'; tile: number } | { kind: 'budget' } | { kind: 'mood' } | { kind: 'hall' } | { kind: 'news' };

export type PanelData =
  | { kind: 'person'; person: PersonDetail }
  | { kind: 'place'; place: PlaceDetail }
  | { kind: 'budget'; budget: BudgetReport }
  | { kind: 'mood'; mood: MoodReport }
  | { kind: 'hall'; hall: CityHallReport }
  | { kind: 'news'; news: NewsReport };

/** Messages from the page to the simulation. */
export type ToSim =
  /** Opens the most recent city, or starts a new one. `stress` opens a test city that is never saved. */
  | { type: 'start'; newSeed: number; stress: 'people' | 'map' | null }
  | { type: 'new-city'; seed: number; name: string }
  | { type: 'speed'; speed: number }
  | { type: 'stroke'; cityKey: number; stroke: Stroke }
  | { type: 'undo'; cityKey: number }
  | { type: 'act'; cityKey: number; action: Action }
  | { type: 'panel'; panel: PanelRequest | null }
  /** Which map view to keep sending, or null for none. */
  | { type: 'overlay'; kind: OverlayKind | null }
  | { type: 'save'; name: string }
  | { type: 'save-now' }
  | { type: 'list-saves' }
  | { type: 'load'; id: string }
  | { type: 'delete-save'; id: string };

/** Buildings that changed. The three lists line up. */
export interface PlaceChanges {
  tiles: Uint16Array;
  kind: Uint8Array;
  level: Uint8Array;
}

/** Messages from the simulation to the page. */
export type FromSim =
  /** A different city is now open. `cityKey` goes back with edits, so a late edit cannot land in the wrong city. */
  | { type: 'city'; cityKey: number; city: City; places: PlaceChanges; step: number; isNew: boolean }
  /** The city moved forward, or something in it changed. */
  | {
      type: 'tick';
      step: number;
      money: number;
      population: number;
      /** The most people the city has ever had, which decides what is unlocked. */
      peak: number;
      over: WorldState['over'];
      happiness: number;
      /** The latest poll, or null before the first. */
      poll: number | null;
      undoCount: number;
      /** Tiles on fire, and the middle of each road block. */
      fires: number[];
      protests: number[];
      dilemma: DilemmaView | null;
      goal: GoalView | null;
      /** The day the latest newspaper came out, or null before the first. */
      paper: number | null;
      /** Share of street lights that work. */
      lamps: number;
      trips: TripBatch | null;
      places: PlaceChanges | null;
    }
  /** Some tiles changed. The three lists line up. */
  | { type: 'tiles'; tiles: number[]; terrain: Uint8Array; built: Uint8Array }
  | { type: 'refused'; reason: 'blocked' | 'money' | 'locked'; shortBy: number }
  | { type: 'panel'; data: PanelData }
  | { type: 'overlay'; kind: OverlayKind; values: Uint8Array }
  | { type: 'news'; items: NewsItem[] }
  | { type: 'election'; result: ElectionResult }
  /** The city reached the size that wins the game. */
  | { type: 'goal' }
  /** What the panel was showing no longer exists. */
  | { type: 'panel-gone'; text: string }
  /** `openId` is the autosave of the city being played. */
  | { type: 'saves'; saves: SaveInfo[]; openId: string }
  | { type: 'autosave'; state: 'saving' | 'saved' | 'failed' | 'off' }
  | { type: 'notice'; tone: 'good' | 'bad'; text: string };
