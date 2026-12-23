import { describe, expect, it } from 'vitest';
import { Doing, FRIENDS } from '../src/sim/people.ts';
import { homeOf } from '../src/sim/routine.ts';
import { foundTown, layOutTown } from '../src/sim/town.ts';
import { Built } from '../src/sim/tiles.ts';
import type { World } from '../src/sim/world.ts';

const run = (w: World, days: number, each?: () => void) => {
  for (let i = 0; i < days * 144; i++) {
    w.advance();
    each?.();
  }
};
const everyone = (w: World) => Array.from({ length: w.people.top }, (_, r) => r).filter((r) => w.people.alive[r]);

describe('a town of 200', () => {
  it('gives people homes, jobs, friends, and names', () => {
    const w = layOutTown(3, 200);
    run(w, 3);
    const all = everyone(w);
    expect(all.length).toBeGreaterThanOrEqual(200);
    expect(all.every((r) => w.households.home[w.people.household[r]] !== -1)).toBe(true);
    const workers = all.filter((r) => w.people.isWorkingAge(r));
    expect(workers.filter((r) => w.people.work[r] !== -1).length / workers.length).toBeGreaterThan(0.85);
    expect(all.filter((r) => w.people.friendCount(r) > 0).length / all.length).toBeGreaterThan(0.9);
    expect(w.people.name(all[0])).toMatch(/^\S+ \S+$/);
  });

  it('keeps friendships two-way', () => {
    const w = layOutTown(3, 200);
    run(w, 5);
    const { friends } = w.people;
    for (const r of everyone(w)) {
      for (let i = 0; i < FRIENDS; i++) {
        const friend = friends[r * FRIENDS + i];
        if (friend !== -1) expect(friends.subarray(friend * FRIENDS, friend * FRIENDS + FRIENDS)).toContain(r);
      }
    }
  });

  it('lets you follow one worker through a full day', () => {
    const w = layOutTown(3, 200);
    run(w, 2);
    const { people } = w;
    const r = everyone(w).find((p) => people.isWorkingAge(p) && people.work[p] !== -1 && people.shift[p] === 0)!;
    const day: number[] = [];
    // Three days, because anyone can have a day off.
    run(w, 3, () => {
      if (day.at(-1) !== people.doing[r]) day.push(people.doing[r]);
    });
    const story = day.join(' ');
    // Asleep, awake at home, travel, work, then travel again.
    expect(story).toContain([Doing.Asleep, Doing.Home, Doing.Travel, Doing.Work, Doing.Travel].join(' '));
    expect(people.place[r] === homeOf(w, r) || people.doing[r] !== Doing.Home).toBe(true);
  });

  it('never leaves anyone stuck over 30 days', () => {
    const w = layOutTown(3, 200);
    let longestTrip = 0;
    let longestAwake = 0;
    run(w, 30, () => {
      const { people, step } = w;
      for (let r = 0; r < people.top; r++) {
        if (!people.alive[r]) continue;
        if (people.doing[r] === Doing.Travel) longestTrip = Math.max(longestTrip, step - people.leftAt[r]);
        longestAwake = Math.max(longestAwake, step - people.lastSlept[r]);
        // Everyone always has something coming up next.
        if (people.next[r] <= step - 1) throw new Error(`${people.name(r)} is stuck at step ${step}`);
      }
    });
    expect(longestTrip).toBeLessThan(20);
    expect(longestAwake).toBeLessThan(144 * 1.6);
  });

  it('has people awake and working at night', () => {
    const w = layOutTown(3, 200);
    run(w, 2);
    while (w.stepOfDay !== 18) w.advance(); // 3 in the morning
    const doing = everyone(w).map((r) => w.people.doing[r]);
    expect(doing.filter((d) => d === Doing.Work).length).toBeGreaterThan(2);
    expect(doing.filter((d) => d === Doing.Asleep).length / doing.length).toBeGreaterThan(0.6);
  });

  it('turns out the same twice from the same seed, and different from another', () => {
    const mark = (seed: number) => {
      const w = layOutTown(seed, 200);
      run(w, 6);
      const { doing, place, next, friends } = w.people;
      return Buffer.concat([doing, place, next, friends].map((list) => Buffer.from(list.buffer))).toString('base64');
    };
    const first = mark(3);
    expect(mark(3) === first).toBe(true);
    expect(mark(4) === first).toBe(false);
  });

  it('copes when the player tears up roads and homes', () => {
    const w = layOutTown(3, 200);
    run(w, 2);
    w.city.money = 1e6;
    const middle = w.city.size / 2;
    w.apply({ tool: 'remove', from: { x: middle - 4, z: middle - 4 }, to: { x: middle + 4, z: middle + 4 } });
    run(w, 3);
    const { people, places } = w;
    for (const r of everyone(w)) {
      if (people.work[r] !== -1) expect(places.level[people.work[r]]).toBeGreaterThan(0);
      expect(people.next[r]).toBeGreaterThan(w.step - 1);
    }
    const filled = [...places.of(Built.Shops), ...places.of(Built.Industry)].reduce((sum, tile) => sum + places.workers[tile], 0);
    expect(filled).toBe(everyone(w).filter((r) => people.isAdult(r) && people.work[r] !== -1).length);
  });
});

it('starts a new game with about 50 people and too few jobs', () => {
  const w = foundTown(12);
  run(w, 2);
  const adults = everyone(w).filter((r) => w.people.isWorkingAge(r));
  expect(w.people.count).toBeGreaterThanOrEqual(50);
  expect(w.people.count).toBeLessThan(56);
  expect(adults.filter((r) => w.people.work[r] === -1).length).toBeGreaterThan(4);
});

it('runs 5,000 residents quickly', () => {
  const w = layOutTown(3, 5000);
  expect(w.people.count).toBeGreaterThanOrEqual(5000);
  run(w, 1);
  // Processor time, not time on the clock, so other programs running do not change the result.
  const before = process.cpuUsage();
  run(w, 1);
  const { user, system } = process.cpuUsage(before);
  expect((user + system) / 1000 / 144, 'milliseconds per step').toBeLessThan(8);
});

it('puts people back in their home and jobs when a bulldozed block is undone', () => {
  const w = foundTown(12);
  run(w, 1);
  const { size } = w.city;
  const middle = size / 2;
  const homes = () => [...w.households.home.slice(0, w.households.top)];
  const jobs = () => [...w.people.work.slice(0, w.people.top)];
  const before = { homes: homes(), jobs: jobs(), money: w.city.money };
  w.apply({ tool: 'remove', from: { x: middle - 9, z: middle - 1 }, to: { x: middle + 10, z: middle + 1 } });
  expect(homes().every((home) => home === -1)).toBe(true);
  expect(jobs().every((job) => job === -1)).toBe(true);
  w.undo();
  expect({ homes: homes(), jobs: jobs(), money: w.city.money }).toEqual(before);
});
