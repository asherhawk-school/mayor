import { BALANCE } from '../config/balance.ts';
import { LAWS, LAW_EFFECTS as E, type LawId } from '../config/laws.ts';
import { clamp, wageAt } from './economy.ts';
import { FACTOR_COUNT } from './factors.ts';
import { remember } from './memories.ts';
import { targets } from './mood.ts';
import { By } from './people.ts';
import { homeOf } from './routine.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

const INDEX = Object.fromEntries(LAWS.map((law, i) => [law.id, i])) as Record<LawId, number>;

/** One law in force. `areas` lists its neighborhoods, or is null for the whole city. */
export interface LawInForce {
  id: LawId;
  since: number;
  areas: number[] | null;
}

/** Answers "does this law apply here?" quickly, and holds what each law changes. */
export class LawBook {
  private readonly w: World;
  /** One row per law, one entry per neighborhood. */
  private readonly applies: Uint8Array;
  private readonly areas: number;

  constructor(w: World) {
    this.w = w;
    this.areas = w.maps.areaPeople.length;
    this.applies = new Uint8Array(LAWS.length * this.areas);
  }

  /** Call after the list of laws changes. */
  refresh(laws: LawInForce[] = this.w.state.laws): void {
    this.applies.fill(0);
    for (const { id, areas } of laws) {
      const row = INDEX[id] * this.areas;
      if (areas === null) this.applies.fill(1, row, row + this.areas);
      else for (const area of areas) this.applies[row + area] = 1;
    }
  }

  on(id: LawId, area: number): boolean {
    return this.applies[INDEX[id] * this.areas + area] === 1;
  }

  at(id: LawId, tile: number): boolean {
    return this.on(id, this.w.maps.areaOf(tile));
  }

  /** Pay after every law that touches it. */
  pay(r: number, work: number, usual: number): number {
    const { w } = this;
    const area = w.maps.areaOf(work);
    let pay = usual;
    if (w.places.kind[work] === Built.Shops) {
      if (this.on('visitorTax', area)) pay *= E.visitorPay;
    } else {
      if (this.on('cleanFactories', area)) pay *= E.filterPay;
      if (this.on('truckBan', area)) pay *= E.truckPay;
    }
    if (this.at('longSchoolDay', homeOf(w, r)) && this.hasStudent(w.people.household[r])) pay *= E.schoolPay;
    if (this.on('minimumWage', area)) pay = pay > E.topPayFrom ? Math.max(E.topPayFrom, pay * E.topPay) : Math.max(E.lowestPay, pay);
    return pay;
  }

  /** Income tax for this person, 0 to 1. */
  taxRate(r: number): number {
    return this.w.state.money.incomeTax + (this.at('pensionTopUp', homeOf(this.w, r)) ? E.pensionTax : 0);
  }

  pension(r: number): number {
    return BALANCE.economy.pension + (this.at('pensionTopUp', homeOf(this.w, r)) ? E.pensionExtra : 0);
  }

  rent(home: number): number {
    const { w } = this;
    let rent = w.places.rent[home];
    const area = w.maps.areaOf(home);
    if (this.on('rentLimits', area)) rent *= E.rentLimit;
    if (this.on('fastPermits', area)) rent *= E.permitRent;
    return rent;
  }

  /** Landlords under rent limits stop making repairs. 0 to 1. */
  badRepairs(home: number): number {
    return this.at('rentLimits', home) ? 1 : 0;
  }

  noise(home: number): number {
    const area = this.w.maps.areaOf(home);
    let noise = this.w.maps.noise[home];
    if (this.on('visitorTax', area)) noise *= E.visitorNoiseLeft;
    if (this.on('quietNights', area)) noise = 0;
    if (this.on('fastPermits', area)) noise += E.permitNoise;
    return noise;
  }

  smoke(home: number): number {
    return this.w.maps.smoke[home] * (this.at('cleanFactories', home) ? E.smokeLeft : 1);
  }

  /** Cars passing a home, after laws. */
  fumes(home: number, cars: number): number {
    const area = this.w.maps.areaOf(home);
    return cars * (this.on('truckBan', area) ? E.truckFumesLeft : 1) * (this.on('parkingFees', area) ? E.parkingFumesLeft : 1);
  }

  /** Minutes lost to traffic on the way to work. */
  jam(r: number): number {
    const { people } = this.w;
    const area = this.w.maps.areaOf(homeOf(this.w, r));
    let jam = people.jam[r] * (this.on('parkingFees', area) ? E.parkingJamLeft : 1);
    if (this.on('freeBuses', area) && people.usual[r] === By.Car) jam += E.busLaneMinutes;
    return jam;
  }

  /** Minutes the trip to work takes with an empty road. */
  trip(r: number): number {
    const { people } = this.w;
    const minutes = people.commute[r] - people.jam[r];
    return people.usual[r] === By.Bus && this.at('freeBuses', homeOf(this.w, r)) ? minutes * E.freeBusTripLeft : minutes;
  }

  /** How much a person minds paying to park or ride, 0 to 1. */
  travelCost(r: number): number {
    const { people } = this.w;
    if (people.work[r] === -1 || !people.isAdult(r)) return 0;
    const area = this.w.maps.areaOf(homeOf(this.w, r));
    if (people.usual[r] === By.Bus) return this.on('freeBuses', area) ? 0 : E.fareBother;
    return people.usual[r] === By.Car && this.on('parkingFees', area) ? 1 : 0;
  }

  /** How much a person misses their free time, 0 to 1. */
  dullNights(r: number): number {
    const { people } = this.w;
    const area = this.w.maps.areaOf(homeOf(this.w, r));
    if (people.isAdult(r)) return people.age[r] < 35 && this.on('quietNights', area) ? 1 : 0;
    return people.work[r] !== -1 && this.on('longSchoolDay', area) ? 1 : 0;
  }

  /** How much night patrols bother a person, 0 to 1. */
  stopped(r: number): number {
    const { people } = this.w;
    if (!people.isAdult(r) || (people.age[r] >= 28 && (people.shift[r] === 0 || people.work[r] === -1))) return 0;
    return this.at('nightPatrols', homeOf(this.w, r)) ? 1 : 0;
  }

  crime(area: number): number {
    const cameras = this.w.state.camerasUntil > this.w.day ? BALANCE.dilemmas.cameraCrimeLeft : 1;
    return this.w.maps.areaCrime[area] * (this.on('nightPatrols', area) ? E.crimeLeft : 1) * cameras;
  }

  /** How keen builders are to put up homes, compared with normal. */
  builders(): number {
    return 1 + (E.rentLimitBuilding - 1) * this.reach('rentLimits') + (E.permitBuilding - 1) * this.reach('fastPermits');
  }

  /** Share of residents who live under a law, 0 to 1. */
  reach(id: LawId): number {
    const { areaPeople } = this.w.maps;
    let covered = 0;
    let all = 0;
    for (let area = 0; area < this.areas; area++) {
      all += areaPeople[area];
      if (this.on(id, area)) covered += areaPeople[area];
    }
    return all === 0 ? 0 : covered / all;
  }

  /** What laws and fares bring in and cost per day. */
  budget(): { fees: number; costs: number } {
    const { w } = this;
    const { people } = w;
    let fees = 0;
    let costs = 0;
    for (let r = 0; r < people.top; r++) {
      if (!people.alive[r]) continue;
      const area = w.maps.areaOf(homeOf(w, r));
      const work = people.work[r];
      if (work !== -1 && people.isAdult(r)) {
        if (people.usual[r] === By.Bus && !this.on('freeBuses', area)) fees += E.busFare;
        if (people.usual[r] === By.Car && this.on('parkingFees', area)) fees += E.parkingFee;
        if (w.places.kind[work] === Built.Shops && this.at('visitorTax', work)) fees += E.visitorFee;
      }
      if (work !== -1 && !people.isAdult(r) && this.on('longSchoolDay', area)) costs += E.schoolCost;
      if (people.isRetired(r) && this.on('pensionTopUp', area)) costs += E.pensionExtra;
      if (this.on('rentLimits', area)) costs += E.rentInspectors;
      if (this.on('quietNights', area)) costs += E.noiseInspectors;
      if (this.on('nightPatrols', area)) costs += E.patrolCost;
      if (this.on('truckBan', area)) costs += E.truckCost;
      if (this.on('fastPermits', area)) costs += E.permitCost;
    }
    return { fees, costs };
  }

  private hasStudent(h: number): boolean {
    const { people, households } = this.w;
    for (let i = 0; i < households.size[h]; i++) {
      const r = households.member(h, i);
      if (!people.isAdult(r) && people.work[r] !== -1) return true;
    }
    return false;
  }
}

export interface LawEffect {
  /** Share of residents who would be happier, and less happy, once things settle. */
  better: number;
  worse: number;
  /** City money per day. Negative costs money. */
  budget: number;
}

/** Points each resident would lose with these laws, once things settle. -1 is nobody. `every` skips people, for a quick estimate. */
function burden(w: World, laws: LawInForce[], every = 1): Float32Array {
  const { people } = w;
  const lost = new Float32Array(Math.ceil(people.top / every)).fill(-1);
  const row = new Float32Array(FACTOR_COUNT);
  w.laws.refresh(laws);
  for (let r = 0; r < people.top; r += every) {
    if (!people.alive[r]) continue;
    targets(w, r, row);
    let sum = 0;
    for (let i = 0; i < FACTOR_COUNT; i++) sum += row[i];
    lost[r / every] = sum;
  }
  w.laws.refresh();
  return lost;
}

function withChange(laws: LawInForce[], id: LawId, on: boolean, areas: number[] | null, day: number): LawInForce[] {
  const others = laws.filter((law) => law.id !== id);
  return on ? [...others, { id, since: day, areas }] : others;
}

/** What a law does to the people who live here right now, compared with not having it. */
export function lawEffect(w: World, id: LawId, areas: number[] | null = null): LawEffect {
  const { laws } = w.state;
  const without = withChange(laws, id, false, null, w.day);
  const withIt = withChange(laws, id, true, areas, w.day);
  const every = Math.max(1, Math.ceil(w.people.count / 1200));
  const before = burden(w, without, every);
  const after = burden(w, withIt, every);
  let better = 0;
  let worse = 0;
  let asked = 0;
  before.forEach((lost, i) => {
    if (lost === -1) return;
    asked++;
    if (after[i] < lost - 0.15) better++;
    if (after[i] > lost + 0.15) worse++;
  });
  const net = (list: LawInForce[]) => {
    w.laws.refresh(list);
    const { fees, costs } = w.laws.budget();
    w.laws.refresh();
    return fees - costs + incomeTaxPerDay(w, list);
  };
  return { better: better / Math.max(1, asked), worse: worse / Math.max(1, asked), budget: net(withIt) - net(without) };
}

/** Laws change pay, and pay changes the tax the city takes in. */
function incomeTaxPerDay(w: World, laws: LawInForce[]): number {
  const { people } = w;
  w.laws.refresh(laws);
  let tax = 0;
  for (let r = 0; r < people.top; r++) {
    if (people.alive[r] && people.work[r] !== -1 && people.isWorkingAge(r)) tax += wageAt(w, r, people.work[r]) * w.laws.taxRate(r);
  }
  w.laws.refresh();
  return tax;
}

/** The effect of all twelve laws, worked out again once a day or when a law changes. */
export class LawPreviews {
  private readonly w: World;
  private day = -1;
  private laws: LawInForce[] | null = null;
  private effects: { id: LawId; effect: LawEffect }[] = [];

  constructor(w: World) {
    this.w = w;
  }

  all(): { id: LawId; effect: LawEffect }[] {
    const { day, state } = this.w;
    if (this.day !== day || this.laws !== state.laws) {
      this.day = day;
      this.laws = state.laws;
      this.effects = LAWS.map(({ id }) => ({ id, effect: lawEffect(this.w, id, state.laws.find((law) => law.id === id)?.areas ?? null) }));
    }
    return this.effects;
  }
}

/** Starts or ends a law. People remember it by how much it helps or hurts them. */
export function changeLaw(w: World, id: LawId, on: boolean, areas: number[] | null): void {
  const { people, state } = w;
  const next = withChange(state.laws, id, on, areas, w.day);
  const before = burden(w, state.laws);
  const after = burden(w, next);
  const { lawMemory, mostLawMemory } = BALANCE.opinion;
  for (let r = 0; r < people.top; r++) {
    const gain = before[r] - after[r];
    if (!people.alive[r] || !people.isAdult(r) || Math.abs(gain) < 0.3) continue;
    remember(w, r, on ? 'lawPassed' : 'lawEnded', clamp(gain * lawMemory, -mostLawMemory, mostLawMemory), INDEX[id]);
  }
  state.laws = next;
  w.laws.refresh();
  const { name } = LAWS[INDEX[id]];
  w.tell(`${on ? 'New law' : 'Law ended'}: ${name[0].toLowerCase()}${name.slice(1)}.`);
}
