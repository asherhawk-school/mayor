import { BALANCE } from '../config/balance.ts';
import { PERSONALITIES } from '../config/rivals.ts';
import { DAYS_PER_TERM, nextElection } from './calendar.ts';
import { FACTORS, FACTOR_COUNT, NEEDS, NEED_NAMES, NEED_OF, type Need } from './factors.ts';
import { memoriesOf, memoryText, remember, rememberAll, type MemoryKind } from './memories.ts';
import { FIRST_NAMES, LAST_NAMES, areaName } from './names.ts';
import type { World } from './world.ts';

const { elections, opinion } = BALANCE;

export interface Rival {
  name: string;
  /** What they campaign on: the mayor's weakest area. */
  campaign: Need;
  /** Points better or worse than a typical rival. */
  strength: number;
  /** Which of `PERSONALITIES`. */
  personality: number;
}

export interface Poll {
  day: number;
  /** Share who say they would vote for the mayor, 0 to 1, and the margin of error either way. */
  share: number;
  margin: number;
  asked: number;
}

export interface Reason {
  text: string;
  /** Share of the people who voted against the mayor that this bothered. */
  share: number;
  /** Average points it cost with each of them. */
  points: number;
}

export interface ElectionResult {
  day: number;
  rival: Rival;
  votesFor: number;
  votesAgainst: number;
  areas: { name: string; area: number; votesFor: number; votes: number }[];
  /** Why people voted against the mayor, biggest first. */
  against: Reason[];
  /** What the mayor's voters liked. */
  forReasons: string[];
  won: boolean;
}

export function newRival(w: World): Rival {
  const { dice } = w;
  const personality = dice.below(PERSONALITIES.length);
  return {
    name: `${dice.pick(FIRST_NAMES)} ${dice.pick(LAST_NAMES)}`,
    campaign: weakestNeed(w),
    strength: PERSONALITIES[personality].strength + (dice.roll() * 2 - 1) * elections.rivalSpread,
    personality,
  };
}

/** The need that costs voters the most. */
export function weakestNeed(w: World): Need {
  const { needs } = w.mood;
  return NEEDS[needs.reduce((worst, lost, i) => (lost > needs[worst] ? i : worst), 0)];
}

/** Points someone has lost on one need. */
function lostOn(w: World, r: number, need: number): number {
  let lost = 0;
  for (let i = 0; i < FACTOR_COUNT; i++) if (NEED_OF[i] === need) lost += w.people.factors[r * FACTOR_COUNT + i];
  return lost;
}

/** The chance this person votes for the mayor, 0 to 1. */
export function chanceOfVote(w: World, r: number): number {
  const { rival } = w.state;
  const pitch = rival ? lostOn(w, r, NEEDS.indexOf(rival.campaign)) * elections.campaignPull : 0;
  return 1 / (1 + Math.exp((elections.rivalAppeal + (rival?.strength ?? 0) + pitch - w.people.support[r]) / elections.certainty));
}

/** Runs once a day: polls every week, a new campaign when it is time, and the vote itself. */
export function politics(w: World): void {
  const { state, day } = w;
  complainIfIgnored(w);
  if (day === 0) return;
  const daysLeft = nextElection(day) - day;
  if (daysLeft === elections.campaignDays && state.rival) {
    state.rival.campaign = weakestNeed(w);
    w.tell(`${state.rival.name}, ${personalityOf(state.rival).about}, is running against you. Their big issue is ${NEED_NAMES[state.rival.campaign].toLowerCase()}.`);
  }
  if (daysLeft <= elections.adDays && daysLeft > 0) attackAd(w, daysLeft);
  if (day % elections.pollEvery === 0) state.polls.push(takePoll(w));
  if (day % DAYS_PER_TERM === 0) holdElection(w);
}

/** When the biggest problem has gone on for a while and the mayor has done nothing at all, people notice. */
function complainIfIgnored(w: World): void {
  const { state, day, mood } = w;
  const { problem } = state;
  if (problem.factor !== mood.worst) {
    problem.factor = mood.worst;
    problem.since = day;
    return;
  }
  const waited = day - Math.max(problem.since, state.lastActed, problem.complained);
  if (waited === opinion.patience - 2) w.tell(`People are asking when you will do something about ${FACTORS[mood.worst].complaint}.`, 'bad');
  if (waited < opinion.patience) return;
  problem.complained = day;
  rememberAll(w, 'ignored', opinion.ignored + opinion.ignoredPerDay * (day - state.lastActed), mood.worst);
}

export function personalityOf(rival: Rival) {
  return PERSONALITIES[rival.personality ?? 0];
}

/** In the last days before a vote, the rival buys ads. They only work on something real. */
function attackAd(w: World, daysLeft: number): void {
  const { state, people } = w;
  const rival = state.rival!;
  const { adPower, adEvery, id } = personalityOf(rival);
  if (daysLeft % adEvery !== 0) return;
  const digs = id === 'careful' ? 1.5 : 1;
  const points = elections.adPoints * adPower;
  const recent = (day: number) => w.day - day <= DAYS_PER_TERM;
  const broken = state.promises.find((promise) => promise.status === 'broken' && recent(promise.due));
  const scandal = state.secrets.find((secret) => secret.status === 'leaked' && recent(secret.leaksOn));
  const need = NEEDS.indexOf(rival.campaign);
  if (scandal && daysLeft % 2 === 0) {
    rememberAll(w, 'attackAd', points * digs, NEEDS.length + 1);
    return w.report('ad', `${rival.name}'s new ad: "This mayor ${scandal.text}. What else are they hiding?"`, undefined, ['A scandal gave them something to talk about'], scandal.leaksOn);
  }
  if (broken) {
    rememberAll(w, 'attackAd', points * 0.8 * digs, NEEDS.length);
    return w.report('ad', `${rival.name}'s new ad: "The mayor made a promise: ${broken.text.toLowerCase()}. Did it happen? No."`, undefined, ['A broken promise gave them something to talk about'], broken.madeOn);
  }
  if (w.mood.needs[need] < elections.adFrom) return;
  let reached = 0;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r] || !people.isAdult(r) || lostOn(w, r, need) < elections.adFrom) continue;
    remember(w, r, 'attackAd', points, need);
    reached++;
  }
  if (reached === 0) return;
  const campaignDay = w.day + daysLeft - elections.campaignDays;
  w.report('ad', `${rival.name}'s new ad: "${AD_LINES[rival.campaign]}"`, undefined, [`${NEED_NAMES[rival.campaign]} costs the average person ${w.mood.needs[need].toFixed(1)} points`], campaignDay);
}

const AD_LINES: Record<Need, string> = {
  housing: 'Can you still afford your home? The mayor had four years to fix this.',
  job: 'Is your pay enough? Is there a job for you? Ask the mayor why not.',
  safety: 'When you call for help, who comes? And how long does it take?',
  commute: 'How long did you sit in traffic today? The mayor did not notice.',
  fun: 'When was the last time you had fun in this city?',
  air: 'Take a deep breath. Do you taste that? The mayor thinks it is fine.',
};

export function takePoll(w: World): Poll {
  const { people, dice } = w;
  const adults: number[] = [];
  for (let r = 0; r < people.top; r++) if (people.alive[r] && people.isAdult(r)) adults.push(r);
  const asked = Math.min(adults.length, elections.pollSize);
  let yes = 0;
  for (let i = 0; i < asked; i++) {
    // Asks different people: each one asked is moved out of the way.
    const pick = i + dice.below(adults.length - i);
    [adults[i], adults[pick]] = [adults[pick], adults[i]];
    if (dice.chance(chanceOfVote(w, adults[i]))) yes++;
  }
  const share = asked === 0 ? 0.5 : yes / asked;
  // Asking nearly everyone in a small town leaves little room for error.
  const left = Math.sqrt(Math.max(0.05, 1 - asked / Math.max(1, adults.length)));
  return { day: w.day, share, margin: Math.max(0.02, (0.98 / Math.sqrt(Math.max(1, asked))) * left), asked };
}

export function holdElection(w: World): ElectionResult {
  const { people, households, maps, state, dice, city } = w;
  const areas = new Map<number, { votesFor: number; votes: number }>();
  const against: number[] = [];
  const supporters: number[] = [];
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r] || !people.isAdult(r)) continue;
    const isFor = dice.chance(chanceOfVote(w, r));
    (isFor ? supporters : against).push(r);
    const home = households.home[people.household[r]];
    if (home === -1) continue;
    const area = maps.areaOf(home);
    const count = areas.get(area) ?? { votesFor: 0, votes: 0 };
    count.votes++;
    if (isFor) count.votesFor++;
    areas.set(area, count);
  }
  const result: ElectionResult = {
    day: w.day,
    rival: { ...state.rival! },
    votesFor: supporters.length,
    votesAgainst: against.length,
    areas: [...areas].map(([area, count]) => ({ area, name: areaName(city.seed, area), ...count })).sort((a, b) => b.votes - a.votes),
    against: reasons(w, against),
    forReasons: liked(w, supporters),
    won: supporters.length > against.length,
  };
  state.elections.push(result);
  if (!result.won) state.over = 'voted out';
  else {
    state.rival = newRival(w);
    // Winning clears the air a little.
    rememberAll(w, 'won', opinion.afterWin);
  }
  return result;
}

/** Adds up the real points behind these people's votes. */
function reasons(w: World, voters: number[]): Reason[] {
  const { people } = w;
  const totals = new Map<string, { points: number; voters: number }>();
  const add = (text: string, points: number) => {
    const entry = totals.get(text) ?? { points: 0, voters: 0 };
    entry.points += points;
    entry.voters++;
    totals.set(text, entry);
  };
  for (const r of voters) {
    for (let i = 0; i < FACTOR_COUNT; i++) {
      const lost = people.factors[r * FACTOR_COUNT + i];
      if (lost >= 1) add(sentence(FACTORS[i].complaint), lost);
    }
    for (const { kind, about, value } of memoriesOf(w, r)) if (value <= -1) add(memoryText(w, kind as MemoryKind, about), -value);
  }
  return [...totals]
    .sort(([, a], [, b]) => b.points - a.points)
    .slice(0, 5)
    .map(([text, { points, voters: bothered }]) => ({ text, share: bothered / Math.max(1, voters.length), points: points / bothered }));
}

/** What voters were happiest with: the needs that lost them the least, and good memories. */
function liked(w: World, voters: number[]): string[] {
  const good = new Map<string, number>();
  for (const r of voters) for (const { kind, about, value } of memoriesOf(w, r)) if (value >= 1) {
    const text = memoryText(w, kind as MemoryKind, about);
    good.set(text, (good.get(text) ?? 0) + value);
  }
  return [...good].sort(([, a], [, b]) => b - a).slice(0, 3).map(([text]) => text);
}

function sentence(text: string): string {
  return text[0].toUpperCase() + text.slice(1);
}
