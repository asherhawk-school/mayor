import { BALANCE } from '../config/balance.ts';
import { generateTerrain } from './terrain.ts';
import { townName } from './names.ts';

/** Everything that is true about a city. Plain data, so it can be copied, sent, and saved. */
export interface City {
  name: string;
  seed: number;
  /** Tiles along one side. The map is square. */
  size: number;
  money: number;
  /** One `Terrain` value per tile, row by row. */
  terrain: Uint8Array;
  /** One `Built` value per tile, row by row. */
  built: Uint8Array;
}

/** The parts of a city needed to work out what a drag would do. */
export type CityMap = Pick<City, 'size' | 'money' | 'terrain' | 'built'>;

export function createCity(seed: number, name = townName(seed)): City {
  const size = BALANCE.map.size;
  return {
    name,
    seed,
    size,
    money: BALANCE.money.start,
    terrain: generateTerrain(seed, size),
    built: new Uint8Array(size * size),
  };
}

export function copyCity(city: City): City {
  return { ...city, terrain: city.terrain.slice(), built: city.built.slice() };
}
