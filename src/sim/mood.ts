import { BALANCE } from '../config/balance.ts';
import { clamp, incomeOf, wageAt } from './economy.ts';
import { F, FACTORS, FACTOR_COUNT, NEEDS, NEED_OF, type FactorId } from './factors.ts';
import { FAR, STATIONS } from './maps.ts';
import { fadeMemories } from './memories.ts';
import { By, FRIENDS } from './people.ts';
import { homeOf } from './routine.ts';
import type { World } from './world.ts';

const { mood, opinion, residents, money } = BALANCE;
const MOST = Float32Array.from(FACTORS, (factor) => factor.most);

/** 0 at `from` or better, 1 at `to` or worse. */
function between(value: number, from: number, to: number): number {
  return clamp((value - from) / (to - from), 0, 1);
}

/**
 * How many points each factor would take off this person if today went on
 * forever. This is the only place happiness is worked out. The why panel, the
 * map views, and elections all read the numbers that come from here.
 */
export function targets(w: World, r: number, out: Float32Array): void {
  const { people, households, maps, state } = w;
  out.fill(0);
  const h = people.household[r];
  const home = households.home[h];
  const isAdult = people.isAdult(r);
  const work = people.work[r];

  // Housing
  if (home === -1) {
    out[F.noHome] = MOST[F.noHome];
  } else {
    out[F.rent] = clamp((rentShare(w, h) - mood.fairRent) * mood.pointsPerRentShare, 0, MOST[F.rent]);
    out[F.crowding] = between(households.size[h], 3.5, 5) * MOST[F.crowding];
    out[F.noise] = between(w.laws.noise(home), 0, 3) * MOST[F.noise];
    out[F.repairs] = w.laws.badRepairs(home) * MOST[F.repairs];
  }

  // Job and money
  if (isAdult) {
    if (!people.isRetired(r)) {
      if (work === -1) out[F.noJob] = MOST[F.noJob];
      else {
        out[F.lowPay] = between(-wageAt(w, r, work), -mood.fairPay, -mood.poorPay) * MOST[F.lowPay];
        out[F.taxes] = between(w.laws.taxRate(r), mood.fairTax, money.maxTax) * MOST[F.taxes];
      }
    }
    out[F.broke] = between(-households.savings[h], -150, 150) * MOST[F.broke];
    // Parents worry about their children's school.
    let worry = 0;
    for (let i = 0; i < households.size[h]; i++) worry = Math.max(worry, schoolTrouble(w, households.member(h, i)));
    out[F.noSchool] = worry * mood.parentWorry;
  } else {
    out[F.noSchool] = schoolTrouble(w, r) * MOST[F.noSchool];
  }

  // Safety. A village looks after itself. A town expects stations.
  const at = homeOf(w, r);
  const phase = w.cityPhase;
  out[F.crime] = w.laws.crime(maps.areaOf(at)) * MOST[F.crime];
  for (const kind of ['fire', 'police', 'clinic'] as const) {
    out[F[kind]] = between(maps.minutesFor(kind, at), mood.goodMinutes, mood.goodMinutes + mood.slowMinutes) * MOST[F[kind]] * phase;
  }

  // Commute
  if (work !== -1) {
    out[F.distance] = between(w.laws.trip(r), mood.shortTrip, mood.longTrip) * MOST[F.distance];
    out[F.jams] = between(w.laws.jam(r), 0, mood.badJam) * MOST[F.jams];
    out[F.parking] = w.laws.travelCost(r) * MOST[F.parking];
  }

  // Fun
  const parkMoney = state.money.funding.parks;
  const park = maps.parkDistance[at];
  out[F.parks] = between(park === FAR ? FAR : park / Math.sqrt(parkMoney), mood.nearPark, mood.farPark) * MOST[F.parks];
  out[F.shops] = between(maps.shopDistance[at], mood.nearShop, mood.farShop) * MOST[F.shops];
  out[F.friends] = between(-people.friendCount(r), -2, 0) * MOST[F.friends];
  out[F.quietNights] = w.laws.dullNights(r) * MOST[F.quietNights];
  out[F.patrols] = w.laws.stopped(r) * MOST[F.patrols];

  // Clean air
  out[F.smoke] = between(w.laws.smoke(at), 0, mood.badSmoke) * MOST[F.smoke];
  const road = w.roads.access(at);
  out[F.fumes] = road === -1 ? 0 : between(w.laws.fumes(at, w.roads.busy[road]), mood.quietRoad, mood.busyRoad) * MOST[F.fumes];
}

/** 1 for a child with no school to go to, and up to half that when the school is short of money. */
function schoolTrouble(w: World, r: number): number {
  const { people, state } = w;
  if (people.isAdult(r) || people.age[r] < residents.schoolAge) return 0;
  return (people.work[r] === -1 ? 1 : clamp(1 - state.money.funding.schools, 0, 0.5)) * w.cityPhase;
}

/** Rent as a share of what the family takes home, 0 to 2. */
export function rentShare(w: World, h: number): number {
  const { households } = w;
  const home = households.home[h];
  if (home === -1) return 0;
  let income = 0;
  for (let i = 0; i < households.size[h]; i++) income += incomeOf(w, households.member(h, i));
  return Math.min(2, w.laws.rent(home) / Math.max(1, income));
}

const goal = new Float32Array(FACTOR_COUNT);

/** Once a day per person: feelings move part of the way toward how things are now. */
export function feel(w: World, r: number, speed: number = mood.speed): void {
  const { people } = w;
  targets(w, r, goal);
  const start = r * FACTOR_COUNT;
  let lost = 0;
  for (let i = 0; i < FACTOR_COUNT; i++) {
    people.factors[start + i] += (goal[i] - people.factors[start + i]) * speed;
    lost += people.factors[start + i];
  }
  people.happiness[r] = 100 - lost;
}

/** Once a day per adult: what they think of the mayor moves toward how they feel and what their friends think. */
export function judge(w: World, r: number): void {
  const { people } = w;
  people.opinion[r] += (people.happiness[r] - people.opinion[r]) * opinion.drift;
  let total = 0;
  let friends = 0;
  for (let i = 0; i < FRIENDS; i++) {
    const friend = people.friends[r * FRIENDS + i];
    if (friend === -1) continue;
    total += people.support[friend];
    friends++;
  }
  if (friends > 0) people.opinion[r] += (total / friends - people.support[r]) * opinion.friendPull;
  people.opinion[r] = clamp(people.opinion[r], 0, 100);
  people.support[r] = clamp(people.opinion[r] + fadeMemories(w, r), 0, 100);
}

/** The first families are neither for nor against the mayor. Later ones have heard what the locals think. */
export function startFeeling(w: World, r: number): void {
  const locals = w.day > 0 ? w.mood.support : opinion.start;
  w.people.opinion[r] = w.people.support[r] = opinion.start + (locals - opinion.start) * opinion.hearsay;
  feel(w, r, 1);
}

export interface Mood {
  happiness: number;
  /** Average opinion of the mayor among adults. */
  support: number;
  /** Average points lost on each need. */
  needs: number[];
  /** The factor that costs the city's adults the most, and the share of them it bothers. */
  worst: number;
}

/** Averages for the whole city. */
export function cityMood(w: World): Mood {
  const { people } = w;
  const needs = NEEDS.map(() => 0);
  const factors = new Float64Array(FACTOR_COUNT);
  let happiness = 0;
  let support = 0;
  let adults = 0;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    happiness += people.happiness[r];
    for (let i = 0; i < FACTOR_COUNT; i++) needs[NEED_OF[i]] += people.factors[r * FACTOR_COUNT + i];
    if (!people.isAdult(r)) continue;
    adults++;
    support += people.support[r];
    for (let i = 0; i < FACTOR_COUNT; i++) factors[i] += people.factors[r * FACTOR_COUNT + i];
  }
  const all = Math.max(1, people.count);
  return {
    happiness: people.count === 0 ? 0 : happiness / all,
    support: adults === 0 ? 0 : support / adults,
    needs: needs.map((total) => total / all),
    worst: factors.reduce((worst, value, i) => (value > factors[worst] ? i : worst), 0),
  };
}

// ---- The why panel ----

export interface WhyLine {
  id: FactorId;
  text: string;
  /** Points lost, in tenths, so the lines add up to the total with no rounding gap. */
  tenths: number;
  /** Where it is heading: worse, better, or steady. */
  trend: -1 | 0 | 1;
}

export interface Why {
  /** Happiness in tenths. 1000 minus every line equals this. */
  tenths: number;
  lines: WhyLine[];
}

/** The exact stored numbers behind someone's happiness, in words. */
export function explain(w: World, r: number): Why {
  const { people } = w;
  targets(w, r, goal);
  const stored = Array.from(people.factors.subarray(r * FACTOR_COUNT, (r + 1) * FACTOR_COUNT));
  // Round to tenths so the parts still add up to the rounded total.
  const tenths = Math.round(people.happiness[r] * 10);
  const parts = stored.map((points) => Math.floor(points * 10));
  let missing = 1000 - tenths - parts.reduce((sum, part) => sum + part, 0);
  const order = stored.map((_, i) => i).sort((a, b) => ((stored[b] * 10) % 1) - ((stored[a] * 10) % 1));
  for (const i of order) if (missing-- > 0) parts[i]++;
  const lines = parts.flatMap((part, i): WhyLine[] => {
    if (part === 0) return [];
    const gap = goal[i] - stored[i];
    return [{ id: FACTORS[i].id, text: factorText(w, r, FACTORS[i].id), tenths: part, trend: gap > 0.4 ? -1 : gap < -0.4 ? 1 : 0 }];
  });
  return { tenths, lines };
}

function factorText(w: World, r: number, id: FactorId): string {
  const { people, households, maps } = w;
  const h = people.household[r];
  const at = homeOf(w, r);
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  const minutes = (kind: 'fire' | 'police' | 'clinic', who: string, station: string) => {
    const time = maps.minutesFor(kind, at);
    if (time < mood.noHelpMinutes) return `${who} is ${Math.round(time)} minutes from home`;
    return w.places.of(STATIONS[kind]).length === 0 ? `The city has no ${station}` : `${who} is too far away to help`;
  };
  switch (id) {
    case 'noHome':
      return households.home[h] === -1 ? 'Has no home' : 'Had no home until recently';
    case 'rent':
      return `Rent is ${percent(rentShare(w, h))} of pay`;
    case 'crowding':
      return `${households.size[h]} people share one home`;
    case 'noise':
      return w.laws.at('fastPermits', at) ? 'Building noise near home' : 'Noise from shops at night';
    case 'repairs':
      return 'The landlord has stopped making repairs';
    case 'noJob':
      return people.work[r] === -1 ? 'Has no job' : 'Was out of work until recently';
    case 'lowPay':
      return people.work[r] === -1 ? 'Pay was low until recently' : `Pay is only $${Math.round(wageAt(w, r, people.work[r]))} a day`;
    case 'taxes':
      return `Income tax takes ${percent(w.laws.taxRate(r))} of pay`;
    case 'broke':
      return households.savings[h] < 0 ? 'The family is in debt' : 'The family has almost no savings';
    case 'noSchool':
      if (people.isAdult(r)) return w.state.money.funding.schools < 1 ? 'Schools are short of money' : 'Their child needs a school';
      return people.work[r] === -1 ? 'Has no school to go to' : 'School is short of money';
    case 'crime':
      return 'Crime near home';
    case 'fire':
      return minutes('fire', 'The fire crew', 'fire station');
    case 'police':
      return minutes('police', 'Police help', 'police station');
    case 'clinic':
      return minutes('clinic', 'A clinic', 'clinic');
    case 'distance':
      return `${Math.round(w.laws.trip(r))} minutes to ${people.isAdult(r) ? 'work' : 'school'}`;
    case 'jams':
      return `Traffic adds ${Math.round(w.laws.jam(r))} minutes`;
    case 'parking':
      return people.usual[r] === By.Bus ? 'Pays a bus fare' : 'Pays to park';
    case 'parks':
      return maps.parkDistance[at] === FAR ? 'No park anywhere near' : 'The closest park is too far to walk';
    case 'shops':
      return maps.shopDistance[at] === FAR ? 'No shops anywhere near' : 'Shops are too far away';
    case 'friends':
      return people.friendCount(r) === 0 ? 'Has no friends here' : 'Has few friends here';
    case 'quietNights':
      return people.isAdult(r) ? 'Nothing is open at night' : 'Less time to play after school';
    case 'patrols':
      return 'Tired of being stopped by night patrols';
    case 'smoke':
      return 'Factory smoke near home';
    case 'fumes':
      return 'Lives by a busy road';
  }
}
