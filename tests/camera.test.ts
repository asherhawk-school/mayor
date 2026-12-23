import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA } from '../src/config/view.ts';
import { CameraRig } from '../src/render/cameraRig.ts';

const settle = (rig: CameraRig) => {
  for (let i = 0; i < 300; i++) rig.update(1 / 60);
};

describe('camera', () => {
  it('stays inside its limits no matter how far it is pushed', () => {
    const rig = new CameraRig(128);
    for (const direction of [1, -1]) {
      for (let i = 0; i < 200; i++) {
        rig.pan(direction, direction);
        rig.turn(direction * 0.5, direction * 0.5);
        rig.zoom(direction > 0 ? 1.5 : 0.6, 0.8, 0.4);
        rig.update(1 / 60);
        const { x, z, pitch, distance } = rig.view;
        for (const value of [x, z]) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(128);
        }
        expect(pitch).toBeGreaterThanOrEqual(CAMERA.minPitch - 1e-9);
        expect(pitch).toBeLessThanOrEqual(CAMERA.maxPitch + 1e-9);
        expect(distance).toBeGreaterThanOrEqual(CAMERA.minDistance - 1e-9);
        expect(distance).toBeLessThanOrEqual(CAMERA.maxDistance + 1e-9);
      }
    }
  });

  it('finds the ground under a screen point, matching what Three.js draws', () => {
    const rig = new CameraRig(128);
    rig.aspect = 1.6;
    rig.pan(0.3, -0.2);
    rig.turn(0.9, 0.2);
    settle(rig);
    const camera = new PerspectiveCamera(CAMERA.fov, rig.aspect, 0.5, 600);
    const { x, y, z } = rig.position();
    camera.position.set(x, y, z);
    camera.lookAt(rig.view.x, 0, rig.view.z);
    camera.updateMatrixWorld();
    for (const [sx, sy] of [[0, 0], [0.7, -0.6], [-0.9, 0.5], [0.2, 0.9]]) {
      const ground = rig.groundAt(sx, sy)!;
      const onScreen = new Vector3(ground.x, 0, ground.z).project(camera);
      expect(onScreen.x).toBeCloseTo(sx, 5);
      expect(onScreen.y).toBeCloseTo(sy, 5);
    }
  });

  it('keeps the ground under the pointer when zooming and dragging', () => {
    const rig = new CameraRig(128);
    const before = rig.groundAt(0.4, -0.3)!;
    rig.zoom(0.7, 0.4, -0.3);
    settle(rig);
    expect(rig.groundAt(0.4, -0.3)!.x).toBeCloseTo(before.x, 3);
    expect(rig.groundAt(0.4, -0.3)!.z).toBeCloseTo(before.z, 3);

    const grabbed = rig.groundAt(0, 0)!;
    rig.dragTo(grabbed, 0.2, 0.1);
    expect(rig.groundAt(0.2, 0.1)!.x).toBeCloseTo(grabbed.x, 5);
    expect(rig.groundAt(0.2, 0.1)!.z).toBeCloseTo(grabbed.z, 5);
  });

  it('pans the way the screen faces', () => {
    const rig = new CameraRig(128);
    const ahead = rig.groundAt(0, 0.3)!;
    const { x, z } = rig.view;
    rig.pan(0, 0.2);
    settle(rig);
    const moved = { x: rig.view.x - x, z: rig.view.z - z };
    expect(moved.x * (ahead.x - x) + moved.z * (ahead.z - z)).toBeGreaterThan(0);
  });
});
