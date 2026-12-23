import type { PersonDetail, PersonLink, PlaceDetail } from '../sim/describe.ts';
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
    ...people('Family', person.family, actions),
    ...people('Friends', person.friends, actions, 'No friends in the city yet.'),
  ];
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
