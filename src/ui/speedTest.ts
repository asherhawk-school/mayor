import type { Stage } from '../render/stage.ts';
import { byId, count } from './page.ts';

/** The frame rate readout. `P` shows it, and opening the game with `?stress` shows it on a full map. */
export class FpsMeter {
  private readonly element = byId('fps');
  private readonly frames: number[] = [];
  private sinceUpdate = 0;
  /** Added under the frame rate. */
  note = '';

  toggle(): void {
    this.element.hidden = !this.element.hidden;
  }

  frame(milliseconds: number): void {
    // Over a second means the tab was hidden or a test was running, not a slow frame.
    if (milliseconds > 1000) {
      this.frames.length = 0;
      return;
    }
    this.frames.push(milliseconds);
    if (this.frames.length > 240) this.frames.shift();
    this.sinceUpdate += milliseconds;
    if (this.element.hidden || this.sinceUpdate < 500) return;
    this.sinceUpdate = 0;
    const { average, slowest } = this.summary();
    this.element.textContent = `${average.toFixed(0)} fps, slowest 1% ${slowest.toFixed(0)} fps${this.note}`;
  }

  summary(): { average: number; slowest: number; frames: number } {
    const sorted = [...this.frames].sort((a, b) => a - b);
    const total = sorted.reduce((sum, ms) => sum + ms, 0);
    return {
      average: (1000 * sorted.length) / total,
      slowest: 1000 / sorted[Math.floor(sorted.length * 0.99)],
      frames: sorted.length,
    };
  }
}

/**
 * Draws frames as fast as possible, waiting for the graphics card each time.
 * This shows how much room is left, which a 60 Hz screen would hide.
 */
export function measureFrameCost(stage: Stage, frames = 120): { average: number; worst: number } {
  const times: number[] = [];
  stage.finishFrame();
  for (let i = 0; i < frames; i++) {
    const start = performance.now();
    stage.rig.turn((Math.PI * 2) / frames, 0);
    stage.render(1 / 60);
    stage.finishFrame();
    times.push(performance.now() - start);
  }
  return { average: times.reduce((sum, ms) => sum + ms, 0) / frames, worst: Math.max(...times) };
}

export function describeStress(stage: Stage, builtTiles: number): string {
  const cost = measureFrameCost(stage);
  const { calls, triangles } = stage.drawInfo();
  return (
    `\nSpeed test: ${count(builtTiles, 'tile')} built` +
    `\n${cost.average.toFixed(1)} ms to draw a frame (60 fps allows 16.7)` +
    `\n${count(triangles, 'triangle')} in ${count(calls, 'draw call')}` +
    `\nNothing here is saved.`
  );
}
