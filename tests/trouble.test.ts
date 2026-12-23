import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance.ts';
import { DILEMMAS } from '../src/config/dilemmas.ts';
import { perform } from '../src/sim/actions.ts';
import { dilemmaDay, dilemmaView, raiseDilemma } from '../src/sim/dilemmas.ts';
import { FACTORS } from '../src/sim/factors.ts';
import { memoriesOf, rememberAll } from '../src/sim/memories.ts';
import { packWorld, unpackWorld } from '../src/sim/save.ts';
import type { NewsItem } from '../src/sim/state.ts';
import { Built } from '../src/sim/tiles.ts';
import { layOutTown } from '../src/sim/town.ts';
import { startFire, troubleStep } from '../src/sim/trouble.ts';
import type { World } from '../src/sim/world.ts';

/** Runs a city and collects everything that went wrong. */
function watch(w: World, days: number): NewsItem[] {
  const seen = new Map<number, NewsItem>();
  for (let day = 0; day < days && !w.state.over; day++) {
    for (let i = 0; i < 144; i++) w.advance();
    for (const item of w.state.news) seen.set(item.id, item);
  }
  return [...seen.values()].filter((item) => item.kind);
}

const close = (w: World, kind: number) => {
  for (const tile of w.places.of(kind).slice()) {
    w.demolish(tile);
    w.city.built[tile] = Built.None;
  }
};

/** A town where a lot is wrong: no stations, few lights, and not enough jobs. */
function neglected(seed: number): World {
  const w = layOutTown(seed, 900);
  for (const kind of [Built.FireStation, Built.PoliceStation, Built.Park]) close(w, kind);
  w.places.of(Built.Industry).slice(0, 5).forEach((tile) => (w.demolish(tile), (w.city.built[tile] = Built.None)));
  perform(w, { do: 'fund', department: 'roads', level: 0.6 });
  perform(w, { do: 'tax', which: 'incomeTax', rate: 0.2 });
  w.maps.refresh();
  return w;
}

describe('every kind of trouble', () => {
  it('has a cause the player was warned about at least two days earlier', () => {
    const events = [51, 52].flatMap((seed) => watch(neglected(seed), 40));
    const kinds = new Set(events.map(({ kind }) => kind));
    for (const kind of ['fire', 'crime', 'protest'] as const) expect(kinds, kind).toContain(kind);
    for (const event of events) {
      expect(event.why!.length, event.text).toBeGreaterThan(0);
      expect(event.day - event.warnedOn!, event.text).toBeGreaterThanOrEqual(BALANCE.trouble.warnDays);
    }
  });

  it('does not happen in a well-run town', () => {
    const w = layOutTown(53, 900);
    // Keep the town the size its stations were built for.
    w.populationLimit = 900;
    for (const department of ['fire', 'police', 'roads'] as const) perform(w, { do: 'fund', department, level: 1.5 });
    const events = watch(w, 30).filter(({ kind }) => kind === 'fire' || kind === 'crime' || kind === 'protest');
    expect(events).toEqual([]);
  });
});

describe('fires', () => {
  it('burn down with no crew, and are put out when a station is close', () => {
    const burn = (hasStation: boolean) => {
      const w = layOutTown(54, 900);
      if (!hasStation) close(w, Built.FireStation);
      w.maps.refresh();
      const homes = w.places.of(Built.Homes);
      const tile = homes.reduce((best, home) => (w.maps.minutesFor('fire', home) < w.maps.minutesFor('fire', best) ? home : best));
      startFire(w, tile);
      for (let i = 0; i < 30; i++) w.advance();
      return w.places.level[tile] > 0;
    };
    expect(burn(true)).toBe(true);
    expect(burn(false)).toBe(false);
  });

  it('spread more the longer help takes', () => {
    const lost = (crew: boolean) => {
      let total = 0;
      for (let seed = 60; seed < 72; seed++) {
        const w = layOutTown(seed, 400);
        if (!crew) close(w, Built.FireStation);
        w.maps.refresh();
        const before = w.places.of(Built.Homes).length;
        startFire(w, w.places.of(Built.Homes)[20]);
        for (let i = 0; i < 80; i++) {
          w.step++;
          troubleStep(w);
        }
        total += before - w.places.of(Built.Homes).length;
      }
      return total;
    };
    expect(lost(false)).toBeGreaterThan(lost(true) * 2);
  });
});

describe('protests', () => {
  function angryTown(seed: number): World {
    const w = layOutTown(seed, 500);
    rememberAll(w, 'lostHome', -80);
    for (let r = 0; r < w.people.top; r++) w.people.support[r] = 5;
    return w;
  }

  it('block a road, slow traffic there, and end', () => {
    const w = angryTown(55);
    let guard = 0;
    while (w.state.protests.length === 0 && guard++ < 144 * 12) w.advance();
    const [protest] = w.state.protests;
    // The card says what they are angry about.
    const onCard = w.state.protests.find(({ area }) => area === w.state.dilemma!.area)!;
    expect(dilemmaView(w)!.text).toContain(FACTORS[onCard.about!].complaint);
    expect(w.day).toBeGreaterThanOrEqual(3);
    expect(protest.tiles.every((tile) => w.city.built[tile] === Built.Road && w.roads.delay[tile] > 0)).toBe(true);
    const copy = unpackWorld(packWorld(w));
    expect(copy.roads.delay[protest.tiles[0]]).toBeGreaterThan(0);
    for (let i = 0; i < 144; i++) w.advance();
    expect(w.state.protests).toHaveLength(0);
    expect(w.roads.delay[protest.tiles[0]]).toBe(0);
  });

  it('end early when the mayor meets the crowd, and that is remembered', () => {
    const w = angryTown(56);
    let guard = 0;
    while (w.state.protests.length === 0 && guard++ < 144 * 12) w.advance();
    expect(w.state.dilemma?.id).toBe('protest');
    const { area } = w.state.dilemma!;
    expect(perform(w, { do: 'choose', choice: 0 })).toBeNull();
    expect(w.state.protests.filter((protest) => protest.area === area)).toHaveLength(0);
    const kinds = [...w.people.alive.keys()].flatMap((r) => (w.people.alive[r] ? memoriesOf(w, r).map(({ kind }) => kind) : []));
    expect(kinds).toContain('heard');
  });
});

describe('secrets', () => {
  function withSecret(seed: number): World {
    for (let tries = 0; ; tries++) {
      const w = layOutTown(seed + tries * 100, 300);
      raiseDilemma(w, 'developer', 0);
      perform(w, { do: 'choose', choice: 0 });
      if (Number.isFinite(w.state.secrets[0].leaksOn)) return w;
    }
  }

  it('pay now and hurt later, after a rumor gives the mayor time to come clean', () => {
    const w = withSecret(57);
    expect(w.city.money).toBeGreaterThan(50_000);
    const secret = w.state.secrets[0];
    const news = watch(w, secret.leaksOn - w.day + 1);
    expect(secret.status).toBe('leaked');
    const scandal = news.find(({ kind }) => kind === 'scandal')!;
    expect(scandal.day - scandal.warnedOn!).toBe(BALANCE.dilemmas.rumorDays);
    expect(w.state.news.some(({ text }) => text.startsWith('A reporter'))).toBe(true);
  });

  it('hurt much less when the mayor comes clean', () => {
    const w = withSecret(58);
    expect(perform(w, { do: 'comeClean', secret: 0 })).toBeNull();
    const r = [...w.people.alive.keys()].find((person) => w.people.alive[person] && w.people.isAdult(person))!;
    const memory = memoriesOf(w, r).find(({ kind }) => kind === 'confessed')!;
    expect(memory.value).toBeLessThan(0);
    expect(Math.abs(memory.value)).toBeLessThan(Math.abs(w.state.secrets[0].points) / 2);
    expect(perform(w, { do: 'comeClean', secret: 0 })).toMatch(/nothing left/);
  });

  it('never start on their own: ignoring every offer keeps the mayor honest', () => {
    for (const card of DILEMMAS) expect(card.choices[card.otherwise].secret, card.id).toBeUndefined();
    const w = layOutTown(59, 500);
    raiseDilemma(w, 'cousin', 0);
    w.step += 144 * BALANCE.dilemmas.daysToAnswer;
    dilemmaDay(w);
    expect(w.state.secrets).toHaveLength(0);
  });
});

it('gives rivals names, personalities, and ads that need something real', () => {
  const bad = neglected(61);
  const ads = watch(bad, 47).filter(({ kind }) => kind === 'ad');
  expect(bad.state.rival!.name).toMatch(/^\S+ \S+$/);
  expect(ads.length).toBeGreaterThan(0);
  for (const ad of ads) {
    expect(ad.why!.length).toBeGreaterThan(0);
    // An ad about a need only runs when that need really costs people something.
    const points = /([\d.]+) points/.exec(ad.why![0]);
    if (points) expect(Number(points[1])).toBeGreaterThanOrEqual(BALANCE.elections.adFrom - 0.05);
  }
});
