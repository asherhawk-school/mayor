import { BALANCE } from '../config/balance.ts';
import { LAWS, type LawId } from '../config/laws.ts';
import type { Action } from '../sim/actions.ts';
import type { CityHallReport } from '../sim/cityHall.ts';
import type { DilemmaView } from '../sim/dilemmas.ts';
import type { PromiseKind } from '../sim/promises.ts';
import { count, dollars, el } from './page.ts';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Speeches with promises, and the twelve laws. Built once and updated in place, so open menus stay open. */
export class CityHallPanel {
  readonly element = el('div', { className: 'hall' });
  private readonly promises = el('ul', { className: 'promises' });
  private readonly choice = el('select');
  private readonly deadline = el('select');
  private readonly speak = el('button', { type: 'button', className: 'primary', textContent: 'Give the speech' });
  private readonly note = el('p', { className: 'quiet' });
  private readonly locked = el('p', { className: 'quiet' });
  private readonly laws = new Map<LawId, LawCard>();
  private readonly lawList = el('div', { className: 'laws' });
  private optionsKey = '';
  /** Offers waiting for an answer, and secrets. */
  private readonly desk = el('div', { className: 'desk' });
  private deskKey = '';
  private readonly perform: (action: Action) => void;
  private readonly openCard: (card: DilemmaView) => void;

  constructor(perform: (action: Action) => void, openCard: (card: DilemmaView) => void) {
    this.perform = perform;
    this.openCard = openCard;
    for (const days of BALANCE.promises.lengths) {
      this.deadline.append(el('option', { value: String(days), textContent: `within ${days / BALANCE.time.daysPerYear === 1 ? 'a year' : `${days / BALANCE.time.daysPerYear} years`} (${days} days)` }));
    }
    this.speak.addEventListener('click', () => perform({ do: 'promise', kind: this.choice.value as PromiseKind, days: Number(this.deadline.value) }));
    const labeled = (text: string, control: HTMLElement) => {
      const label = el('label', { className: 'field' });
      label.append(el('span', { textContent: text }), control);
      return label;
    };
    for (const law of LAWS) {
      const card = new LawCard(law, perform);
      this.laws.set(law.id, card);
      this.lawList.append(card.element);
    }
    this.element.append(
      this.desk,
      el('h3', { textContent: 'Your promises' }),
      this.promises,
      el('h3', { textContent: 'Give a speech' }),
      el('p', { className: 'quiet', textContent: 'People like a mayor with a plan. They remember a broken promise longer than anything else.' }),
      labeled('I promise to', this.choice),
      labeled('Deadline', this.deadline),
      this.note,
      this.speak,
      el('h3', { textContent: 'Laws' }),
      this.locked,
      this.lawList,
    );
  }

  update(report: CityHallReport): void {
    const { promises, options, speechProblem, lawsAt, areaLawsAt } = report;
    this.promises.replaceChildren(
      ...(promises.length === 0
        ? [el('li', { className: 'quiet', textContent: 'You have not promised anything yet.' })]
        : promises.map(({ text, status, progress, daysLeft }) => {
            const item = el('li', { className: status });
            const state = status === 'open' ? `${progress}. ${daysLeft <= 0 ? 'Due today' : `${count(daysLeft, 'day')} left`}.` : status === 'kept' ? 'Kept' : 'Broken';
            item.append(el('b', { textContent: text }), el('span', { textContent: state }));
            return item;
          })),
    );
    this.updateDesk(report);
    const key = options.map(({ kind, text }) => kind + text).join();
    if (key !== this.optionsKey && document.activeElement !== this.choice) {
      this.optionsKey = key;
      const chosen = this.choice.value;
      this.choice.replaceChildren(...options.map(({ kind, text }) => el('option', { value: kind, textContent: text[0].toLowerCase() + text.slice(1) })));
      if (options.some(({ kind }) => kind === chosen)) this.choice.value = chosen;
    }
    this.speak.disabled = this.choice.disabled = this.deadline.disabled = speechProblem !== null || options.length === 0;
    this.note.textContent = speechProblem ?? '';
    this.note.hidden = speechProblem === null;

    this.locked.hidden = lawsAt === null && areaLawsAt === null;
    this.locked.textContent =
      lawsAt !== null
        ? `You can pass laws once ${lawsAt.toLocaleString('en-US')} people live here. This is what each one would do today.`
        : `At ${areaLawsAt?.toLocaleString('en-US')} people you can pass a law for only some neighborhoods.`;
    for (const law of report.laws) this.laws.get(law.id)!.update(law, report);
  }

  private updateDesk({ dilemma, secrets }: CityHallReport): void {
    const key = JSON.stringify([dilemma, secrets]);
    if (key === this.deskKey) return;
    this.deskKey = key;
    this.desk.replaceChildren();
    if (dilemma) {
      const answer = el('button', { type: 'button', className: 'primary', textContent: 'Decide' });
      answer.addEventListener('click', () => this.openCard(dilemma));
      const card = el('article');
      card.append(el('b', { textContent: dilemma.title }), el('p', { textContent: dilemma.text }), answer);
      this.desk.append(el('h3', { textContent: 'On your desk' }), card);
    }
    if (secrets.length > 0) {
      this.desk.append(el('h3', { textContent: 'Your secrets' }));
      for (const { id, text, cost } of secrets) {
        const tell = el('button', { type: 'button', textContent: `Come clean (-${cost} support)` });
        tell.addEventListener('click', () => this.perform({ do: 'comeClean', secret: id }));
        const card = el('article');
        card.append(el('p', { textContent: `You ${text}. Nobody knows yet. A scandal would hurt about three times as much.` }), tell);
        this.desk.append(card);
      }
    }
  }
}

class LawCard {
  readonly element = el('article');
  private readonly state = el('span', { className: 'state' });
  private readonly helps = el('p', { className: 'helps' });
  private readonly hurts = el('p', { className: 'hurts' });
  private readonly money = el('p');
  private readonly toggle = el('button', { type: 'button' });
  private readonly where = el('details');
  private readonly whereTitle = el('summary');
  private readonly places = el('div');
  private readonly law: (typeof LAWS)[number];
  private readonly perform: (action: Action) => void;
  private isOn = false;
  private placesKey = '';

  constructor(law: (typeof LAWS)[number], perform: (action: Action) => void) {
    this.law = law;
    this.perform = perform;
    this.toggle.addEventListener('click', () => perform({ do: 'law', id: law.id, on: !this.isOn, areas: null }));
    this.where.append(this.whereTitle, this.places);
    const head = el('header');
    head.append(el('h4', { textContent: law.name }), this.state, this.toggle);
    this.element.append(head, el('p', { textContent: law.does }), this.helps, this.hurts, this.money, this.where);
  }

  update({ areas, effect }: CityHallReport['laws'][number], { lawsAt, areaLawsAt, neighborhoods }: CityHallReport): void {
    this.isOn = areas !== undefined;
    this.element.classList.toggle('on', this.isOn);
    this.state.textContent = this.isOn ? (areas ? `In force in ${count(areas!.length, 'neighborhood')}` : 'In force') : '';
    this.toggle.textContent = this.isOn ? 'End' : 'Pass';
    this.toggle.setAttribute('aria-label', `${this.isOn ? 'End' : 'Pass'} the ${this.law.name} law`);
    this.toggle.disabled = lawsAt !== null;
    this.helps.replaceChildren(el('b', { textContent: `Helps ${percent(effect.better)}. ` }), `${this.law.good}.`);
    this.hurts.replaceChildren(el('b', { textContent: `Hurts ${percent(effect.worse)}. ` }), this.law.bad.endsWith('.') ? this.law.bad : `${this.law.bad}.`);
    const daily = Math.round(effect.budget);
    this.money.textContent = daily === 0 ? 'Does not change the budget.' : daily > 0 ? `Brings in ${dollars(daily)} a day.` : `Costs ${dollars(-daily)} a day.`;

    this.where.hidden = areaLawsAt !== null;
    if (areaLawsAt !== null) return;
    this.whereTitle.textContent = areas ? `Only in ${areas.length} of ${neighborhoods.length} neighborhoods` : 'Choose neighborhoods';
    const key = JSON.stringify([areas ?? null, this.isOn, neighborhoods.map(({ area }) => area)]);
    if (key === this.placesKey) return;
    this.placesKey = key;
    this.places.replaceChildren(
      ...neighborhoods.map(({ area, name, people }) => {
        const label = el('label');
        const box = el('input', { type: 'checkbox', checked: this.isOn && (areas === null || areas!.includes(area)), value: String(area) });
        box.addEventListener('change', () => this.pickPlaces(neighborhoods.length));
        label.append(box, ` ${name}`, el('small', { textContent: ` ${people.toLocaleString('en-US')}` }));
        return label;
      }),
    );
  }

  private pickPlaces(all: number): void {
    const picked = [...this.places.querySelectorAll<HTMLInputElement>('input:checked')].map((box) => Number(box.value));
    this.perform({ do: 'law', id: this.law.id, on: picked.length > 0, areas: picked.length === all ? null : picked });
  }
}
