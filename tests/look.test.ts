import { describe, expect, it } from 'vitest';
import { buildingShape, heightOf, lampShape } from '../src/render/models.ts';
import { darkness, monthAt, weatherAt } from '../src/render/sky.ts';
import { Built } from '../src/sim/tiles.ts';
import { layOutTown } from '../src/sim/town.ts';
import { areaMix } from '../src/ui/sound.ts';

describe('building models', () => {
  const kinds = [
    [Built.Homes, 3], [Built.Shops, 3], [Built.Industry, 3], [Built.Park, 1], [Built.FireStation, 1],
    [Built.PoliceStation, 1], [Built.Clinic, 1], [Built.School, 1], [Built.BusStop, 1],
  ] as const;

  it('fit on their tile, stand on the ground, and stay simple enough to draw by the thousand', () => {
    for (const [kind, levels] of kinds) {
      for (let level = 1; level <= levels; level++) {
        const shape = buildingShape(kind, level);
        shape.computeBoundingBox();
        const { min, max } = shape.boundingBox!;
        const name = `kind ${kind}, level ${level}`;
        expect(Math.max(-min.x, -min.z, max.x, max.z), name).toBeLessThanOrEqual(0.58);
        expect(min.y, name).toBeGreaterThanOrEqual(-0.001);
        expect(max.y, name).toBeGreaterThanOrEqual(heightOf(kind, level) * 0.9);
        expect(shape.getAttribute('position').count / 3, name).toBeLessThan(700);
        expect(shape.getAttribute('glow').count, name).toBe(shape.getAttribute('position').count);
      }
    }
    expect(lampShape().getAttribute('position').count / 3).toBeLessThan(60);
  });

  it('have windows that light up at night in buildings where people live and work', () => {
    for (const kind of [Built.Homes, Built.Shops, Built.Industry]) {
      const glow = buildingShape(kind, 2).getAttribute('glow').array;
      expect(new Set([...glow].filter((value) => value > 0 && value < 1)).size).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('day, night, and weather', () => {
  it('is light at noon and dark at midnight', () => {
    expect(darkness(72)).toBe(0);
    expect(darkness(0)).toBe(1);
    expect(darkness(144 * 5 + 72)).toBe(0);
  });

  it('snows only in winter, rains in the warmer months, and never jumps', () => {
    let rainy = 0;
    let before = weatherAt(9, 0);
    for (let clock = 0; clock < 144 * 48; clock += 0.5) {
      const now = weatherAt(9, clock);
      const month = monthAt(clock);
      if (month > 3 && month < 10.9) expect(now.snowfall + now.snow).toBe(0);
      if (month > 0.1 && month < 1.5) expect(now.snow).toBeGreaterThan(0.8);
      if (now.rain > 0.5) rainy++;
      for (const key of ['rain', 'snowfall', 'snow'] as const) expect(Math.abs(now[key] - before[key])).toBeLessThan(0.15);
      before = now;
    }
    expect(rainy).toBeGreaterThan(200);
  });
});

it('sounds like the place the camera is looking at', () => {
  const w = layOutTown(12, 1500);
  const { size } = w.city;
  const at = (tile: number) => areaMix(w.city, { kind: w.places.kind, level: w.places.level }, tile % size, Math.floor(tile / size), 10);
  const factory = at(w.places.of(Built.Industry)[10]);
  const home = at(w.places.of(Built.Homes)[60]);
  const wild = at(w.city.terrain.findIndex((kind, tile) => kind === 2 && [1, 2, 3, size, size * 2, size * 3].every((step) => w.city.terrain[tile + step] === 2 && w.city.built[tile + step] === 0)));
  expect(factory.industry).toBeGreaterThan(home.industry);
  expect(home.town).toBeGreaterThan(wild.town);
  expect(wild.nature).toBeGreaterThan(home.nature);
  expect(home.traffic).toBeGreaterThan(wild.traffic);
});
