import { BALANCE } from '../config/balance.ts';
import { clamp, orders, type Totals } from './economy.ts';
import { firstFamilies } from './founders.ts';
import { removeHousehold, settle } from './population.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

const { growth, buildings, economy, rent, unlockAt, growthSteps } = BALANCE;

/** How many growth steps a city of this size has reached. */
export function nextStep(population: number): number {
  return growthSteps.filter((step) => population >= step).length;
}

/** Turns 2.3 into 2 most of the time and 3 some of the time. */
function roughly(w: World, amount: number): number {
  return Math.floor(amount) + (w.dice.chance(amount - Math.floor(amount)) ? 1 : 0);
}

/** Once a day: builders build where there is a reason to, and families come and go. */
export function growDay(w: World): void {
  if (firstFamilies(w)) return;
  const totals = w.totals!;
  build(w, totals);
  upgrade(w, totals);
  moveOut(w);
  moveIn(w, totals);
}

/** How ready companies are to open here. High business tax puts them off. */
export function climate(w: World): number {
  return clamp(1 - (w.state.money.businessTax - BALANCE.money.startTax) * economy.taxDrag, 0.2, 1.4);
}

/** 0 when rent is too low to pay for a new home, rising to 1.3 when it is high. */
function worthBuilding(w: World): number {
  const cost = rent.toBuild + rent.toBuildPerDoubling * Math.max(0, Math.log2(w.people.count / 125));
  return clamp((w.state.rentLevel / cost - 0.9) * 5, 0, 1.3) * w.laws.builders();
}

function build(w: World, totals: Totals): void {
  const { places } = w;
  const most = (kind: number) => growth.buildingsPerDay + places.of(kind).length * growth.buildingShare;
  // Homes: when few are empty. Shops: when people want to spend more than shops can sell. Factories: when jobs are scarce.
  const wantedHomes = ((0.1 - totals.vacancy) * Math.max(20, totals.homes) + w.appeal(totals) * 3) * worthBuilding(w);
  if (totals.vacancy < 0.1) openLots(w, Built.Homes, Math.min(most(Built.Homes), wantedHomes / buildings.homeUnits[0]));
  const wantedShops = (totals.wantedSales * 1.02 - totals.shopRoom) / (buildings.shopJobs[0] * economy.salesPerWorker);
  openLots(w, Built.Shops, Math.min(most(Built.Shops), wantedShops) * climate(w));
  const labor = totals.workers + totals.jobless;
  const wantedJobs = labor * 0.07 + 3 + totals.jobless * 0.6 - totals.openJobs;
  if (orders(w) > growth.ordersToOpen) openLots(w, Built.Industry, Math.min(most(Built.Industry), wantedJobs / buildings.factoryStartJobs) * climate(w));
}

/** Puts up buildings on empty zoned land, preferring lots that are close to town. */
function openLots(w: World, kind: number, amount: number): void {
  let left = amount > 0 ? roughly(w, amount) : 0;
  if (left === 0) return;
  const { city, places, roads, dice } = w;
  const lots: number[] = [];
  for (let tile = 0; tile < city.built.length; tile++) {
    if (city.built[tile] === kind && places.level[tile] === 0 && roads.access(tile) !== -1) lots.push(tile);
  }
  const middle = (city.size * city.size) / 2 + city.size / 2;
  while (left-- > 0 && lots.length > 0) {
    let best = dice.below(lots.length);
    for (let i = 0; i < 3; i++) {
      const other = dice.below(lots.length);
      if (w.distance(lots[other], middle) < w.distance(lots[best], middle)) best = other;
    }
    w.construct(lots[best], 1);
    lots[best] = lots[lots.length - 1];
    lots.pop();
  }
}

/** The tallest building allowed at this size of city. */
export function maxLevel(w: World): number {
  return w.state.peak >= unlockAt.towers ? 3 : w.state.peak >= unlockAt.apartments ? 2 : 1;
}

function upgrade(w: World, totals: Totals): void {
  const top = maxLevel(w);
  if (top === 1) return;
  const { places, dice } = w;
  const ready = (tile: number) => places.level[tile] < top && w.day - places.builtOn[tile] >= growth.upgradeAge;
  if (totals.vacancy < 0.06) {
    const full = places.of(Built.Homes).filter((tile) => ready(tile) && places.homesUsed[tile] >= places.units(tile));
    for (let left = roughly(w, 0.5 + full.length * 0.012); left > 0 && full.length > 0; left--) w.raise(full.splice(dice.below(full.length), 1)[0]);
  }
  for (const kind of [Built.Shops, Built.Industry]) {
    for (const tile of [...places.of(kind)]) {
      const thriving = places.workers[tile] >= places.maxJobs(tile) && places.profit[tile] > 0 && places.cash[tile] > 3000;
      if (thriving && ready(tile) && dice.chance(0.08 * climate(w))) w.raise(tile);
    }
  }
}

function moveIn(w: World, totals: Totals): void {
  const { places, people, dice } = w;
  const homes = places.of(Built.Homes).filter((tile) => places.openHomes(tile) > 0);
  let families = roughly(w, (growth.familiesPerDay + growth.familiesPerPerson * people.count) * w.appeal(totals));
  while (families-- > 0 && homes.length > 0) {
    const i = dice.below(homes.length);
    if (w.roads.access(homes[i]) !== -1 && settle(w, homes[i]) === -1) return;
    if (places.openHomes(homes[i]) <= 0) homes.splice(i, 1);
  }
}

function moveOut(w: World): void {
  const { households, people, places } = w;
  for (let h = 0; h < households.top; h++) {
    if (!households.alive[h]) continue;
    const home = households.home[h];
    if (home === -1) {
      // A homeless family takes the first empty place it can find.
      const open = places.of(Built.Homes).find((tile) => places.openHomes(tile) > 0);
      if (open !== undefined) {
        w.rehome(h, open);
        continue;
      }
      households.homelessDays[h] = Math.min(200, households.homelessDays[h] + 1);
    } else {
      households.homelessDays[h] = 0;
    }
    let jobless = 0;
    let earning = 0;
    for (let i = 0; i < households.size[h]; i++) {
      const r = households.member(h, i);
      if (people.isRetired(r) || people.work[r] !== -1) earning++;
      else if (people.isWorkingAge(r)) jobless++;
    }
    households.joblessDays[h] = jobless > 0 && earning === 0 ? Math.min(200, households.joblessDays[h] + 1) : 0;
    let happiness = 0;
    for (let i = 0; i < households.size[h]; i++) happiness += people.happiness[households.member(h, i)] / households.size[h];
    if (happiness < growth.leaveBelow && w.dice.chance(growth.leaveChance * (1 + (growth.leaveBelow - happiness) / 8))) {
      w.left++;
      removeHousehold(w, h);
      continue;
    }
    const fedUp =
      households.homelessDays[h] >= growth.homelessDays ||
      households.brokeDays[h] >= growth.brokeDays ||
      households.joblessDays[h] >= growth.noJobDays;
    if (fedUp && w.dice.chance(0.35)) {
      w.left++;
      removeHousehold(w, h);
    }
  }
}
