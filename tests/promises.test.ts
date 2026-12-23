import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance.ts';
import { perform } from '../src/sim/actions.ts';
import { chanceOfVote } from '../src/sim/elections.ts';
import { MEMORIES, memoriesOf } from '../src/sim/memories.ts';
import { PROMISES, possiblePromises } from '../src/sim/promises.ts';
import { Built } from '../src/sim/tiles.ts';
import { foundTown, layOutTown } from '../src/sim/town.ts';
import type { World } from '../src/sim/world.ts';
import { stroke } from './helpers.ts';

const run = (w: World, days: number) => {
  for (let i = 0; i < days * 144; i++) w.advance();
};
const adults = (w: World) => [...w.people.alive.keys()].filter((r) => w.people.alive[r] && w.people.isAdult(r));
/** The vote share if the election were today, with no luck involved. */
const expectedVote = (w: World) => adults(w).reduce((sum, r) => sum + chanceOfVote(w, r), 0) / adults(w).length;

describe('promises', () => {
  it('changes votes when broken: the same city, with and without the broken promise', () => {
    const [quiet, liar] = [layOutTown(41, 400), layOutTown(41, 400)];
    expect(perform(liar, { do: 'promise', kind: 'parks', days: 12 })).toBeNull();
    for (const w of [quiet, liar]) run(w, 13);
    expect(liar.state.promises[0].status).toBe('broken');
    expect(liar.state.news.map(({ text }) => text).join()).toMatch(/broke your promise/);
    for (const r of adults(liar).slice(0, 50)) {
      if (liar.people.movedIn[r] < 12) expect(memoriesOf(liar, r).map(({ kind }) => kind)).toContain('promiseBroken');
    }
    const lost = expectedVote(quiet) - expectedVote(liar);
    expect(lost).toBeGreaterThan(0.08);
  });

  it('pays off when kept', () => {
    const w = foundTown(42);
    w.city.money = 60_000;
    perform(w, { do: 'promise', kind: 'parks', days: 12 });
    const [promise] = w.state.promises;
    let x = 55;
    while (w.places.of(Built.Park).length < promise.goal) w.apply(stroke('park', x, 62, x++, 62));
    const before = expectedVote(w);
    run(w, 1);
    expect(promise.status).toBe('kept');
    expect(expectedVote(w)).toBeGreaterThan(before);
  });

  it('breaks a tax promise the moment taxes rise, and keeps it only at the deadline', () => {
    const w = foundTown(43);
    perform(w, { do: 'promise', kind: 'taxes', days: 12 });
    run(w, 5);
    expect(w.state.promises[0].status).toBe('open');
    perform(w, { do: 'tax', which: 'incomeTax', rate: 0.12 });
    run(w, 1);
    expect(w.state.promises[0].status).toBe('broken');

    const steady = foundTown(43);
    perform(steady, { do: 'promise', kind: 'taxes', days: 12 });
    run(steady, 13);
    expect(steady.state.promises[0].status).toBe('kept');
  });

  it('limits how many speeches a mayor can give', () => {
    const w = layOutTown(44, 600);
    expect(perform(w, { do: 'promise', kind: 'parks', days: 24 })).toBeNull();
    expect(perform(w, { do: 'promise', kind: 'taxes', days: 24 })).toMatch(/just heard you/);
    run(w, BALANCE.promises.daysBetween);
    expect(perform(w, { do: 'promise', kind: 'parks', days: 24 })).toMatch(/does not make sense/);
    expect(perform(w, { do: 'promise', kind: 'taxes', days: 5 })).toMatch(/deadline/);
    expect(perform(w, { do: 'promise', kind: 'taxes', days: 24 })).toBeNull();
  });

  it('never offers a promise that is already true', () => {
    for (const w of [foundTown(45), layOutTown(45, 900)]) {
      for (const { kind } of possiblePromises(w)) {
        if (kind === 'taxes') continue;
        const { measure, goal, lower } = PROMISES[kind];
        const now = measure(w);
        expect(lower ? now > goal(now) : now < goal(now), kind).toBe(true);
      }
    }
  });

  it('fades slowest of all memories when broken', () => {
    const slowest = Object.entries(MEMORIES).sort(([, a], [, b]) => b.fade - a.fade)[0][0];
    expect(slowest).toBe('promiseBroken');
  });
});
