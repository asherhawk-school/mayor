import { BALANCE } from '../config/balance.ts';
import { LAWS } from '../config/laws.ts';
import { FACTORS, NEEDS, NEED_NAMES } from './factors.ts';
import { MAX_MEMORIES } from './people.ts';
import type { World } from './world.ts';

/**
 * Things people hold for or against the mayor. `fade` is how much is left after
 * a day. Broken promises fade slowest. `about` is a number each kind uses its
 * own way, such as the factor or the law it concerns.
 */
export const MEMORIES = {
  lostHome: { fade: 0.97, text: () => 'The city tore down my home' },
  laidOff: { fade: 0.9, text: () => 'I lost my job' },
  newPark: { fade: 0.93, text: () => 'We got a park near home' },
  newStation: { fade: 0.94, text: () => 'A new public building opened near home' },
  taxesUp: { fade: 0.95, text: () => 'Mayor raised taxes' },
  taxesDown: { fade: 0.93, text: () => 'Mayor cut taxes' },
  won: { fade: 0.9, text: () => 'The city chose this mayor again' },
  ignored: { fade: 0.95, text: (about: number) => `Mayor did nothing about ${FACTORS[about].complaint}` },
  promiseMade: { fade: 0.93, text: (about: number, w: World) => `Mayor promised: ${lowerFirst(promiseText(w, about))}` },
  promiseKept: { fade: 0.97, text: (about: number, w: World) => `Mayor kept a promise: ${lowerFirst(promiseText(w, about))}` },
  promiseBroken: { fade: 0.985, text: (about: number, w: World) => `Mayor broke a promise: ${lowerFirst(promiseText(w, about))}` },
  lawPassed: { fade: 0.95, text: (about: number) => `Mayor passed a law: ${lowerFirst(LAWS[about].name)}` },
  lawEnded: { fade: 0.95, text: (about: number) => `Mayor ended a law: ${lowerFirst(LAWS[about].name)}` },
  robbed: { fade: 0.95, text: () => 'I was robbed' },
  crimeNearby: { fade: 0.92, text: () => 'Someone near me was robbed' },
  fireLost: { fade: 0.97, text: () => 'Fire crews came too late' },
  fireNearby: { fade: 0.93, text: () => 'A building near me burned down' },
  fireSaved: { fade: 0.95, text: () => 'Fire crews saved the building' },
  heard: { fade: 0.95, text: () => 'Mayor listened to our protest' },
  policed: { fade: 0.96, text: () => 'Mayor sent the police to our protest' },
  cleanedUp: { fade: 0.94, text: () => 'Mayor cleaned up a leak near us' },
  niceAds: { fade: 0.93, text: () => 'I keep seeing good things about the mayor' },
  scandal: { fade: 0.975, text: (about: number, w: World) => `Mayor ${w.state.secrets[about]?.text ?? 'kept a secret'}` },
  confessed: { fade: 0.95, text: (about: number, w: World) => `Mayor admitted a secret: ${w.state.secrets[about]?.text ?? 'something'}` },
  attackAd: { fade: 0.9, text: (about: number) => (about < NEEDS.length ? `Ads about ${NEED_NAMES[NEEDS[about]].toLowerCase()}` : about === NEEDS.length ? 'Ads about broken promises' : 'Ads about the scandal') },
} as const satisfies Record<string, { fade: number; text: (about: number, w: World) => string }>;

function promiseText(w: World, id: number): string {
  return w.state.promises[id]?.text ?? 'something';
}

function lowerFirst(text: string): string {
  return text[0].toLowerCase() + text.slice(1);
}

export type MemoryKind = keyof typeof MEMORIES;
const KINDS = Object.keys(MEMORIES) as MemoryKind[];
/** Stored as a number, starting at 1. 0 is an empty spot. Add new kinds at the end so old saves stay right. */
const NUMBERS = Object.fromEntries(KINDS.map((kind, i) => [kind, i + 1])) as Record<MemoryKind, number>;

/** Gives someone a memory. The same memory again adds to it. When their list is full, the weakest is forgotten. */
export function remember(w: World, r: number, kind: MemoryKind, value: number, about = 0): void {
  const { people } = w;
  const number = NUMBERS[kind];
  const start = r * MAX_MEMORIES;
  let spot = start;
  for (let i = start; i < start + MAX_MEMORIES; i++) {
    if (people.memoryKind[i] === number && people.memoryAbout[i] === about) {
      people.memoryValue[i] += value;
      people.memoryDay[i] = w.day;
      return;
    }
    const isWeaker = Math.abs(people.memoryValue[i]) < Math.abs(people.memoryValue[spot]);
    if (people.memoryKind[spot] !== 0 && (people.memoryKind[i] === 0 || isWeaker)) spot = i;
  }
  people.memoryKind[spot] = number;
  people.memoryValue[spot] = value;
  people.memoryDay[spot] = w.day;
  people.memoryAbout[spot] = about;
}

/** Takes back a memory, such as when the player undoes what caused it. */
export function forget(w: World, kind: MemoryKind, about: number): void {
  const { people } = w;
  for (let i = 0; i < people.top * MAX_MEMORIES; i++) {
    if (people.memoryKind[i] === NUMBERS[kind] && people.memoryAbout[i] === about) people.memoryKind[i] = people.memoryValue[i] = 0;
  }
}

/** Everyone old enough to vote. */
export function rememberAll(w: World, kind: MemoryKind, value: number, about = 0): void {
  for (let r = 0; r < w.people.top; r++) if (w.people.alive[r] && w.people.isAdult(r)) remember(w, r, kind, value, about);
}

/** Lets a person's memories fade by a day. Returns what they add up to. */
export function fadeMemories(w: World, r: number): number {
  const { people } = w;
  let total = 0;
  for (let i = r * MAX_MEMORIES; i < (r + 1) * MAX_MEMORIES; i++) {
    const number = people.memoryKind[i];
    if (number === 0) continue;
    people.memoryValue[i] *= MEMORIES[KINDS[number - 1]].fade;
    if (Math.abs(people.memoryValue[i]) < BALANCE.opinion.forgetBelow) people.memoryKind[i] = people.memoryValue[i] = 0;
    else total += people.memoryValue[i];
  }
  return total;
}

export interface MemoryView {
  kind: MemoryKind;
  about: number;
  text: string;
  value: number;
  day: number;
}

/** What a person remembers, strongest first. */
export function memoriesOf(w: World, r: number): MemoryView[] {
  const { people } = w;
  const list: MemoryView[] = [];
  for (let i = r * MAX_MEMORIES; i < (r + 1) * MAX_MEMORIES; i++) {
    if (people.memoryKind[i] === 0) continue;
    const kind = KINDS[people.memoryKind[i] - 1];
    const about = people.memoryAbout[i];
    list.push({ kind, about, text: memoryText(w, kind, about), value: people.memoryValue[i], day: people.memoryDay[i] });
  }
  return list.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

export function memoryText(w: World, kind: MemoryKind, about: number): string {
  const { text }: { text: (about: number, w: World) => string } = MEMORIES[kind];
  return text(about, w);
}
