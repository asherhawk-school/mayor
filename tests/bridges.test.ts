import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance.ts';
import { copyCity } from '../src/sim/city.ts';
import { bills } from '../src/sim/economy.ts';
import { planStroke } from '../src/sim/stroke.ts';
import { Built, Terrain } from '../src/sim/tiles.ts';
import { World } from '../src/sim/world.ts';
import { describePlan } from '../src/ui/costLabel.ts';
import { grassCity, sameCity, stroke } from './helpers.ts';

const { road, bridge, removeRoad } = BALANCE.build;

/** Water in columns 10 to 12, from the top of the map to the bottom. */
function riverCity() {
  const river: Record<string, number> = {};
  for (let z = 0; z < 128; z++) for (let x = 10; x <= 12; x++) river[`${x},${z}`] = Terrain.Water;
  return grassCity(river);
}

describe('bridges', () => {
  it('carry a road over water for a higher price', () => {
    const sim = riverCity();
    const before = copyCity(sim.city);
    const drag = stroke('road', 8, 5, 14, 5);
    expect(planStroke(sim.city, drag)).toMatchObject({ bridges: 3, blocked: [], cost: 4 * road + 3 * bridge });
    expect(sim.apply(drag)).toMatchObject({ ok: true, cost: 4 * road + 3 * bridge });
    expect(sim.city.terrain[5 * 128 + 11]).toBe(Terrain.Water);
    sim.undo();
    expect(sameCity(sim.city, before)).toBe(true);
  });

  it('are only used when there is no dry way around', () => {
    const { city } = grassCity({ '7,5': Terrain.Water });
    expect(planStroke(city, stroke('road', 5, 5, 9, 9, 'x'))).toMatchObject({ bridges: 0, cost: 9 * road });
    expect(planStroke(city, stroke('road', 5, 5, 9, 5))).toMatchObject({ bridges: 1, cost: 4 * road + bridge });
  });

  it('would rather cross water than stop at a hill', () => {
    const { city } = grassCity({ '7,5': Terrain.Hill, '5,7': Terrain.Water });
    const plan = planStroke(city, stroke('road', 5, 5, 9, 9, 'x'));
    expect(plan).toMatchObject({ bridges: 1, blocked: [] });
  });

  it('are for roads only, and never cross a hill', () => {
    const { city } = riverCity();
    expect(planStroke(city, stroke('homes', 10, 5, 12, 6)).tiles).toEqual([]);
    expect(planStroke(city, stroke('park', 11, 5)).tiles).toEqual([]);
    const hill = grassCity({ '7,5': Terrain.Hill }).city;
    expect(planStroke(hill, stroke('road', 5, 5, 9, 5)).tiles).toHaveLength(2);
  });

  it('join the two sides, cost more to look after, and can be taken down', () => {
    const w = new World(riverCity().city);
    w.apply(stroke('road', 5, 5, 9, 5));
    w.apply(stroke('road', 13, 5, 16, 5));
    const at = (x: number) => 5 * 128 + x;
    const daily = () => bills(w).find(({ line }) => line === 'roads')!.cost;
    expect(w.roads.connected(at(5), at(16))).toBe(false);
    expect(daily()).toBe(9 * BALANCE.dailyCost.road);
    w.apply(stroke('road', 9, 5, 13, 5));
    expect(w.roads.connected(at(5), at(16))).toBe(true);
    expect(w.roads.route(at(5), at(16))).toHaveLength(12);
    expect(daily()).toBe(9 * BALANCE.dailyCost.road + 3 * BALANCE.dailyCost.bridge);
    expect(w.apply(stroke('remove', 11, 5))).toMatchObject({ ok: true, cost: removeRoad });
    expect(w.city.built[at(11)]).toBe(Built.None);
    expect(w.roads.connected(at(5), at(16))).toBe(false);
  });

  it('show their price while dragging', () => {
    const { city } = riverCity();
    const words = describePlan(city, 'road', planStroke(city, stroke('road', 9, 5, 13, 5))).map(({ text }) => text);
    expect(words).toContain('Includes $1,800 for 3 bridge tiles');
  });
});
