import { describe, expect, it } from 'vitest';
import { CAMERA } from '../src/config/view.ts';
import { CameraRig } from '../src/render/cameraRig.ts';
import { forTouch } from '../src/ui/page.ts';
import { TwoFingers, middleOf, type Spot } from '../src/ui/twoFingers.ts';

const WIDTH = 400;
const HEIGHT = 800;
const toScreen = ({ x, y }: Spot): [number, number] => [(x / WIDTH) * 2 - 1, 1 - (y / HEIGHT) * 2];

describe('two fingers', () => {
  it('keep hold of the same spots on the ground while they move, spread, and twist', () => {
    const rig = new CameraRig(128);
    rig.aspect = WIDTH / HEIGHT;
    // Looking almost straight down, the ground behaves like a sheet of paper under the fingers.
    rig.turn(0, 2);
    for (let i = 0; i < 300; i++) rig.update(1 / 60);
    let a = { x: 120, y: 300 };
    let b = { x: 280, y: 430 };
    const under = [a, b].map((finger) => rig.groundAt(...toScreen(finger))!);
    const grabbed = rig.groundAt(...toScreen(middleOf(a, b)))!;
    const fingers = new TwoFingers(a, b);
    const before = { ...rig.view };
    for (let i = 0; i < 30; i++) {
      // Both drift right and down, move apart, and turn clockwise.
      const middle = { x: 200 + i * 1.5, y: 365 + i * 2 };
      const reach = 103 + i * 2;
      const angle = 0.68 + i * 0.02;
      a = { x: middle.x - Math.cos(angle) * reach, y: middle.y - Math.sin(angle) * reach };
      b = { x: middle.x + Math.cos(angle) * reach, y: middle.y + Math.sin(angle) * reach };
      const moved = fingers.move(a, b);
      rig.pinch(grabbed, ...toScreen(moved.middle), moved.zoom, moved.turn);
    }
    expect(rig.view.distance).toBeLessThan(before.distance * 0.75);
    expect(Math.abs(rig.view.yaw - before.yaw)).toBeGreaterThan(0.4);
    [a, b].forEach((finger, i) => {
      const now = rig.groundAt(...toScreen(finger))!;
      expect(Math.hypot(now.x - under[i].x, now.z - under[i].z)).toBeLessThan(0.8);
    });
  });

  it('never jump when they meet or when the angle wraps around', () => {
    const fingers = new TwoFingers({ x: 100, y: 101 }, { x: 0, y: 100 });
    expect(Math.abs(fingers.move({ x: 100, y: 99 }, { x: 0, y: 100 }).turn)).toBeLessThan(0.05);
    const { zoom } = fingers.move({ x: 50, y: 50 }, { x: 50, y: 50 });
    expect(zoom).toBeGreaterThan(0);
    expect(zoom).toBeLessThan(10);
  });
});

it('the Tilt button goes from low to high and back around', () => {
  const rig = new CameraRig(128);
  const stops: number[] = [];
  for (let press = 0; press < 3; press++) {
    rig.nextTilt();
    for (let i = 0; i < 300; i++) rig.update(1 / 60);
    stops.push(rig.view.pitch);
  }
  expect(stops.map((pitch) => pitch.toFixed(2))).toEqual([CAMERA.tilts[2], CAMERA.tilts[0], CAMERA.tilts[1]].map((pitch) => pitch.toFixed(2)));
});

it('rewords mouse instructions for a finger', () => {
  expect(forTouch('Press 1x at the top of the screen, or tap Space. People will wake up.')).toBe('Press 1x at the top of the screen. People will wake up.');
  expect(forTouch('Click a house, then click a name.')).toBe('Tap a house, then tap a name.');
});
