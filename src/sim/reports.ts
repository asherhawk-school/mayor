import { BALANCE } from '../config/balance.ts';
import { averageRent, bills, borrowLimit, countUp, orders } from './economy.ts';
import { climate } from './growth.ts';
import { DEPARTMENTS, type Department, type Line, type Lines } from './state.ts';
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

/** At most about 120 days, evenly spaced, always with the newest. */
export function thin<T>(history: T[], most = 120): T[] {
  const every = Math.ceil(history.length / most);
  return history.filter((_, i) => (history.length - 1 - i) % every === 0);
}

export const FUNDING_RANGE = [BALANCE.money.minFunding, BALANCE.money.maxFunding] as const;
export { DEPARTMENTS };
