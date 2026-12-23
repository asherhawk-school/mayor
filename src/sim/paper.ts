import { BALANCE } from '../config/balance.ts';
import { LAWS } from '../config/laws.ts';
import { FACTORS, FACTOR_COUNT, type FactorId } from './factors.ts';
import { hash2 } from './rng.ts';
import { roleOf } from './describe.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

/** One issue of the city newspaper. Everything in it really happened. */
export interface Edition {
  /** The first and last day it covers. */
  from: number;
  day: number;
  headline: string;
  lead: string;
  stories: string[];
  quote: { text: string; who: string } | null;
}

/** How things stood when the last issue came out. The next one reports what changed. */
export interface PaperNotes {
  day: number;
  people: number;
  money: number;
  happiness: number;
  counts: number[];
  taxes: number[];
  laws: string[];
  newsCount: number;
}

const { paper: rules } = BALANCE;

export function takeNotes(w: World): PaperNotes {
  const { state, city, people, mood } = w;
  const counts = Array(12).fill(0) as number[];
  for (const kind of city.built) counts[kind]++;
  return {
    day: w.day,
    people: people.count,
    money: city.money,
    happiness: mood.happiness,
    counts,
    taxes: [state.money.incomeTax, state.money.businessTax],
    laws: state.laws.map(({ id }) => id),
    newsCount: state.newsCount,
  };
}

const number = (value: number) => Math.round(value).toLocaleString('en-US');
const percent = (share: number) => `${Math.round(share * 100)}%`;
const several = (amount: number, one: string, many = `${one}s`) => `${amount === 1 ? 'a' : number(amount)} ${amount === 1 ? one : many}`;
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Call once a day. Prints a new issue when it is time. */
export function paperDay(w: World): void {
  const { state } = w;
  state.paperNotes ??= takeNotes(w);
  if (w.day - state.paperNotes.day < rules.daysBetween) return;
  state.editions.push(write(w, state.paperNotes));
  if (state.editions.length > rules.kept) state.editions.shift();
  state.paperNotes = takeNotes(w);
}

interface Story {
  /** The most important one becomes the headline. */
  weight: number;
  headline: string;
  text: string;
}

function write(w: World, before: PaperNotes): Edition {
  const { state, city } = w;
  const now = takeNotes(w);
  const stories: Story[] = [];
  const add = (weight: number, headline: string, text: string) => stories.push({ weight, headline, text });

  const gained = now.people - before.people;
  const milestone = [...BALANCE.growthSteps, 100, 500, 750, 1_500, 2_000, 3_000, 4_000].filter((size) => before.people < size && now.people >= size).sort((a, b) => b - a)[0];
  if (milestone) add(90, `${city.name} reaches ${number(milestone)}`, `${number(now.people)} people now call ${city.name} home, up from ${number(before.people)}.`);
  else if (gained >= Math.max(5, before.people * 0.06)) add(45, 'New neighbors keep coming', `The city grew by ${number(gained)} people, to ${number(now.people)}.`);
  else if (gained <= -Math.max(4, before.people * 0.03)) add(70, 'Families are leaving', `${number(-gained)} fewer people live here than at the last count. ${capital(FACTORS[w.mood.worst].complaint)} is the main reason people give.`);
  else add(5, `A quiet season in ${city.name}`, `The city has ${number(now.people)} people, about the same as before.`);

  // What the mayor built or tore down.
  const names: [number, string, string][] = [
    [Built.Park, 'park', 'parks'],
    [Built.FireStation, 'fire station', 'fire stations'],
    [Built.PoliceStation, 'police station', 'police stations'],
    [Built.Clinic, 'clinic', 'clinics'],
    [Built.School, 'school', 'schools'],
    [Built.BusStop, 'bus stop', 'bus stops'],
  ];
  const opened = names.flatMap(([kind, one, many]) => {
    const added = now.counts[kind] - before.counts[kind];
    return added > 0 ? [{ text: several(added, one, many), one, isStation: kind !== Built.Park && kind !== Built.BusStop }] : [];
  });
  if (opened.length > 0) {
    const list = opened.map(({ text }) => text);
    const all = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
    const station = opened.find(({ isStation }) => isStation);
    add(station ? 55 : 30, station ? `Mayor opens ${station.text}` : `Mayor adds ${opened[0].text}`, `The mayor opened ${all}.`);
  }
  const roads = now.counts[Built.Road] - before.counts[Built.Road];
  const zones = [Built.Homes, Built.Shops, Built.Industry].reduce((sum, kind) => sum + now.counts[kind] - before.counts[kind], 0);
  if (roads >= 6 || zones >= 12) add(18, 'City Hall opens new land', `Crews added ${number(Math.max(0, roads))} tiles of road, and City Hall marked ${number(Math.max(0, zones))} new lots.`);

  const [income, business] = now.taxes.map((rate, i) => rate - before.taxes[i]);
  if (Math.abs(income) >= 0.005) add(50, `Mayor ${income > 0 ? 'raises' : 'cuts'} income tax`, `Income tax went from ${percent(before.taxes[0])} to ${percent(now.taxes[0])}.`);
  if (Math.abs(business) >= 0.005) add(40, `Mayor ${business > 0 ? 'raises' : 'cuts'} business tax`, `Business tax went from ${percent(before.taxes[1])} to ${percent(now.taxes[1])}.`);
  const lawName = (id: string) => LAWS.find((law) => law.id === id)?.name ?? id;
  for (const id of now.laws.filter((law) => !before.laws.includes(law))) add(60, `New law: ${lawName(id).toLowerCase()}`, `The mayor passed a law: ${lawName(id).toLowerCase()}.`);
  for (const id of before.laws.filter((law) => !now.laws.includes(law))) add(48, `Mayor ends ${lawName(id).toLowerCase()}`, `One law is gone: ${lawName(id).toLowerCase()}.`);
  for (const promise of state.promises) {
    if (promise.status === 'broken' && promise.due > before.day && promise.due <= now.day) add(85, 'Mayor breaks a promise', `The deadline has passed for "${promise.text}". It did not happen.`);
    if (promise.status === 'kept' && promise.due > before.day - 60 && news(w, before, 'promise').length > 0) add(62, 'Mayor keeps a promise', `"${promise.text}" is done.`);
  }

  // Trouble.
  const lost = news(w, before, 'burned down').length;
  const fires = news(w, before, 'fire broke out').length;
  if (fires > 0) add(lost > 0 ? 76 : 44, lost > 1 ? `Fires destroy ${number(lost)} buildings` : lost === 1 ? 'Fire destroys a building' : 'Crews stop a fire', `${capital(several(fires, 'fire'))} broke out. ${lost === 0 ? 'Every building was saved.' : `${capital(several(lost, 'building'))} burned down.`}`);
  const robberies = news(w, before, 'robbed').length;
  if (robberies > 0) add(40 + robberies * 4, robberies > 2 ? 'Robberies worry the city' : 'Thieves strike', `Police counted ${several(robberies, 'robbery', 'robberies')}.`);
  const protest = news(w, before, 'blocking a road')[0];
  if (protest) add(80, 'Protesters block a road', protest.text);
  if (state.problem.complained > before.day) {
    const { complaint } = FACTORS[state.problem.factor];
    add(58, `City Hall silent on ${complaint}`, `People say the mayor has done nothing about ${complaint}. The average person gives the mayor ${number(w.mood.support)} out of 100.`);
  }
  const scandal = news(w, before, 'Scandal: ')[0];
  if (scandal) add(100, 'Scandal at City Hall', scandal.text.replace('Scandal: the', 'The'));
  const admitted = news(w, before, 'You admitted that you ')[0];
  if (admitted) add(82, 'Mayor comes clean', admitted.text.replace('You admitted that you ', 'The mayor admitted a secret: they '));

  const election = state.elections.at(-1);
  if (election && election.day > before.day) {
    const share = election.votesFor / Math.max(1, election.votesFor + election.votesAgainst);
    add(120, election.won ? 'Voters keep the mayor' : `${election.rival.name} wins`, `The mayor got ${percent(share)} of the vote against ${election.rival.name}.`);
  }
  if (now.money < 0 && before.money >= 0) add(65, 'City Hall is out of money', `The city is ${`$${number(-now.money)}`} in the red.`);
  const mood = now.happiness - before.happiness;
  if (Math.abs(mood) >= 4) add(25, mood > 0 ? 'Spirits rise' : 'The mood turns sour', `Average happiness went ${mood > 0 ? 'up' : 'down'} from ${number(before.happiness)} to ${number(now.happiness)}.`);

  stories.sort((a, b) => b.weight - a.weight);
  const [lead, ...others] = stories;
  return { from: before.day, day: now.day, headline: lead.headline, lead: lead.text, stories: others.slice(0, 4).map(({ text }) => text), quote: quote(w) };
}

function news(w: World, before: PaperNotes, words: string) {
  return w.state.news.filter(({ id, text }) => id > before.newsCount && text.includes(words));
}

/** Someone chosen at random says what they think, based on their real situation. */
function quote(w: World): Edition['quote'] {
  const { people, city, day } = w;
  const adults: number[] = [];
  for (let r = 0; r < people.top; r++) if (people.alive[r] && people.isAdult(r)) adults.push(r);
  if (adults.length === 0) return null;
  const r = adults[Math.floor(hash2(city.seed, day, 77) * adults.length)];
  let worst = 0;
  for (let i = 0; i < FACTOR_COUNT; i++) if (people.factors[r * FACTOR_COUNT + i] > people.factors[r * FACTOR_COUNT + worst]) worst = i;
  const text = people.factors[r * FACTOR_COUNT + worst] >= 2.5 ? COMPLAINTS[FACTORS[worst].id] : 'I like it here. I hope it stays this way.';
  return { text, who: `${people.name(r)}, ${lowerRole(roleOf(w, r))}` };
}

const lowerRole = (role: string) => role[0].toLowerCase() + role.slice(1);

const COMPLAINTS: Record<FactorId, string> = {
  noHome: 'I need a place to live. Nothing else matters until then.',
  rent: 'Rent day comes, and most of my pay is gone.',
  crowding: 'We have too many people in too few rooms.',
  noise: 'I have not slept through the night in weeks.',
  repairs: 'The roof leaks, and my landlord does not call back.',
  noJob: 'I ask everywhere. Nobody is hiring.',
  lowPay: 'I work all day, and the money still runs out.',
  taxes: 'I look at my pay after taxes and want to cry.',
  broke: 'There is nothing left in my account.',
  noSchool: 'The kids need a better school than this.',
  crime: 'I do not walk home alone at night anymore.',
  fire: 'If my home caught fire, who would come in time?',
  police: 'I called the police. I am still waiting.',
  clinic: 'The closest clinic is much too far when you are sick.',
  distance: 'Half my day is the trip to work and back.',
  jams: 'I could have walked faster than that traffic.',
  parking: 'Just getting around costs me a fortune.',
  parks: 'There is nowhere to sit on some grass.',
  shops: 'I have to cross town to buy bread.',
  friends: 'I do not know anybody here yet.',
  quietNights: 'Everything closes, and then there is nothing to do.',
  patrols: 'I feel watched on my own street.',
  smoke: 'I air out the house and regret it at once. That smoke.',
  fumes: 'My street smells like engines all day.',
};
