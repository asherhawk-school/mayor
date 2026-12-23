import { BALANCE } from '../config/balance.ts';
import { averageRent, bills, borrowLimit, countUp, orders } from './economy.ts';
import { climate } from './growth.ts';
import { DEPARTMENTS, type Department, type Line, type Lines, type NewsItem } from './state.ts';
import { nextElection } from './calendar.ts';
import { FACTORS, FACTOR_COUNT, NEEDS, NEED_NAMES, NEED_OF, NEED_WEIGHTS, type Need } from './factors.ts';
import { personalityOf, type Poll } from './elections.ts';
import type { Edition } from './paper.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

/** Numbers for the budget screen. */
export interface BudgetReport {
  incomeTax: number;
  businessTax: number;
  funding: Record<Department, number>;
  /** Daily cost of each department right now. */
  costs: Partial<Record<Line, number>>;
  owed: number;
  canBorrow: number;
  yesterday: { day: number; lines: Lines } | null;
  money: { day: number; closing: number }[];
  /** Days in a row deep in debt. */
  badDays: number;
  facts: { label: string; value: string }[];
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

export function budgetReport(w: World): BudgetReport {
  const { money, history } = w.state;
  const last = history.at(-1);
  const totals = w.totals ?? countUp(w);
  const demand = orders(w);
  const interest = climate(w);
  return {
    incomeTax: money.incomeTax,
    businessTax: money.businessTax,
    funding: { ...money.funding },
    costs: Object.fromEntries(bills(w).map(({ line, cost }) => [line, Math.round(cost)])),
    owed: money.owed,
    canBorrow: Math.max(0, borrowLimit(w) - money.owed),
    yesterday: last ? { day: last.day, lines: last.lines } : null,
    money: thin(history).map(({ day, closing }) => ({ day, closing })),
    badDays: money.badDays,
    facts: [
      { label: 'Out of work', value: percent(totals.unemployment) },
      { label: 'Open jobs', value: `${totals.openJobs}` },
      { label: 'Average pay', value: `$${Math.round(totals.wage)} a day` },
      { label: 'Average rent', value: `$${Math.round(averageRent(w))} a day` },
      { label: 'Empty homes', value: `${percent(totals.vacancy)} of all homes` },
      { label: 'Factory orders', value: demand > 1.05 ? 'High' : demand < 0.95 ? 'Low' : 'Normal' },
      { label: 'New companies', value: interest > 1.15 ? 'Eager to open' : interest < 0.8 ? 'Put off by business tax' : 'Opening as usual' },
    ],
  };
}

export interface MoodReport {
  happiness: number;
  support: number;
  poll: Poll | null;
  history: { day: number; happiness: number; support: number }[];
  needs: { need: Need; name: string; lost: number; most: number }[];
  complaints: { text: string; share: number; points: number }[];
  rival: { name: string; topic: string; about: string; style: string } | null;
  daysToElection: number;
}

export function moodReport(w: World): MoodReport {
  const { people, state, mood } = w;
  const lost = new Float64Array(FACTOR_COUNT);
  const bothered = new Float64Array(FACTOR_COUNT);
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    for (let i = 0; i < FACTOR_COUNT; i++) {
      const points = people.factors[r * FACTOR_COUNT + i];
      if (points < 0.5) continue;
      lost[i] += points;
      bothered[i]++;
    }
  }
  return {
    happiness: mood.happiness,
    support: mood.support,
    poll: state.polls.at(-1) ?? null,
    history: thin(state.history).map(({ day, happiness, support }) => ({ day, happiness, support })),
    needs: NEEDS.map((need, i) => ({ need, name: NEED_NAMES[need], lost: mood.needs[i], most: NEED_WEIGHTS[need] })),
    complaints: FACTORS.map(({ complaint }, i) => ({
      text: complaint[0].toUpperCase() + complaint.slice(1),
      share: bothered[i] / Math.max(1, people.count),
      points: lost[i] / Math.max(1, bothered[i]),
    }))
      .filter(({ share }) => share >= 0.02)
      .sort((a, b) => b.share * b.points - a.share * a.points)
      .slice(0, 6),
    rival: state.rival && { name: state.rival.name, topic: NEED_NAMES[state.rival.campaign].toLowerCase(), about: personalityOf(state.rival).about, style: personalityOf(state.rival).style },
    daysToElection: nextElection(w.day) - w.day,
  };
}

export interface NewsReport {
  /** Newest first. */
  items: NewsItem[];
  /** Newspapers, newest first. */
  editions: Edition[];
  history: { day: number; population: number; happiness: number; support: number; unemployment: number; rent: number; wage: number }[];
}

export function newsReport(w: World): NewsReport {
  return {
    items: [...w.state.news].reverse(),
    editions: [...w.state.editions].reverse(),
    history: thin(w.state.history).map(({ day, population, happiness, support, unemployment, rent, wage }) => ({ day, population, happiness, support, unemployment, rent, wage })),
  };
}

export type OverlayKind = Need | 'support';

/** One number per tile for a map view: 0 is nothing to show, 1 is fine, 255 is as bad as it gets. */
export function overlay(w: World, kind: OverlayKind): Uint8Array {
  const { people, households, maps, roads, city } = w;
  const out = new Uint8Array(city.built.length);
  const paint = (tile: number, trouble: number) => (out[tile] = 1 + Math.round(Math.min(1, Math.max(0, trouble)) * 254));
  if (kind === 'air') {
    for (let tile = 0; tile < out.length; tile++) if (maps.smoke[tile] > 0.05) paint(tile, maps.smoke[tile] / BALANCE.mood.badSmoke);
  }
  if (kind === 'safety') {
    const { noHelpMinutes, goodMinutes } = BALANCE.mood;
    for (const tile of roads.tiles) {
      const minutes = (maps.minutesFor('fire', tile) + maps.minutesFor('police', tile) + maps.minutesFor('clinic', tile)) / 3;
      paint(tile, (minutes - goodMinutes) / (noHelpMinutes - goodMinutes));
    }
  }
  if (kind === 'commute') {
    for (const tile of roads.tiles) paint(tile, (roads.slowdown(tile) - 1 + roads.busy[tile] / BALANCE.travel.roadCapacity / 4) / 2);
  }
  // Homes are colored by how the people inside feel.
  const total = new Float32Array(out.length);
  const living = new Uint16Array(out.length);
  const need = kind === 'support' ? -1 : NEEDS.indexOf(kind);
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    const home = households.home[people.household[r]];
    if (home === -1) continue;
    if (need === -1) {
      if (!people.isAdult(r)) continue;
      total[home] += (85 - people.support[r]) / 60;
    } else {
      let points = 0;
      for (let i = 0; i < FACTOR_COUNT; i++) if (NEED_OF[i] === need) points += people.factors[r * FACTOR_COUNT + i];
      total[home] += points / (BALANCE.happinessWeights[NEEDS[need]] * 0.7);
    }
    living[home]++;
  }
  for (const home of w.places.of(Built.Homes)) if (living[home] > 0) paint(home, total[home] / living[home]);
  return out;
}

/** At most about 120 days, evenly spaced, always with the newest. */
export function thin<T>(history: T[], most = 120): T[] {
  const every = Math.ceil(history.length / most);
  return history.filter((_, i) => (history.length - 1 - i) % every === 0);
}

export const FUNDING_RANGE = [BALANCE.money.minFunding, BALANCE.money.maxFunding] as const;
export { DEPARTMENTS };
