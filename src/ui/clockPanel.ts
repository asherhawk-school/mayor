import { BALANCE } from '../config/balance.ts';
import { clockText, dateText } from '../sim/calendar.ts';
import { byId } from './page.ts';

const LABELS = ['Pause', '1x', '3x', '10x'];

/** The date, the time of day, and the speed buttons. */
export class ClockPanel {
  /** Index into the list of speeds. 0 is paused. */
  private chosen = 0;
  private lastRunning = 1;
  private readonly buttons: HTMLButtonElement[];
  private readonly onSpeed: (speed: number) => void;

  constructor(onSpeed: (speed: number) => void) {
    this.onSpeed = onSpeed;
    this.buttons = BALANCE.time.speeds.map((_, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = LABELS[i];
      button.title = i === 0 ? 'Pause (tap Space)' : `${LABELS[i]} speed`;
      button.addEventListener('click', () => this.choose(i));
      return button;
    });
    byId('speeds').append(...this.buttons);
    this.choose(0);
  }

  get speed(): number {
    return BALANCE.time.speeds[this.chosen];
  }

  choose(index: number): void {
    this.chosen = index;
    if (index > 0) this.lastRunning = index;
    this.buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    this.onSpeed(this.speed);
  }

  togglePause(): void {
    this.choose(this.chosen === 0 ? this.lastRunning : 0);
  }

  show(step: number): void {
    const day = Math.floor(step / 144);
    byId('date').textContent = dateText(day);
    byId('time').textContent = clockText(step);
  }
}
