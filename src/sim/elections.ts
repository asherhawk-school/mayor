import { BALANCE } from '../config/balance.ts';
import { DAYS_PER_TERM, nextElection } from './calendar.ts';
import { FACTORS, FACTOR_COUNT, NEEDS, NEED_OF, type Need } from './factors.ts';
import { memoriesOf, memoryText, rememberAll, type MemoryKind } from './memories.ts';
import { FIRST_NAMES, LAST_NAMES, areaName } from './names.ts';
import type { World } from './world.ts';

const { elections, opinion } = BALANCE;

export interface Rival {
  name: string;
  /** What they campaign on: the mayor's weakest area. */
  campaign: Need;
  /** Points better or worse than a typical rival. */
  strength: number;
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
  return { name: `${dice.pick(FIRST_NAMES)} ${dice.pick(LAST_NAMES)}`, campaign: weakestNeed(w), strength: (dice.roll() * 2 - 1) * elections.rivalSpread };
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
  if (daysLeft === elections.campaignDays && state.rival) state.rival.campaign = weakestNeed(w);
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
  rememberAll(w, 'ignored', opinion.ignored, mood.worst);
}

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
