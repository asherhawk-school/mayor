import type { DilemmaView } from '../sim/dilemmas.ts';
import { byId, el } from './page.ts';

/** A choice for the mayor to make. It can be put off, but not forever. */
export class DilemmaCard {
  private readonly dialog = byId<HTMLDialogElement>('dilemma');
  private readonly choose: (index: number) => void;
  private shown = '';

  constructor(choose: (index: number) => void) {
    this.choose = choose;
  }

  /** Returns true when this is a card the player has not seen, so the game can pause. */
  update(card: DilemmaView | null): boolean {
    if (!card) {
      this.shown = '';
      if (this.dialog.open) this.dialog.close();
      return false;
    }
    if (card.id === this.shown) return false;
    this.shown = card.id;
    this.open(card);
    return true;
  }

  open(card: DilemmaView): void {
    byId('dilemma-title').textContent = card.title;
    byId('dilemma-text').textContent = card.text;
    byId('dilemma-later').textContent = card.daysLeft <= 1 ? 'Decide later (by tomorrow)' : `Decide later (${card.daysLeft} days left)`;
    byId('dilemma-choices').replaceChildren(
      ...card.choices.map(({ label, hint }, i) => {
        const button = el('button', { type: 'button' });
        button.append(el('b', { textContent: label }), el('span', { textContent: hint }));
        button.addEventListener('click', () => {
          this.dialog.close();
          this.choose(i);
        });
        return button;
      }),
    );
    if (!this.dialog.open) this.dialog.showModal();
  }
}
