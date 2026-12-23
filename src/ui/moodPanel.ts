import { SERIES_COLORS } from '../config/view.ts';
import { dateText } from '../sim/calendar.ts';
import type { MoodReport, OverlayKind } from '../sim/reports.ts';
import { LineChart } from './chart.ts';
import { count, el } from './page.ts';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** How the city feels, what bothers people, and how the next election looks. */
export class MoodPanel {
  readonly element = el('div', { className: 'mood' });
  private readonly onOverlay: (kind: OverlayKind) => void;
  private readonly chart = new LineChart('Happiness and support');
  private readonly election = el('p', { className: 'about' });
  private readonly needs = el('div', { className: 'needs' });
  private readonly complaints = el('ul', { className: 'complaints' });
  private readonly mapButtons = new Map<OverlayKind, HTMLButtonElement>();

  constructor(onOverlay: (kind: OverlayKind) => void) {
    this.onOverlay = onOverlay;
    const support = el('button', { type: 'button', textContent: 'Show support on the map' });
    support.addEventListener('click', () => onOverlay('support'));
    this.mapButtons.set('support', support);
    const row = el('div', { className: 'row' });
    row.append(support);
    this.element.append(
      this.election,
      this.chart.element,
      row,
      el('h3', { textContent: 'What people need' }),
      this.needs,
      el('h3', { textContent: 'Biggest complaints' }),
      this.complaints,
    );
  }

  update(report: MoodReport, showing: OverlayKind | null): void {
    const { poll, rival, daysToElection } = report;
    const when = daysToElection === 0 ? 'The election is today' : `The election is in ${count(daysToElection, 'day')}`;
    const against = rival ? `, against ${rival.name}, ${rival.about}. ${rival.style} Their issue is ${rival.topic}` : '';
    this.election.textContent = `${when}${against}.${
      poll ? ` Latest poll: ${percent(poll.share)} would vote for you, give or take ${percent(poll.margin)}.` : ' The first poll comes after a week.'
    }`;
    this.chart.show({
      series: [
        { name: 'happiness', color: SERIES_COLORS[0], values: report.history.map((day) => day.happiness) },
        { name: 'support for you', color: SERIES_COLORS[1], values: report.history.map((day) => day.support) },
      ],
      label: (i) => dateText(report.history[i].day),
      format: (value) => `${Math.round(value)}`,
      low: 0,
      high: 100,
    });

    if (this.needs.childElementCount === 0) {
      for (const { need, name } of report.needs) {
        const button = el('button', { type: 'button', textContent: 'Map' });
        button.setAttribute('aria-label', `Show ${name} on the map`);
        button.addEventListener('click', () => this.onOverlay(need));
        this.mapButtons.set(need, button);
        const bar = el('span', { className: 'meter' });
        bar.append(el('i'));
        const line = el('div');
        line.append(el('b', { textContent: name }), bar, el('span', { className: 'number' }), button);
        this.needs.append(line);
      }
    }
    report.needs.forEach(({ lost, most }, i) => {
      const line = this.needs.children[i];
      const kept = Math.max(0, 1 - lost / most);
      line.querySelector<HTMLElement>('i')!.style.width = percent(kept);
      line.querySelector('.number')!.textContent = `${Math.round(most - lost)} of ${most}`;
    });
    for (const [kind, button] of this.mapButtons) button.setAttribute('aria-pressed', String(kind === showing));

    this.complaints.replaceChildren(
      ...(report.complaints.length === 0
        ? [el('li', { className: 'quiet', textContent: 'Nobody has much to complain about.' })]
        : report.complaints.map(({ text, share, points }) => {
            const item = el('li');
            item.append(el('b', { textContent: text }), ` bothers ${percent(share)} of people. It costs them ${points.toFixed(1)} points each.`);
            return item;
          })),
    );
  }
}
