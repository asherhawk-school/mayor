import { SHADOWS } from '../config/view.ts';
import type { CameraRig } from './cameraRig.ts';

/** The square of ground that gets shadows. */
export interface ShadowArea {
  x: number;
  z: number;
  /** Half the width. */
  reach: number;
}

/**
 * Covers the ground on screen. Sizes and positions move in steps, so a small
 * camera move keeps the same area and the shadows do not have to be redrawn.
 */
export function shadowArea(rig: CameraRig, mapSize: number): ShadowArea {
  let x1 = Infinity;
  let x2 = -Infinity;
  let z1 = Infinity;
  let z2 = -Infinity;
  // The far edge of the view is skipped. Shadows there are too small to see.
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, SHADOWS.top], [1, SHADOWS.top]]) {
    const at = rig.groundAt(sx, sy);
    if (!at) return { x: mapSize / 2, z: mapSize / 2, reach: SHADOWS.maxReach };
    x1 = Math.min(x1, at.x);
    x2 = Math.max(x2, at.x);
    z1 = Math.min(z1, at.z);
    z2 = Math.max(z2, at.z);
  }
  const needed = Math.hypot(x2 - x1, z2 - z1) / 2 + 2;
  // Room to move one grid step without uncovering a corner.
  const reach = SHADOWS.step ** Math.ceil(Math.log(needed * 1.2) / Math.log(SHADOWS.step));
  if (reach >= SHADOWS.maxReach) return { x: mapSize / 2, z: mapSize / 2, reach: SHADOWS.maxReach };
  const grid = reach / 6;
  const snap = (value: number) => Math.round(value / grid) * grid;
  return { x: snap((x1 + x2) / 2), z: snap((z1 + z2) / 2), reach };
}

/**
 * Decides whether this device can afford shadows. If the game runs slowly, it
 * tries without them. They stay off only if that made a real difference.
 */
export class ShadowJudge {
  on = true;
  private stage: 'warming up' | 'watching' | 'without' | 'decided' = 'warming up';
  private elapsed = 0;
  private frames = 0;
  private slowRate = 0;

  frame(seconds: number): void {
    // A long gap means the tab was hidden, which says nothing about speed.
    if (this.stage === 'decided' || seconds > 0.5) return;
    this.elapsed += seconds;
    this.frames++;
    if (this.elapsed < SHADOWS.watchSeconds) return;
    const rate = this.frames / this.elapsed;
    this.elapsed = this.frames = 0;
    if (this.stage === 'warming up') this.stage = 'watching';
    else if (this.stage === 'watching' && rate < SHADOWS.slowFps) {
      this.slowRate = rate;
      this.stage = 'without';
      this.on = false;
    } else if (this.stage === 'without') {
      this.stage = 'decided';
      this.on = rate < this.slowRate * SHADOWS.worthIt;
    }
  }
}
