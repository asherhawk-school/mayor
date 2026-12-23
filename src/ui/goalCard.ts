import type { GoalView } from '../sim/goals.ts';
import { byId, el, forTouch, isTouchScreen } from './page.ts';

/** One small goal at a time, for learning the game. */
export class GoalCard {
  private readonly card = byId('goal');
  private readonly title = el('b');
  private readonly how = el('p');
  private readonly count = el('small');
  private shown = '';
  private last: GoalView | null = null;

  constructor(hide: () => void) {
    const close = el('button', { type: 'button', className: 'link', textContent: 'Hide goals' });
    close.addEventListener('click', hide);
    const foot = el('footer');
    foot.append(this.count, close);
    this.card.append(this.title, this.how, foot);
  }

  /** Returns the title of a goal that was just finished, or null. */
  update(goal: GoalView | null): string | null {
    const before = this.last;
    this.last = goal;
    this.card.hidden = goal === null;
    if (!goal) return null;
    const key = `${goal.number} ${goal.how}`;
    if (key !== this.shown) {
      this.shown = key;
      this.title.textContent = goal.title;
      this.how.textContent = isTouchScreen() ? forTouch(goal.how) : goal.how;
      this.count.textContent = `Goal ${goal.number} of ${goal.of}`;
    }
    return before && goal.number > before.number ? before.title : null;
  }

  /** Call when a different city opens, so its goals do not look newly finished. */
  reset(): void {
    this.last = null;
    this.shown = '';
  }
}
