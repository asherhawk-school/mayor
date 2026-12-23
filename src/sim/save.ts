import { FIRST_STEP } from './calendar.ts';
import { copyCity, type City } from './city.ts';
import { firstFamilies } from './founders.ts';
import { MAX_HOUSEHOLDS, MAX_PEOPLE } from './people.ts';
import type { WorldState } from './state.ts';
import { BUILT_COUNT, TERRAIN_COUNT, isService } from './tiles.ts';
import { World, type UndoHistory } from './world.ts';

/** Raise this whenever the shape of a save changes, and teach `readSave` to upgrade the old shape. */
export const SAVE_VERSION = 2;

type Columns = Record<string, ArrayBufferView>;

/** A whole running city as plain data. */
export interface WorldSave {
  city: City;
  step: number;
  dice: number;
  people: { top: number; columns: Columns };
  households: { top: number; columns: Columns };
  /** Buildings, listed by tile. */
  places: { tiles: Uint16Array; columns: Columns };
  /** Everything else the simulation keeps, as plain values. */
  state: unknown;
  /** Missing from saves made before undo was kept. */
  undo?: UndoHistory;
}

/** What the list of cities shows. Stored apart from the city, so listing never loads a whole city. */
export interface SaveInfo {
  id: string;
  kind: 'auto' | 'manual';
  name: string;
  savedAt: number;
  money: number;
  population: number;
}

export interface SaveRecord extends SaveInfo {
  version: number;
  world: WorldSave;
}

/** Version 1 had only a map: no people and no buildings. */
interface SaveRecordV1 {
  id: string;
  version: 1;
  kind: 'auto' | 'manual';
  name: string;
  savedAt: number;
  city: City;
}

export type AnySave = SaveRecord | SaveRecordV1;

export function makeSave(w: World, fields: Pick<SaveInfo, 'id' | 'kind' | 'name' | 'savedAt'>): SaveRecord {
  return { ...fields, version: SAVE_VERSION, money: w.city.money, population: w.people.count, world: packWorld(w) };
}

export function saveInfo(record: AnySave): SaveInfo {
  const { id, kind, name, savedAt } = record;
  const money = 'world' in record ? record.money : (record.city?.money ?? 0);
  return { id, kind, name, savedAt, money, population: 'world' in record ? record.population : 0 };
}

export function packWorld(w: World): WorldSave {
  const tiles = Uint16Array.from([...w.places.level.keys()].filter((tile) => w.places.level[tile] > 0));
  return {
    city: copyCity(w.city),
    step: w.step,
    dice: w.dice.state,
    people: { top: w.people.top, columns: trim(w.people, w.people.top, MAX_PEOPLE) },
    households: { top: w.households.top, columns: trim(w.households, w.households.top, MAX_HOUSEHOLDS) },
    places: { tiles, columns: gather(w.places, tiles) },
    state: structuredClone(w.state),
    undo: structuredClone(w.undoHistory),
  };
}

/** Checks a save, upgrades it if it is old, and brings the city back to life. */
export function readSave(record: AnySave): World {
  if (record.version > SAVE_VERSION) throw new Error('This save was made by a newer version of the game.');
  if (record.version === 1) return upgradeFrom1(record as SaveRecordV1);
  if (record.version !== SAVE_VERSION) throw new Error('This save has an unknown version.');
  return unpackWorld((record as SaveRecord).world);
}

export function unpackWorld(save: WorldSave): World {
  checkCity(save.city);
  if (save.people.top > MAX_PEOPLE || save.households.top > MAX_HOUSEHOLDS) throw damaged();
  const w = new World(copyCity(save.city));
  w.step = save.step;
  w.dice.state = save.dice;
  w.people.top = save.people.top;
  w.households.top = save.households.top;
  fill(w.people, save.people.columns, save.people.top, MAX_PEOPLE);
  fill(w.households, save.households.columns, save.households.top, MAX_HOUSEHOLDS);
  w.people.recount();
  w.households.recount();
  scatter(w.places, save.places.columns, save.places.tiles);
  w.places.changed();
  Object.assign(w.state, structuredClone(save.state) as Partial<WorldState>);
  w.afterLoad();
  if (save.undo) w.recallUndo(structuredClone(save.undo));
  return w;
}

/** An old map keeps its land, roads, zones, and money. Its first families move in right away if there is land for them. */
function upgradeFrom1(record: SaveRecordV1): World {
  checkCity(record.city);
  const w = new World(copyCity(record.city));
  for (let tile = 0; tile < w.city.built.length; tile++) if (isService(w.city.built[tile])) w.construct(tile, 1);
  w.step = FIRST_STEP;
  w.roads.roadsChanged([]);
  firstFamilies(w);
  w.afterLoad();
  return w;
}

function checkCity(city: City): void {
  const tiles = city.size * city.size;
  const valid =
    Number.isInteger(city.size) &&
    Number.isFinite(city.money) &&
    isTileLayer(city.terrain, tiles, TERRAIN_COUNT) &&
    isTileLayer(city.built, tiles, BUILT_COUNT);
  if (!valid) throw damaged();
}

function damaged(): Error {
  return new Error('This save is damaged and cannot be opened.');
}

function isTileLayer(layer: unknown, length: number, limit: number): boolean {
  return layer instanceof Uint8Array && layer.length === length && layer.every((value) => value < limit);
}

/** Every typed list on an object, by name. Adding a list to People or Places saves it with no other change. */
function lists(owner: object): [string, Float32Array][] {
  return Object.entries(owner).filter((entry): entry is [string, Float32Array] => ArrayBuffer.isView(entry[1]));
}

function trim(owner: object, top: number, capacity: number): Columns {
  return Object.fromEntries(lists(owner).map(([name, list]) => [name, list.slice(0, (list.length / capacity) * top)]));
}

function fill(owner: object, columns: Columns, top: number, capacity: number): void {
  for (const [name, list] of lists(owner)) {
    const saved = columns[name] as Float32Array | undefined;
    if (!saved) continue; // Added to the game after this save was made, so it starts blank.
    if (saved.length !== (list.length / capacity) * top) throw damaged();
    list.set(saved);
  }
}

function gather(owner: object, tiles: Uint16Array): Columns {
  return Object.fromEntries(
    lists(owner).map(([name, list]) => {
      const picked = new (list.constructor as Float32ArrayConstructor)(tiles.length);
      for (let i = 0; i < tiles.length; i++) picked[i] = list[tiles[i]];
      return [name, picked];
    }),
  );
}

function scatter(owner: object, columns: Columns, tiles: Uint16Array): void {
  for (const [name, list] of lists(owner)) {
    const saved = columns[name] as Float32Array | undefined;
    if (!saved) continue;
    if (saved.length !== tiles.length) throw damaged();
    for (let i = 0; i < tiles.length; i++) list[tiles[i]] = saved[i];
  }
}
