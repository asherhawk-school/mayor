import { beforeAll, describe, expect, it } from 'vitest';
import { LAWS, LAW_EFFECTS } from '../src/config/laws.ts';
import { perform } from '../src/sim/actions.ts';
import { describePerson } from '../src/sim/describe.ts';
import { wageAt } from '../src/sim/economy.ts';
import { F, FACTORS, FACTOR_COUNT, NEEDS, NEED_OF, NEED_WEIGHTS } from '../src/sim/factors.ts';
import { lawEffect } from '../src/sim/laws.ts';
import { memoriesOf } from '../src/sim/memories.ts';
import { targets } from '../src/sim/mood.ts';
import { packWorld, unpackWorld } from '../src/sim/save.ts';
import { layOutTown } from '../src/sim/town.ts';
import type { World } from '../src/sim/world.ts';

const run = (w: World, days: number) => {
  for (let i = 0; i < days * 144; i++) w.advance();
};

describe('the twelve laws', () => {
  let towns: World[];
  beforeAll(() => {
    towns = [layOutTown(31, 1400), layOutTown(32, 3000)];
    for (const w of towns) run(w, 3);
  });

  it('has twelve', () => expect(LAWS).toHaveLength(12));

  it.each(LAWS.map(({ id, name }) => [name, id] as const))('%s helps some people and hurts others', (_, id) => {
    for (const w of towns) {
      const { better, worse } = lawEffect(w, id);
      expect(better, 'share helped').toBeGreaterThanOrEqual(0.02);
      expect(worse, 'share hurt').toBeGreaterThanOrEqual(0.02);
    }
  });

  it('never takes more from a need than its weight, even with every law at once', () => {
    const w = layOutTown(33, 1200);
    for (const { id } of LAWS) expect(perform(w, { do: 'law', id, on: true, areas: null })).toBeNull();
    w.state.money.funding.schools = 0.5;
    run(w, 2);
    const row = new Float32Array(FACTOR_COUNT);
    for (let r = 0; r < w.people.top; r++) {
      if (!w.people.alive[r]) continue;
      targets(w, r, row);
      const lost = NEEDS.map(() => 0);
      row.forEach((points, i) => {
        expect(points, FACTORS[i].id).toBeLessThanOrEqual(FACTORS[i].most + 1e-3);
        lost[NEED_OF[i]] += points;
      });
      NEEDS.forEach((need, i) => expect(lost[i], need).toBeLessThanOrEqual(NEED_WEIGHTS[need] + 1e-3));
      const { happiness, why } = describePerson(w, r);
      expect(1000 - why.flatMap(({ lines }) => lines).reduce((sum, { tenths }) => sum + tenths, 0)).toBe(happiness);
    }
  });
});

it('keeps laws until 1,000 people, and single neighborhoods until 2,500', () => {
  const small = layOutTown(34, 300);
  expect(perform(small, { do: 'law', id: 'freeBuses', on: true, areas: null })).toMatch(/1,000/);
  const town = layOutTown(34, 1200);
  expect(perform(town, { do: 'law', id: 'freeBuses', on: true, areas: [1] })).toMatch(/2,500/);
  expect(perform(town, { do: 'law', id: 'freeBuses', on: true, areas: null })).toBeNull();
  expect(town.state.laws).toHaveLength(1);
});

it('applies a neighborhood law only there', () => {
  const w = layOutTown(35, 3000);
  const homes = w.places.of(2);
  const area = w.maps.areaOf(homes[0]);
  const elsewhere = homes.find((home) => w.maps.areaOf(home) !== area)!;
  const before = [w.laws.rent(homes[0]), w.laws.rent(elsewhere)];
  expect(perform(w, { do: 'law', id: 'rentLimits', on: true, areas: [area] })).toBeNull();
  expect(w.laws.rent(homes[0])).toBeCloseTo(before[0] * LAW_EFFECTS.rentLimit, 3);
  expect(w.laws.rent(elsewhere)).toBe(before[1]);
  perform(w, { do: 'law', id: 'rentLimits', on: false, areas: null });
  expect(w.laws.rent(homes[0])).toBe(before[0]);
});

it('is remembered well by winners and badly by losers', () => {
  const w = layOutTown(36, 1200);
  run(w, 3);
  perform(w, { do: 'law', id: 'minimumWage', on: true, areas: null });
  const values = { up: 0, down: 0 };
  for (let r = 0; r < w.people.top; r++) {
    const memory = memoriesOf(w, r).find(({ kind }) => kind === 'lawPassed');
    if (!memory) continue;
    if (memory.value > 0) values.up++;
    else values.down++;
    if (w.people.work[r] !== -1 && wageAt(w, r, w.people.work[r]) <= LAW_EFFECTS.lowestPay + 0.01) expect(memory.value).toBeGreaterThan(0);
  }
  expect(values.up).toBeGreaterThan(20);
  expect(values.down).toBeGreaterThan(20);
});

it('keeps laws in a save', () => {
  const w = layOutTown(37, 1200);
  perform(w, { do: 'law', id: 'cleanFactories', on: true, areas: null });
  const copy = unpackWorld(packWorld(w));
  expect(copy.state.laws).toEqual(w.state.laws);
  expect(copy.laws.on('cleanFactories', 27)).toBe(true);
  run(w, 2);
  run(copy, 2);
  expect(copy.city.money).toBe(w.city.money);
});

it('makes school budgets matter to parents and students', () => {
  const w = layOutTown(38, 1200);
  run(w, 2);
  const { people } = w;
  const student = [...people.work.keys()].find((r) => people.alive[r] && !people.isAdult(r) && people.work[r] !== -1)!;
  const parent = [0, 1, 2, 3, 4].map((i) => w.households.member(people.household[student], i)).find((r) => people.isAdult(r))!;
  const row = new Float32Array(FACTOR_COUNT);
  const lost = (r: number) => (targets(w, r, row), row[F.noSchool]);
  expect(lost(student)).toBe(0);
  perform(w, { do: 'fund', department: 'schools', level: 0.5 });
  expect(lost(student)).toBeGreaterThan(3);
  expect(lost(parent)).toBeGreaterThan(0.5);
});
