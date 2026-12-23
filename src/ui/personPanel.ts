import type { PersonDetail, PersonLink, PlaceDetail } from '../sim/describe.ts';
import type { WhyLine } from '../sim/mood.ts';
import { el } from './page.ts';

export interface PersonActions {
  openPerson(id: number): void;
  openPlace(tile: number): void;
  toggleFollow(): void;
  isFollowing(): boolean;
}

export function personContent(person: PersonDetail, actions: PersonActions): Node[] {
  const following = actions.isFollowing();
  const follow = el('button', { type: 'button', className: following ? 'primary' : '', textContent: following ? 'Stop following' : 'Follow' });
  follow.dataset.key = 'follow';
  follow.addEventListener('click', () => actions.toggleFollow());
  return [
    el('p', { className: 'about', textContent: person.about }),
    el('p', { className: 'now', textContent: person.now }),
    follow,
    facts(person.facts.map(({ label, value, tile }) => ({ label, value: tile === undefined ? value : placeLink(tile, value, actions) }))),
    ...why(person),
    ...people('Family', person.family, actions),
    ...people('Friends', person.friends, actions, 'No friends in the city yet.'),
  ];
}

/** 583 tenths is "58.3". */
const points = (tenths: number) => (tenths / 10).toFixed(1);
const TRENDS: Record<WhyLine['trend'], string> = { [-1]: 'getting worse', 0: '', 1: 'getting better' };

/** The real numbers behind this person's mood. The lines add up to the total exactly. */
function why({ happiness, why: groups, opinion }: PersonDetail): Node[] {
  const title = el('h3', { textContent: `Happiness: ${points(happiness)} out of 100` });
  const table = el('table', { className: 'why' });
  for (const { need, lines } of groups) {
    const lost = lines.reduce((sum, { tenths }) => sum + tenths, 0);
    const head = el('tr', { className: 'group' });
    head.append(el('th', { scope: 'rowgroup', textContent: need }), el('td', { textContent: `-${points(lost)}` }));
    table.append(head);
    for (const { text, tenths, trend } of lines) {
      const row = el('tr');
      const label = el('th', { scope: 'row', textContent: text });
      if (trend !== 0) label.append(el('small', { textContent: ` ${TRENDS[trend]}` }));
      row.append(label, el('td', { textContent: `-${points(tenths)}` }));
      table.append(row);
    }
  }
  const nodes: Node[] = [title, groups.length > 0 ? table : el('p', { className: 'quiet', textContent: 'Nothing is bothering them.' })];
  if (!opinion) return nodes;

  nodes.push(el('h3', { textContent: `Opinion of you: ${Math.round(opinion.total)} out of 100` }));
  const memories = el('table', { className: 'why' });
  const base = el('tr');
  base.append(el('th', { scope: 'row', textContent: 'How life has been, and what friends say' }), el('td', { textContent: `${Math.round(opinion.base)}` }));
  memories.append(base);
  for (const { text, value } of opinion.memories) {
    const row = el('tr');
    row.append(el('th', { scope: 'row', textContent: text }), el('td', { textContent: `${value > 0 ? '+' : ''}${value.toFixed(1)}` }));
    memories.append(row);
  }
  nodes.push(memories);
  return nodes;
}

export function placeContent(place: PlaceDetail, actions: PersonActions): Node[] {
  return [
    ...(place.about ? [el('p', { className: 'about', textContent: place.about })] : []),
    facts(place.facts),
    ...place.people.flatMap(({ heading, list }) => people(`${heading} (${list.length})`, list, actions, 'Nobody.')),
  ];
}

export function facts(rows: { label: string; value: string | Node }[]): Node {
  const list = el('dl', { className: 'facts' });
  for (const { label, value } of rows) {
    const cell = el('dd');
    cell.append(value);
    list.append(el('dt', { textContent: label }), cell);
  }
  return list;
}

function placeLink(tile: number, text: string, actions: PersonActions): Node {
  const button = el('button', { type: 'button', className: 'link', textContent: text });
  button.dataset.key = `tile-${tile}`;
  button.addEventListener('click', () => actions.openPlace(tile));
  return button;
}

function people(heading: string, list: PersonLink[], actions: PersonActions, empty = ''): Node[] {
  if (list.length === 0 && !empty) return [];
  const title = el('h3', { textContent: heading });
  if (list.length === 0) return [title, el('p', { className: 'quiet', textContent: empty })];
  const items = el('ul', { className: 'people' });
  for (const { id, name, note } of list) {
    const button = el('button', { type: 'button', className: 'link', textContent: name });
    button.dataset.key = `person-${heading}-${id}`;
    button.addEventListener('click', () => actions.openPerson(id));
    const item = el('li');
    item.append(button);
    if (note) item.append(el('span', { textContent: note }));
    items.append(item);
  }
  return [title, items];
}
