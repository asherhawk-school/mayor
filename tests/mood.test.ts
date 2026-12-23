import { beforeAll, describe, expect, it } from 'vitest';
import { playCity } from '../scripts/bots/run.ts';
import { BALANCE } from '../src/config/balance.ts';
import { perform } from '../src/sim/actions.ts';
import { describePerson } from '../src/sim/describe.ts';
import { chanceOfVote, holdElection } from '../src/sim/elections.ts';
import { F, FACTORS, FACTOR_COUNT, NEEDS, NEED_OF, NEED_WEIGHTS } from '../src/sim/factors.ts';
import { memoriesOf, remember, rememberAll } from '../src/sim/memories.ts';
import { explain, feel, judge, targets } from '../src/sim/mood.ts';
import { FRIENDS, MAX_MEMORIES } from '../src/sim/people.ts';
import { overlay } from '../src/sim/reports.ts';
import { Built } from '../src/sim/tiles.ts';
import { foundTown, layOutTown } from '../src/sim/town.ts';
import type { World } from '../src/sim/world.ts';
import { stroke } from './helpers.ts';

const run = (w: World, days: number) => {
  for (let i = 0; i < days * 144; i++) w.advance();
};
const residents = (w: World) => [...w.people.alive.keys()].filter((r) => r < w.people.top && w.people.alive[r]);
const adults = (w: World) => residents(w).filter((r) => w.people.isAdult(r));

describe('the why panel', () => {
  let town: World;
  beforeAll(() => {
    town = layOutTown(21, 600);
    perform(town, { do: 'tax', which: 'incomeTax', rate: 0.17 });
    run(town, 9);
    // Some variety: a few families lose their homes, and a few people lose their jobs.
    town.apply(stroke('remove', 60, 60, 63, 66));
    run(town, 2);
  });

  it('adds up to the real happiness score for every resident', () => {
    let checked = 0;
    for (const r of residents(town)) {
      const { happiness, why } = describePerson(town, r);
      const lost = why.flatMap(({ lines }) => lines).reduce((sum, { tenths }) => sum + tenths, 0);
      expect(1000 - lost).toBe(happiness);
      // The panel's total is the number the game itself uses, rounded to a tenth.
      expect(Math.abs(happiness / 10 - town.people.happiness[r])).toBeLessThanOrEqual(0.0501);
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('shows each stored number within a tenth of a point', () => {
    for (const r of residents(town).slice(0, 200)) {
      for (const { id, tenths } of explain(town, r).lines) {
        expect(Math.abs(tenths / 10 - town.people.factors[r * FACTOR_COUNT + F[id]])).toBeLessThanOrEqual(0.1001);
      }
    }
  });

  it('never takes more from a need than its weight in the plan', () => {
    expect(Object.values(NEED_WEIGHTS).reduce((sum, weight) => sum + weight, 0)).toBe(100);
    for (const r of residents(town)) {
      const lost = NEEDS.map(() => 0);
      for (let i = 0; i < FACTOR_COUNT; i++) {
        const points = town.people.factors[r * FACTOR_COUNT + i];
        expect(points).toBeGreaterThanOrEqual(0);
        expect(points, FACTORS[i].id).toBeLessThanOrEqual(FACTORS[i].most + 1e-3);
        lost[NEED_OF[i]] += points;
      }
      NEEDS.forEach((need, i) => expect(lost[i], need).toBeLessThanOrEqual(NEED_WEIGHTS[need] + 1e-3));
    }
  });

  it('matches the example in the plan: rent at 52% of pay costs 14 points', () => {
    const w = foundTown(3);
    const h = w.people.household[0];
    w.households.income[h] = 100;
    w.places.rent[w.households.home[h]] = 52;
    const out = new Float32Array(FACTOR_COUNT);
    targets(w, 0, out);
    expect(Math.round(out[F.rent])).toBe(14);
  });

  it('moves feelings gradually, so one bad day does not ruin a person', () => {
    const w = layOutTown(22, 200);
    run(w, 6);
    const r = adults(w).find((person) => w.people.work[person] !== -1)!;
    const before = w.people.happiness[r];
    w.demolish(w.people.work[r]);
    feel(w, r);
    const dayOne = before - w.people.happiness[r];
    for (let i = 0; i < 20; i++) feel(w, r);
    const settled = before - w.people.happiness[r];
    expect(dayOne).toBeGreaterThan(1);
    expect(settled).toBeGreaterThan(dayOne * 2);
  });
});

describe('opinion of the mayor', () => {
  it('keeps at most 12 memories and drops the weakest', () => {
    const w = foundTown(4);
    for (let i = 0; i < 20; i++) remember(w, 0, 'lostHome', -1 - i, i);
    const kept = memoriesOf(w, 0);
    expect(kept).toHaveLength(MAX_MEMORIES);
    expect(kept.map(({ value }) => value)).toEqual(Array.from({ length: 12 }, (_, i) => -20 + i));
  });

  it('can be low for someone whose life is going well', () => {
    const w = layOutTown(23, 200);
    run(w, 10);
    const r = adults(w).find((person) => w.people.happiness[person] > 75)!;
    remember(w, r, 'lostHome', -40);
    judge(w, r);
    expect(w.people.support[r]).toBeLessThan(w.people.happiness[r] - 25);
  });

  it('spreads between friends', () => {
    const w = layOutTown(24, 200);
    run(w, 3);
    const r = adults(w).find((person) => w.people.friendCount(person) >= 3)!;
    const drop = (friendsSupport: number) => {
      const before = w.people.opinion[r];
      for (let i = 0; i < FRIENDS; i++) {
        const friend = w.people.friends[r * FRIENDS + i];
        if (friend !== -1) w.people.support[friend] = friendsSupport;
      }
      judge(w, r);
      const change = w.people.opinion[r] - before;
      w.people.opinion[r] = before;
      return change;
    };
    expect(drop(0)).toBeLessThan(drop(100) - 2);
  });

  it('remembers tax rises, new parks, and lost homes, and forgets what is undone', () => {
    const w = foundTown(5);
    perform(w, { do: 'tax', which: 'incomeTax', rate: 0.15 });
    run(w, 1);
    const voter = adults(w)[0];
    expect(memoriesOf(w, voter).map(({ kind }) => kind)).toContain('taxesUp');

    const kinds = () => new Set(residents(w).flatMap((r) => memoriesOf(w, r).map(({ kind }) => kind)));
    w.apply(stroke('park', 58, 62, 58, 62));
    expect(kinds()).toContain('newPark');
    w.undo();
    expect(kinds()).not.toContain('newPark');
    w.apply(stroke('remove', 55, 63, 61, 63));
    expect(kinds()).toContain('lostHome');
    w.undo();
    expect(kinds()).not.toContain('lostHome');
  });
});

describe('elections', () => {
  it('lets only adults vote, and counts every one of them', () => {
    const w = layOutTown(25, 300);
    run(w, 5);
    const result = holdElection(w);
    expect(result.votesFor + result.votesAgainst).toBe(adults(w).length);
    expect(result.areas.reduce((sum, area) => sum + area.votes, 0)).toBeLessThanOrEqual(adults(w).length);
  });

  it('gives a better chance of a vote to a mayor people like, and a worse one when the rival talks about their problem', () => {
    const w = layOutTown(26, 200);
    const r = adults(w)[0];
    w.people.support[r] = 40;
    const cold = chanceOfVote(w, r);
    w.people.support[r] = 80;
    expect(chanceOfVote(w, r)).toBeGreaterThan(cold + 0.4);
    w.people.factors.fill(0, r * FACTOR_COUNT, (r + 1) * FACTOR_COUNT);
    w.state.rival!.campaign = 'housing';
    const calm = chanceOfVote(w, r);
    w.people.factors[r * FACTOR_COUNT + F.rent] = 14;
    expect(chanceOfVote(w, r)).toBeLessThan(calm);
  });

  it('happens every four years and ends the game when the mayor loses', () => {
    const w = foundTown(6);
    w.populationLimit = 60;
    const day = BALANCE.time.daysPerYear * BALANCE.time.yearsPerElection;
    run(w, day - 1);
    expect(w.state.elections).toHaveLength(0);
    expect(w.state.polls.length).toBeGreaterThan(4);
    rememberAll(w, 'lostHome', -90);
    run(w, 1);
    expect(w.state.elections).toHaveLength(1);
    expect(w.state.over).toBe('voted out');
  });

  it('explains a loss with the real reasons, in words a player can act on', () => {
    const w = layOutTown(27, 400);
    perform(w, { do: 'tax', which: 'incomeTax', rate: 0.2 });
    for (const tile of w.places.of(Built.Park).slice()) w.apply(stroke('remove', tile % 128, Math.floor(tile / 128), tile % 128, Math.floor(tile / 128)));
    w.city.built.forEach((_, tile) => w.places.rent[tile] > 0 && (w.places.rent[tile] = 110));
    w.state.rentLevel = 110;
    run(w, 9);
    const { against, votesAgainst } = holdElection(w);
    expect(votesAgainst).toBeGreaterThan(20);
    expect(against.length).toBeGreaterThanOrEqual(3);
    expect(against[0].text).toBe('High rent');
    const texts = against.map(({ text }) => text).join(', ');
    expect(texts).toMatch(/Mayor raised taxes|High taxes|A lack of parks/);
    for (const { share, points } of against) {
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThanOrEqual(1);
      expect(points).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('moving in and out', () => {
  it('draws people to a happy city and drives them from a miserable one', () => {
    const happy = layOutTown(28, 300);
    const totals = { ...happy.totals!, openJobs: 40, unemployment: 0.03 };
    happy.mood = { ...happy.mood, happiness: 80 };
    const good = happy.appeal(totals);
    happy.mood = { ...happy.mood, happiness: 40 };
    expect(happy.appeal(totals)).toBeLessThan(good / 10);

    const sad = layOutTown(29, 300);
    // No parks, no shops, no jobs.
    for (const kind of [Built.Shops, Built.Industry, Built.Park]) for (const tile of sad.places.of(kind).slice()) sad.demolish(tile), (sad.city.built[tile] = Built.None);
    run(sad, 25);
    expect(sad.people.count).toBeLessThan(230);
    expect(sad.left).toBeGreaterThan(20);
  });
});

it('draws a map view for every need', () => {
  const w = layOutTown(30, 400);
  run(w, 3);
  for (const kind of [...NEEDS, 'support'] as const) {
    const values = overlay(w, kind);
    const homes = w.places.of(Built.Homes).filter((home) => w.places.homesUsed[home] > 0);
    expect(homes.every((home) => values[home] >= 1), kind).toBe(true);
  }
});

it('votes out a mayor who does nothing', () => {
  const outcomes = [1, 2, 3].map((seed) => playCity('nothing', seed, 49));
  expect(outcomes.filter(({ over }) => over === 'voted out').length).toBeGreaterThanOrEqual(2);
});
