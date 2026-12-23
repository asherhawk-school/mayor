import { describe, expect, it } from 'vitest';
import { SHADOWS } from '../src/config/view.ts';
import { CameraRig } from '../src/render/cameraRig.ts';
import { ShaderChunk } from 'three';
import { ShadowJudge, shadowArea } from '../src/render/shadowPlan.ts';
import { simplerShadows } from '../src/render/shadows.ts';

function rigAt(distance: number, pitch: number, x = 64, z = 64): CameraRig {
  const rig = new CameraRig(128);
  rig.aspect = 1.8;
  Object.assign(rig.view, { distance, pitch, x, z, yaw: 0.7 });
  return rig;
}

describe('the area with shadows', () => {
  it('covers everything close enough to see them, at any zoom and angle', () => {
    for (const distance of [6, 15, 34, 60, 100, 165]) {
      for (const pitch of [0.56, 0.86, 1.45]) {
        const rig = rigAt(distance, pitch);
        const area = shadowArea(rig, 128);
        if (area.reach === SHADOWS.maxReach) continue;
        for (const [sx, sy] of [[-1, -1], [1, -1], [0, 0], [-1, SHADOWS.top], [1, SHADOWS.top]]) {
          const at = rig.groundAt(sx, sy)!;
          expect(Math.hypot(at.x - area.x, at.z - area.z)).toBeLessThanOrEqual(area.reach);
        }
      }
    }
    expect(shadowArea(rigAt(165, 0.56), 128)).toEqual({ x: 64, z: 64, reach: SHADOWS.maxReach });
  });

  it('stays put during small camera moves, so shadows are rarely drawn again', () => {
    const areas = new Set<string>();
    for (let i = 0; i < 100; i++) areas.add(JSON.stringify(shadowArea(rigAt(34, 0.86, 64 + i * 0.05), 128)));
    expect(areas.size).toBeLessThan(5);
  });
});

it('still finds the two lines of Three.js shadow code that it speeds up', () => {
  const after = simplerShadows(ShaderChunk.shadowmap_pars_fragment);
  expect(after).toContain('shadow = texture( shadowMap, shadowCoord.xyz );');
  expect(after).toContain('shadowIntensity * inside.x * inside.y');
  expect(after.match(/vogelDiskSample\( 0, 5/g)).toBeNull();
});

describe('turning shadows off on a slow device', () => {
  const run = (judge: ShadowJudge, seconds: number, fps: () => number) => {
    for (let time = 0; time < seconds; ) {
      const step = 1 / fps();
      judge.frame(step);
      time += step;
    }
  };

  it('leaves them on when the game is fast', () => {
    const judge = new ShadowJudge();
    run(judge, 60, () => 60);
    expect(judge.on).toBe(true);
  });

  it('keeps them off when that makes the game faster', () => {
    const judge = new ShadowJudge();
    run(judge, 60, () => (judge.on ? 25 : 50));
    expect(judge.on).toBe(false);
  });

  it('puts them back when something else is slow, and does not try again', () => {
    const judge = new ShadowJudge();
    let changes = 0;
    let last = judge.on;
    run(judge, 120, () => {
      if (judge.on !== last) changes++;
      last = judge.on;
      return 30;
    });
    expect(judge.on).toBe(true);
    expect(changes).toBe(2);
  });

  it('ignores the time a tab spends hidden', () => {
    const judge = new ShadowJudge();
    for (let i = 0; i < 20; i++) judge.frame(2);
    run(judge, 30, () => 60);
    expect(judge.on).toBe(true);
  });
});
