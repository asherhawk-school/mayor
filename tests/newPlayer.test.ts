import { describe, expect, it } from 'vitest';
import { advice, goalView } from '../src/sim/goals.ts';
import { perform } from '../src/sim/actions.ts';
import { Built } from '../src/sim/tiles.ts';
import { foundTown } from '../src/sim/town.ts';
import type { World } from '../src/sim/world.ts';
import { Planner } from '../scripts/bots/planner.ts';

/**
 * Plays like someone on their first day: reads the goal card, does only what it
 * says, and only every other day. Knows nothing else about the game.
 */
function playByTheCard(seed: number, days: number): World {
  const w = foundTown(seed);
  const planner = new Planner(w);
  for (let day = 0; day < days && w.state.peak < 250; day++) {
    const goal = goalView(w);
    if (goal && day % 2 === 0) {
      const { title, tool } = goal;
      if (title === 'Meet someone') w.state.seen.push('person');
      else if (title === 'Look at the money') w.state.seen.push('budget');
      else if (goal.how.includes('take a loan')) perform(w, { do: 'borrow', amount: 10_000 });
      else if (goal.how.includes('raise taxes')) perform(w, { do: 'tax', which: 'incomeTax', rate: w.state.money.incomeTax + 0.01 });
      // The road the card asks for comes with the block of homes.
      else if (tool === 'road') planner.expand('homes');
      else if (tool === 'homes' || tool === 'shops' || tool === 'industry') planner.expand(tool);
      else if (tool === 'park') planner.place('park', 6);
    }
    for (let i = 0; i < 144; i++) w.advance();
  }
  return w;
}

describe('a new player who follows the goals', () => {
  it('reaches 250 people before the first election, on any map', () => {
    const results = Array.from({ length: 12 }, (_, i) => playByTheCard(i + 1, 47)).map((w) => ({ peak: w.state.peak, day: w.day, money: w.city.money }));
    for (const result of results) expect(result.peak, JSON.stringify(results)).toBeGreaterThanOrEqual(250);
  });

  it('finishes the goals one at a time, in order', () => {
    const w = foundTown(5);
    expect(goalView(w)!.title).toBe('Start the clock');
    for (let i = 0; i < 5; i++) w.advance();
    expect(goalView(w)!.title).toBe('Meet someone');
    w.state.seen.push('person');
    expect(goalView(w)!.title).toBe('Make room for jobs');
    expect(goalView(w)!.tool).toBe('industry');
    perform(w, { do: 'goals', on: false });
    expect(goalView(w)).toBeNull();
  });
});

describe('advice', () => {
  it('names what is really missing', () => {
    const w = foundTown(6);
    for (let i = 0; i < 144 * 6; i++) w.advance();
    // Nothing was built, so the first problem is jobs.
    expect(advice(w).tool).toBe('industry');
    w.city.money = 100;
    expect(advice(w).text).toMatch(/out of money/);
  });
});

describe('the newspaper', () => {
  it('comes out every season and reports what the mayor did', () => {
    const w = foundTown(7);
    const { size } = w.city;
    const middle = size / 2;
    perform(w, { do: 'tax', which: 'incomeTax', rate: 0.12 });
    w.apply({ tool: 'park', from: { x: middle - 2, z: middle - 1 }, to: { x: middle - 2, z: middle - 1 } });
    expect(w.places.of(Built.Park)).toHaveLength(1);
    for (let i = 0; i < 144 * 7; i++) w.advance();
    expect(w.state.editions).toHaveLength(2);
    const [first] = w.state.editions;
    expect(first.headline).toBe('Mayor raises income tax');
    expect(first.lead).toBe('Income tax went from 9% to 12%.');
    expect(first.stories.join(' ')).toContain('The mayor opened a park.');
    expect(first.quote!.text.length).toBeGreaterThan(10);
  });

  it('says so when the mayor ignores the biggest problem', () => {
    const w = foundTown(21);
    for (let i = 0; i < 144 * 24; i++) w.advance();
    expect(w.state.editions.some(({ headline }) => headline.startsWith('City Hall silent on '))).toBe(true);
  });
});
