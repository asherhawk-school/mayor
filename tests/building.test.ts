import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance.ts';
import { copyCity, createCity, type City } from '../src/sim/city.ts';
import { CitySim } from '../src/sim/citySim.ts';
import { createRng } from '../src/sim/rng.ts';
import { planStroke } from '../src/sim/stroke.ts';
import { Built, Terrain } from '../src/sim/tiles.ts';
import { grassCity, randomStroke, sameCity, stroke } from './helpers.ts';

const { road, zone, clearTrees, removeRoad } = BALANCE.build;

describe('roads', () => {
  it('draws a straight road and charges for each tile', () => {
    const sim = grassCity();
    expect(sim.apply(stroke('road', 10, 10, 14, 10))).toMatchObject({ ok: true, cost: 5 * road });
    expect(sim.city.money).toBe(50_000 - 5 * road);
    expect(sim.city.built.filter((b) => b === Built.Road)).toHaveLength(5);
  });

  it('turns one corner, in the direction that was asked for', () => {
    const { city } = grassCity();
    const at = (x: number, z: number) => z * city.size + x;
    const right = planStroke(city, stroke('road', 5, 5, 8, 9, 'x')).tiles;
    const down = planStroke(city, stroke('road', 5, 5, 8, 9, 'z')).tiles;
    expect(right).toHaveLength(8);
    expect(right).toContain(at(8, 5));
    expect(down).toHaveLength(8);
    expect(down).toContain(at(5, 9));
  });

  it('does not charge again for road that is already there', () => {
    const sim = grassCity();
    sim.apply(stroke('road', 10, 10, 14, 10));
    expect(planStroke(sim.city, stroke('road', 12, 10, 16, 10)).cost).toBe(2 * road);
    expect(sim.apply(stroke('road', 10, 10, 14, 10))).toEqual({ ok: false, reason: 'nothing-to-do' });
  });

  it('takes the other way around a corner when the first is blocked', () => {
    const { city } = grassCity({ '7,5': Terrain.Water });
    const plan = planStroke(city, stroke('road', 5, 5, 9, 9, 'x'));
    expect(plan.blocked).toEqual([]);
    expect(plan.tiles).toContain(9 * city.size + 5);
  });

  it('stops at an obstacle when there is no way around', () => {
    const { city } = grassCity({ '7,5': Terrain.Hill });
    const plan = planStroke(city, stroke('road', 5, 5, 9, 5));
    expect(plan.tiles).toHaveLength(2);
    expect(plan.blocked).toHaveLength(3);
  });

  it('clears trees for an added cost', () => {
    const sim = grassCity({ '6,5': Terrain.Trees });
    expect(sim.apply(stroke('road', 5, 5, 7, 5))).toMatchObject({ cost: 3 * road + clearTrees });
    expect(sim.city.terrain[5 * sim.city.size + 6]).toBe(Terrain.Grass);
  });
});

describe('zones', () => {
  it('fills a rectangle but leaves roads, water, and hills alone', () => {
    const sim = grassCity({ '5,5': Terrain.Water, '6,5': Terrain.Hill });
    sim.apply(stroke('road', 4, 6, 7, 6));
    const plan = planStroke(sim.city, stroke('homes', 7, 7, 4, 4));
    expect(plan.blocked).toHaveLength(2);
    expect(plan.tiles).toHaveLength(16 - 4 - 2);
    expect(plan.cost).toBe(10 * zone);
  });

  it('can be changed to another zone, or replaced by a road', () => {
    const sim = grassCity();
    sim.apply(stroke('homes', 4, 4, 6, 6));
    expect(sim.apply(stroke('shops', 4, 4, 4, 6))).toMatchObject({ ok: true, cost: 3 * zone });
    expect(sim.apply(stroke('road', 5, 4, 5, 6))).toMatchObject({ ok: true, cost: 3 * road });
    expect(sim.city.built.filter((b) => b === Built.Homes)).toHaveLength(3);
  });
});

describe('removing', () => {
  it('clears roads and zones and charges only for what it removes', () => {
    const sim = grassCity();
    sim.apply(stroke('road', 4, 4, 6, 4));
    sim.apply(stroke('homes', 4, 5, 6, 5));
    expect(sim.apply(stroke('remove', 0, 0, 20, 20))).toMatchObject({ ok: true, cost: 3 * removeRoad });
    expect(sim.city.built.every((b) => b === Built.None)).toBe(true);
  });
});

describe('money and limits', () => {
  it('refuses a stroke that costs too much and changes nothing', () => {
    const sim = grassCity({}, 250);
    const before = copyCity(sim.city);
    expect(sim.apply(stroke('road', 5, 5, 7, 5))).toEqual({ ok: false, reason: 'money', shortBy: 3 * road - 250 });
    expect(sim.city).toEqual(before);
  });

  it('ignores the part of a stroke that is off the map', () => {
    const { city } = grassCity();
    expect(planStroke(city, stroke('road', 0, 3, -5, 3)).tiles).toEqual([3 * city.size]);
    expect(planStroke(city, stroke('homes', 126, 126, 140, 140)).tiles).toHaveLength(4);
  });
});

describe('random play', () => {
  it.each([3, 77, 9001])('charges the previewed cost and undoes everything exactly (seed %i)', (seed) => {
    const sim = new CitySim(createCity(seed));
    sim.city.money = 100_000_000;
    const rng = createRng(seed);
    const history: City[] = [];
    let refused = 0;
    while (history.length < 150) {
      const before = copyCity(sim.city);
      const next = randomStroke(rng, sim.city.size);
      const preview = planStroke(sim.city, next);
      const result = sim.apply(next);
      if (!result.ok) {
        refused++;
        expect(sameCity(sim.city, before)).toBe(true);
        continue;
      }
      expect(result.cost).toBe(preview.cost);
      expect(sim.city.money).toBe(before.money - preview.cost);
      expect(sameCity(sim.city, before)).toBe(false);
      history.push(before);
    }
    expect(refused).toBeGreaterThan(0);
    while (history.length > 0) {
      sim.undo();
      expect(sameCity(sim.city, history.pop()!)).toBe(true);
    }
    expect(sim.undo()).toBeNull();
  });

  it('forgets the oldest edits past the undo limit', () => {
    const sim = grassCity();
    for (let i = 0; i < BALANCE.undoLimit + 5; i++) sim.apply(stroke('homes', i % 100, Math.floor(i / 100)));
    expect(sim.undoCount).toBe(BALANCE.undoLimit);
  });
});
