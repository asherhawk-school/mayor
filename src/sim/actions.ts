import { BALANCE } from '../config/balance.ts';
import { book, borrowLimit, clamp } from './economy.ts';
import type { Department } from './state.ts';
import type { World } from './world.ts';

const { money } = BALANCE;

/** Everything a mayor can do besides building. The page and the balance bots both use this. */
export type Action =
  | { do: 'tax'; which: 'incomeTax' | 'businessTax'; rate: number }
  | { do: 'fund'; department: Department; level: number }
  | { do: 'borrow'; amount: number }
  | { do: 'repay'; amount: number };

/** Returns why it could not be done, or null when it worked. */
export function perform(w: World, action: Action): string | null {
  const { state } = w;
  if (state.over) return 'The game is over.';
  state.lastActed = w.day;
  switch (action.do) {
    case 'tax':
      if (!Number.isFinite(action.rate)) return 'That is not a tax rate.';
      state.money[action.which] = clamp(Math.round(action.rate * 100) / 100, 0, money.maxTax);
      return null;
    case 'fund':
      if (!Number.isFinite(action.level) || !(action.department in state.money.funding)) return 'That is not a budget.';
      state.money.funding[action.department] = clamp(Math.round(action.level * 100) / 100, money.minFunding, money.maxFunding);
      return null;
    case 'borrow': {
      const amount = Math.round(action.amount);
      if (!(amount > 0)) return 'Choose an amount to borrow.';
      if (state.money.owed + amount > borrowLimit(w)) return 'The bank will not lend you that much yet.';
      state.money.owed += amount;
      book(w, 'loans', amount);
      return null;
    }
    case 'repay': {
      const amount = Math.min(Math.round(action.amount), state.money.owed);
      if (!(amount > 0)) return 'You do not owe anything.';
      if (amount > w.city.money) return 'You do not have enough money to pay that back.';
      state.money.owed -= amount;
      book(w, 'loans', -amount);
      return null;
    }
  }
}
