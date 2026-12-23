import { expect, it } from 'vitest';
import { playCity } from '../scripts/bots/run.ts';

// A quick look at the balance. `npm run bots` plays 100 cities for each mayor.

it('votes out a mayor who does nothing', () => {
  const outcomes = [1, 2, 3].map((seed) => playCity('nothing', seed, 49));
  expect(outcomes.filter(({ over }) => over === 'voted out').length).toBeGreaterThanOrEqual(2);
});
