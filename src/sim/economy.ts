import { BALANCE } from '../config/balance.ts';
import { nextStep } from './growth.ts';
import { remember, rememberAll } from './memories.ts';
import { loseWork } from './population.ts';
import type { DayRecord, Department, Line } from './state.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

const { money: limits, economy, rent: rents, dailyCost } = BALANCE;

/** The only way money enters or leaves the city's account, so the books always add up. */
export function book(w: World, line: Line, amount: number): void {
  const dollars = Math.round(amount);
  if (dollars === 0) return;
  w.city.money += dollars;
  note(w, line, dollars);
}

/** Records money that has already moved. */
export function note(w: World, line: Line, dollars: number): void {
  const { today } = w.state.money;
  today[line] = (today[line] ?? 0) + dollars;
}

export function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

/** What a job pays per day, before tax. */
export function wageAt(w: World, r: number, tile: number): number {
  const pay = w.places.kind[tile] === Built.Shops ? economy.shopPay : economy.factoryPay;
  return w.laws.pay(r, tile, limits.averageWage * pay * w.people.skill[r]);
}

/** What one person brings home per day, after tax. */
export function incomeOf(w: World, r: number): number {
  const { people } = w;
  if (!people.isAdult(r)) return 0;
  if (people.isRetired(r)) return w.laws.pension(r);
  const work = people.work[r];
  return work === -1 ? economy.benefit : wageAt(w, r, work) * (1 - w.laws.taxRate(r));
}

/** Factory orders compared with normal. They rise and fall over a few years. A village sells mostly to its neighbors, so it barely notices. */
export function orders(w: World, day = w.day): number {
  const offset = (w.city.seed % 97) / 97;
  const reach = clamp(w.people.count / economy.fullSwingAt, 0.2, 1);
  return 1 + reach * economy.orderSwing * Math.sin(2 * Math.PI * (day / economy.orderDays + offset));
}

export interface Totals {
  adults: number;
  workers: number;
  jobless: number;
  /** Working share without a job, 0 to 1. */
  unemployment: number;
  homes: number;
  emptyHomes: number;
  vacancy: number;
  openJobs: number;
  /** What everyone would like to spend in shops today, and what shops could sell with every job filled. */
  wantedSales: number;
  shopRoom: number;
  wage: number;
  householdPay: number;
}

/** Counts the whole city. Done once a day and shared. */
export function countUp(w: World): Totals {
  const { people, households, places } = w;
  let adults = 0;
  let workers = 0;
  let jobless = 0;
  let pay = 0;
  let wantedSales = 0;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    if (!people.isAdult(r)) {
      wantedSales += economy.childSpending;
      continue;
    }
    adults++;
    wantedSales += economy.adultSpending;
    if (people.isRetired(r)) continue;
    if (people.work[r] === -1) jobless++;
    else {
      workers++;
      pay += people.wage[r];
    }
  }
  let homes = 0;
  let used = 0;
  for (const tile of places.of(Built.Homes)) {
    homes += places.units(tile);
    used += Math.min(places.units(tile), places.homesUsed[tile]);
  }
  let openJobs = 0;
  let shopRoom = 0;
  for (const tile of places.of(Built.Shops)) {
    openJobs += places.openJobs(tile);
    shopRoom += places.maxJobs(tile) * economy.salesPerWorker;
  }
  for (const tile of places.of(Built.Industry)) openJobs += places.openJobs(tile);
  return {
    adults,
    workers,
    jobless,
    unemployment: jobless / Math.max(1, workers + jobless),
    homes,
    emptyHomes: homes - used,
    vacancy: homes === 0 ? 0 : (homes - used) / homes,
    openJobs,
    wantedSales,
    shopRoom,
    wage: workers === 0 ? limits.averageWage : pay / workers,
    householdPay: pay / Math.max(1, households.count),
  };
}

/** Midnight: everyone is paid, businesses settle up, the city pays its bills, and the day goes in the books. */
export function closeDay(w: World): void {
  payPeople(w);
  runBusinesses(w);
  payBills(w);
  const totals = countUp(w);
  moveRents(w, totals);
  w.totals = totals;
  closeBooks(w, totals);
}

/** Wages, pensions, rent, and shopping for every family. */
function payPeople(w: World): void {
  const { people, households, places } = w;
  let tax = 0;
  for (let h = 0; h < households.top; h++) {
    if (!households.alive[h]) continue;
    let income = 0;
    let wants = 0;
    let shoppers = 0;
    for (let i = 0; i < households.size[h]; i++) {
      const r = households.member(h, i);
      if (!people.isAdult(r)) {
        wants += economy.childSpending;
        continue;
      }
      wants += economy.adultSpending;
      shoppers++;
      const work = people.work[r];
      income += incomeOf(w, r);
      people.wage[r] = 0;
      if (work === -1 || people.isRetired(r)) continue;
      const wage = wageAt(w, r, work);
      people.wage[r] = wage;
      places.bill[work] += wage;
      tax += wage * w.laws.taxRate(r);
    }
    const home = households.home[h];
    const rent = home === -1 ? 0 : w.laws.rent(home);
    const left = income - rent;
    const savings = households.savings[h];
    const treat = 1 + clamp(savings / 6000, 0, 0.4);
    let spend = Math.min(wants * treat, Math.max(wants * economy.basicSpending, left * 0.95 + Math.max(0, savings) * 0.12));
    let bought = 0;
    for (let i = 0; i < households.size[h]; i++) {
      const r = households.member(h, i);
      const shop = people.favoriteShop[r];
      if (!people.isAdult(r) || shop === -1 || places.level[shop] === 0) continue;
      places.sales[shop] += spend / shoppers;
      bought += spend / shoppers;
    }
    // With no shop in reach, people order basics from out of town.
    spend = Math.max(bought, wants * economy.basicSpending);
    households.income[h] = income;
    households.savings[h] = Math.max(-600, savings + left - spend);
    households.brokeDays[h] = households.savings[h] < -300 ? Math.min(200, households.brokeDays[h] + 1) : 0;
  }
  book(w, 'incomeTax', tax);
}

/** Shops and factories count their takings, pay tax, and decide whether to hire, let people go, or close. */
function runBusinesses(w: World): void {
  const { places, state } = w;
  const crews = staff(w);
  const demand = orders(w);
  let tax = 0;
  for (const kind of [Built.Shops, Built.Industry]) {
    for (const tile of [...places.of(kind)]) {
      const isShop = kind === Built.Shops;
      const workers = places.workers[tile];
      const room = workers * (isShop ? economy.salesPerWorker : economy.outputPerWorker * demand);
      const wanted = places.sales[tile];
      const takings = isShop ? Math.min(wanted, room) : room;
      const profit = takings - places.bill[tile] - (isShop ? economy.shopCost : economy.factoryCost) * places.level[tile];
      const due = Math.max(0, profit) * state.money.businessTax;
      tax += due;
      places.cash[tile] = clamp(places.cash[tile] + profit - due, -1e6, 60_000 * places.level[tile]);
      places.profit[tile] = places.profit[tile] * 0.7 + profit * 0.3;
      places.sales[tile] = places.bill[tile] = 0;

      if (places.cash[tile] < economy.closeBelow) {
        w.demolish(tile);
        w.closures++;
        continue;
      }
      const isFull = workers >= places.jobs[tile];
      const isBusy = isShop ? wanted > room * 0.96 : demand > 0.93;
      const most = places.maxJobs(tile);
      if (isFull && isBusy && places.cash[tile] > 0 && places.jobs[tile] < most) {
        places.jobs[tile] = Math.min(most, places.jobs[tile] + Math.max(1, Math.round(most * 0.09)));
      } else if (places.profit[tile] < 0 && profit < 0 && places.jobs[tile] > 1) {
        places.jobs[tile] = Math.max(1, Math.min(places.jobs[tile], workers) - Math.max(1, Math.round(workers * 0.08)));
        const crew = crews.get(tile) ?? [];
        while (places.workers[tile] > places.jobs[tile] && crew.length > 0) {
          const r = crew.pop()!;
          loseWork(w, r);
          remember(w, r, 'laidOff', BALANCE.opinion.laidOff);
        }
      }
    }
  }
  book(w, 'businessTax', tax);
}

/** Who works at each business. */
export function staff(w: World): Map<number, number[]> {
  const crews = new Map<number, number[]>();
  const { people } = w;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r] || people.work[r] === -1) continue;
    const crew = crews.get(people.work[r]);
    if (crew) crew.push(r);
    else crews.set(people.work[r], [r]);
  }
  return crews;
}

/** What each part of the city costs per day at its current budget. */
export function bills(w: World): { line: Line; cost: number }[] {
  const { places, people, roads, state } = w;
  const { funding, owed } = state.money;
  const run = (kind: number, cost: number, department: Department) => places.of(kind).length * cost * funding[department];
  return [
    { line: 'roads', cost: ((roads.tiles.length - roads.bridges) * dailyCost.road + roads.bridges * dailyCost.bridge) * funding.roads },
    { line: 'parks', cost: run(Built.Park, dailyCost.park, 'parks') },
    { line: 'fire', cost: run(Built.FireStation, dailyCost.fireStation, 'fire') },
    { line: 'police', cost: run(Built.PoliceStation, dailyCost.policeStation, 'police') },
    { line: 'clinics', cost: run(Built.Clinic, dailyCost.clinic, 'clinics') },
    { line: 'schools', cost: run(Built.School, dailyCost.school, 'schools') },
    { line: 'buses', cost: places.of(Built.BusStop).length * dailyCost.busStop },
    { line: 'admin', cost: people.count * (dailyCost.adminPerPerson + (dailyCost.adminGrowth * people.count) / 1000) },
    { line: 'laws', cost: w.laws.budget().costs },
    { line: 'interest', cost: owed * limits.loanInterestPerDay },
  ];
}

function payBills(w: World): void {
  book(w, 'fees', w.laws.budget().fees);
  for (const { line, cost } of bills(w)) book(w, line, -cost);
}

/** Rent climbs when few homes are empty and falls when many are, at most 5% a month. */
function moveRents(w: World, totals: Totals): void {
  const { places, state } = w;
  const most = limits.maxRentChangePerMonth;
  if (totals.homes > 0) {
    const pull = clamp((rents.normalVacancy - totals.vacancy) / rents.normalVacancy, -1, 1);
    const ceiling = Math.max(rents.lowest, totals.householdPay * (1 - state.money.incomeTax) * rents.highestShare);
    const next = state.rentLevel * (1 + pull * most);
    state.rentLevel = clamp(next, rents.lowest, Math.max(ceiling, state.rentLevel * (1 - most)));
  }
  for (const tile of places.of(Built.Homes)) {
    const goal = state.rentLevel * w.quality(tile);
    const now = places.rent[tile];
    places.rent[tile] = now === 0 ? goal : clamp(goal, now * (1 - most), now * (1 + most));
  }
}

const STEP_NEWS = [
  '',
  'You can build fire stations, police stations, clinics, and schools.',
  'You can build bus stops and pass laws, and builders can put up apartments.',
  'Builders can put up towers, and laws can cover single neighborhoods.',
  'You did it.',
];

function closeBooks(w: World, totals: Totals): void {
  const { state, city, people } = w;
  const record: DayRecord = {
    day: w.day - 1,
    opening: state.money.opening,
    closing: city.money,
    lines: state.money.today,
    population: people.count,
    unemployment: totals.unemployment,
    rent: averageRent(w),
    wage: totals.wage,
    vacancy: totals.vacancy,
    happiness: w.mood.happiness,
    support: w.mood.support,
  };
  state.history.push(record);
  state.money.opening = city.money;
  state.money.today = {};
  state.money.badDays = city.money < limits.bankruptBelow ? state.money.badDays + 1 : 0;
  noticeTaxes(w);
  if (people.count >= BALANCE.growthSteps.at(-1)!) state.reachedGoal = true;
  if (state.money.badDays >= limits.bankruptMonths + limits.graceMonths) state.over ??= 'broke';
  if (people.count > state.peak) {
    const before = nextStep(state.peak);
    state.peak = people.count;
    for (let step = before; step < nextStep(state.peak); step++) {
      const grant = limits.growthGrants[step] ?? 0;
      book(w, 'grants', grant);
      w.tell(`${BALANCE.growthSteps[step].toLocaleString('en-US')} people live here now. ${STEP_NEWS[step] ?? ''} The state sent $${grant.toLocaleString('en-US')} to help.`, 'good');
    }
  }
}

/** People compare today's income tax with yesterday's. */
function noticeTaxes(w: World): void {
  const { state } = w;
  const points = Math.round((state.money.incomeTax - state.lastTaxes) * 100);
  if (points > 0) rememberAll(w, 'taxesUp', points * BALANCE.opinion.taxPoint);
  if (points < 0) rememberAll(w, 'taxesDown', -points * BALANCE.opinion.taxCutPoint);
  state.lastTaxes = state.money.incomeTax;
}

export function averageRent(w: World): number {
  const { places } = w;
  let total = 0;
  let families = 0;
  for (const tile of places.of(Built.Homes)) {
    total += w.laws.rent(tile) * places.homesUsed[tile];
    families += places.homesUsed[tile];
  }
  return families === 0 ? w.state.rentLevel : total / families;
}

export function borrowLimit(w: World): number {
  return limits.loanBase + limits.loanPerPerson * w.people.count;
}
