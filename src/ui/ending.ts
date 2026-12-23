import type { ElectionResult } from '../sim/elections.ts';
import { byId, count, el } from './page.ts';

interface EndingActions {
  newCity(): void;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
const paragraph = (textContent: string) => el('p', { textContent });

function open(title: string, body: Node[], buttons: HTMLButtonElement[]): void {
  const dialog = byId<HTMLDialogElement>('ending');
  byId('ending-title').textContent = title;
  byId('ending-body').replaceChildren(...body);
  byId('ending-actions').replaceChildren(...buttons);
  if (dialog.open) dialog.close();
  dialog.showModal();
  // The first button is at the bottom, and opening the window scrolls down to it. Start at the news instead.
  const heading = byId('ending-title');
  heading.tabIndex = -1;
  heading.focus();
  dialog.scrollTop = 0;
}

function newCityButton(actions: EndingActions): HTMLButtonElement {
  const button = el('button', { className: 'primary', textContent: 'Start a new city' });
  button.addEventListener('click', () => actions.newCity());
  return button;
}

export function showBankruptcy(cityName: string, actions: EndingActions): void {
  open(
    `${cityName} is bankrupt`,
    [
      paragraph('The city spent more than it earned for too long, and the state has taken over. Your time as mayor is done.'),
      paragraph('Next time, watch the daily total in the Budget panel. Stations and parks cost money every day, not just once.'),
    ],
    [newCityButton(actions), el('button', { textContent: 'Look around' })],
  );
}

/** Election night: the result, each neighborhood, and the real reasons behind the votes. */
export function showElection(result: ElectionResult, actions: EndingActions): void {
  const votes = result.votesFor + result.votesAgainst;
  const share = result.votesFor / Math.max(1, votes);
  const body: Node[] = [
    paragraph(
      `${count(result.votesFor, 'person', 'people')} voted for you and ${result.votesAgainst.toLocaleString('en-US')} for ${result.rival.name}. That is ${percent(share)} for you.`,
    ),
  ];

  if (result.against.length > 0) {
    body.push(el('h3', { textContent: result.won ? 'Why some people voted against you' : 'Why you lost' }));
    const list = el('ol', { className: 'reasons' });
    for (const { text, share: bothered, points } of result.against) {
      const item = el('li');
      item.append(el('b', { textContent: text }), `. It bothered ${percent(bothered)} of the people who voted against you, and cost you ${points.toFixed(0)} ${points.toFixed(0) === '1' ? 'point' : 'points'} with each.`);
      list.append(item);
    }
    body.push(list);
  }
  if (result.forReasons.length > 0) {
    body.push(el('h3', { textContent: 'What your voters liked' }), paragraph(`${result.forReasons.join('. ')}.`));
  }

  body.push(el('h3', { textContent: 'By neighborhood' }));
  const table = el('table', { className: 'results' });
  for (const { name, votesFor, votes: cast } of result.areas) {
    const row = el('tr');
    const bar = el('span', { className: 'meter' });
    const fill = el('i');
    fill.style.width = percent(votesFor / cast);
    bar.append(fill);
    const cell = el('td');
    cell.append(bar);
    row.append(el('th', { scope: 'row', textContent: name }), cell, el('td', { textContent: `${percent(votesFor / cast)} of ${cast.toLocaleString('en-US')}` }));
    table.append(row);
  }
  body.push(table);

  open(
    result.won ? 'You won the election' : 'You lost the election',
    body,
    result.won ? [el('button', { className: 'primary', textContent: 'Back to work' })] : [newCityButton(actions), el('button', { textContent: 'Look around' })],
  );
}

export function showGoalReached(cityName: string): void {
  open(
    `${cityName} is a city of 5,000`,
    [
      paragraph('You started with 50 people and not enough jobs. You did what you set out to do, and nobody voted you out.'),
      paragraph('You can keep going as long as people keep choosing you.'),
    ],
    [el('button', { className: 'primary', textContent: 'Keep going' })],
  );
}
