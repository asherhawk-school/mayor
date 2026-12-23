import { BALANCE } from '../config/balance.ts';
import type { Action } from '../sim/actions.ts';
import { dateText } from '../sim/calendar.ts';
import type { BudgetReport } from '../sim/reports.ts';
import { LINES, type Department, type Line } from '../sim/state.ts';
import { LineChart } from './chart.ts';
import { dollars, el } from './page.ts';
import { facts } from './personPanel.ts';

const { money } = BALANCE;
const DEPARTMENT_NAMES: Record<Department, string> = {
  police: 'Police',
  fire: 'Fire',
  clinics: 'Clinics',
  schools: 'Schools',
  parks: 'Parks',
  roads: 'Roads and lights',
};

/** "$47K", with just enough decimals to tell neighboring lines apart. */
export function shortDollars(amount: number, step: number): string {
  if (Math.abs(amount) < 10_000 && step < 1000) return dollars(amount);
  const decimals = step >= 1000 && step % 1000 === 0 ? 0 : step >= 100 ? 1 : 2;
  return `${amount < 0 ? '-' : ''}$${Math.abs(amount / 1000).toFixed(decimals)}K`;
}

/** Taxes, department budgets, loans, and where yesterday's money went. */
export class BudgetPanel {
  readonly element = el('div', { className: 'budget' });
  private readonly perform: (action: Action) => void;
  private readonly warning = el('p', { className: 'warning', hidden: true });
  private readonly chart = new LineChart('City money');
  private readonly incomeTax: Slider;
  private readonly businessTax: Slider;
  private readonly funding = new Map<Department, Slider>();
  private readonly owed = el('p');
  private readonly borrow = el('button', { type: 'button', textContent: `Borrow ${dollars(money.loanStep)}` });
  private readonly repay = el('button', { type: 'button', textContent: 'Pay back' });
  private readonly table = el('table');
  private readonly facts = el('div');
  private report: BudgetReport | null = null;

  constructor(perform: (action: Action) => void) {
    this.perform = perform;
    const tax = (label: string, which: 'incomeTax' | 'businessTax') =>
      new Slider(label, 0, money.maxTax * 100, 1, (value) => `${value}%`, (value) => perform({ do: 'tax', which, rate: value / 100 }));
    this.incomeTax = tax('Income tax', 'incomeTax');
    this.businessTax = tax('Business tax', 'businessTax');
    const departments = el('div');
    for (const [department, label] of Object.entries(DEPARTMENT_NAMES) as [Department, string][]) {
      const slider = new Slider(label, money.minFunding * 100, money.maxFunding * 100, 10, (value) => `${value}%`, (value) =>
        perform({ do: 'fund', department, level: value / 100 }),
      );
      this.funding.set(department, slider);
      departments.append(slider.element);
    }
    this.borrow.addEventListener('click', () => perform({ do: 'borrow', amount: money.loanStep }));
    this.repay.addEventListener('click', () => {
      if (this.report) this.perform({ do: 'repay', amount: Math.min(money.loanStep, this.report.owed) });
    });
    const loans = el('div', { className: 'row' });
    loans.append(this.borrow, this.repay);
    this.element.append(
      this.warning,
      this.chart.element,
      el('h3', { textContent: 'Taxes' }),
      this.incomeTax.element,
      this.businessTax.element,
      el('h3', { textContent: 'Department budgets' }),
      departments,
      el('h3', { textContent: 'Loans' }),
      this.owed,
      loans,
      el('h3', { textContent: 'Yesterday' }),
      this.table,
      el('h3', { textContent: 'Homes and work' }),
      this.facts,
    );
  }

  update(report: BudgetReport): void {
    this.report = report;
    const { badDays, owed, yesterday } = report;
    this.warning.hidden = badDays < money.bankruptMonths;
    const left = money.bankruptMonths + money.graceMonths - badDays;
    this.warning.textContent = `The city is going bankrupt. Get above ${dollars(money.bankruptBelow)} within ${left === 1 ? 'a day' : `${left} days`} or the game is over.`;
    this.chart.show({
      series: [{ name: 'Money', color: 'var(--accent)', values: report.money.map((day) => day.closing) }],
      label: (i) => dateText(report.money[i].day),
      format: dollars,
      tick: shortDollars,
    });
    this.incomeTax.set(Math.round(report.incomeTax * 100));
    this.businessTax.set(Math.round(report.businessTax * 100));
    for (const [department, slider] of this.funding) {
      slider.set(Math.round(report.funding[department] * 100), `${dollars(report.costs[department as Line] ?? 0)} a day`);
    }
    this.owed.textContent =
      owed > 0
        ? `You owe ${dollars(owed)}. Interest is ${dollars(owed * money.loanInterestPerDay)} a day.`
        : `You owe nothing. The bank will lend up to ${dollars(report.canBorrow)}.`;
    this.borrow.disabled = report.canBorrow < money.loanStep;
    this.repay.disabled = owed === 0;
    this.repay.textContent = owed === 0 ? 'Pay back' : `Pay back ${dollars(Math.min(owed, money.loanStep))}`;

    const lines = Object.entries(yesterday?.lines ?? {}) as [Line, number][];
    const rows = (Object.keys(LINES) as Line[]).flatMap((line) => {
      const amount = lines.find(([name]) => name === line)?.[1] ?? 0;
      return amount === 0 ? [] : [row(LINES[line], amount)];
    });
    const total = lines.reduce((sum, [, amount]) => sum + amount, 0);
    const foot = el('tfoot');
    foot.append(row(total < 0 ? 'Lost' : 'Gained', total));
    const body = el('tbody');
    body.append(...rows);
    if (yesterday) this.table.replaceChildren(body, foot);
    else this.table.replaceChildren(el('caption', { textContent: 'The first day is not over yet.' }));
    this.facts.replaceChildren(facts(report.facts));
  }
}

function row(label: string, amount: number): HTMLTableRowElement {
  const line = el('tr');
  const cell = el('td', { textContent: `${amount > 0 ? '+' : ''}${dollars(amount)}`, className: amount < 0 ? 'out' : 'in' });
  line.append(el('th', { scope: 'row', textContent: label }), cell);
  return line;
}

/** A labeled slider that never jumps while it is being dragged. */
export class Slider {
  readonly element = el('label', { className: 'slider' });
  private readonly input = el('input', { type: 'range' });
  private readonly value = el('output');
  private readonly note = el('small');
  private readonly format: (value: number) => string;
  private dragging = false;

  constructor(label: string, min: number, max: number, step: number, format: (value: number) => string, onChange: (value: number) => void) {
    this.format = format;
    Object.assign(this.input, { min: String(min), max: String(max), step: String(step) });
    this.input.addEventListener('pointerdown', () => (this.dragging = true));
    addEventListener('pointerup', () => (this.dragging = false));
    this.input.addEventListener('input', () => {
      this.value.textContent = format(this.input.valueAsNumber);
      onChange(this.input.valueAsNumber);
    });
    this.element.append(el('span', { textContent: label }), this.value, this.input, this.note);
  }

  set(value: number, note = ''): void {
    this.note.textContent = note;
    if (this.dragging) return;
    this.input.value = String(value);
    this.value.textContent = this.format(value);
  }
}
