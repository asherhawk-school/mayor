import { describe, expect, it } from 'vitest';
import { roadLook } from '../src/render/roadLook.ts';
import { Terrain } from '../src/sim/tiles.ts';
import { grassCity, stroke } from './helpers.ts';

const at = (x: number, z: number) => z * 128 + x;

describe('road lines', () => {
  it('run down the middle of a plain road and stop at a junction', () => {
    const sim = grassCity();
    sim.apply(stroke('road', 5, 10, 15, 10));
    sim.apply(stroke('road', 10, 5, 10, 15));
    expect(roadLook(sim.city, at(7, 10))).toMatchObject({ runs: 'x', dashes: [false, true, false, true], solid: [false, false] });
    expect(roadLook(sim.city, at(10, 7))).toMatchObject({ runs: 'z', dashes: [true, false, true, false] });
    expect(roadLook(sim.city, at(10, 10))).toMatchObject({ runs: null, dashes: [false, false, false, false] });
  });

  it('separate roads drawn side by side', () => {
    const sim = grassCity();
    sim.apply(stroke('road', 5, 10, 20, 10));
    sim.apply(stroke('road', 5, 11, 20, 11));
    const top = roadLook(sim.city, at(12, 10));
    expect(top).toMatchObject({ runs: 'x', dashes: [false, true, false, true], solid: [false, true] });
    // The line is drawn once, by the lane above it.
    expect(roadLook(sim.city, at(12, 11))).toMatchObject({ runs: 'x', solid: [false, false] });
    // A side street leaves a clear gap where it joins.
    sim.apply(stroke('road', 12, 12, 12, 18));
    expect(roadLook(sim.city, at(12, 11))).toMatchObject({ runs: null, dashes: [false, false, false, false] });
    expect(roadLook(sim.city, at(14, 11)).runs).toBe('x');
  });

  it('leave the middle clear where two wide roads cross', () => {
    const sim = grassCity();
    for (const row of [10, 11]) sim.apply(stroke('road', 2, row, 20, row));
    for (const column of [10, 11]) sim.apply(stroke('road', column, 2, column, 20));
    for (const x of [10, 11]) for (const z of [10, 11]) expect(roadLook(sim.city, at(x, z))).toMatchObject({ runs: null, solid: [false, false] });
    expect(roadLook(sim.city, at(10, 5))).toMatchObject({ runs: 'z', solid: [true, false] });
  });

  it('know when a road is a bridge', () => {
    const sim = grassCity({ '7,5': Terrain.Water });
    sim.apply(stroke('road', 5, 5, 9, 5));
    expect(roadLook(sim.city, at(7, 5))).toMatchObject({ isBridge: true, joined: [false, true, false, true] });
    expect(roadLook(sim.city, at(6, 5)).isBridge).toBe(false);
  });
});
