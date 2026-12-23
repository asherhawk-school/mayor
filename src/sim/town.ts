import { BALANCE } from '../config/balance.ts';
import { FIRST_STEP } from './calendar.ts';
import { createCity } from './city.ts';
import { newRival } from './elections.ts';
import { startFeeling } from './mood.ts';
import { findWork, meetSomeone, settle } from './population.ts';
import { Built, Terrain, canBuildOn } from './tiles.ts';
import { World } from './world.ts';

/** The village every game starts with: about 50 people and not enough jobs. */
export function foundTown(seed: number, name?: string): World {
  const city = createCity(seed, name);
  const w = new World(city);
  const middle = city.size / 2;
  const put = (kind: number, x1: number, z1: number, x2 = x1, z2 = z1) => {
    for (let z = z1; z <= z2; z++) {
      for (let x = x1; x <= x2; x++) {
        const tile = (middle + z) * city.size + middle + x;
        city.built[tile] = kind;
        city.terrain[tile] = Terrain.Grass;
      }
    }
  };
  put(Built.Road, -9, 0, 10, 0);
  put(Built.Road, 0, -6, 0, 6);
  put(Built.Homes, -9, -1, -3, -1);
  put(Built.Homes, -9, 1, -7, 1);
  put(Built.Shops, 1, -1, 2, -1);
  put(Built.Shops, 1, 1);
  put(Built.Industry, 9, 1);
  w.step = FIRST_STEP;
  openTown(w, 50, 1, false);
  return w;
}

/** A finished town of a given size, for tests. Streets form a grid, so every lot touches a road. */
export function layOutTown(seed: number, population: number): World {
  const city = createCity(seed, 'Test town');
  const w = new World(city);
  const { size } = city;
  const middle = size / 2;
  const big = population > 1500;
  const level = big ? 2 : 1;
  const homes = Math.ceil((population / 2.45 / BALANCE.buildings.homeUnits[level - 1]) * 1.06);
  const jobs = population * 0.56;
  const shops = Math.ceil((jobs * 0.27) / BALANCE.buildings.shopJobs[level - 1]);
  const factories = Math.ceil((jobs * 0.73) / BALANCE.buildings.factoryJobs[level - 1]);
  const each = Math.ceil(population / 800);
  const parks = Math.ceil(population / 130);
  const stops = Math.ceil(population / 200);
  const needed = homes + shops + factories + parks + each * 4 + stops;

  let lots: number[] = [];
  for (let radius = 6; radius < middle && lots.length < needed; radius += 2) {
    city.built.fill(0);
    lots = [];
    for (let z = middle - radius; z <= middle + radius; z++) {
      for (let x = middle - radius; x <= middle + radius; x++) {
        const tile = z * size + x;
        if (canBuildOn(city.terrain[tile]) && ((z - middle) % 3 === 0 || (x - middle) % 9 === 0)) city.built[tile] = Built.Road;
      }
    }
    w.roads.roadsChanged([]);
    const network = w.roads.network(middle * size + middle);
    for (let z = middle - radius; z <= middle + radius; z++) {
      for (let x = middle - radius; x <= middle + radius; x++) {
        const tile = z * size + x;
        if (city.built[tile] === 0 && canBuildOn(city.terrain[tile]) && w.roads.network(w.roads.access(tile)) === network) lots.push(tile);
      }
    }
  }

  // Factories go to the east side. Everything else is mixed.
  lots.sort((a, b) => (b % size) - (a % size) || a - b);
  const kinds = [
    ...Array(shops).fill(Built.Shops),
    ...Array(parks).fill(Built.Park),
    ...Array(each).fill([Built.FireStation, Built.PoliceStation, Built.Clinic, Built.School]).flat(),
    ...Array(stops).fill(Built.BusStop),
    ...Array(homes).fill(Built.Homes),
  ] as number[];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = w.dice.below(i + 1);
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  lots.forEach((tile, i) => {
    city.built[tile] = i < factories ? Built.Industry : (kinds[i - factories] ?? Built.None);
    city.terrain[tile] = Terrain.Grass;
  });
  for (let tile = 0; tile < city.built.length; tile++) if (city.built[tile] === Built.Road) city.terrain[tile] = Terrain.Grass;
  openTown(w, population, level, true);
  return w;
}

/** Puts up every building at once, then fills the homes and jobs. */
function openTown(w: World, population: number, level: number, fullStaff: boolean): void {
  const { city, places, people } = w;
  w.roads.roadsChanged([]);
  for (let tile = 0; tile < city.built.length; tile++) {
    const kind = city.built[tile];
    if (kind < Built.Homes) continue;
    w.construct(tile, kind <= Built.Industry ? level : 1);
    if (fullStaff && kind <= Built.Industry) places.jobs[tile] = places.maxJobs(tile);
  }
  w.maps.refresh();
  const homes = places.of(Built.Homes);
  for (const home of homes) places.rent[home] = w.state.rentLevel * w.quality(home);
  for (let round = 0; people.count < population && round < BALANCE.buildings.homeUnits[level - 1]; round++) {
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
  w.afterLoad();
  w.state.rival = newRival(w);
  w.state.peak = people.count;
}
