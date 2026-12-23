import { byId, el } from './page.ts';

interface EndingActions {
  newCity(): void;
}

/** The screen at the end of a game. */
export function showEnding(_reason: 'broke', cityName: string, actions: EndingActions): void {
  byId('ending-title').textContent = `${cityName} is bankrupt`;
  byId('ending-body').replaceChildren(
    el('p', { textContent: 'The city spent more than it earned for too long, and the state has taken over. Your time as mayor is done.' }),
    el('p', { textContent: 'Next time, watch the daily total in the Budget panel. Stations and parks cost money every day, not just once.' }),
  );
  const again = el('button', { className: 'primary', textContent: 'Start a new city' });
  again.addEventListener('click', () => actions.newCity());
  byId('ending-actions').replaceChildren(again, el('button', { textContent: 'Look around' }));
  byId<HTMLDialogElement>('ending').showModal();
}
