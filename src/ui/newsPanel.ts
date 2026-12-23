import { dateText } from '../sim/calendar.ts';
import type { NewsReport } from '../sim/reports.ts';
import { count, el } from './page.ts';

/** Everything that happened lately, newest first, with the reasons behind the bad parts. */
export class NewsPanel {
  readonly element = el('div', { className: 'paper' });
  private readonly goTo: (tile: number) => void;
  private key = '';

  constructor(goTo: (tile: number) => void) {
    this.goTo = goTo;
  }

  update({ items }: NewsReport): void {
    const key = `${items.length} ${items[0]?.id}`;
    if (key === this.key) return;
    this.key = key;
    if (items.length === 0) return this.element.replaceChildren(el('p', { className: 'quiet', textContent: 'Nothing has happened yet. Start the clock.' }));
    const nodes: Node[] = [];
    let day = -1;
    for (const { day: when, text, tone, tile, why, warnedOn } of items) {
      if (when !== day) {
        day = when;
        nodes.push(el('h3', { textContent: dateText(when) }));
      }
      const story = el('article', { className: tone });
      story.append(el('p', { textContent: text }));
      if (why && why.length > 0) {
        const notice = warnedOn !== undefined && when > warnedOn ? ` There were signs ${count(when - warnedOn, 'day')} earlier.` : '';
        story.append(el('p', { className: 'why-line', textContent: `Why: ${why.join('. ')}.${notice}` }));
      }
      if (tile !== undefined) {
        const show = el('button', { type: 'button', className: 'link', textContent: 'Show on map' });
        show.addEventListener('click', () => this.goTo(tile));
        story.append(show);
      }
      nodes.push(story);
    }
    this.element.replaceChildren(...nodes);
  }
}
