import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance.ts';
import { perform } from '../src/sim/actions.ts';
import { book, borrowLimit } from '../src/sim/economy.ts';
import { createRng } from '../src/sim/rng.ts';
import { DEPARTMENTS, type Lines } from '../src/sim/state.ts';
import type { Tool } from '../src/sim/stroke.ts';
import { foundTown, layOutTown } from '../src/sim/town.ts';
import type { World } from '../src/sim/world.ts';
import { stroke } from './helpers.ts';

const DAY = 144;
const run = (w: World, days: number) => {
  for (let i = 0; i < days * DAY; i++) w.advance();
};
const sum = (lines: Lines) => Object.values(lines).reduce((total, amount) => total + amount, 0);

/** Every closed day, and the day in progress, must explain exactly where the money went. */
function expectBooksToBalance(w: World): void {
  let last: number = BALANCE.money.start;
  for (const day of w.state.history) {
    expect(day.opening, `day ${day.day} opens where the last one closed`).toBe(last);
    expect(day.opening + sum(day.lines), `day ${day.day} adds up`).toBe(day.closing);
    last = day.closing;
  }
  expect(w.state.money.opening).toBe(last);
  expect(w.state.money.opening + sum(w.state.money.today)).toBe(w.city.money);
}

describe('the budget', () => {
  it.each([1, 2, 3])('accounts for every dollar through random play (seed %i)', (seed) => {
    const w = foundTown(seed);
    const rng = createRng(seed + 100);
    const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
    const tools: Tool[] = ['road', 'homes', 'shops', 'industry', 'park', 'fire', 'police', 'clinic', 'school', 'bus', 'remove'];
    w.state.peak = 1000; // Unlocks the stations.
    for (let turn = 0; turn < 150; turn++) {
      const x = 50 + Math.floor(rng() * 28);
      const z = 50 + Math.floor(rng() * 28);
      const wish = rng();
      if (wish < 0.55) w.apply(stroke(pick(tools), x, z, x + Math.floor(rng() * 6), z + Math.floor(rng() * 6)));
      else if (wish < 0.65) w.undo();
      else if (wish < 0.75) perform(w, { do: 'borrow', amount: 1000 + Math.floor(rng() * 9000) });
      else if (wish < 0.82) perform(w, { do: 'repay', amount: Math.floor(rng() * 9000) });
      else if (wish < 0.92) perform(w, { do: 'tax', which: pick(['incomeTax', 'businessTax']), rate: rng() * 0.25 });
      else perform(w, { do: 'fund', department: pick(DEPARTMENTS), level: rng() * 2 });
      for (let i = 0; i < 30; i++) w.advance();
    }
    expect(w.state.history.length).toBeGreaterThan(20);
    expectBooksToBalance(w);
  });

  it('keeps tax rates, budgets, and loans inside their limits', () => {
    const w = foundTown(4);
    perform(w, { do: 'tax', which: 'incomeTax', rate: 5 });
    perform(w, { do: 'tax', which: 'businessTax', rate: -1 });
    perform(w, { do: 'fund', department: 'police', level: 0 });
    expect(w.state.money).toMatchObject({ incomeTax: 0.2, businessTax: 0, funding: { police: 0.5 } });
    expect(perform(w, { do: 'borrow', amount: borrowLimit(w) + 1 })).toMatch(/will not lend/);
    expect(perform(w, { do: 'borrow', amount: 10_000 })).toBeNull();
    expect(w.city.money).toBe(60_000);
    expect(perform(w, { do: 'repay', amount: 99_999 })).toBeNull();
    expect(w.city.money).toBe(50_000);
    expect(perform(w, { do: 'repay', amount: 1 })).toMatch(/do not owe/);
  });

  it('collects more when taxes go up', () => {
    const income = (rate: number) => {
      const w = foundTown(5);
      perform(w, { do: 'tax', which: 'incomeTax', rate });
      run(w, 3);
      return w.state.history.at(-1)!.lines.incomeTax ?? 0;
    };
    expect(income(0)).toBe(0);
    expect(income(0.2)).toBeGreaterThan(income(0.09) * 1.8);
  });
});

describe('going broke', () => {
  it('ends the game after three warnings and three more months deep in debt', () => {
    const w = foundTown(6);
    book(w, 'events', -80_000);
    run(w, 3);
    expect(w.state.money.badDays).toBe(3);
    expect(w.state.over).toBeNull();
    run(w, 3);
    expect(w.state.over).toBe('broke');
    const step = w.step;
    w.advance();
    expect(w.step, 'time stops').toBe(step);
    expectBooksToBalance(w);
  });

  it('forgives a mayor who climbs out in time', () => {
    const w = foundTown(6);
    book(w, 'events', -80_000);
    run(w, 4);
    book(w, 'events', 80_000);
    run(w, 1);
    expect(w.state.money.badDays).toBe(0);
  });

  it('can happen from bills alone', () => {
    const w = foundTown(7);
    w.state.peak = 250;
    perform(w, { do: 'borrow', amount: 30_000 });
    for (let i = 0; i < 12; i++) w.apply(stroke('police', 50 + i, 72, 50 + i, 72));
    expect(w.city.money).toBeLessThan(10_000);
    perform(w, { do: 'tax', which: 'incomeTax', rate: 0 });
    perform(w, { do: 'tax', which: 'businessTax', rate: 0 });
    run(w, 60);
    expect(w.state.over).toBe('broke');
  });
});

describe('homes and businesses', () => {
  it('fill zoned land, hire, and bring in new families', () => {
    const w = foundTown(8);
    const people = w.people.count;
    w.apply(stroke('road', 56, 60, 72, 60));
    w.apply(stroke('homes', 56, 61, 63, 62));
    w.apply(stroke('industry', 66, 59, 72, 59));
    w.apply(stroke('shops', 65, 61, 68, 61));
    run(w, 24);
    expect(w.people.count).toBeGreaterThan(people * 1.3);
    expect(w.closures).toBeLessThan(5);
  });

  it('raises rent when homes are scarce and lowers it when many are empty', () => {
    const start = BALANCE.rent.start;
    const full = layOutTown(9, 200);
    for (const tile of full.places.of(2)) full.places.homesUsed[tile] = Math.max(full.places.homesUsed[tile], 2);
    run(full, 1);
    expect(full.state.rentLevel).toBeGreaterThan(start);

    const empty = layOutTown(9, 200);
    for (let i = 0; i < 30; i++) empty.construct(emptyLot(empty), 1);
    run(empty, 1);
    expect(empty.state.rentLevel).toBeLessThan(start);
  });

  it('never moves a rent more than 5% in a month', () => {
    const w = layOutTown(10, 200);
    run(w, 2);
    const tiles = w.places.of(2).slice();
    for (let day = 0; day < 10; day++) {
      const before = tiles.map((tile) => w.places.rent[tile]);
      run(w, 1);
      tiles.forEach((tile, i) => {
        if (before[i] > 0 && w.places.rent[tile] > 0) expect(Math.abs(w.places.rent[tile] / before[i] - 1)).toBeLessThan(0.0501);
      });
    }
  });
});

function emptyLot(w: World): number {
  const tile = w.city.built.findIndex((built, i) => built === 0 && w.city.terrain[i] === 0 && w.roads.access(i) !== -1);
  w.city.built[tile] = 2;
  return tile;
}
