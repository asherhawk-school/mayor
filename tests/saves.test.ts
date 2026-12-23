import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { SAVES } from '../src/config/view.ts';
import { copyCity, createCity, type City } from '../src/sim/city.ts';
import { goalView } from '../src/sim/goals.ts';
import { createRng } from '../src/sim/rng.ts';
import { SAVE_VERSION, makeSave, packWorld, readSave, type AnySave, type SaveRecord } from '../src/sim/save.ts';
import type { Stroke } from '../src/sim/stroke.ts';
import { foundTown } from '../src/sim/town.ts';
import { World } from '../src/sim/world.ts';
import type { Claim } from '../src/worker/cityLock.ts';
import type { FromSim, ToSim } from '../src/worker/protocol.ts';
import { SaveStore } from '../src/worker/saveStore.ts';
import { SimHost } from '../src/worker/simHost.ts';
import { randomStroke, sameCity, sameData, stroke } from './helpers.ts';

let browser: IDBFactory;
/** Cities being played, shared by every open tab, as in a real browser. */
let held: Set<string>;

const claim: Claim = (id) => {
  if (held.has(id)) return Promise.resolve(null);
  held.add(id);
  return Promise.resolve(() => void held.delete(id));
};

/** What the browser does when a page closes or reloads. */
const closeAllTabs = () => held.clear();

beforeEach(() => {
  browser = new IDBFactory();
  held = new Set();
});

/** Opens the game the way a page load does, and keeps a copy of the city the way the page does. */
async function openPage(newSeed = 5, isReload = true) {
  if (isReload) closeAllTabs();
  const messages: FromSim[] = [];
  const page = { city: null as unknown as City, cityKey: 0, messages };
  const host = new SimHost(
    (message) => {
      messages.push(message);
      if (message.type === 'city') {
        page.city = message.city;
        page.cityKey = message.cityKey;
      } else if (message.type === 'tiles') {
        message.tiles.forEach((tile, i) => {
          page.city.terrain[tile] = message.terrain[i];
          page.city.built[tile] = message.built[i];
        });
      } else if (message.type === 'tick') {
        page.city.money = message.money;
      }
    },
    () => SaveStore.open(browser),
    claim,
  );
  const send = async (message: ToSim) => {
    await host.receive(message);
    await host.settled();
  };
  await send({ type: 'start', newSeed, stress: null });
  const last = <T extends FromSim['type']>(type: T) =>
    messages.findLast((m): m is Extract<FromSim, { type: T }> => m.type === type);
  return { page, host, send, last };
}

describe('autosave', () => {
  it('brings back exactly the same roads and zones after a reload', async () => {
    const first = await openPage(12);
    expect(first.last('city')?.isNew).toBe(true);
    const rng = createRng(99);
    for (let i = 0; i < 40; i++) {
      void first.host.receive({ type: 'stroke', cityKey: first.page.cityKey, stroke: randomStroke(rng, 128) });
    }
    await first.host.settled();
    expect(first.page.city.built.some((b) => b !== 0)).toBe(true);

    const second = await openPage(777);
    expect(second.last('city')?.isNew).toBe(false);
    expect(sameCity(second.page.city, first.page.city)).toBe(true);
  });

  it('also saves after an undo', async () => {
    const first = await openPage();
    const { cityKey } = first.page;
    await first.send({ type: 'stroke', cityKey, stroke: stroke('road', 60, 74, 68, 74) });
    await first.send({ type: 'undo', cityKey });
    expect(sameCity((await openPage()).page.city, foundTown(5).city)).toBe(true);
  });

  it('saves a lost election at once, so a reload cannot undo it', async () => {
    const game = await openPage(5);
    await game.send({ type: 'speed', speed: 10 });
    // Four steps at a time. Nobody builds anything, so the first election is lost.
    for (let i = 0; i < 2_000 && !game.last('election'); i++) {
      game.host.elapse(0.2);
      // Lets earlier saves finish, or the last of them would catch the result by luck.
      if (!game.last('election')) await game.host.settled();
    }
    expect(game.last('election')?.result.won).toBe(false);
    await game.host.settled();
    const again = await openPage();
    expect(again.last('tick')?.over).toBe('voted out');
    expect(again.last('election')?.result.won).toBe(false);
  });

  it('keeps the old city when a new one is started', async () => {
    const game = await openPage(5);
    await game.send({ type: 'stroke', cityKey: 1, stroke: stroke('road', 60, 74, 68, 74) });
    await game.send({ type: 'new-city', seed: 6, name: 'Second' });
    await game.send({ type: 'list-saves' });
    expect(game.last('saves')!.saves).toHaveLength(2);
    expect((await openPage()).page.city.name).toBe('Second');
  });

  it('keeps only the newest autosaves, and never deletes named saves', async () => {
    const game = await openPage();
    await game.send({ type: 'save', name: 'Keep me' });
    for (let i = 0; i < SAVES.maxAutosaves + 3; i++) await game.send({ type: 'new-city', seed: i, name: `City ${i}` });
    await game.send({ type: 'list-saves' });
    const saves = game.last('saves')!.saves;
    expect(saves.filter((s) => s.kind === 'auto')).toHaveLength(SAVES.maxAutosaves);
    expect(saves.filter((s) => s.kind === 'manual')).toHaveLength(1);
  });

  it('saves an edit made while old autosaves are being cleared out', async () => {
    const store = await SaveStore.open(browser);
    const realList = store.list.bind(store);
    let lists = 0;
    let host: SimHost;
    // The first list looks for a city to open. The second is the clear-out, and the edit lands in the middle of it.
    store.list = async () => {
      const saves = await realList();
      if (++lists === 2) {
        void host.receive({ type: 'stroke', cityKey: 1, stroke: stroke('road', 60, 74, 68, 74) });
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      return saves;
    };
    host = new SimHost(() => {}, () => Promise.resolve(store));
    await host.receive({ type: 'start', newSeed: 5, stress: null });
    await host.settled();
    expect(lists).toBe(2);
    expect((await openPage()).page.city.money).toBe(50_000 - 9 * 100);
  });

  it('ignores an edit meant for a city that is no longer open', async () => {
    const game = await openPage();
    await game.send({ type: 'new-city', seed: 6, name: 'Second' });
    await game.send({ type: 'stroke', cityKey: 1, stroke: stroke('road', 60, 74, 68, 74) });
    expect(sameCity(game.page.city, foundTown(6, 'Second').city)).toBe(true);
    expect(game.last('tiles')).toBeUndefined();
  });
});

describe('named saves', () => {
  it('loads a save, and playing on does not change it', async () => {
    const game = await openPage();
    await game.send({ type: 'stroke', cityKey: 1, stroke: stroke('road', 60, 74, 68, 74) });
    const moment = structuredClone(game.page.city);
    await game.send({ type: 'save', name: 'Main Street' });
    const { id } = game.last('saves')!.saves.find((s) => s.kind === 'manual')!;

    for (let round = 0; round < 2; round++) {
      await game.send({ type: 'load', id });
      expect(sameCity(game.page.city, moment)).toBe(true);
      await game.send({ type: 'stroke', cityKey: game.page.cityKey, stroke: stroke('homes', 60, 75, 68, 77) });
      expect(sameCity(game.page.city, moment)).toBe(false);
    }
  });

  it('can be deleted, but the open city cannot', async () => {
    const game = await openPage();
    await game.send({ type: 'save', name: 'Old' });
    const saves = game.last('saves')!.saves;
    for (const { id } of saves) await game.send({ type: 'delete-save', id });
    expect(game.last('saves')!.saves.map((s) => s.kind)).toEqual(['auto']);
    expect(game.last('notice')).toMatchObject({ tone: 'bad' });
  });
});

describe('bad saves', () => {
  const save = () => makeSave(foundTown(1), { id: 'auto-x', kind: 'auto', name: 'X', savedAt: 1 });

  it('puts a version number in every save', () => {
    expect(save().version).toBe(SAVE_VERSION);
  });

  it('refuses newer, unknown, and damaged saves', () => {
    expect(() => readSave({ ...save(), version: SAVE_VERSION + 1 })).toThrow(/newer version/);
    expect(() => readSave({ ...save(), version: undefined as unknown as number })).toThrow(/unknown version/);
    const short = save();
    short.world.city.built = short.world.city.built.slice(1);
    expect(() => readSave(short)).toThrow(/damaged/);
    const strange = save();
    strange.world.city.terrain[0] = 200;
    expect(() => readSave(strange)).toThrow(/damaged/);
  });

  it('starts a new city when the last one cannot be opened, and leaves the old save alone', async () => {
    const store = await SaveStore.open(browser);
    await store.put({ ...save(), version: 99 } as SaveRecord);
    const game = await openPage(8);
    expect(game.last('notice')?.text).toMatch(/newer version/);
    expect(sameCity(game.page.city, foundTown(8).city)).toBe(true);
    expect((await store.get('auto-x'))?.version).toBe(99);
  });

  it('still plays when the browser does not allow saving', async () => {
    const messages: FromSim[] = [];
    const host = new SimHost((m) => messages.push(m), () => Promise.reject(new Error('Blocked')));
    await host.receive({ type: 'start', newSeed: 3, stress: null });
    await host.receive({ type: 'stroke', cityKey: 1, stroke: stroke('road', 60, 74, 68, 74) });
    expect(messages.some((m) => m.type === 'tiles')).toBe(true);
    expect(messages.at(-1)).toEqual({ type: 'autosave', state: 'off' });
  });
});

describe('saving a living town', () => {
  it('brings back every detail, and the town carries on', () => {
    const played = foundTown(9);
    for (let i = 0; i < 500; i++) played.advance();
    const loaded = readSave(structuredClone(makeSave(played, { id: 'a', kind: 'auto', name: 'A', savedAt: 1 })));
    expect(sameData(packWorld(loaded), packWorld(played))).toBe(true);
    for (let i = 0; i < 300; i++) loaded.advance();
    expect(loaded.people.count).toBeGreaterThan(40);
  });

  /** A map drawn in the first version of the game, which had no people. */
  function oldMap(...strokes: Stroke[]): World {
    const drawn = new World(createCity(12));
    for (const each of strokes) expect(drawn.apply(each).ok).toBe(true);
    return readSave({ id: 'old', version: 1, kind: 'auto', name: 'Old Town', savedAt: 7, city: drawn.city });
  }
  const street = stroke('road', 54, 64, 74, 64);
  const homes = stroke('homes', 55, 65, 61, 66);
  const shops = stroke('shops', 65, 65, 69, 66);

  it('brings an old map to life when it has land for homes and work', () => {
    const w = oldMap(street, homes, stroke('homes', 55, 62, 74, 63), shops, stroke('industry', 70, 65, 73, 66));
    expect(w.people.count).toBeGreaterThan(15);
    expect(w.totals!.workers).toBeGreaterThan(5);
    expect(w.state.rival).not.toBeNull();
    const start = w.people.count;
    for (let i = 0; i < 144 * 20; i++) w.advance();
    expect(w.people.count).toBeGreaterThan(start);
  });

  it('waits for land when an old map has only roads, and says what is missing', () => {
    const w = oldMap(street);
    for (let i = 0; i < 144; i++) w.advance();
    expect(w.people.count).toBe(0);
    expect(JSON.stringify(goalView(w))).toContain('Nobody lives here yet');
    w.apply(homes);
    w.apply(shops);
    for (let i = 0; i < 144; i++) w.advance();
    expect(w.people.count).toBeGreaterThan(15);
  });

  it('opens a map saved by the first version of the game, with its land, roads, and money', async () => {
    const old = createCity(33, 'Old Town');
    old.built[5000] = 1;
    old.money = 12_345;
    const record: AnySave = { id: 'auto-old', version: 1, kind: 'auto', name: 'Old Town', savedAt: 7, city: copyCity(old) };
    // The database as the first version left it.
    await new Promise<void>((resolve, reject) => {
      const request = browser.open('mayor', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('saves', { keyPath: 'id' });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const change = request.result.transaction('saves', 'readwrite');
        change.objectStore('saves').put(record);
        change.oncomplete = () => {
          request.result.close();
          resolve();
        };
      };
    });
    const game = await openPage(777);
    expect(game.last('notice')).toBeUndefined();
    expect(sameCity(game.page.city, old)).toBe(true);
    await game.send({ type: 'list-saves' });
    expect(game.last('saves')!.saves).toMatchObject([{ id: 'auto-old', name: 'Old Town', money: 12_345 }]);
  });
});

it('never saves a speed test', async () => {
  const messages: FromSim[] = [];
  const host = new SimHost((m) => messages.push(m), () => SaveStore.open(browser));
  await host.receive({ type: 'start', newSeed: 3, stress: 'map' });
  await host.settled();
  expect(messages[0].type).toBe('city');
  expect(await (await SaveStore.open(browser)).list()).toEqual([]);
});

describe('undo after a reload', () => {
  it('takes back the same edits, with their money, trees, and the people who lost their homes', async () => {
    const first = await openPage(12);
    const { cityKey } = first.page;
    const before = copyCity(first.page.city);
    const people = first.host.world.people;
    const homeless = () => [...first.host.world.households.home].filter((home, h) => home === -1 && first.host.world.households.alive[h]).length;
    const start = homeless();
    await first.send({ type: 'stroke', cityKey, stroke: stroke('road', 60, 74, 68, 74) });
    // Straight through the houses.
    await first.send({ type: 'stroke', cityKey, stroke: stroke('remove', 55, 60, 63, 66) });
    expect(homeless()).toBeGreaterThan(start);
    expect(people.count).toBeGreaterThan(0);

    const second = await openPage(777);
    expect(second.last('tick')?.undoCount).toBe(2);
    await second.send({ type: 'undo', cityKey: second.page.cityKey });
    await second.send({ type: 'undo', cityKey: second.page.cityKey });
    expect(second.last('tick')?.undoCount).toBe(0);
    expect(sameCity(second.page.city, before)).toBe(true);
    const { households } = second.host.world;
    expect([...households.home].filter((home, h) => home === -1 && households.alive[h])).toHaveLength(start);
  });

  it('still opens saves from before undo was kept', () => {
    const world = foundTown(3);
    world.apply(stroke('road', 60, 74, 68, 74));
    const record = makeSave(world, { id: 'old', kind: 'auto', name: 'Old', savedAt: 1 });
    delete record.world.undo;
    const opened = readSave(record);
    expect(opened.undoCount).toBe(0);
    expect(sameCity(opened.city, world.city)).toBe(true);
  });
});

describe('two tabs', () => {
  it('give the second tab its own copy, so neither saves over the other', async () => {
    const one = await openPage(12);
    await one.send({ type: 'stroke', cityKey: one.page.cityKey, stroke: stroke('road', 60, 74, 68, 74) });
    const two = await openPage(777, false);
    expect(two.page.city.name).toBe(`${one.page.city.name} (copy)`);
    expect(two.last('notice')?.text).toContain('open in another tab');

    // Only looking leaves nothing behind.
    await two.send({ type: 'save-now' });
    await two.send({ type: 'list-saves' });
    expect(two.last('saves')?.saves).toHaveLength(1);

    await two.send({ type: 'stroke', cityKey: two.page.cityKey, stroke: stroke('homes', 60, 76, 66, 78) });
    await one.send({ type: 'stroke', cityKey: one.page.cityKey, stroke: stroke('shops', 70, 76, 74, 78) });
    await two.send({ type: 'list-saves' });
    const saves = two.last('saves')!.saves;
    expect(saves).toHaveLength(2);
    const store = await SaveStore.open(browser);
    for (const tab of [one, two]) {
      const id = saves.find(({ name }) => name === tab.page.city.name)!.id;
      expect(sameCity(readSave((await store.get(id))!).city, tab.page.city)).toBe(true);
    }
  });

  it('will not delete a city another tab is playing', async () => {
    const one = await openPage(12);
    const two = await openPage(777, false);
    await two.send({ type: 'list-saves' });
    await two.send({ type: 'delete-save', id: two.last('saves')!.saves[0].id });
    expect(two.last('notice')?.text).toContain('cannot be deleted');
    await one.send({ type: 'list-saves' });
    expect(one.last('saves')?.saves).toHaveLength(1);
  });

  it('never tidy away a city that is open in another tab', async () => {
    const one = await openPage(12);
    const two = await openPage(777, false);
    for (let i = 0; i < SAVES.maxAutosaves + 2; i++) await two.send({ type: 'new-city', seed: 100 + i, name: `City ${i}` });
    await two.send({ type: 'list-saves' });
    const names = two.last('saves')!.saves.map((save) => save.name);
    expect(names).toContain(one.page.city.name);
    // The ones nobody has open are still tidied.
    expect(names).not.toContain('City 0');
  });

  it('let a city go when a different one is opened', async () => {
    const one = await openPage(12);
    const name = one.page.city.name;
    await one.send({ type: 'new-city', seed: 4, name: 'Elsewhere' });
    expect(held.size).toBe(1);
    const two = await openPage(777, false);
    await two.send({ type: 'list-saves' });
    await two.send({ type: 'load', id: two.last('saves')!.saves.find((save) => save.name === name)!.id });
    expect(two.page.city.name).toBe(name);
    // Opening the city that is already open here is not another tab.
    await two.send({ type: 'list-saves' });
    await two.send({ type: 'load', id: two.last('saves')!.openId });
    expect(two.page.city.name).toBe(name);
  });
});
