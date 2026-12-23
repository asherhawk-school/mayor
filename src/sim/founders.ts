import { BALANCE } from '../config/balance.ts';
import { startFeeling } from './mood.ts';
import { findWork, meetSomeone, settle } from './population.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

const { founders } = BALANCE.growth;

/** Fills empty homes until this many people live here, then gives everyone a chance at a job and some friends. */
export function moveInTogether(w: World, population: number, rounds: number): void {
  const { places, people } = w;
  w.maps.refresh();
  const homes = places.of(Built.Homes);
  for (const home of homes) places.rent[home] = w.state.rentLevel * w.quality(home);
  for (let round = 0; people.count < population && round < rounds; round++) {
    for (const home of homes) {
      if (people.count >= population) break;
      if (places.openHomes(home) > 0) settle(w, home);
    }
  }
  for (let r = 0; r < people.top; r++) {
    findWork(w, r);
    for (let i = 0; i < 3; i++) meetSomeone(w, r);
  }
  w.maps.refresh();
  for (let r = 0; r < people.top; r++) if (people.alive[r]) startFeeling(w, r);
  w.state.peak = people.count;
}

/**
 * Families come for jobs and companies come for workers, so a map where nobody
 * has ever lived would stay empty. As soon as there is land for both on the
 * same roads, a small village moves in at once. Maps from the first version of
 * the game start this way. Returns whether anyone came.
 */
export function firstFamilies(w: World): boolean {
  if (w.state.peak > 0) return false;
  const { city, roads } = w;
  /** Zoned lots of each kind, for every separate piece of road network. */
  const networks = new Map<number, Record<number, number[]>>();
  for (let tile = 0; tile < city.built.length; tile++) {
    const kind = city.built[tile];
    if (kind !== Built.Homes && kind !== Built.Shops && kind !== Built.Industry) continue;
    const road = roads.access(tile);
    if (road === -1) continue;
    const id = roads.network(road);
    if (!networks.has(id)) networks.set(id, { [Built.Homes]: [], [Built.Shops]: [], [Built.Industry]: [] });
    networks.get(id)![kind].push(tile);
  }
  const best = [...networks.values()]
    .filter((lots) => lots[Built.Homes].length > 0 && lots[Built.Shops].length + lots[Built.Industry].length > 0)
    .sort((a, b) => b[Built.Homes].length - a[Built.Homes].length)[0];
  if (!best) return false;

  const middle = (city.size * city.size) / 2 + city.size / 2;
  const wanted = { [Built.Homes]: founders.homes, [Built.Shops]: founders.shops, [Built.Industry]: founders.factories };
  for (const [kind, most] of Object.entries(wanted)) {
    const lots = best[Number(kind)].sort((a, b) => w.distance(a, middle) - w.distance(b, middle) || a - b);
    for (const tile of lots.slice(0, most)) w.construct(tile, 1);
  }
  moveInTogether(w, founders.people, BALANCE.buildings.homeUnits[0]);
  w.tell('The first families have moved in.', 'good', best[Built.Homes][0]);
  return true;
}
