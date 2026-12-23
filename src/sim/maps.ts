import { BALANCE } from '../config/balance.ts';
import { clamp } from './economy.ts';
import { forEachNeighbor } from './terrain.ts';
import { UNREACHABLE } from './roads.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

export const AREA_SIZE = 16;
export const FAR = 255;
const { mood } = BALANCE;

export type Emergency = 'fire' | 'police' | 'clinic';
export const STATIONS: Record<Emergency, number> = { fire: Built.FireStation, police: Built.PoliceStation, clinic: Built.Clinic };
const BUDGETS = { fire: 'fire', police: 'police', clinic: 'clinics' } as const;

/**
 * What it is like to live on each tile: how far help is, how much smoke there
 * is, how much crime. Worked out once a day from where things are built.
 */
export class Maps {
  /** Smoke from factories, 0 and up. 1 is unpleasant. */
  readonly smoke: Float32Array;
  /** Tiles to the closest park and shop, straight across. */
  readonly parkDistance: Uint8Array;
  readonly shopDistance: Uint8Array;
  readonly stopDistance: Uint8Array;
  /** Road tiles to the closest station, for every road tile. */
  readonly stationDistance: Record<Emergency, Uint16Array>;
  /** Shops and bars that keep neighbors awake. */
  readonly noise: Float32Array;

  // One entry per neighborhood of 16 by 16 tiles.
  readonly areasAcross: number;
  readonly areaPeople: Float32Array;
  /** Share of working-age people without a job, 0 to 1. */
  readonly areaJobless: Float32Array;
  /** 0 is safe, 1 is as bad as it gets. */
  readonly areaCrime: Float32Array;

  private readonly w: World;

  constructor(w: World) {
    this.w = w;
    const { size } = w.city;
    const tiles = size * size;
    this.smoke = new Float32Array(tiles);
    this.noise = new Float32Array(tiles);
    this.parkDistance = new Uint8Array(tiles).fill(FAR);
    this.shopDistance = new Uint8Array(tiles).fill(FAR);
    this.stopDistance = new Uint8Array(tiles).fill(FAR);
    const nowhere = () => new Uint16Array(tiles).fill(UNREACHABLE);
    this.stationDistance = { fire: nowhere(), police: nowhere(), clinic: nowhere() };
    this.areasAcross = Math.ceil(size / AREA_SIZE);
    const areas = this.areasAcross ** 2;
    this.areaPeople = new Float32Array(areas);
    this.areaJobless = new Float32Array(areas);
    this.areaCrime = new Float32Array(areas);
  }

  areaOf(tile: number): number {
    const { size } = this.w.city;
    const x = tile % size;
    return Math.floor(tile / size / AREA_SIZE) * this.areasAcross + Math.floor(x / AREA_SIZE);
  }

  refresh(): void {
    for (let part = 0; part < Maps.parts; part++) this.refreshPart(part);
  }

  static readonly parts = 6;

  /** One slice of the daily work, so a big city never stalls. */
  refreshPart(part: number): void {
    const { places, roads } = this.w;
    switch (part) {
      case 0:
        return this.spreadSmoke();
      case 1:
        spreadDistance(this.parkDistance, places.of(Built.Park), this.w.city.size);
        return spreadDistance(this.stopDistance, places.of(Built.BusStop), this.w.city.size);
      case 2:
        return spreadDistance(this.shopDistance, places.of(Built.Shops), this.w.city.size);
      case 3:
        this.stationDistance.fire.set(roads.distanceFrom(places.of(Built.FireStation)));
        return;
      case 4:
        this.stationDistance.police.set(roads.distanceFrom(places.of(Built.PoliceStation)));
        this.stationDistance.clinic.set(roads.distanceFrom(places.of(Built.Clinic)));
        return;
      case 5:
        return this.countAreas();
    }
  }

  /** Minutes until help arrives. Depends on distance, the department's budget, and how many people each station serves. */
  minutesFor(kind: Emergency, tile: number): number {
    const road = this.w.roads.access(tile);
    const distance = road === -1 ? UNREACHABLE : this.stationDistance[kind][road];
    if (distance === UNREACHABLE) return mood.noHelpMinutes;
    const { places, people, state } = this.w;
    const load = people.count / (places.of(STATIONS[kind]).length * mood.peoplePerStation);
    const minutes = (3 + distance * mood.minutesPerRoadTile * Math.max(1, load)) / state.money.funding[BUDGETS[kind]];
    return Math.min(mood.noHelpMinutes, minutes);
  }

  private spreadSmoke(): void {
    const { city, places } = this.w;
    const { size } = city;
    const reach = mood.smokeReach;
    this.smoke.fill(0);
    this.noise.fill(0);
    for (const factory of places.of(Built.Industry)) {
      const strength = mood.smokePerLevel * places.level[factory] * this.w.smokeFrom(factory);
      const fx = factory % size;
      const fz = Math.floor(factory / size);
      for (let z = Math.max(0, fz - reach); z <= Math.min(size - 1, fz + reach); z++) {
        for (let x = Math.max(0, fx - reach); x <= Math.min(size - 1, fx + reach); x++) {
          const distance = Math.hypot(x - fx, z - fz);
          if (distance <= reach) this.smoke[z * size + x] += strength * (1 - distance / (reach + 1));
        }
      }
    }
    for (const shop of places.of(Built.Shops)) {
      const sx = shop % size;
      const sz = Math.floor(shop / size);
      const loud = this.w.shopNoise(shop) * places.level[shop];
      for (let z = Math.max(0, sz - 2); z <= Math.min(size - 1, sz + 2); z++) {
        for (let x = Math.max(0, sx - 2); x <= Math.min(size - 1, sx + 2); x++) this.noise[z * size + x] += loud;
      }
    }
  }

  private countAreas(): void {
    const { people, households, state } = this.w;
    const workers = new Float32Array(this.areaPeople.length);
    this.areaPeople.fill(0);
    this.areaJobless.fill(0);
    const middle = new Float64Array(this.areaPeople.length * 2);
    for (let r = 0; r < people.top; r++) {
      if (!people.alive[r]) continue;
      const home = households.home[people.household[r]];
      if (home === -1) continue;
      const area = this.areaOf(home);
      this.areaPeople[area]++;
      middle[area * 2] += home;
      if (!people.isWorkingAge(r)) continue;
      workers[area]++;
      if (people.work[r] === -1) this.areaJobless[area]++;
    }
    const phase = this.w.cityPhase;
    for (let area = 0; area < this.areaPeople.length; area++) {
      if (this.areaPeople[area] === 0) {
        this.areaCrime[area] *= 0.8;
        continue;
      }
      this.areaJobless[area] /= Math.max(1, workers[area]);
      const lights = clamp((1.05 - state.money.funding.roads) * 1.2, 0, 0.5);
      const goal = clamp(mood.baseCrime + this.areaJobless[area] * mood.crimeFromJobless + lights + this.policeGap(area) * mood.crimeWithoutPolice, 0, 1) * phase * this.w.crimeRate(area);
      this.areaCrime[area] += (clamp(goal, 0, 1) - this.areaCrime[area]) * mood.crimeSpeed;
    }
  }

  /** How badly a neighborhood lacks police, 0 to 1. */
  policeGap(area: number): number {
    const tile = this.typicalHome(area);
    return tile === -1 ? 1 : clamp((this.minutesFor('police', tile) - mood.goodMinutes) / mood.slowMinutes, 0, 1);
  }

  /** The home nearest the middle of a neighborhood. */
  private typicalHome(area: number): number {
    const { size } = this.w.city;
    const x = ((area % this.areasAcross) + 0.5) * AREA_SIZE;
    const z = (Math.floor(area / this.areasAcross) + 0.5) * AREA_SIZE;
    let best = -1;
    let bestDistance = Infinity;
    for (const home of this.homesByArea().get(area) ?? []) {
      const distance = Math.abs((home % size) - x) + Math.abs(Math.floor(home / size) - z);
      if (distance < bestDistance) {
        best = home;
        bestDistance = distance;
      }
    }
    return best;
  }

  private homes = new Map<number, number[]>();
  private homesOn = -1;

  homesByArea(): Map<number, number[]> {
    if (this.homesOn !== this.w.step) {
      this.homesOn = this.w.step;
      this.homes.clear();
      for (const home of this.w.places.of(Built.Homes)) {
        const area = this.areaOf(home);
        const list = this.homes.get(area);
        if (list) list.push(home);
        else this.homes.set(area, [home]);
      }
    }
    return this.homes;
  }
}

/** Fills in how many tiles away the closest of these places is, for the whole map. */
function spreadDistance(out: Uint8Array, places: number[], size: number): void {
  out.fill(FAR);
  const queue = places.slice();
  for (const tile of queue) out[tile] = 0;
  for (let i = 0; i < queue.length; i++) {
    const next = out[queue[i]] + 1;
    if (next >= 40) break;
    forEachNeighbor(queue[i], size, (tile) => {
      if (out[tile] === FAR) {
        out[tile] = next;
        queue.push(tile);
      }
    });
  }
}
