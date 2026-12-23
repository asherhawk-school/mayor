import { byId } from './page.ts';

/** The panel on the right side. It shows one thing at a time. */
export class Drawer {
  private readonly element = byId('drawer');
  private readonly heading = byId('drawer-title');
  private readonly body = byId('drawer-body');
  /** Called when the player closes the panel. */
  onClosed: (() => void) | null = null;
  /** Names what is showing, so an update can tell a refresh from something new. */
  private showing = '';

  constructor() {
    byId('drawer-close').addEventListener('click', () => this.close());
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  /** Showing the same `key` again updates it in place and keeps the scroll position. */
  show(key: string, title: string, content: Node[]): void {
    if (key !== this.showing) this.body.scrollTop = 0;
    this.showing = key;
    this.heading.textContent = title;
    this.element.hidden = false;
    // Panels that update themselves pass the same content every time.
    if (content.length === this.body.childNodes.length && content.every((node, i) => node === this.body.childNodes[i])) return;
    // Keep keyboard focus on the same button when its panel refreshes.
    const active = document.activeElement;
    const focusKey = active instanceof HTMLElement && this.body.contains(active) ? active.dataset.key : undefined;
    this.body.replaceChildren(...content);
    if (focusKey) this.body.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }

  close(): void {
    if (this.element.hidden) return;
    this.element.hidden = true;
    this.showing = '';
    this.onClosed?.();
  }
}
