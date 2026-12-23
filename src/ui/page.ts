/** Finds an element that index.html must contain. */
export function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`index.html has no #${id}`);
  return element as T;
}

/** Changes text only when it is different, so the browser does not lay out the page again for nothing. */
export function setText(id: string, text: string): void {
  const element = byId(id);
  if (element.textContent !== text) element.textContent = text;
}

type Props<T> = Partial<Omit<T, 'style' | 'dataset'>>;

/** Makes an element and sets its properties. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), props);
}

/** Phones and tablets. Their pointer is a finger. */
export function isTouchScreen(): boolean {
  return matchMedia('(pointer: coarse)').matches;
}

/** The game's instructions are written for a mouse. This rewords them for a finger. */
export function forTouch(text: string): string {
  return text.replace(', or tap Space', '').replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap');
}

export function dollars(amount: number): string {
  return `${amount < 0 ? '-' : ''}$${Math.abs(Math.round(amount)).toLocaleString('en-US')}`;
}

export function count(amount: number, one: string, many = `${one}s`): string {
  return `${amount.toLocaleString('en-US')} ${amount === 1 ? one : many}`;
}

export function showNotice(text: string, tone: 'good' | 'bad' = 'good'): void {
  const notice = document.createElement('p');
  notice.textContent = text;
  notice.className = tone;
  byId('notices').replaceChildren(notice);
  // Long enough to read.
  setTimeout(() => notice.remove(), Math.max(tone === 'bad' ? 6000 : 2600, text.length * 75));
}

/** Opens a long window at its heading. Left alone, the browser scrolls down to the first button, which is at the bottom. */
export function openAtTop(dialog: HTMLDialogElement): void {
  if (!dialog.open) dialog.showModal();
  const heading = dialog.querySelector('h2');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus();
  }
  dialog.scrollTop = 0;
}
