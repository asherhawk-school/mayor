import type { City } from '../sim/city.ts';
import { townName } from '../sim/names.ts';
import { parseSeed } from '../sim/rng.ts';
import type { SaveInfo } from '../sim/save.ts';
import type { ToSim } from '../worker/protocol.ts';
import { byId, count, dollars } from './page.ts';

export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}

/** The panel for saving, opening, deleting, and starting cities. */
export class CitiesDialog {
  private readonly dialog = byId<HTMLDialogElement>('cities');
  private readonly saveName = byId<HTMLInputElement>('save-name');
  private readonly newName = byId<HTMLInputElement>('new-name');
  private readonly newSeed = byId<HTMLInputElement>('new-seed');
  private readonly send: (message: ToSim) => void;

  constructor(send: (message: ToSim) => void) {
    this.send = send;
    byId('save-form').addEventListener('submit', (event) => {
      event.preventDefault();
      send({ type: 'save', name: this.saveName.value });
    });
    byId('new-form').addEventListener('submit', (event) => {
      event.preventDefault();
      send({ type: 'new-city', seed: parseSeed(this.newSeed.value), name: this.newName.value.trim() || 'New town' });
    });
    byId('shuffle').addEventListener('click', () => this.shuffle());
  }

  open(city: City): void {
    this.saveName.value = city.name;
    byId('this-seed').textContent = `This map is seed ${city.seed}.`;
    this.shuffle();
    this.send({ type: 'list-saves' });
    if (!this.dialog.open) this.dialog.showModal();
  }

  close(): void {
    this.dialog.close();
  }

  list(saves: SaveInfo[], openId: string): void {
    byId('save-list').replaceChildren(...saves.map((save) => this.row(save, save.id === openId)));
  }

  private shuffle(): void {
    const seed = randomSeed();
    this.newSeed.value = String(seed);
    this.newName.value = townName(seed);
  }

  private row(save: SaveInfo, isOpen: boolean): HTMLLIElement {
    const row = document.createElement('li');
    const text = document.createElement('div');
    const name = document.createElement('strong');
    const detail = document.createElement('span');
    name.textContent = save.name;
    const when = new Date(save.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const kind = isOpen ? 'Playing now' : save.kind === 'auto' ? 'Autosave' : 'Saved copy';
    const size = save.population > 0 ? `, ${count(save.population, 'person', 'people')}` : '';
    detail.textContent = `${kind}, ${when}${size}, ${dollars(save.money)}`;
    text.append(name, detail);
    row.append(text);
    if (isOpen) return row;

    const open = document.createElement('button');
    open.type = 'button';
    open.textContent = 'Open';
    open.setAttribute('aria-label', `Open ${save.name}`);
    open.addEventListener('click', () => this.send({ type: 'load', id: save.id }));

    // Deleting cannot be undone, so it takes a second click.
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete ${save.name}`);
    remove.addEventListener('click', () => {
      if (remove.classList.contains('sure')) return this.send({ type: 'delete-save', id: save.id });
      remove.classList.add('sure');
      remove.textContent = 'Delete forever?';
      remove.setAttribute('aria-label', `Delete ${save.name} forever?`);
    });
    remove.addEventListener('blur', () => {
      remove.classList.remove('sure');
      remove.textContent = 'Delete';
    });
    row.append(open, remove);
    return row;
  }
}
