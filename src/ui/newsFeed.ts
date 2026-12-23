import type { NewsItem } from '../sim/state.ts';
import { byId, el } from './page.ts';

const SHOWN = 3;
const SECONDS = 11;

/** The newest things that happened, in the corner of the map. Clicking one goes there. */
export class NewsFeed {
  private readonly list = byId('news');
  private readonly goTo: (tile: number) => void;

  constructor(goTo: (tile: number) => void) {
    this.goTo = goTo;
  }

  clear(): void {
    this.list.replaceChildren();
  }

  add(items: NewsItem[]): void {
    for (const { text, tone, tile } of items.slice(-SHOWN)) {
      const item = el('li', { className: `card ${tone}` });
      if (tile === undefined) item.textContent = text;
      else {
        const button = el('button', { type: 'button', textContent: text });
        button.addEventListener('click', () => this.goTo(tile));
        item.append(button);
      }
      this.list.append(item);
      setTimeout(() => item.remove(), SECONDS * 1000);
    }
    while (this.list.childElementCount > SHOWN) this.list.firstElementChild!.remove();
  }
}
