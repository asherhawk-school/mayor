export interface Spot {
  x: number;
  y: number;
}

/** Turns two moving fingers into a zoom and a turn. Positions are in pixels, with y down. */
export class TwoFingers {
  private spread: number;
  private angle: number;

  constructor(a: Spot, b: Spot) {
    this.spread = spreadOf(a, b);
    this.angle = angleOf(a, b);
  }

  /** What changed since the last call. `zoom` below 1 moves closer, and `turn` is how far the camera swings around. */
  move(a: Spot, b: Spot): { middle: Spot; zoom: number; turn: number } {
    const spread = spreadOf(a, b);
    const angle = angleOf(a, b);
    let turn = angle - this.angle;
    // Crossing from one end of the scale to the other is a small turn, not a full circle.
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    const zoom = this.spread / spread;
    this.spread = spread;
    this.angle = angle;
    return { middle: middleOf(a, b), zoom, turn };
  }
}

export function middleOf(a: Spot, b: Spot): Spot {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Never quite 0, so two fingers pressed together cannot divide by nothing. */
function spreadOf(a: Spot, b: Spot): number {
  return Math.max(20, Math.hypot(b.x - a.x, b.y - a.y));
}

function angleOf(a: Spot, b: Spot): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}
