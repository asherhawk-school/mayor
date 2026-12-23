import { copyCity, type City } from './city.ts';
import { BUILT_COUNT, TERRAIN_COUNT } from './tiles.ts';

/** Raise this whenever the shape of a save changes, and teach `readSave` to upgrade the old shape. */
export const SAVE_VERSION = 1;

export interface SaveRecord {
  id: string;
  version: number;
  kind: 'auto' | 'manual';
  name: string;
  savedAt: number;
  city: City;
}

export type SaveInfo = Omit<SaveRecord, 'city' | 'version'> & { money: number };

export function makeSave(city: City, fields: Pick<SaveRecord, 'id' | 'kind' | 'name' | 'savedAt'>): SaveRecord {
  return { ...fields, version: SAVE_VERSION, city: copyCity(city) };
}

export function saveInfo({ id, kind, name, savedAt, city }: SaveRecord): SaveInfo {
  return { id, kind, name, savedAt, money: city.money };
}

/**
 * Checks a save and returns its city. The land itself is stored, not just the
 * seed, so changing the map generator later cannot change an old city.
 */
export function readSave(record: SaveRecord): City {
  if (record.version > SAVE_VERSION) throw new Error('This save was made by a newer version of the game.');
  if (record.version !== SAVE_VERSION) throw new Error('This save has an unknown version.');
  const { city } = record;
  const tiles = city.size * city.size;
  const valid =
    Number.isInteger(city.size) &&
    Number.isFinite(city.money) &&
    isTileLayer(city.terrain, tiles, TERRAIN_COUNT) &&
    isTileLayer(city.built, tiles, BUILT_COUNT);
  if (!valid) throw new Error('This save is damaged and cannot be opened.');
  return copyCity(city);
}

function isTileLayer(layer: unknown, length: number, limit: number): boolean {
  return layer instanceof Uint8Array && layer.length === length && layer.every((value) => value < limit);
}
