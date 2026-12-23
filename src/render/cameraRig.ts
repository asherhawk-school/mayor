import { CAMERA } from '../config/view.ts';

/** Where the camera is looking and from where. x and z are the point on the ground at the center of the view. */
export interface View {
  x: number;
  z: number;
  /** Radians. 0 looks toward negative z. */
  yaw: number;
  /** Radians above the horizon. */
  pitch: number;
  distance: number;
}

export interface GroundPoint {
  x: number;
  z: number;
}

/**
 * Camera movement, limits, and smoothing. This is only math, with no Three.js,
 * so the limits can be tested.
 */
export class CameraRig {
  /** What is on screen now. It glides toward `goal`. */
  readonly view: View;
  private readonly goal: View;
  private mapSize: number;
  aspect = 1;

  constructor(mapSize: number) {
    this.mapSize = mapSize;
    this.goal = this.home();
    this.view = { ...this.goal };
  }

  /** Jumps to the center of the map. */
  reset(mapSize: number): void {
    this.mapSize = mapSize;
    Object.assign(this.goal, this.home());
    Object.assign(this.view, this.goal);
  }

  /** Moves relative to the screen. Amounts are shares of the view distance. */
  pan(right: number, forward: number): void {
    const { yaw, distance } = this.goal;
    this.goal.x += (right * Math.cos(yaw) - forward * Math.sin(yaw)) * distance;
    this.goal.z += (-right * Math.sin(yaw) - forward * Math.cos(yaw)) * distance;
    this.limit();
  }

  turn(yaw: number, pitch: number): void {
    this.goal.yaw += yaw;
    this.goal.pitch += pitch;
    this.limit();
  }

  /** Zooms by a factor, keeping the ground at this screen point in place. Below 1 moves closer. */
  zoom(factor: number, screenX = 0, screenY = 0): void {
    const before = this.pointAt(this.goal, screenX, screenY);
    this.goal.distance *= factor;
    this.limit();
    const after = this.pointAt(this.goal, screenX, screenY);
    if (before && after) {
      this.goal.x += before.x - after.x;
      this.goal.z += before.z - after.z;
      this.limit();
    }
  }

  /** Moves the map so `grabbed` sits under this screen point. Not smoothed, so it feels attached to the hand. */
  dragTo(grabbed: GroundPoint, screenX: number, screenY: number): void {
    Object.assign(this.goal, this.view);
    const now = this.pointAt(this.view, screenX, screenY);
    if (!now) return;
    this.goal.x += grabbed.x - now.x;
    this.goal.z += grabbed.z - now.z;
    this.limit();
    this.view.x = this.goal.x;
    this.view.z = this.goal.z;
  }

  /** Two fingers at once: zooms, turns, and keeps `grabbed` under the middle of them. Not smoothed either. */
  pinch(grabbed: GroundPoint, screenX: number, screenY: number, zoom: number, turn: number): void {
    Object.assign(this.goal, this.view);
    this.goal.distance *= zoom;
    this.goal.yaw += turn;
    this.limit();
    Object.assign(this.view, this.goal);
    this.dragTo(grabbed, screenX, screenY);
  }

  /** Glides to the next steeper view, and from the steepest back to the lowest. */
  nextTilt(): void {
    this.goal.pitch = CAMERA.tilts.find((pitch) => pitch > this.goal.pitch + 0.05) ?? CAMERA.tilts[0];
  }

  /** Glides to a spot on the ground. Used to follow someone. */
  lookAt(x: number, z: number, closerThan = Infinity): void {
    this.goal.x = x;
    this.goal.z = z;
    this.goal.distance = Math.min(this.goal.distance, closerThan);
    this.limit();
  }

  update(seconds: number): void {
    const step = 1 - Math.exp(-CAMERA.smoothing * seconds);
    for (const key of ['x', 'z', 'yaw', 'pitch', 'distance'] as const) {
      this.view[key] += (this.goal[key] - this.view[key]) * step;
    }
  }

  /** The ground under a screen point, or null for the sky. Screen points go from -1 to 1, with y up. */
  groundAt(screenX: number, screenY: number): GroundPoint | null {
    return this.pointAt(this.view, screenX, screenY);
  }

  position(): { x: number; y: number; z: number } {
    const { x, z, yaw, pitch, distance } = this.view;
    const flat = Math.cos(pitch) * distance;
    return { x: x + Math.sin(yaw) * flat, y: Math.sin(pitch) * distance, z: z + Math.cos(yaw) * flat };
  }

  private home(): View {
    const middle = this.mapSize / 2;
    return { x: middle, z: middle, yaw: CAMERA.startYaw, pitch: CAMERA.startPitch, distance: CAMERA.startDistance };
  }

  private limit(): void {
    const { goal } = this;
    goal.x = clamp(goal.x, 0, this.mapSize);
    goal.z = clamp(goal.z, 0, this.mapSize);
    goal.pitch = clamp(goal.pitch, CAMERA.minPitch, CAMERA.maxPitch);
    goal.distance = clamp(goal.distance, CAMERA.minDistance, CAMERA.maxDistance);
  }

  private pointAt(view: View, screenX: number, screenY: number): GroundPoint | null {
    const { yaw, pitch, distance } = view;
    const reach = Math.tan((CAMERA.fov * Math.PI) / 360);
    const sideways = screenX * reach * this.aspect;
    const upward = screenY * reach;
    // The ray in camera terms is (sideways, upward, 1 forward). Split it into height and distance along the ground.
    const drop = Math.sin(pitch) - upward * Math.cos(pitch);
    if (drop < 0.02) return null;
    const travel = (Math.sin(pitch) * distance) / drop;
    const ahead = travel * (Math.cos(pitch) + upward * Math.sin(pitch)) - Math.cos(pitch) * distance;
    const across = travel * sideways;
    return {
      x: view.x + across * Math.cos(yaw) - ahead * Math.sin(yaw),
      z: view.z - across * Math.sin(yaw) - ahead * Math.cos(yaw),
    };
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
