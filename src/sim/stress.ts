import type { City } from './city.ts';
import { Built, Terrain, canBuildOn } from './tiles.ts';

/** Builds on every tile that can be built on. Used to check speed on a full map. */
export function fillCity(city: City): void {
  const zones = [Built.Homes, Built.Homes, Built.Shops, Built.Industry];
  for (let tile = 0; tile < city.built.length; tile++) {
    if (!canBuildOn(city.terrain[tile])) continue;
    const x = tile % city.size;
    const z = Math.floor(tile / city.size);
    const isRoad = x % 5 === 0 || z % 5 === 0;
    city.built[tile] = isRoad ? Built.Road : zones[(Math.floor(x / 5) * 7 + Math.floor(z / 5) * 3) % zones.length];
    city.terrain[tile] = Terrain.Grass;
  }
}
