import { BALANCE } from '../config/balance.ts';
import { By, Doing, FRIENDS } from './people.ts';
import { loseWork } from './population.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

export const STEPS_PER_DAY = 144;
const { travel, residents } = BALANCE;

/** The first step at or after `from` that falls at this time of day. */
export function nextAt(from: number, timeOfDay: number): number {
  const wanted = ((timeOfDay % STEPS_PER_DAY) + STEPS_PER_DAY) % STEPS_PER_DAY;
  return from + ((wanted - (from % STEPS_PER_DAY) + STEPS_PER_DAY) % STEPS_PER_DAY);
}

/** When this person's work or school day starts. People differ by up to half an hour either way. */
export function dutyTime(w: World, r: number): number {
  if (!w.people.isAdult(r)) return 48;
  return residents.shiftStart[w.people.shift[r]] + (r % 7) - 3;
}

function bedTime(w: World, r: number): number {
  const { people } = w;
  if (people.work[r] !== -1 && people.isAdult(r)) return dutyTime(w, r) - residents.bedBeforeShift[people.shift[r]];
  return (people.isAdult(r) ? 132 : 123) + (r % 7);
}

/** Works out the next shift and bedtime. Call when someone starts or loses a job. */
export function planShifts(w: World, r: number): void {
  const { people } = w;
  if (people.work[r] !== -1) people.shiftAt[r] = nextAt(w.step + 6, dutyTime(w, r));
  // Changing jobs can move bedtime to the next night, but nobody stays up much longer than a normal day.
  const latest = Math.max(w.step + 6, people.lastSlept[r] + residents.latestBedSteps);
  people.bedAt[r] = Math.min(latest, nextAt(w.step + 12, bedTime(w, r)));
}

/** Where they sleep. People with no home sleep in a park or by the road. */
export function homeOf(w: World, r: number): number {
  const home = w.households.home[w.people.household[r]];
  return home === -1 ? w.shelter : home;
}

/** Someone's current activity has ended. Decide what comes next. */
export function act(w: World, r: number): void {
  switch (w.people.doing[r]) {
    case Doing.Travel:
      return arrive(w, r);
    case Doing.Asleep:
      w.people.doing[r] = Doing.Home;
      w.people.next[r] = w.step + 2 + w.dice.below(3);
      return;
    case Doing.Home:
      return atHome(w, r);
    default:
      return moveOn(w, r);
  }
}

function atHome(w: World, r: number): void {
  const { people, dice, step } = w;
  let mustLeave = Infinity;
  if (people.work[r] !== -1) {
    // Missed a shift, such as after a night with no way out. Catch the next one.
    while (people.shiftAt[r] + 30 < step) people.shiftAt[r] += STEPS_PER_DAY;
    mustLeave = people.shiftAt[r] - Math.max(1, Math.ceil(people.commute[r] / 10));
    if (step >= mustLeave) {
      if (setOff(w, r, people.work[r], people.isAdult(r) ? Doing.Work : Doing.School)) return;
      // There is no road there any more.
      loseWork(w, r);
      mustLeave = Infinity;
    }
  }
  if (step >= people.bedAt[r]) return sleep(w, r, mustLeave);
  const free = Math.min(mustLeave, people.bedAt[r]);
  const outing = people.isAdult(r) ? 0.3 : 0.4;
  if (free - step >= 14 && dice.chance(outing) && goOut(w, r)) return;
  people.next[r] = Math.max(step + 1, Math.min(free, step + 5 + dice.below(6)));
}

function sleep(w: World, r: number, mustLeave: number): void {
  const { people, step } = w;
  people.doing[r] = Doing.Asleep;
  people.lastSlept[r] = step;
  people.next[r] = Math.max(step + 6, Math.min(step + residents.sleepSteps + w.dice.below(4), mustLeave - 3));
  people.bedAt[r] = nextAt(step + 72, bedTime(w, r));
}

/** Work, school, or an outing is over. */
function moveOn(w: World, r: number): void {
  const { people, dice, step } = w;
  const wasOnDuty = people.doing[r] === Doing.Work || people.doing[r] === Doing.School;
  const spare = people.bedAt[r] - step;
  if (spare > 16 && dice.chance(wasOnDuty ? 0.5 : 0.15) && goOut(w, r)) return;
  goHome(w, r);
}

export function goHome(w: World, r: number): void {
  if (setOff(w, r, homeOf(w, r), Doing.Home)) return;
  // No road back, so they cut across the fields. Nobody is ever stranded.
  w.people.place[r] = homeOf(w, r);
  w.people.doing[r] = Doing.Home;
  w.people.next[r] = w.step + 3;
}

/** Shopping, the park, or a friend. Returns false if there is nowhere to go. */
function goOut(w: World, r: number): boolean {
  const { people, dice } = w;
  const wish = dice.roll();
  if (wish < 0.45) {
    const shop = favorite(w, r, people.favoriteShop, Built.Shops);
    if (shop !== -1 && setOff(w, r, shop, Doing.Shop)) return true;
  }
  if (wish < 0.78) {
    const park = favorite(w, r, people.favoritePark, Built.Park);
    if (park !== -1 && setOff(w, r, park, Doing.Park)) return true;
  }
  const friend = people.friends[r * FRIENDS + dice.below(FRIENDS)];
  if (friend === -1) return false;
  const home = w.households.home[people.household[friend]];
  return home !== -1 && home !== homeOf(w, r) && setOff(w, r, home, Doing.Visit);
}

/** People keep going back to the same nearby place, and look again if it closes. */
export function favorite(w: World, r: number, list: Int32Array, kind: number): number {
  const { places, dice } = w;
  if (list[r] !== -1 && places.kind[list[r]] === kind && places.level[list[r]] > 0 && !dice.chance(0.02)) return list[r];
  list[r] = w.nearby(places.of(kind), homeOf(w, r), 10);
  return list[r];
}

/** Starts a trip. Returns false if no road leads there. */
export function setOff(w: World, r: number, to: number, purpose: number): boolean {
  const { people, roads, step } = w;
  const from = people.place[r];
  people.headedTo[r] = purpose;
  if (from === to) {
    settleIn(w, r);
    return true;
  }
  const a = roads.access(from);
  const b = roads.access(to);
  if (!roads.connected(a, b)) return false;
  if (!roads.knows(a, b) && roads.budget <= 0) {
    // Too many new routes this step. Leave a few minutes later.
    people.next[r] = step + 1;
    return true;
  }
  const route = roads.route(a, b)!;
  const tiles = route.length;
  const isAdult = people.isAdult(r);
  let by: number = By.Car;
  let minutes: number;
  let free: number;
  if (tiles <= (isAdult ? travel.walkTiles : travel.childWalkTiles)) {
    by = By.Foot;
    free = minutes = tiles * travel.walkMinutesPerTile;
  } else if (takesBus(w, r, from, to)) {
    by = By.Bus;
    free = minutes = travel.busWait + tiles * travel.driveMinutesPerTile;
    roads.addTraffic(route, travel.busShare);
  } else {
    free = tiles * travel.driveMinutesPerTile + travel.parkingMinutes;
    minutes = roads.minutes(route) + travel.parkingMinutes;
    roads.addTraffic(route, 1);
  }
  if (purpose === Doing.Work || purpose === Doing.School) {
    people.usual[r] = by;
    people.commute[r] = minutes;
    people.jam[r] = Math.max(0, minutes - free);
  }
  people.cameFrom[r] = from;
  people.place[r] = to;
  people.doing[r] = Doing.Travel;
  people.travelBy[r] = by;
  people.leftAt[r] = step;
  people.next[r] = step + Math.max(1, Math.round(minutes / 10));
  w.trips?.add(r, by, step, people.next[r], from, route, a <= b, to);
  return true;
}

/** Needs a stop close to both ends. Free buses win over the people who would rather drive. */
function takesBus(w: World, r: number, from: number, to: number): boolean {
  const { stopDistance } = w.maps;
  if (stopDistance[from] > travel.busReach || stopDistance[to] > travel.busReach) return false;
  return r % 2 === 0 || w.laws.at('freeBuses', homeOf(w, r));
}

function arrive(w: World, r: number): void {
  const { people } = w;
  const purpose = people.headedTo[r];
  // The place may have closed or been knocked down on the way there.
  if (purpose !== Doing.Home && !w.isOpen(people.place[r])) return goHome(w, r);
  settleIn(w, r);
}

function settleIn(w: World, r: number): void {
  const { people, dice, step } = w;
  const doing = people.headedTo[r];
  people.doing[r] = doing;
  switch (doing) {
    case Doing.Work:
    case Doing.School: {
      const length = doing === Doing.Work ? residents.workSteps : residents.schoolSteps;
      people.next[r] = Math.max(step + 6, people.shiftAt[r] + length);
      const dayOff = dice.chance(residents.dayOffChance);
      people.shiftAt[r] = nextAt(people.shiftAt[r] + STEPS_PER_DAY * (dayOff ? 2 : 1), dutyTime(w, r));
      return;
    }
    case Doing.Shop:
      people.next[r] = step + 3 + dice.below(5);
      return;
    case Doing.Park:
      people.next[r] = step + 4 + dice.below(6);
      return;
    case Doing.Visit:
      people.next[r] = step + 5 + dice.below(8);
      return;
    default:
      people.next[r] = step + 1 + dice.below(3);
  }
}

/** Send away anyone who is inside a building that no longer exists. */
export function leaveBuilding(w: World, tile: number): void {
  const { people } = w;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    if (people.favoriteShop[r] === tile) people.favoriteShop[r] = -1;
    if (people.favoritePark[r] === tile) people.favoritePark[r] = -1;
    if (people.place[r] !== tile || people.doing[r] === Doing.Travel) continue;
    people.place[r] = homeOf(w, r);
    people.doing[r] = Doing.Home;
    people.next[r] = w.step + 1;
  }
}

