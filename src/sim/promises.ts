import { BALANCE } from '../config/balance.ts';
import { averageRent } from './economy.ts';
import { rememberAll } from './memories.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

const { promises: rules } = BALANCE;

export type PromiseKind = 'parks' | 'school' | 'clinic' | 'police' | 'fire' | 'jobs' | 'rent' | 'taxes' | 'crime' | 'commute' | 'air';

export interface MayorPromise {
  id: number;
  kind: PromiseKind;
  text: string;
  /** The number to reach, on the same scale as `measure`. */
  goal: number;
  start: number;
  madeOn: number;
  due: number;
  status: 'open' | 'kept' | 'broken';
}

interface Kind {
  /** The number this promise is about, today. */
  measure(w: World): number;
  /** The number to promise, given today's. */
  goal(now: number): number;
  /** True when a lower number is better. */
  lower: boolean;
  text(goal: number): string;
  /** Whether there is anything to promise right now. */
  makesSense(w: World, now: number): boolean;
  /** How far along, in words. */
  progress(now: number, goal: number): string;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
const one = (kind: number, name: string): Kind => ({
  measure: (w) => w.places.of(kind).length,
  goal: (now) => now + 1,
  lower: false,
  text: () => `Open a new ${name}`,
  makesSense: (w) => w.state.peak >= BALANCE.unlockAt.police,
  progress: (now, goal) => (now >= goal ? 'Done' : 'Not built yet'),
});

export const PROMISES: Record<PromiseKind, Kind> = {
  parks: {
    measure: (w) => w.places.of(Built.Park).length,
    goal: (now) => now + Math.max(3, Math.round(now * 0.3)),
    lower: false,
    text: (goal) => `Have ${goal} parks in the city`,
    makesSense: () => true,
    progress: (now, goal) => `${now} of ${goal} parks`,
  },
  school: one(Built.School, 'school'),
  clinic: one(Built.Clinic, 'clinic'),
  police: one(Built.PoliceStation, 'police station'),
  fire: one(Built.FireStation, 'fire station'),
  jobs: {
    measure: (w) => w.totals?.unemployment ?? 0,
    goal: (now) => Math.max(0.02, Math.round(now * 60) / 100),
    lower: true,
    text: (goal) => `Get unemployment down to ${percent(goal)}`,
    makesSense: (_w, now) => now > 0.05,
    progress: (now, goal) => `Now ${percent(now)}, promised ${percent(goal)}`,
  },
  rent: {
    measure: (w) => averageRent(w),
    goal: (now) => Math.round(now * 0.9),
    lower: true,
    text: (goal) => `Bring the average rent down to $${goal}`,
    makesSense: (w, now) => now > 26 && w.people.count > 100,
    progress: (now, goal) => `Now $${Math.round(now)}, promised $${goal}`,
  },
  taxes: {
    measure: (w) => w.state.money.incomeTax,
    goal: (now) => now,
    lower: true,
    text: (goal) => `Keep income tax at ${percent(goal)} or less`,
    makesSense: () => true,
    progress: (now, goal) => `Now ${percent(now)}, promised ${percent(goal)} or less`,
  },
  crime: {
    measure: (w) => averageCrime(w),
    goal: (now) => now * 0.75,
    lower: true,
    text: () => 'Cut crime by a quarter',
    makesSense: (_w, now) => now > 0.1,
    progress: (now, goal) => (now <= goal ? 'Crime is down by a quarter' : `Crime must drop another ${percent(1 - goal / now)}`),
  },
  commute: {
    measure: (w) => averageTrip(w),
    goal: (now) => Math.round(now * 0.87),
    lower: true,
    text: (goal) => `Cut the average trip to work to ${goal} minutes`,
    makesSense: (_w, now) => now > 32,
    progress: (now, goal) => `Now ${Math.round(now)} minutes, promised ${goal}`,
  },
  air: {
    measure: (w) => averageSmoke(w),
    goal: (now) => now * 0.7,
    lower: true,
    text: () => 'Cut factory smoke near homes by a third',
    makesSense: (_w, now) => now > 0.12,
    progress: (now, goal) => (now <= goal ? 'Smoke is down by a third' : `Smoke must drop another ${percent(1 - goal / now)}`),
  },
};

function averageCrime(w: World): number {
  const { areaPeople } = w.maps;
  let total = 0;
  let people = 0;
  for (let area = 0; area < areaPeople.length; area++) {
    total += w.laws.crime(area) * areaPeople[area];
    people += areaPeople[area];
  }
  return total / Math.max(1, people);
}

export function averageTrip(w: World): number {
  const { people } = w;
  let total = 0;
  let workers = 0;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r] || people.work[r] === -1 || !people.isAdult(r)) continue;
    total += w.laws.trip(r) + w.laws.jam(r);
    workers++;
  }
  return total / Math.max(1, workers);
}

function averageSmoke(w: World): number {
  const { places } = w;
  let total = 0;
  let families = 0;
  for (const home of places.of(Built.Homes)) {
    total += w.laws.smoke(home) * places.homesUsed[home];
    families += places.homesUsed[home];
  }
  return total / Math.max(1, families);
}

const isMet = (promise: MayorPromise, now: number) => (PROMISES[promise.kind].lower ? now <= promise.goal + 1e-6 : now >= promise.goal);

/** Why a speech cannot be given right now, or null when it can. */
export function speechProblem(w: World): string | null {
  const { promises, lastSpeech } = w.state;
  if (promises.filter(({ status }) => status === 'open').length >= rules.mostOpen) return `You already have ${rules.mostOpen} promises to keep.`;
  const wait = lastSpeech + rules.daysBetween - w.day;
  return wait > 0 ? `People have just heard you speak. Wait ${wait === 1 ? 'a day' : `${wait} days`}.` : null;
}

/** Promises that would mean something today, with the goal each would set. */
export function possiblePromises(w: World): { kind: PromiseKind; text: string }[] {
  const open = new Set(w.state.promises.filter(({ status }) => status === 'open').map(({ kind }) => kind));
  return (Object.keys(PROMISES) as PromiseKind[]).flatMap((kind) => {
    const { measure, goal, text, makesSense } = PROMISES[kind];
    const now = measure(w);
    return open.has(kind) || !makesSense(w, now) ? [] : [{ kind, text: text(goal(now)) }];
  });
}

export function makePromise(w: World, kind: PromiseKind, days: number): string | null {
  const problem = speechProblem(w);
  if (problem) return problem;
  if (!possiblePromises(w).some((option) => option.kind === kind)) return 'That promise does not make sense right now.';
  if (!(rules.lengths as readonly number[]).includes(days)) return 'Choose a deadline.';
  const { measure, goal, text } = PROMISES[kind];
  const start = measure(w);
  const id = w.state.promises.length;
  w.state.promises.push({ id, kind, start, goal: goal(start), text: text(goal(start)), madeOn: w.day, due: w.day + days, status: 'open' });
  w.state.lastSpeech = w.day;
  // A quick deadline sounds braver.
  rememberAll(w, 'promiseMade', days <= rules.lengths[0] ? rules.made + 1 : rules.made, id);
  return null;
}

export function promiseProgress(w: World, promise: MayorPromise): string {
  return PROMISES[promise.kind].progress(PROMISES[promise.kind].measure(w), promise.goal);
}

/** Once a day: settles promises that are done, broken, or out of time. */
export function checkPromises(w: World): void {
  for (const promise of w.state.promises) {
    if (promise.status !== 'open') continue;
    const met = isMet(promise, PROMISES[promise.kind].measure(w));
    // "Keep taxes down" is only kept at the end, but it is broken the moment taxes rise.
    const isStanding = promise.kind === 'taxes';
    if (met && (!isStanding || w.day >= promise.due)) {
      promise.status = 'kept';
      rememberAll(w, 'promiseKept', rules.kept, promise.id);
      w.tell(`You kept your promise: ${lowerFirst(promise.text)}.`, 'good');
    } else if (!met && (isStanding || w.day >= promise.due)) {
      promise.status = 'broken';
      rememberAll(w, 'promiseBroken', rules.broken, promise.id);
      w.tell(`You broke your promise: ${lowerFirst(promise.text)}. People will remember.`, 'bad');
    }
  }
}

export function lowerFirst(text: string): string {
  return text[0].toLowerCase() + text.slice(1);
}
