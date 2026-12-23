import { createRng } from './rng.ts';

const FIRST = ['Maple', 'Otter', 'Stone', 'Clear', 'Amber', 'Fern', 'Copper', 'Elder', 'Quarry', 'Heron', 'Mill', 'Juniper', 'Salt', 'Wren', 'Birch', 'Lantern'];
const LAST = [' Falls', 'field', ' Hollow', 'brook', ' Crossing', 'ton', ' Bay', 'ridge', ' Landing', 'wick', ' Springs', 'ford'];

/** A town name that always matches its seed. */
export function townName(seed: number): string {
  const rng = createRng(seed ^ 0x51ab3c);
  return FIRST[Math.floor(rng() * FIRST.length)] + LAST[Math.floor(rng() * LAST.length)];
}
