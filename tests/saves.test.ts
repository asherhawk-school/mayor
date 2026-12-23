import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { SAVES } from '../src/config/view.ts';
import { copyCity, createCity, type City } from '../src/sim/city.ts';
import { createRng } from '../src/sim/rng.ts';
import { SAVE_VERSION, makeSave, packWorld, readSave, type AnySave, type SaveRecord } from '../src/sim/save.ts';
import { foundTown } from '../src/sim/town.ts';
import type { FromSim, ToSim } from '../src/worker/protocol.ts';
import { SaveStore } from '../src/worker/saveStore.ts';
import { SimHost } from '../src/worker/simHost.ts';
import { randomStroke, sameCity, sameData, stroke } from './helpers.ts';

let browser: IDBFactory;

beforeEach(() => {
  browser = new IDBFactory();
});

/** Opens the game the way a page load does, and keeps a copy of the city the way the page does. */
async function openPage(newSeed = 5) {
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
