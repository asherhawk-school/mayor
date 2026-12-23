import { SERIES_COLORS } from '../config/view.ts';
import { dateText, monthName, yearOf } from '../sim/calendar.ts';
import type { Edition } from '../sim/paper.ts';
import type { NewsReport } from '../sim/reports.ts';
import { LineChart, type Series } from './chart.ts';
import { count, dollars, el } from './page.ts';

const TABS = ['Newspaper', 'Events', 'Charts'] as const;
type Tab = (typeof TABS)[number];
const whole = (value: number) => Math.round(value).toLocaleString('en-US');
const percent = (value: number) => `${Math.round(value)}%`;

/** The city newspaper, a list of everything that happened, and charts of the city's history. */
export class NewsPanel {
  readonly element = el('div', { className: 'paper' });
  private readonly goTo: (tile: number) => void;
  private readonly pages: Record<Tab, HTMLElement> = { Newspaper: el('div'), Events: el('div'), Charts: el('div', { className: 'charts' }) };
  private readonly tabs = new Map<Tab, HTMLButtonElement>();
  private readonly people = new LineChart('People');
  private readonly feelings = new LineChart('Happiness and support');
  private readonly money = new LineChart('Pay and rent, per day');
  private readonly jobless = new LineChart('Out of work');
  private keys = { paper: '', events: '' };
  /** How many issues back the player is reading. */
  private back = 0;
  private editions: Edition[] = [];
  private city = '';

  constructor(goTo: (tile: number) => void) {
    this.goTo = goTo;
    const bar = el('div', { className: 'tabs', role: 'tablist' });
    for (const name of TABS) {
      const button = el('button', { type: 'button', role: 'tab', textContent: name });
      button.addEventListener('click', () => this.open(name));
      this.tabs.set(name, button);
      this.pages[name].setAttribute('role', 'tabpanel');
      this.pages[name].setAttribute('aria-label', name);
      bar.append(button);
    }
    this.pages.Charts.append(this.people.element, this.feelings.element, this.money.element, this.jobless.element);
    this.element.append(bar, ...Object.values(this.pages));
    this.open('Newspaper');
  }

  private open(tab: Tab): void {
    for (const name of TABS) {
      this.pages[name].hidden = name !== tab;
      this.tabs.get(name)!.setAttribute('aria-selected', String(name === tab));
    }
  }

  update({ items, editions, history }: NewsReport, city: string): void {
    const paperKey = `${city} ${editions[0]?.day}`;
    if (paperKey !== this.keys.paper) {
      this.keys.paper = paperKey;
      this.city = city;
      this.editions = editions;
      this.back = 0;
      this.print();
    }
    const eventsKey = `${city} ${items.length} ${items[0]?.id}`;
    if (eventsKey !== this.keys.events) {
      this.keys.events = eventsKey;
      this.list(items);
    }
    const label = (i: number) => dateText(history[i].day);
    const one = (name: string, pick: (day: NewsReport['history'][number]) => number, color = 0): Series => ({ name, color: SERIES_COLORS[color], values: history.map(pick) });
    this.people.show({ series: [one('People', (day) => day.population)], label, format: whole });
    this.feelings.show({ series: [one('Happiness', (day) => day.happiness), one('Support for you', (day) => day.support, 1)], label, format: whole, low: 0, high: 100 });
    this.money.show({ series: [one('Pay', (day) => day.wage), one('Rent', (day) => day.rent, 1)], label, format: dollars, low: 0 });
    this.jobless.show({ series: [one('Out of work', (day) => day.unemployment * 100)], label, format: percent, low: 0 });
  }

  private print(): void {
    const issue = this.editions[this.back];
    if (!issue) {
      this.pages.Newspaper.replaceChildren(el('p', { className: 'quiet', textContent: `The first issue of The ${this.city} News comes out after three days.` }));
      return;
    }
    const sheet = el('article', { className: 'issue' });
    const from = monthName(issue.from);
    const to = monthName(issue.day - 1);
    sheet.append(
      el('p', { className: 'masthead', textContent: `The ${this.city} News` }),
      el('p', { className: 'issue-date', textContent: `${from === to ? to : `${from} to ${to}`}, year ${yearOf(issue.day - 1)}` }),
      el('h3', { textContent: issue.headline }),
      el('p', { className: 'lead', textContent: issue.lead }),
      ...issue.stories.map((text) => el('p', { textContent: text })),
    );
    if (issue.quote) {
      const quote = el('blockquote', { textContent: `“${issue.quote.text}”` });
      quote.append(el('cite', { textContent: issue.quote.who }));
      sheet.append(quote);
    }
    const older = el('button', { type: 'button', textContent: 'Older', disabled: this.back >= this.editions.length - 1 });
    const newer = el('button', { type: 'button', textContent: 'Newer', disabled: this.back === 0 });
    older.addEventListener('click', () => this.turn(1));
    newer.addEventListener('click', () => this.turn(-1));
    const row = el('div', { className: 'row' });
    row.append(older, newer);
    this.pages.Newspaper.replaceChildren(sheet, row);
  }

  private turn(by: number): void {
    this.back += by;
    this.print();
  }

  private list(items: NewsReport['items']): void {
    if (items.length === 0) return this.pages.Events.replaceChildren(el('p', { className: 'quiet', textContent: 'Nothing has happened yet. Start the clock.' }));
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
    this.pages.Events.replaceChildren(...nodes);
  }
}
