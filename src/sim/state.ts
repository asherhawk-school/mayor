import { BALANCE } from '../config/balance.ts';
import type { OpenDilemma, Secret } from './dilemmas.ts';
import type { Edition, PaperNotes } from './paper.ts';
import type { Fire, Protest } from './trouble.ts';
import type { LawInForce } from './laws.ts';
import type { MayorPromise } from './promises.ts';
import type { ElectionResult, Poll, Rival } from './elections.ts';

/** Every kind of money that goes in or out of the city's account. Each dollar belongs to exactly one. */
export const LINES = {
  incomeTax: 'Income tax',
  businessTax: 'Business tax',
  fees: 'Fees and fares',
  grants: 'Grants',
  loans: 'Loans',
  building: 'Building',
  roads: 'Roads and lights',
  parks: 'Parks',
  police: 'Police',
  fire: 'Fire',
  clinics: 'Clinics',
  schools: 'Schools',
  buses: 'Buses',
  laws: 'Cost of laws',
  admin: 'Water, trash, and staff',
  interest: 'Loan interest',
  events: 'Events',
} as const;
export type Line = keyof typeof LINES;
export type Lines = Partial<Record<Line, number>>;

export const DEPARTMENTS = ['police', 'fire', 'clinics', 'schools', 'parks', 'roads'] as const;
export type Department = (typeof DEPARTMENTS)[number];

export type Tone = 'good' | 'bad' | 'plain';

/** Something worth telling the player about. */
export interface NewsItem {
  id: number;
  day: number;
  text: string;
  tone: Tone;
  /** Where it happened, if it happened somewhere. */
  tile?: number;
  /** For things that go wrong: what caused it, and the day people were first warned. */
  kind?: 'fire' | 'crime' | 'protest' | 'scandal' | 'ad';
  why?: string[];
  warnedOn?: number;
}

/** One finished day in the city's history. `opening` plus every line equals `closing`. */
export interface DayRecord {
  day: number;
  opening: number;
  closing: number;
  lines: Lines;
  population: number;
  /** Share of working-age people without a job, 0 to 1. */
  unemployment: number;
  rent: number;
  wage: number;
  /** Share of homes that are empty. */
  vacancy: number;
  happiness: number;
  support: number;
}

export interface Finances {
  incomeTax: number;
  businessTax: number;
  funding: Record<Department, number>;
  owed: number;
  /** Today's account, still being filled in. */
  opening: number;
  today: Lines;
  /** Days in a row that ended deep in debt. */
  badDays: number;
}

/** Saved with the city exactly as it is, so it can hold only plain values, lists, and objects. */
export interface WorldState {
  money: Finances;
  history: DayRecord[];
  /** Typical daily rent for one home. Each building moves toward it. */
  rentLevel: number;
  /** The most people the city has ever had. Decides what is unlocked. */
  peak: number;
  /** Why the game ended, or null while it is going. */
  over: 'broke' | 'voted out' | null;
  /** True once the city has reached the goal. The game goes on after that. */
  reachedGoal: boolean;
  /** The day the mayor last did anything at all. */
  lastActed: number;
  /** Yesterday's taxes, to notice changes. */
  lastTaxes: number;
  rival: Rival | null;
  polls: Poll[];
  elections: ElectionResult[];
  /** The city's biggest complaint, how long it has been the biggest, and when people last grumbled that nothing was done. */
  problem: { factor: number; since: number; complained: number };
  laws: LawInForce[];
  promises: MayorPromise[];
  lastSpeech: number;
  news: NewsItem[];
  /** How many news items there have ever been. */
  newsCount: number;
  /** The day each risk was first pointed out, by kind and neighborhood, such as "fire 12". */
  warned: Record<string, number>;
  fires: Fire[];
  protests: Protest[];
  angryDays: Record<number, number>;
  dilemma: OpenDilemma | null;
  dilemmasSeen: string[];
  lastDilemma: number;
  secrets: Secret[];
  camerasUntil: number;
  /** How far the player is through the tutorial goals, what they have opened, and whether goals are hidden. */
  goal: number;
  seen: string[];
  goalsOff: boolean;
  editions: Edition[];
  paperNotes: PaperNotes | null;
}

export function newState(money: number): WorldState {
  return {
    money: {
      incomeTax: BALANCE.money.startTax,
      businessTax: BALANCE.money.startTax,
      funding: { police: 1, fire: 1, clinics: 1, schools: 1, parks: 1, roads: 1 },
      owed: 0,
      opening: money,
      today: {},
      badDays: 0,
    },
    history: [],
    rentLevel: BALANCE.rent.start,
    peak: 0,
    over: null,
    reachedGoal: false,
    lastActed: 0,
    lastTaxes: BALANCE.money.startTax,
    rival: null,
    polls: [],
    elections: [],
    problem: { factor: 0, since: 0, complained: 0 },
    laws: [],
    promises: [],
    lastSpeech: -99,
    news: [],
    newsCount: 0,
    warned: {},
    fires: [],
    protests: [],
    angryDays: {},
    dilemma: null,
    dilemmasSeen: [],
    lastDilemma: 0,
    secrets: [],
    camerasUntil: -1,
    goal: 0,
    seen: [],
    goalsOff: false,
    editions: [],
    paperNotes: null,
  };
}
