import { BALANCE } from '../config/balance.ts';
import { DILEMMAS, type Choice, type Dilemma } from '../config/dilemmas.ts';
import { FACTORS } from './factors.ts';
import { remember, rememberAll } from './memories.ts';
import { areaName } from './names.ts';
import { Built } from './tiles.ts';
import { endProtest } from './trouble.ts';
import { book } from './economy.ts';
import type { World } from './world.ts';

const { dilemmas: rules } = BALANCE;

/** A card waiting for the mayor's answer. */
export interface OpenDilemma {
  id: string;
  day: number;
  area: number;
}

/** Something the mayor did that nobody knows about yet. */
export interface Secret {
  id: number;
  text: string;
  points: number;
  since: number;
  /** The day a reporter publishes it. */
  leaksOn: number;
  status: 'hidden' | 'told' | 'leaked';
}

export interface DilemmaView {
  id: string;
  title: string;
  text: string;
  choices: { label: string; hint: string }[];
  daysLeft: number;
}

function cardOf(id: string): Dilemma {
  return DILEMMAS.find((card) => card.id === id)!;
}

/** Bigger cities deal in bigger sums. */
function moneyOf(w: World, choice: Choice): number {
  const scale = Math.max(0.35, w.people.count / 1000) ** 0.7;
  return Math.round(((choice.money ?? 0) * scale) / 100) * 100;
}

export function raiseDilemma(w: World, id: string, area: number): void {
  // A protest is more urgent than anything else on the desk.
  if (w.state.dilemma && id !== 'protest') return;
  w.state.dilemma = { id, day: w.day, area };
}

/** Once a day: new cards, cards that were never answered, and secrets that come out. */
export function dilemmaDay(w: World): void {
  const { state, day, dice, people } = w;
  if (state.dilemma && day - state.dilemma.day >= (state.dilemma.id === 'protest' ? 1 : rules.daysToAnswer)) choose(w, cardOf(state.dilemma.id).otherwise);
  if (!state.dilemma && day >= rules.firstDay && day - state.lastDilemma >= rules.daysBetween && dice.chance(rules.chance)) {
    const options = DILEMMAS.filter(
      ({ id, special, minPeople }) => !special && people.count >= minPeople && !state.dilemmasSeen.slice(-3).includes(id) && (id !== 'leak' || w.places.of(Built.Industry).length > 0),
    );
    if (options.length > 0) {
      const { id } = dice.pick(options);
      const factories = w.places.of(Built.Industry);
      const homes = w.places.of(Built.Homes);
      const near = id === 'leak' ? closestHome(w, dice.pick(factories), homes) : (homes[0] ?? 0);
      state.lastDilemma = day;
      state.dilemmasSeen.push(id);
      raiseDilemma(w, id, w.maps.areaOf(near));
    }
  }
  for (const secret of state.secrets) {
    if (secret.status !== 'hidden') continue;
    if (day === secret.leaksOn - rules.rumorDays) w.tell('A reporter is asking questions at City Hall about something you did. You can still come clean.', 'bad');
    if (day < secret.leaksOn) continue;
    secret.status = 'leaked';
    rememberAll(w, 'scandal', secret.points, secret.id);
    w.report('scandal', `Scandal: the mayor ${secret.text}.`, undefined, [`You chose this on day ${secret.since + 1} and kept it secret`], secret.leaksOn - rules.rumorDays);
  }
}

function closestHome(w: World, tile: number, homes: number[]): number {
  return homes.reduce((best, home) => (w.distance(home, tile) < w.distance(best, tile) ? home : best), homes[0] ?? tile);
}

/** Answers the open card. Returns why it cannot be done, or null. */
export function choose(w: World, index: number): string | null {
  const { state, city, dice } = w;
  const open = state.dilemma;
  const choice = open && cardOf(open.id).choices[index];
  if (!open || !choice) return 'There is nothing to decide right now.';
  const money = moneyOf(w, choice);
  if (money < 0 && city.money + money < BALANCE.money.bankruptBelow) return 'The city cannot pay for that.';
  state.dilemma = null;
  if (money !== 0) book(w, 'events', money);
  if (choice.support) {
    const isLocal = open.id === 'protest' || open.id === 'leak';
    const kind = open.id === 'protest' ? (choice.support > 0 ? 'heard' : 'policed') : open.id === 'donor' ? 'niceAds' : 'cleanedUp';
    for (let r = 0; r < w.people.top; r++) {
      if (!w.people.alive[r] || !w.people.isAdult(r)) continue;
      const home = w.households.home[w.people.household[r]];
      if (!isLocal || (home !== -1 && w.maps.areaOf(home) === open.area)) remember(w, r, kind, choice.support);
    }
  }
  if (choice.effect === 'cameras') state.camerasUntil = w.day + rules.cameraDays;
  if (choice.effect === 'endProtest') for (const protest of state.protests.filter(({ area }) => area === open.area)) endProtest(w, protest);
  if (choice.secret) {
    // Not every secret comes out.
    const comesOut = dice.chance(rules.leakChance);
    const leaksOn = comesOut ? w.day + rules.leastSecretDays + dice.below(rules.moreSecretDays) : Infinity;
    state.secrets.push({ id: state.secrets.length, ...choice.secret, since: w.day, leaksOn, status: 'hidden' });
  }
  return null;
}

/** Telling people yourself hurts much less than being caught. */
export function comeClean(w: World, id: number): string | null {
  const secret = w.state.secrets.find((other) => other.id === id);
  if (!secret || secret.status !== 'hidden') return 'There is nothing left to admit.';
  secret.status = 'told';
  rememberAll(w, 'confessed', secret.points * rules.confessShare, secret.id);
  w.tell(`You admitted that you ${secret.text}.`);
  return null;
}

export function dilemmaView(w: World): DilemmaView | null {
  const open = w.state.dilemma;
  if (!open) return null;
  const card = cardOf(open.id);
  const dollars = (amount: number) => `$${Math.abs(amount).toLocaleString('en-US')}`;
  const priced = card.choices.find(({ money }) => money);
  const about = w.state.protests.find(({ area }) => area === open.area)?.about ?? w.mood.worst;
  return {
    id: `${open.id}-${open.day}`,
    title: card.title,
    text: card.text.replace('{area}', areaName(w.city.seed, open.area)).replace('{problem}', FACTORS[about].complaint).replace('{money}', priced ? dollars(moneyOf(w, priced)) : ''),
    choices: card.choices.map((choice) => {
      const money = moneyOf(w, choice);
      return { label: choice.label, hint: `${money === 0 ? '' : money > 0 ? `The city gets ${dollars(money)}. ` : `Costs ${dollars(money)}. `}${choice.hint}` };
    }),
    daysLeft: open.day + (open.id === 'protest' ? 1 : rules.daysToAnswer) - w.day,
  };
}
