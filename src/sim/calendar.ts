import { BALANCE } from '../config/balance.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const { daysPerYear, minutesPerStep, yearsPerElection, startMonth } = BALANCE.time;
const STEPS_PER_DAY = (24 * 60) / minutesPerStep;

/** One game day stands for one month. */
export function monthName(day: number): string {
  return MONTHS[(((day + startMonth) % daysPerYear) + daysPerYear) % daysPerYear];
}

export function yearOf(day: number): number {
  return Math.floor((day + startMonth) / daysPerYear) + 1;
}

export function dateText(day: number): string {
  return `${monthName(day)}, year ${yearOf(day)}`;
}

export function clockText(step: number): string {
  const minutes = Math.floor(step % STEPS_PER_DAY) * minutesPerStep;
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** The step a new city begins on. */
export const FIRST_STEP = (BALANCE.time.startHour * 60) / minutesPerStep;

export const DAYS_PER_TERM = daysPerYear * yearsPerElection;

/** The day of the next election, which can be today. */
export function nextElection(day: number): number {
  return Math.max(1, Math.ceil(day / DAYS_PER_TERM)) * DAYS_PER_TERM;
}
