import { BALANCE } from '../config/balance.ts';
import { COLORS } from '../config/view.ts';
import type { Tool } from '../sim/stroke.ts';
import { byId, dollars } from './page.ts';

/** What is in the player's hand. `null` is the empty hand, which moves the map. */
export type Hand = Tool | null;

interface ToolButton {
  hand: Hand;
  label: string;
  price: string;
  hint: string;
  icon: string;
}

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
const { build } = BALANCE;
const zoneIcon = (color: number) =>
  `<rect x="3" y="3" width="20" height="20" rx="3" fill="${hex(color)}" stroke="rgb(0 0 0 / 18%)"/>`;

const TOOLS: ToolButton[] = [
  {
    hand: null,
    label: 'Look',
    price: 'Move map',
    hint: 'Drag to move the map. Click a person, car, or building to look closer.',
    icon: '<path d="M13 2v22M2 13h22M13 2l-3 3.5M13 2l3 3.5M13 24l-3-3.5M13 24l3-3.5M2 13l3.5-3M2 13l3.5 3M24 13l-3.5-3M24 13l-3.5 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  },
  {
    hand: 'road',
    label: 'Road',
    price: `${dollars(build.road)} a tile`,
    hint: `Drag to draw a road. It can turn one corner. Clearing trees adds ${dollars(build.clearTrees)} a tile.`,
    icon: `<rect x="6" y="2" width="14" height="22" rx="2" fill="${hex(COLORS.road)}" stroke="rgb(255 255 255 / 45%)"/><path d="M13 5v4M13 11.500v4M13 18v4" stroke="${hex(COLORS.roadLine)}" stroke-width="2"/>`,
  },
  {
    hand: 'homes',
    label: 'Homes',
    price: `${dollars(build.zone)} a tile`,
    hint: 'Drag a box to mark land for homes. Buildings will need to touch a road.',
    icon: zoneIcon(COLORS.homes),
  },
  {
    hand: 'shops',
    label: 'Shops',
    price: `${dollars(build.zone)} a tile`,
    hint: 'Drag a box to mark land for shops. Buildings will need to touch a road.',
    icon: zoneIcon(COLORS.shops),
  },
  {
    hand: 'industry',
    label: 'Industry',
    price: `${dollars(build.zone)} a tile`,
    hint: 'Drag a box to mark land for industry. Buildings will need to touch a road.',
    icon: zoneIcon(COLORS.industry),
  },
  {
    hand: 'remove',
    label: 'Remove',
    price: `Roads ${dollars(build.removeRoad)}`,
    hint: `Drag a box to remove roads (${dollars(build.removeRoad)} a tile) and zones (free).`,
    icon: `<path d="M6 6l14 14M20 6L6 20" stroke="${hex(COLORS.blocked)}" stroke-width="4" stroke-linecap="round"/>`,
  },
];

export class Toolbar {
  private readonly buttons = new Map<Hand, HTMLButtonElement>();
  private readonly undoButton: HTMLButtonElement;

  constructor(onPick: (hand: Hand) => void, onUndo: () => void) {
    const bar = byId('toolbar');
    TOOLS.forEach((tool, i) => {
      const button = createButton(tool.label, tool.price, tool.icon);
      button.title = `${tool.label} (${i + 1})`;
      button.addEventListener('click', () => onPick(tool.hand));
      this.buttons.set(tool.hand, button);
      bar.append(button);
    });
    this.undoButton = createButton(
      'Undo',
      'Money back',
      '<path d="M9 5L4 10l5 5M4 10h11a6 6 0 010 12h-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    );
    this.undoButton.classList.add('undo');
    this.undoButton.title = 'Undo (⌘Z or Ctrl+Z)';
    this.undoButton.addEventListener('click', onUndo);
    bar.append(this.undoButton);
    this.setUndoCount(0);
  }

  show(hand: Hand): void {
    for (const [key, button] of this.buttons) button.setAttribute('aria-pressed', String(key === hand));
    byId('hint').textContent = TOOLS.find((tool) => tool.hand === hand)!.hint;
  }

  setUndoCount(edits: number): void {
    this.undoButton.disabled = edits === 0;
  }

  /** The tool for a number key, or undefined when that number has none. */
  static handForNumber(number: number): Hand | undefined {
    return TOOLS[number - 1]?.hand;
  }
}

function createButton(label: string, detail: string, icon: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.innerHTML = `<svg viewBox="0 0 26 26" aria-hidden="true">${icon}</svg><span></span><small></small>`;
  button.querySelector('span')!.textContent = label;
  button.querySelector('small')!.textContent = detail;
  return button;
}
