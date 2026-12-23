import { BALANCE } from '../config/balance.ts';
import { wageAt } from './economy.ts';
import { FIRST_NAMES, LAST_NAMES } from './names.ts';
import { startFeeling } from './mood.ts';
import { Doing, FRIENDS } from './people.ts';
import { homeOf, planShifts } from './routine.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

const { residents } = BALANCE;

/** A new family moves in. Returns the household, or -1 if the city is full. */
export function settle(w: World, home: number): number {
  const { people, households, dice } = w;
  if (people.count > w.populationLimit) return -1;
  const h = households.add(-1);
  if (h === -1) return -1;
  assignHome(w, h, home);
  households.savings[h] = BALANCE.economy.startSavings * (0.4 + dice.roll() * 1.2);
  const lastName = dice.below(LAST_NAMES.length);
  const kind = dice.roll();
  const age = dice.below(26) + 21;
  if (kind < 0.24) {
    addPerson(w, h, age, lastName);
  } else if (kind < 0.36) {
    const old = residents.retireAge + dice.below(14);
    addPerson(w, h, old, lastName);
    if (dice.chance(0.6)) addPerson(w, h, old + dice.below(5) - 2, lastName);
  } else {
    addPerson(w, h, age, lastName);
    if (kind < 0.92) addPerson(w, h, Math.max(residents.adultAge, age + dice.below(7) - 3), lastName);
    const children = kind < 0.56 ? 0 : 1 + dice.below(kind < 0.92 ? 3 : 2);
    for (let i = 0; i < children; i++) addPerson(w, h, dice.below(Math.min(18, age - 17)), lastName);
  }
  return h;
}

export function addPerson(w: World, h: number, age: number, lastName: number): number {
  const { people, dice } = w;
  const r = people.add();
  if (r === -1) return -1;
  if (!w.households.join(h, r)) {
    people.remove(r);
    return -1;
  }
  people.household[r] = h;
  people.firstName[r] = dice.below(FIRST_NAMES.length);
  people.lastName[r] = lastName;
  people.age[r] = age;
  people.birthday[r] = dice.below(BALANCE.time.daysPerYear);
  people.skill[r] = 0.55 + (dice.roll() + dice.roll()) * 0.45;
  const shift = dice.roll();
  people.shift[r] = shift < residents.shiftShare[0] ? 0 : shift < residents.shiftShare[0] + residents.shiftShare[1] ? 1 : 2;
  people.movedIn[r] = w.day;
  people.place[r] = homeOf(w, r);
  people.doing[r] = Doing.Home;
  people.next[r] = w.step + 1 + dice.below(4);
  people.lastSlept[r] = w.step;
  planShifts(w, r);
  startFeeling(w, r);
  return r;
}

/** Takes someone out of the city for good. */
export function removePerson(w: World, r: number): void {
  loseWork(w, r);
  const h = w.people.household[r];
  w.onRemove?.(r);
  w.people.remove(r);
  if (w.households.leave(h, r)) leaveHome(w, h);
}

export function removeHousehold(w: World, h: number): void {
  while (w.households.alive[h]) removePerson(w, w.households.member(h, 0));
}

export function assignHome(w: World, h: number, home: number): void {
  leaveHome(w, h);
  w.households.home[h] = home;
  if (home !== -1) w.places.homesUsed[home]++;
}

export function leaveHome(w: World, h: number): void {
  const home = w.households.home[h];
  if (home !== -1 && w.places.homesUsed[home] > 0) w.places.homesUsed[home]--;
  w.households.home[h] = -1;
}

export function takeWork(w: World, r: number, tile: number): void {
  loseWork(w, r);
  w.people.work[r] = tile;
  w.places.workers[tile]++;
  if (w.people.isAdult(r)) w.people.wage[r] = wageAt(w, r, tile);
  // A first guess, until they have made the trip.
  w.people.commute[r] = w.distance(homeOf(w, r), tile) * BALANCE.travel.driveMinutesPerTile;
  planShifts(w, r);
}

export function loseWork(w: World, r: number): void {
  const tile = w.people.work[r];
  if (tile === -1) return;
  w.people.work[r] = -1;
  w.people.commute[r] = w.people.jam[r] = w.people.wage[r] = 0;
  if (w.places.workers[tile] > 0) w.places.workers[tile]--;
  planShifts(w, r);
}

/** Looks at a handful of openings and takes the closest. */
export function findWork(w: World, r: number): boolean {
  const { people, places } = w;
  const age = people.age[r];
  if (age < residents.schoolAge || age >= residents.retireAge) return false;
  const isAdult = people.isAdult(r);
  const list = isAdult ? w.openings() : places.of(Built.School).filter((tile) => places.openJobs(tile) > 0);
  const tile = w.nearby(list, homeOf(w, r), isAdult ? 8 : list.length, (place) => places.openJobs(place) > 0);
  if (tile === -1) return false;
  takeWork(w, r, tile);
  return true;
}

/** People meet at work, at school, and near home. */
export function meetSomeone(w: World, r: number): void {
  const { people, dice } = w;
  if (people.friendCount(r) >= FRIENDS || people.top === 0) return;
  const isAdult = people.isAdult(r);
  for (let tries = 0; tries < 8; tries++) {
    const other = dice.below(people.top);
    if (!people.alive[other] || people.isAdult(other) !== isAdult || people.household[other] === people.household[r]) continue;
    const together = people.work[r] !== -1 && people.work[r] === people.work[other];
    if (together || w.distance(homeOf(w, r), homeOf(w, other)) < 14) {
      people.befriend(r, other);
      return;
    }
  }
}
