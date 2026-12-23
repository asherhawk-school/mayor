import { BALANCE } from '../config/balance.ts';
import { raiseDilemma } from './dilemmas.ts';
import { clamp } from './economy.ts';
import { FACTORS, FACTOR_COUNT } from './factors.ts';
import { remember, type MemoryKind } from './memories.ts';
import { areaName } from './names.ts';
import { By } from './people.ts';
import { Built, isZone } from './tiles.ts';
import type { World } from './world.ts';

const { trouble: rules, mood } = BALANCE;

/** A building on fire. */
export interface Fire {
  tile: number;
  /** Steps. */
  began: number;
  /** When a fire engine gets there. */
  helpAt: number;
  /** When there is nothing left to save. */
  lostAt: number;
  why: string[];
  warnedOn: number;
}

export interface Protest {
  area: number;
  tiles: number[];
  /** Step when everyone goes home. */
  until: number;
  /** What they are angry about. Older saves do not have it. */
  about?: number;
}

type Risk = 'fire' | 'crime' | 'protest';

/** Things that go wrong in one neighborhood, and what is behind them. */
export interface RiskReport {
  /** 0 means it cannot happen. */
  level: number;
  /** In the player's words, biggest first. */
  why: string[];
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

// ---- What could go wrong, and why ----

/** Fires start where help is slow or buildings are falling apart. With neither, there are no fires. */
export function fireRisk(w: World, tile: number): number {
  return slowHelp(w, tile) + w.laws.badRepairs(tile) * rules.badRepairsRisk * w.cityPhase;
}

function slowHelp(w: World, tile: number): number {
  return clamp((w.maps.minutesFor('fire', tile) - mood.goodMinutes) / mood.slowMinutes, 0, 1) * w.cityPhase;
}

function fireReport(w: World, area: number): RiskReport {
  const buildings = zoneBuildings(w).filter((tile) => w.maps.areaOf(tile) === area);
  if (buildings.length === 0) return { level: 0, why: [] };
  let slow = 0;
  let minutes = 0;
  let repairs = 0;
  for (const tile of buildings) {
    slow += slowHelp(w, tile) / buildings.length;
    minutes += w.maps.minutesFor('fire', tile) / buildings.length;
    repairs += w.laws.badRepairs(tile) / buildings.length;
  }
  const why: string[] = [];
  if (slow > 0.05) {
    why.push(w.places.of(Built.FireStation).length === 0 ? 'The city has no fire station' : `Fire crews need about ${Math.round(minutes)} minutes to get there`);
    if (w.state.money.funding.fire < 1) why.push(`The fire budget is only ${percent(w.state.money.funding.fire)} of normal`);
  }
  if (repairs > 0.05) why.push('Landlords there have stopped making repairs because of rent limits');
  return { level: slow + repairs * rules.badRepairsRisk * w.cityPhase, why };
}

function zoneBuildings(w: World): number[] {
  return [Built.Homes, Built.Shops, Built.Industry].flatMap((kind) => w.places.of(kind));
}

function crimeReport(w: World, area: number): RiskReport {
  const { maps, state } = w;
  const level = w.laws.crime(area);
  const lights = clamp((1.05 - state.money.funding.roads) * 1.2, 0, 0.5);
  const causes: [number, string][] = [
    [maps.areaJobless[area] * mood.crimeFromJobless, `${percent(maps.areaJobless[area])} of people there are out of work`],
    [lights > 0.1 ? lights : 0, `Street lights are cut back, with ${percent(state.money.funding.roads)} of the normal budget`],
    [maps.policeGap(area) * mood.crimeWithoutPolice, w.places.of(Built.PoliceStation).length === 0 ? 'The city has no police station' : 'The police are too far away'],
  ];
  const why = causes.filter(([points]) => points > 0.05).sort(([a], [b]) => b - a).map(([, text]) => text);
  return { level: why.length === 0 ? 0 : Math.max(0, level - rules.crimeFrom), why };
}

/** The average opinion of the mayor among adults in each neighborhood, and what bothers them most. */
function anger(w: World): Map<number, { support: number; adults: number; worst: number }> {
  const { people, households, maps } = w;
  const areas = new Map<number, { support: number; adults: number; lost: Float64Array }>();
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r] || !people.isAdult(r)) continue;
    const home = households.home[people.household[r]];
    if (home === -1) continue;
    const area = maps.areaOf(home);
    let entry = areas.get(area);
    if (!entry) areas.set(area, (entry = { support: 0, adults: 0, lost: new Float64Array(FACTOR_COUNT) }));
    entry.support += people.support[r];
    entry.adults++;
    for (let i = 0; i < FACTOR_COUNT; i++) entry.lost[i] += people.factors[r * FACTOR_COUNT + i];
  }
  return new Map(
    [...areas].map(([area, { support, adults, lost }]) => [area, { support: support / adults, adults, worst: lost.reduce((worst, value, i) => (value > lost[worst] ? i : worst), 0) }]),
  );
}

// ---- Warnings come first ----

/**
 * Nothing goes wrong without notice. The first day a risk appears, people are
 * told. Only after `warnDays` can it lead to anything.
 */
function warn(w: World, risk: Risk, area: number, text: string, tile: number): void {
  const key = `${risk} ${area}`;
  if (w.state.warned[key] !== undefined) return;
  w.state.warned[key] = w.day;
  // One notice covers every neighborhood with the same problem.
  const today = w.state.news.some((item) => item.day === w.day && item.text === text);
  if (!today) w.tell(text, 'bad', tile);
}

function calm(w: World, risk: Risk, area: number): void {
  delete w.state.warned[`${risk} ${area}`];
}

/** The day people were warned, if that was long enough ago. Otherwise null. */
function warnedOn(w: World, risk: Risk, area: number): number | null {
  const day = w.state.warned[`${risk} ${area}`];
  return day !== undefined && w.day - day >= rules.warnDays ? day : null;
}

// ---- Once a day ----

export function troubleDay(w: World): void {
  const areas = new Map<number, number>();
  for (const tile of zoneBuildings(w)) areas.set(w.maps.areaOf(tile), tile);
  for (const [area, tile] of areas) {
    const fire = fireReport(w, area);
    if (fire.level > rules.worryAt) {
      const place = areaName(w.city.seed, area);
      const text = fire.why[0].startsWith('Fire crews') ? fire.why[0].replace('to get there', `to reach ${place}`) : fire.why[0];
      warn(w, 'fire', area, `${text}. Any fire there would spread.`.replace('station. Any fire there', 'station. Any fire'), tile);
    } else if (fire.level === 0) calm(w, 'fire', area);
  }
  for (const [area, list] of w.maps.homesByArea()) {
    const name = areaName(w.city.seed, area);
    const crime = crimeReport(w, area);
    if (crime.level > 0) warn(w, 'crime', area, `Crime is rising in ${name}. ${crime.why[0]}.`, list[0]);
    else calm(w, 'crime', area);
    crimeToday(w, area, crime, list);
  }
  fireToday(w);
  protestsToday(w);
}

function crimeToday(w: World, area: number, { level, why }: RiskReport, homes: number[]): void {
  const { dice, people, households, places, maps } = w;
  const warned = warnedOn(w, 'crime', area);
  if (warned === null || level === 0 || !dice.chance(Math.min(0.5, level * rules.crimeRate * (maps.areaPeople[area] / 250)))) return;
  const shops = places.of(Built.Shops).filter((shop) => maps.areaOf(shop) === area && places.level[shop] > 0);
  const name = areaName(w.city.seed, area);
  if (shops.length > 0 && dice.chance(0.4)) {
    const shop = dice.pick(shops);
    places.cash[shop] -= rules.shopLoss;
    for (let r = 0; r < people.top; r++) if (people.alive[r] && people.work[r] === shop) remember(w, r, 'crimeNearby', rules.crimeNearby * 2);
    w.report('crime', `A shop in ${name} was robbed.`, shop, why, warned);
    return;
  }
  const lived = homes.filter((home) => places.homesUsed[home] > 0);
  if (lived.length === 0) return;
  const home = dice.pick(lived);
  const families: number[] = [];
  for (let h = 0; h < households.top; h++) if (households.alive[h] && households.home[h] === home) families.push(h);
  if (families.length === 0) return;
  const h = dice.pick(families);
  households.savings[h] -= Math.max(rules.leastStolen, households.savings[h] * rules.shareStolen);
  for (let i = 0; i < households.size[h]; i++) remember(w, households.member(h, i), 'robbed', rules.robbed);
  neighbors(w, home, 5, 'crimeNearby', rules.crimeNearby);
  w.report('crime', `The ${familyName(w, h)} family in ${name} was robbed.`, home, why, warned);
}

function fireToday(w: World): void {
  const { dice, places, maps } = w;
  const risky: { tile: number; risk: number }[] = [];
  let total = 0;
  for (const [kind, weight] of [[Built.Homes, 1], [Built.Shops, 1.2], [Built.Industry, rules.factoryFires]] as const) {
    for (const tile of places.of(kind)) {
      if (warnedOn(w, 'fire', maps.areaOf(tile)) === null) continue;
      const risk = fireRisk(w, tile) * weight;
      if (risk <= rules.worryAt) continue;
      total += risk;
      risky.push({ tile, risk });
    }
  }
  if (risky.length === 0 || !dice.chance(Math.min(rules.mostFires, 1 - Math.exp(-total * rules.fireRate)))) return;
  let pick = dice.roll() * total;
  const { tile } = risky.find(({ risk }) => (pick -= risk) <= 0) ?? risky[risky.length - 1];
  startFire(w, tile, 1 + dice.below(120));
}

export function startFire(w: World, tile: number, delay = 0, from?: Fire): void {
  const { state, maps, places } = w;
  if (state.fires.some((fire) => fire.tile === tile) || !isZone(places.kind[tile]) || places.level[tile] === 0) return;
  const began = w.step + delay;
  const minutes = maps.minutesFor('fire', tile);
  const area = maps.areaOf(tile);
  state.fires.push({
    tile,
    began,
    helpAt: began + Math.max(1, Math.round((minutes * (minutes >= mood.noHelpMinutes ? rules.noCrewSlower : 1)) / 10)),
    lostAt: began + rules.stepsToBurn + places.level[tile] * 2,
    why: from ? from.why : fireReport(w, area).why,
    warnedOn: from ? from.warnedOn : (state.warned[`fire ${area}`] ?? w.day),
  });
}

// ---- Every step ----

export function troubleStep(w: World): void {
  const { state, dice, places, step } = w;
  if (state.fires.length > 0) {
    for (const fire of [...state.fires]) {
      if (step < fire.began) continue;
      if (places.level[fire.tile] === 0) {
        endFire(w, fire);
        continue;
      }
      if (step === fire.began) {
        w.report('fire', `A fire broke out at ${w.nameOf(fire.tile)}.`, fire.tile, fire.why, fire.warnedOn);
        sendEngine(w, fire);
      }
      if (step >= fire.helpAt) {
        const saved = step < fire.lostAt;
        if (saved) rememberFire(w, fire.tile, 'fireSaved', rules.fireSaved);
        if (saved) w.tell(`The fire at ${w.nameOf(fire.tile)} is out. The building was saved.`, 'good', fire.tile);
        endFire(w, fire);
      } else if (step >= fire.lostAt) {
        const name = w.nameOf(fire.tile);
        rememberFire(w, fire.tile, 'fireLost', rules.fireLost);
        neighbors(w, fire.tile, 4, 'fireNearby', rules.fireNearby);
        w.demolish(fire.tile);
        w.report('fire', `${name[0].toUpperCase()}${name.slice(1)} burned down.`, fire.tile, fire.why, fire.warnedOn);
        endFire(w, fire);
      } else if (step - fire.began >= rules.stepsToSpread && dice.chance(rules.spreadChance)) {
        const near = around(w, fire.tile).filter((tile) => places.level[tile] > 0 && isZone(places.kind[tile]));
        if (near.length > 0) startFire(w, dice.pick(near), 0, fire);
      }
    }
  }
  for (const protest of [...state.protests]) if (step >= protest.until) endProtest(w, protest);
}

function endFire(w: World, fire: Fire): void {
  w.state.fires = w.state.fires.filter((other) => other !== fire);
}

/** The closest crew drives to the fire. Everyone can watch it go. */
function sendEngine(w: World, fire: Fire): void {
  const { roads } = w;
  const to = roads.access(fire.tile);
  const stations = w.places.of(Built.FireStation).filter((station) => roads.connected(roads.access(station), to));
  if (stations.length === 0) return;
  const station = stations.reduce((best, tile) => (w.distance(tile, fire.tile) < w.distance(best, fire.tile) ? tile : best));
  const from = roads.access(station);
  const route = roads.route(from, to);
  if (route) w.trips?.add(-1, By.Engine, w.step, fire.helpAt, station, route, from <= to, fire.tile);
}

function rememberFire(w: World, tile: number, kind: MemoryKind, value: number): void {
  const { people, households } = w;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    if (households.home[people.household[r]] === tile) remember(w, r, kind, value);
    else if (people.work[r] === tile) remember(w, r, kind, value / 3);
  }
}

function neighbors(w: World, tile: number, reach: number, kind: MemoryKind, value: number): void {
  const { people, households } = w;
  for (let r = 0; r < people.top; r++) {
    if (!people.alive[r]) continue;
    const home = households.home[people.household[r]];
    if (home !== -1 && home !== tile && w.distance(home, tile) <= reach) remember(w, r, kind, value);
  }
}

function around(w: World, tile: number): number[] {
  const { size } = w.city;
  const list: number[] = [];
  const x = tile % size;
  const z = Math.floor(tile / size);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx !== 0 || dz !== 0) && x + dx >= 0 && x + dx < size && z + dz >= 0 && z + dz < size) list.push((z + dz) * size + x + dx);
    }
  }
  return list;
}

// ---- Protests ----

function protestsToday(w: World): void {
  const { state } = w;
  for (const [area, { support, adults, worst }] of anger(w)) {
    if (adults < rules.protestAdults || support >= rules.protestBelow) {
      delete state.angryDays[area];
      calm(w, 'protest', area);
      continue;
    }
    const days = (state.angryDays[area] ?? 0) + 1;
    state.angryDays[area] = days;
    if (days < 1) continue;
    const name = areaName(w.city.seed, area);
    const { complaint } = FACTORS[worst];
    warn(w, 'protest', area, `People in ${name} are angry about ${complaint}. If nothing changes, they will block a road.`, w.maps.homesByArea().get(area)?.[0] ?? 0);
    const warned = warnedOn(w, 'protest', area);
    if (days > rules.angryDays && warned !== null) startProtest(w, area, [`The average person in ${name} gives you ${Math.round(support)} out of 100`, `Their biggest complaint is ${complaint}`], warned, worst);
  }
}

function startProtest(w: World, area: number, why: string[], warned: number, about: number): void {
  const { state, roads, maps } = w;
  // They pick the busiest road in the neighborhood.
  const streets = roads.tiles.filter((tile) => maps.areaOf(tile) === area);
  if (streets.length === 0) return;
  const middle = streets.reduce((best, tile) => (roads.busy[tile] > roads.busy[best] ? tile : best));
  const tiles = [middle, ...around(w, middle).filter((tile) => w.city.built[tile] === Built.Road && w.distance(tile, middle) === 1)].slice(0, 3);
  const protest: Protest = { area, tiles, until: w.step + rules.protestSteps, about };
  state.protests.push(protest);
  for (const tile of tiles) roads.delay[tile] = rules.protestMinutes;
  // Tempers cool for a while afterward.
  state.angryDays[area] = -rules.protestRest;
  w.report('protest', `People in ${areaName(w.city.seed, area)} are blocking a road over ${FACTORS[about].complaint}.`, middle, why, warned);
  raiseDilemma(w, 'protest', area);
}

export function endProtest(w: World, protest: Protest): void {
  w.state.protests = w.state.protests.filter((other) => other !== protest);
  for (const tile of protest.tiles) w.roads.delay[tile] = 0;
}

/** Puts road blocks back after a save is opened. */
export function restoreProtests(w: World): void {
  for (const { tiles } of w.state.protests) for (const tile of tiles) w.roads.delay[tile] = rules.protestMinutes;
}

function familyName(w: World, h: number): string {
  return w.people.name(w.households.member(h, 0)).split(' ').slice(1).join(' ');
}
