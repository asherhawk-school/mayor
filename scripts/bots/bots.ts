import { perform } from '../../src/sim/actions.ts';
import { bills, borrowLimit } from '../../src/sim/economy.ts';
import { FACTORS, FACTOR_COUNT, type FactorId } from '../../src/sim/factors.ts';
import type { LawId } from '../../src/config/laws.ts';
import { Built } from '../../src/sim/tiles.ts';
import type { World } from '../../src/sim/world.ts';
import { Planner, zoneAsNeeded } from './planner.ts';

/** A simple mayor. Called once per game day. */
export type Bot = (w: World) => void;
export type BotName = keyof typeof BOTS;

/** Never touches anything. */
function nothing(): Bot {
  return () => {};
}

/** Buys whatever it can, whether the city needs it or not, and borrows when the money runs out. */
function spender(w: World): Bot {
  const planner = new Planner(w);
  const wishes = ['park', 'police', 'fire', 'clinic', 'school', 'bus'] as const;
  return () => {
    zoneAsNeeded(w, planner, 0);
    if (w.city.money < 9_000 && w.state.money.owed + 10_000 <= borrowLimit(w)) perform(w, { do: 'borrow', amount: 10_000 });
    for (let i = 0; i < 6; i++) {
      const wish = w.dice.pick(wishes);
      // Ignores what is already there, so it builds the same things over and over.
      planner.place(wish, 3 + w.dice.below(3));
    }
    for (const department of ['police', 'fire', 'clinics', 'schools', 'parks', 'roads'] as const) perform(w, { do: 'fund', department, level: 1.5 });
  };
}

/** Sets both taxes as high as they go and otherwise runs a normal city. */
function taxer(w: World): Bot {
  const planner = new Planner(w);
  return () => {
    perform(w, { do: 'tax', which: 'incomeTax', rate: 0.2 });
    perform(w, { do: 'tax', which: 'businessTax', rate: 0.2 });
    zoneAsNeeded(w, planner, 8_000);
  };
}

/** Looks at what people complain about most and does something about it. */
function fixer(w: World): Bot {
  const planner = new Planner(w);
  const triedOn = new Map<FactorId, number>();
  return () => {
    zoneAsNeeded(w, planner, 6_000);
    const income = dailyIncome(w);
    for (const id of complaints(w).slice(0, 4)) {
      if (w.day - (triedOn.get(id) ?? -99) < 3) continue;
      if (fix(w, planner, id, income)) triedOn.set(id, w.day);
    }
    // Keeps the city out of debt, and shares the money when there is plenty.
    if (w.city.money < 4_000 && income < 0) perform(w, { do: 'tax', which: 'incomeTax', rate: w.state.money.incomeTax + 0.01 });
    if (w.city.money < 1_000) perform(w, { do: 'borrow', amount: 10_000 });
    if (w.state.money.owed > 0 && w.city.money > 25_000) perform(w, { do: 'repay', amount: 10_000 });
  };
}

export const BOTS = { nothing, spender, taxer, fixer } as const satisfies Record<string, (w: World) => Bot>;

/** What the city takes in on a normal day, minus its bills. */
export function dailyIncome(w: World): number {
  const last = w.state.history.at(-1);
  if (!last) return 0;
  const income = (last.lines.incomeTax ?? 0) + (last.lines.businessTax ?? 0) + (last.lines.fees ?? 0);
  return income - bills(w).reduce((sum, { cost }) => sum + cost, 0);
}

/** Every complaint that costs adults something, biggest first. */
export function complaints(w: World): FactorId[] {
  const { people } = w;
  const totals = FACTORS.map(() => 0);
  let adults = 0;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    adults++;
    for (let i = 0; i < FACTOR_COUNT; i++) totals[i] += people.factors[r * FACTOR_COUNT + i];
  }
  return FACTORS.map((factor, i) => ({ id: factor.id, lost: totals[i] / Math.max(1, adults) }))
    .filter(({ lost }) => lost > 0.35)
    .sort((a, b) => b.lost - a.lost)
    .map(({ id }) => id);
}

function fix(w: World, planner: Planner, id: FactorId, income: number): boolean {
  const { money } = w.city;
  const canAfford = (cost: number, daily: number) => money > cost + 5_000 && income - daily > -150;
  const pass = (law: LawId) => !w.state.laws.some(({ id }) => id === law) && perform(w, { do: 'law', id: law, on: true, areas: null }) === null;
  switch (id) {
    case 'noJob':
      return planner.emptyLots(Built.Industry) < 4 && planner.expand('industry', 3_000);
    case 'rent':
    case 'noHome':
      return (planner.emptyLots(Built.Homes) < 14 && planner.expand('homes', 5_000)) || pass('fastPermits');
    case 'shops':
      return planner.emptyLots(Built.Shops) < 6 && planner.expand('shops', 3_000);
    case 'parks':
      return canAfford(500, 15) && planner.place('park', 6);
    case 'fire':
      return canAfford(5_000, 120) && planner.place('fire', 12);
    case 'police':
    case 'crime':
      return canAfford(6_000, 150) && planner.place('police', 12);
    case 'clinic':
      return canAfford(6_000, 120) && planner.place('clinic', 12);
    case 'noSchool':
      return canAfford(8_000, 150) && planner.place('school', 14);
    case 'distance':
      return canAfford(1_500, 40) && planner.place('bus', 5);
    case 'jams':
      return (canAfford(1_500, 40) && planner.place('bus', 5)) || pass('parkingFees');
    case 'fumes':
      return pass('truckBan');
    case 'smoke':
      return pass('cleanFactories');
    case 'taxes':
    case 'broke':
      return income > 600 && money > 30_000 && perform(w, { do: 'tax', which: 'incomeTax', rate: w.state.money.incomeTax - 0.01 }) === null;
    default:
      return false;
  }
}
