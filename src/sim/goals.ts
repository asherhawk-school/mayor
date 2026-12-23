import { BALANCE } from '../config/balance.ts';
import { FIRST_STEP } from './calendar.ts';
import { borrowLimit, orders } from './economy.ts';
import { FACTORS } from './factors.ts';
import type { Tool } from './stroke.ts';
import { Built, isZone } from './tiles.ts';
import type { World } from './world.ts';

const { goals: rules, unlockAt } = BALANCE;

/** What the page shows about the goal the player is on. */
export interface GoalView {
  /** Counts from 1. */
  number: number;
  of: number;
  title: string;
  /** How to do it, or what is in the way right now. */
  how: string;
  /** The tool to use next, so the page can point at it. */
  tool: Tool | null;
}

export interface Advice {
  text: string;
  tool: Tool | null;
}

interface Goal {
  title: string;
  how(w: World): Advice;
  done(w: World): boolean;
}

const say = (text: string, tool: Tool | null = null) => () => ({ text, tool });

/** Small steps that teach the game by playing it. Each one can be finished in any order, but they are shown one at a time. */
const GOALS: Goal[] = [
  {
    title: 'Start the clock',
    how: (w) =>
      w.state.peak > 0
        ? { text: 'Press 1x at the top of the screen, or tap Space. People will wake up and go to work.', tool: null }
        : { text: 'Nobody lives here yet. Mark land for homes, and for shops or industry, along the same road. Then press 1x. The first families come at midnight.', tool: 'homes' },
    done: (w) => w.state.peak > 0 && w.step >= FIRST_STEP + 3,
  },
  {
    title: 'Meet someone',
    how: say('Click a house, then click a name. Or click anyone you see on the street. You will see who they are and exactly why they feel the way they do.'),
    done: (w) => w.state.seen.includes('person'),
  },
  {
    title: 'Make room for jobs',
    how: (w) => ({
      text: `Some people here have no work. Pick Industry and mark ${rules.jobLots} tiles that touch a road. A company will build there within a day or two.${soFar(usable(w, Built.Industry) - 1, rules.jobLots)}`,
      tool: 'industry',
    }),
    done: (w) => usable(w, Built.Industry) > rules.jobLots,
  },
  {
    title: 'Make room for homes',
    how: (w) => ({
      text: `Draw a new road that joins the old one. Then pick Homes and mark ${rules.homeLots} tiles along it. Land that touches no road stays empty.${soFar(usable(w, Built.Homes) - 10, rules.homeLots)}`,
      tool: w.roads.tiles.length < rules.firstRoads ? 'road' : 'homes',
    }),
    done: (w) => usable(w, Built.Homes) >= 10 + rules.homeLots,
  },
  {
    title: 'Build a park',
    how: say('Everyone needs some fun. Pick Park and click one tile close to the homes.', 'park'),
    done: (w) => w.places.of(Built.Park).length > 0,
  },
  {
    title: 'Look at the money',
    how: say('Open Budget. The Yesterday list shows what came in and what went out. Parks, roads, and stations cost money every day.'),
    done: (w) => w.state.seen.includes('budget'),
  },
  ...rules.sizes.map((size): Goal => ({ title: `Grow to ${size} people`, how: advice, done: (w) => w.state.peak >= size })),
  {
    title: 'Get ready for fires',
    how: say('Your town is big enough to need help fast. Pick Fire and build a station near the homes. Police, clinics, and schools are open now too.', 'fire'),
    done: (w) => w.places.of(Built.FireStation).length > 0,
  },
  {
    title: 'Ask what people want',
    how: say('Open Mood to see the biggest complaints and what people think of you. Colors on the map show where the trouble is.'),
    done: (w) => w.state.seen.includes('mood'),
  },
  {
    title: 'Win your first election',
    how: (w) => ({ text: `The vote is on day ${BALANCE.time.daysPerYear * BALANCE.time.yearsPerElection}, and today is day ${w.day}. Fix the biggest complaints, and give a speech in City Hall. Only promise what you can finish.`, tool: null }),
    done: (w) => w.state.elections.some(({ won }) => won),
  },
];

const soFar = (done: number, wanted: number) => (done > 0 ? ` ${done} of ${wanted} touch a road so far.` : '');

/** Tiles zoned for something that touch a road, built on or not. */
function usable(w: World, kind: number): number {
  const { city, roads } = w;
  let count = 0;
  for (let tile = 0; tile < city.built.length; tile++) if (city.built[tile] === kind && roads.access(tile) !== -1) count++;
  return count;
}

/** Moves on past every goal that is done. Null once there are none left, or when the player has turned them off. */
export function goalView(w: World): GoalView | null {
  const { state } = w;
  if (state.goalsOff) return null;
  while (state.goal < GOALS.length && GOALS[state.goal].done(w)) state.goal++;
  const goal = GOALS[state.goal];
  if (!goal) return null;
  const { text, tool } = goal.how(w);
  return { number: state.goal + 1, of: GOALS.length, title: goal.title, how: text, tool };
}

/** What is holding the city back right now, most urgent first. Looks at the same numbers that builders and families do. */
export function advice(w: World): Advice {
  const { totals, city, places, roads, state } = w;
  if (!totals) return { text: 'Let a day go by to see what the town needs.', tool: null };
  const empty = { [Built.Homes]: 0, [Built.Shops]: 0, [Built.Industry]: 0 } as Record<number, number>;
  let cutOff = 0;
  for (let tile = 0; tile < city.built.length; tile++) {
    const kind = city.built[tile];
    if (!isZone(kind) || places.level[tile] > 0) continue;
    if (roads.access(tile) === -1) cutOff++;
    else empty[kind]++;
  }
  if (city.money < 600) {
    return state.money.owed + BALANCE.money.loanStep <= borrowLimit(w)
      ? { text: 'The city is out of money. Open Budget to take a loan or raise taxes a little.', tool: null }
      : { text: 'The city is out of money. Open Budget and raise taxes a little, or cut a department.', tool: null };
  }
  const labor = totals.workers + totals.jobless;
  const fewJobs = totals.openJobs < Math.max(4, labor * 0.06);
  if (fewJobs && empty[Built.Industry] < 2) return { text: 'There are not enough jobs, so few families want to come. Mark more land for Industry beside a road.', tool: 'industry' };
  if (totals.wantedSales > totals.shopRoom * 0.95 && empty[Built.Shops] < 2) return { text: 'The shops are full. Mark a few more tiles for Shops beside a road. They bring jobs too.', tool: 'shops' };
  if (empty[Built.Homes] < 4) return { text: 'Builders have run out of land for homes. Draw another road and mark more Homes along it.', tool: 'homes' };
  // A few back rows without a road are normal. It is only worth saying when most of the marked land is wasted.
  if (cutOff > 6 && cutOff > empty[Built.Homes] + empty[Built.Shops] + empty[Built.Industry]) return { text: `${cutOff} tiles you marked do not touch a road, so nobody can build on them. Draw a road next to them.`, tool: 'road' };
  if (w.mood.happiness < 58) return { text: `People are not happy enough to stay. The biggest problem is ${FACTORS[w.mood.worst].complaint}. Open Mood to see more.`, tool: null };
  if (places.of(Built.Park).length < w.people.count / 90) return { text: 'Families like parks. Add one near the newest homes while the town grows.', tool: 'park' };
  if (fewJobs && orders(w) <= BALANCE.growth.ordersToOpen) {
    let days = 1;
    while (days < 99 && orders(w, w.day + days) <= BALANCE.growth.ordersToOpen) days++;
    return { text: `Factories have few orders right now, so no new ones will open for about ${days === 1 ? 'a day' : `${days} days`}. Speed up time, or use the wait to build parks and pay back loans.`, tool: null };
  }
  if (fewJobs) return { text: 'Companies are building. Speed up time with 3x or 10x and keep some land ready.', tool: null };
  return { text: `The town has what it needs right now. Speed up time with 3x or 10x, and watch for new problems.${state.peak < unlockAt.fire ? ` Fire, police, clinics, and schools open at ${unlockAt.fire} people.` : ''}`, tool: null };
}
