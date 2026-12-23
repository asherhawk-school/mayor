import { clockText } from './calendar.ts';
import { factoryName, shopName } from './names.ts';
import { FACTORS, NEEDS, NEED_NAMES } from './factors.ts';
import { memoriesOf } from './memories.ts';
import { explain, type WhyLine } from './mood.ts';
import { Doing, FRIENDS } from './people.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

/** A person's name as a link. */
export interface PersonLink {
  id: number;
  name: string;
  note?: string;
}

export interface PersonDetail {
  id: number;
  name: string;
  about: string;
  now: string;
  place: number;
  traveling: boolean;
  facts: { label: string; value: string; tile?: number }[];
  friends: PersonLink[];
  family: PersonLink[];
  /** Happiness in tenths. 1000 minus every line below equals this exactly. */
  happiness: number;
  why: { need: string; lines: WhyLine[] }[];
  /** Null for children, who do not vote. */
  opinion: { total: number; base: number; memories: { text: string; value: number }[] } | null;
}

export interface PlaceDetail {
  tile: number;
  title: string;
  about: string;
  facts: { label: string; value: string }[];
  people: { heading: string; list: PersonLink[] }[];
}

const KIND_NAMES: Record<number, string> = {
  [Built.Park]: 'Park',
  [Built.FireStation]: 'Fire station',
  [Built.PoliceStation]: 'Police station',
  [Built.Clinic]: 'Clinic',
  [Built.School]: 'School',
  [Built.BusStop]: 'Bus stop',
};
const HOME_NAMES = ['House', 'Apartments', 'Tower'];

export function placeName(w: World, tile: number): string {
  const kind = w.city.built[tile];
  if (w.places.level[tile] === 0) {
    return { [Built.Homes]: 'Land for homes', [Built.Shops]: 'Land for shops', [Built.Industry]: 'Land for industry', [Built.Road]: 'Road' }[kind] ?? 'Empty land';
  }
  if (kind === Built.Homes) return HOME_NAMES[w.places.level[tile] - 1];
  if (kind === Built.Shops) return shopName(w.city.seed, tile);
  if (kind === Built.Industry) return factoryName(w.city.seed, tile);
  return KIND_NAMES[kind];
}

export function describePerson(w: World, r: number): PersonDetail {
  const { people, households } = w;
  const h = people.household[r];
  const home = households.home[h];
  const work = people.work[r];
  const isAdult = people.isAdult(r);
  const facts: PersonDetail['facts'] = [
    { label: 'Home', value: home === -1 ? 'No home' : placeName(w, home), tile: home === -1 ? undefined : home },
  ];
  if (work !== -1) {
    facts.push({ label: isAdult ? 'Works at' : 'Goes to', value: placeName(w, work), tile: work });
    facts.push({ label: 'Trip there', value: `${Math.round(people.commute[r])} minutes` });
    if (isAdult) facts.push({ label: 'Pay', value: `$${Math.round(people.wage[r])} a day` });
  }
  if (home !== -1) facts.push({ label: 'Family rent', value: `$${Math.round(w.places.rent[home])} a day` });
  facts.push({ label: 'Family savings', value: money(households.savings[h]) });
  const family: PersonLink[] = [];
  for (let i = 0; i < households.size[h]; i++) {
    const other = households.member(h, i);
    if (other !== r) family.push({ id: other, name: people.name(other), note: `${people.age[other]}` });
  }
  const friends: PersonLink[] = [];
  for (let i = 0; i < FRIENDS; i++) {
    const friend = people.friends[r * FRIENDS + i];
    if (friend !== -1) friends.push({ id: friend, name: people.name(friend) });
  }
  const { tenths, lines } = explain(w, r);
  const needOf = new Map(FACTORS.map((factor) => [factor.id as string, factor.need]));
  return {
    happiness: tenths,
    why: NEEDS.map((need) => ({ need: NEED_NAMES[need], lines: lines.filter(({ id }) => needOf.get(id) === need) })).filter((group) => group.lines.length > 0),
    opinion: isAdult
      ? { total: people.support[r], base: people.opinion[r], memories: memoriesOf(w, r).map(({ text, value }) => ({ text, value })) }
      : null,
    id: r,
    name: people.name(r),
    about: `${people.age[r]}, ${roleOf(w, r)}`,
    now: doingText(w, r),
    place: people.place[r],
    traveling: people.doing[r] === Doing.Travel,
    facts,
    friends,
    family,
  };
}

export function roleOf(w: World, r: number): string {
  const { people } = w;
  const work = people.work[r];
  if (!people.isAdult(r)) return people.age[r] < 5 ? 'too young for school' : work === -1 ? 'not in school' : 'student';
  if (people.isRetired(r)) return 'retired';
  if (work === -1) return 'looking for work';
  return w.places.kind[work] === Built.Shops ? 'shop worker' : 'factory worker';
}

function doingText(w: World, r: number): string {
  const { people } = w;
  const place = people.place[r];
  switch (people.doing[r]) {
    case Doing.Asleep:
      return w.households.home[people.household[r]] === -1 ? 'Asleep outside' : 'Asleep at home';
    case Doing.Home:
      return 'At home';
    case Doing.Work:
      return `At work until ${clockText(people.next[r])}`;
    case Doing.School:
      return `At school until ${clockText(people.next[r])}`;
    case Doing.Shop:
      return `Shopping at ${placeName(w, place)}`;
    case Doing.Park:
      return 'At the park';
    case Doing.Visit:
      return 'Visiting a friend';
  }
  const purpose = {
    [Doing.Home]: 'home',
    [Doing.Work]: `to work at ${placeName(w, place)}`,
    [Doing.School]: 'to school',
    [Doing.Shop]: `to ${placeName(w, place)}`,
    [Doing.Park]: 'to the park',
    [Doing.Visit]: 'to see a friend',
  }[people.headedTo[r]];
  return `${['Walking', 'Driving', 'Riding the bus'][people.travelBy[r]]} ${purpose}`;
}

const money = (amount: number) => `${amount < 0 ? '-' : ''}$${Math.abs(Math.round(amount)).toLocaleString('en-US')}`;

export function describePlace(w: World, tile: number): PlaceDetail {
  const { places, people, households, city } = w;
  const kind = city.built[tile];
  const facts: PlaceDetail['facts'] = [];
  const lists: PlaceDetail['people'] = [];
  const touchesRoad = w.roads.access(tile) !== -1;
  let about = '';

  if (places.level[tile] === 0) {
    if (kind === Built.Road) {
      facts.push({ label: 'Cars lately', value: `${Math.round(w.roads.flow[tile])}` });
      facts.push({ label: 'Speed', value: `${Math.round(100 / w.roads.slowdown(tile))}% of normal` });
    } else if (kind !== Built.None) {
      about = touchesRoad ? 'Ready to build on.' : 'Nothing can be built here because it does not touch a road.';
    }
    return { tile, title: placeName(w, tile), about, facts, people: lists };
  }

  if (!touchesRoad) about = 'No road touches this, so nobody can get in or out.';
  if (kind === Built.Homes) {
    facts.push({ label: 'Families', value: `${places.homesUsed[tile]} of ${places.units(tile)}` });
    facts.push({ label: 'Rent', value: `$${Math.round(places.rent[tile])} a day` });
    const living: PersonLink[] = [];
    for (let h = 0; h < households.top; h++) {
      if (!households.alive[h] || households.home[h] !== tile) continue;
      for (let i = 0; i < households.size[h]; i++) {
        const r = households.member(h, i);
        living.push({ id: r, name: people.name(r), note: roleOf(w, r) });
      }
    }
    lists.push({ heading: 'Lives here', list: living });
  } else if (places.jobs[tile] > 0) {
    const isSchool = kind === Built.School;
    facts.push({ label: isSchool ? 'Students' : 'Workers', value: `${places.workers[tile]} of ${places.jobs[tile]}` });
    if (!isSchool) {
      facts.push({ label: 'Profit', value: `${money(places.profit[tile])} a day` });
      facts.push({ label: 'In the bank', value: money(places.cash[tile]) });
    }
    const staff: PersonLink[] = [];
    for (let r = 0; r < people.top; r++) if (people.alive[r] && people.work[r] === tile) staff.push({ id: r, name: people.name(r) });
    lists.push({ heading: isSchool ? 'Students' : 'Works here', list: staff });
  }
  const here: PersonLink[] = [];
  if (kind === Built.Shops || kind === Built.Park) {
    for (let r = 0; r < people.top; r++) {
      if (people.alive[r] && people.place[r] === tile && (people.doing[r] === Doing.Shop || people.doing[r] === Doing.Park)) here.push({ id: r, name: people.name(r) });
    }
    lists.push({ heading: 'Here now', list: here });
  }
  return { tile, title: placeName(w, tile), about, facts, people: lists };
}

