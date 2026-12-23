import { BALANCE } from '../config/balance.ts';
import { FACTOR_COUNT } from './factors.ts';
import { FIRST_NAMES, LAST_NAMES } from './names.ts';

export const MAX_PEOPLE = 8192;
export const MAX_HOUSEHOLDS = 4096;
export const MAX_HOUSEHOLD = 5;
export const FRIENDS = BALANCE.residents.maxFriends;
export const MAX_MEMORIES = BALANCE.residents.maxMemories;

export const Doing = { Asleep: 0, Home: 1, Travel: 2, Work: 3, School: 4, Shop: 5, Park: 6, Visit: 7 } as const;
export const By = { Foot: 0, Car: 1, Bus: 2, Engine: 3 } as const;

/**
 * Every resident, stored as one list per fact instead of one object per person.
 * Person 12 is entry 12 in every list. This keeps 5,000 people fast. -1 means none.
 */
export class People {
  /** One past the highest entry in use. */
  top = 0;
  count = 0;

  readonly alive = new Uint8Array(MAX_PEOPLE);
  readonly firstName = new Uint8Array(MAX_PEOPLE);
  readonly lastName = new Uint8Array(MAX_PEOPLE);
  readonly age = new Uint8Array(MAX_PEOPLE);
  /** Which day of the 12-day year they turn a year older. */
  readonly birthday = new Uint8Array(MAX_PEOPLE);
  readonly household = new Int32Array(MAX_PEOPLE);
  /** The tile where they work, or go to school if they are a child. */
  readonly work = new Int32Array(MAX_PEOPLE);
  readonly shift = new Uint8Array(MAX_PEOPLE);
  /** 0.6 to 1.6. Decides pay. */
  readonly skill = new Float32Array(MAX_PEOPLE);
  /** Pay per day before tax. 0 without a job. */
  readonly wage = new Float32Array(MAX_PEOPLE);
  readonly friends = new Int32Array(MAX_PEOPLE * FRIENDS);
  readonly movedIn = new Int32Array(MAX_PEOPLE);

  readonly doing = new Uint8Array(MAX_PEOPLE);
  /** Where they are, or where they are headed while traveling. */
  readonly place = new Int32Array(MAX_PEOPLE);
  readonly cameFrom = new Int32Array(MAX_PEOPLE);
  readonly headedTo = new Uint8Array(MAX_PEOPLE);
  readonly travelBy = new Uint8Array(MAX_PEOPLE);
  readonly leftAt = new Int32Array(MAX_PEOPLE);
  /** The step when they next decide or arrive. */
  readonly next = new Int32Array(MAX_PEOPLE);
  readonly shiftAt = new Int32Array(MAX_PEOPLE);
  readonly bedAt = new Int32Array(MAX_PEOPLE);
  readonly lastSlept = new Int32Array(MAX_PEOPLE);
  readonly favoriteShop = new Int32Array(MAX_PEOPLE);
  readonly favoritePark = new Int32Array(MAX_PEOPLE);
  /** Minutes the last trip to work or school took, and how many of them were traffic. */
  readonly commute = new Float32Array(MAX_PEOPLE);
  readonly jam = new Float32Array(MAX_PEOPLE);

  /** 0 to 100. Always 100 minus this person's row of `factors`. */
  readonly happiness = new Float32Array(MAX_PEOPLE);
  /** Points lost to each factor, one row per person. */
  readonly factors = new Float32Array(MAX_PEOPLE * FACTOR_COUNT);
  /** What they think of the mayor before memories, and with them. */
  readonly opinion = new Float32Array(MAX_PEOPLE);
  readonly support = new Float32Array(MAX_PEOPLE);
  /** Up to 12 memories each. Kind 0 is an empty spot. */
  readonly memoryKind = new Uint8Array(MAX_PEOPLE * MAX_MEMORIES);
  readonly memoryValue = new Float32Array(MAX_PEOPLE * MAX_MEMORIES);
  readonly memoryDay = new Int32Array(MAX_PEOPLE * MAX_MEMORIES);
  readonly memoryAbout = new Int32Array(MAX_PEOPLE * MAX_MEMORIES);

  /** How they usually get to work: on foot, by car, or by bus. */
  readonly usual = new Uint8Array(MAX_PEOPLE);

  private free: number[] = [];

  /** Returns a blank entry, or -1 when the city is full. */
  add(): number {
    const r = this.free.pop() ?? (this.top < MAX_PEOPLE ? this.top++ : -1);
    if (r === -1) return -1;
    for (const list of Object.values(this)) {
      if (!ArrayBuffer.isView(list)) continue;
      const cells = list as Int32Array;
      const width = cells.length / MAX_PEOPLE;
      cells.fill(0, r * width, (r + 1) * width);
    }
    for (const list of [this.household, this.work, this.place, this.cameFrom, this.favoriteShop, this.favoritePark]) list[r] = -1;
    this.friends.fill(-1, r * FRIENDS, (r + 1) * FRIENDS);
    this.alive[r] = 1;
    this.count++;
    return r;
  }

  remove(r: number): void {
    if (!this.alive[r]) return;
    for (let i = 0; i < FRIENDS; i++) {
      const friend = this.friends[r * FRIENDS + i];
      if (friend !== -1) this.dropFriend(friend, r);
    }
    this.alive[r] = 0;
    this.count--;
    this.free.push(r);
  }

  /** Friendship goes both ways. Does nothing if either person already has enough friends. */
  befriend(a: number, b: number): boolean {
    if (a === b) return false;
    const spotA = this.friendSpot(a, b);
    const spotB = this.friendSpot(b, a);
    if (spotA === -1 || spotB === -1) return false;
    this.friends[a * FRIENDS + spotA] = b;
    this.friends[b * FRIENDS + spotB] = a;
    return true;
  }

  friendCount(r: number): number {
    let count = 0;
    for (let i = 0; i < FRIENDS; i++) if (this.friends[r * FRIENDS + i] !== -1) count++;
    return count;
  }

  name(r: number): string {
    return `${FIRST_NAMES[this.firstName[r]]} ${LAST_NAMES[this.lastName[r]]}`;
  }

  isAdult(r: number): boolean {
    return this.age[r] >= BALANCE.residents.adultAge;
  }

  isRetired(r: number): boolean {
    return this.age[r] >= BALANCE.residents.retireAge;
  }

  isWorkingAge(r: number): boolean {
    return this.isAdult(r) && !this.isRetired(r);
  }

  /** Call after filling the lists from a save. */
  recount(): void {
    this.count = 0;
    this.free = [];
    for (let r = this.top - 1; r >= 0; r--) {
      if (this.alive[r]) this.count++;
      else this.free.push(r);
    }
  }

  /** An empty spot in `a`'s friend list, or -1 if it is full or already holds `b`. */
  private friendSpot(a: number, b: number): number {
    let spot = -1;
    for (let i = 0; i < FRIENDS; i++) {
      const friend = this.friends[a * FRIENDS + i];
      if (friend === b) return -1;
      if (friend === -1 && spot === -1) spot = i;
    }
    return spot;
  }

  private dropFriend(r: number, friend: number): void {
    for (let i = 0; i < FRIENDS; i++) if (this.friends[r * FRIENDS + i] === friend) this.friends[r * FRIENDS + i] = -1;
  }
}

/** People who live, move, and pay rent together. */
export class Households {
  top = 0;
  count = 0;
  readonly alive = new Uint8Array(MAX_HOUSEHOLDS);
  /** The tile of their building, or -1 when they have no home. */
  readonly home = new Int32Array(MAX_HOUSEHOLDS);
  readonly size = new Uint8Array(MAX_HOUSEHOLDS);
  readonly members = new Int32Array(MAX_HOUSEHOLDS * MAX_HOUSEHOLD);
  readonly savings = new Float32Array(MAX_HOUSEHOLDS);
  /** Yesterday's pay after tax. */
  readonly income = new Float32Array(MAX_HOUSEHOLDS);
  /** Days in a row with no home, no money, or nobody earning. */
  readonly homelessDays = new Uint8Array(MAX_HOUSEHOLDS);
  readonly brokeDays = new Uint8Array(MAX_HOUSEHOLDS);
  readonly joblessDays = new Uint8Array(MAX_HOUSEHOLDS);
  private free: number[] = [];

  add(home: number): number {
    const h = this.free.pop() ?? (this.top < MAX_HOUSEHOLDS ? this.top++ : -1);
    if (h === -1) return -1;
    for (const list of Object.values(this)) {
      if (!ArrayBuffer.isView(list)) continue;
      const cells = list as Int32Array;
      const width = cells.length / MAX_HOUSEHOLDS;
      cells.fill(0, h * width, (h + 1) * width);
    }
    this.alive[h] = 1;
    this.home[h] = home;
    this.count++;
    return h;
  }

  join(h: number, r: number): boolean {
    if (this.size[h] >= MAX_HOUSEHOLD) return false;
    this.members[h * MAX_HOUSEHOLD + this.size[h]] = r;
    this.size[h]++;
    return true;
  }

  /** Returns true when that was the last member, so the household is gone. */
  leave(h: number, r: number): boolean {
    const start = h * MAX_HOUSEHOLD;
    const at = this.members.subarray(start, start + this.size[h]).indexOf(r);
    if (at !== -1) {
      this.size[h]--;
      this.members[start + at] = this.members[start + this.size[h]];
    }
    if (this.size[h] > 0) return false;
    this.alive[h] = 0;
    this.count--;
    this.free.push(h);
    return true;
  }

  member(h: number, i: number): number {
    return this.members[h * MAX_HOUSEHOLD + i];
  }

  recount(): void {
    this.count = 0;
    this.free = [];
    for (let h = this.top - 1; h >= 0; h--) {
      if (this.alive[h]) this.count++;
      else this.free.push(h);
    }
  }
}
