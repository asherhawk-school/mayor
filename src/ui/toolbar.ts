import { BALANCE } from '../config/balance.ts';
import { COLORS } from '../config/view.ts';
import { priceOf, unlocksAt, type Tool } from '../sim/stroke.ts';
import { byId, dollars, el, forTouch, isTouchScreen } from './page.ts';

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
    hint: `Drag to draw a road. It can turn one corner. Trees add ${dollars(build.clearTrees)} a tile. Bridges cost ${dollars(build.bridge)} a tile.`,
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
    hand: 'park',
    label: 'Park',
    price: `${dollars(build.park)} a tile`,
    hint: 'Click to place a park, or drag for a bigger one. People need one within a short walk.',
    icon: `<circle cx="13" cy="10" r="7.500" fill="#4f8a4c"/><path d="M13 12v11" stroke="#7a5a3a" stroke-width="3" stroke-linecap="round"/>`,
  },
  service('fire', 'Fire', 'Fire crews reach nearby homes along the roads. Closer is faster.', '#c8443a', 'M13 5c4 4 5 6 5 9a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 2 1.500 2C12 10 11 8 13 5z'),
  service('police', 'Police', 'Police reach nearby homes along the roads. Closer is safer.', '#35578f', 'M13 5l7 2.500v5c0 4-3 6.500-7 8.500-4-2-7-4.500-7-8.500v-5z'),
  service('clinic', 'Clinic', 'People want a clinic they can reach quickly.', '#4c9a8f', 'M11 6h4v5h5v4h-5v5h-4v-5H6v-4h5z'),
  service('school', 'School', `Each school has seats for ${BALANCE.buildings.schoolSeats} children.`, '#b96a33', 'M13 5l8 4-8 4-8-4zM8 12.500v4c2 2 8 2 10 0v-4l-5 2.500z'),
  service('bus', 'Bus', `People within ${BALANCE.travel.busReach} tiles of a stop can ride to anywhere near another stop. Fewer cars, less traffic.`, '#c98f1d', 'M6 6h14v12H6zM8 8.500v4h10v-4zM8 18h3v2.500H8zM15 18h3v2.500h-3z'),
  {
    hand: 'remove',
    label: 'Remove',
    price: `Roads ${dollars(build.removeRoad)}`,
    hint: `Drag a box to remove roads (${dollars(build.removeRoad)} a tile), zones, and buildings (free). Families in the way lose their homes.`,
    icon: `<path d="M6 6l14 14M20 6L6 20" stroke="${hex(COLORS.blocked)}" stroke-width="4" stroke-linecap="round"/>`,
  },
];

function service(hand: Tool, label: string, hint: string, color: string, path: string): ToolButton {
  return {
    hand,
    label,
    price: dollars(priceOf(hand)),
    hint,
    icon: `<rect x="1" y="1" width="24" height="24" rx="5" fill="${color}"/><path d="${path}" fill="#fff"/>`,
  };
}

export class Toolbar {
  private readonly buttons = new Map<Hand, HTMLButtonElement>();
  private readonly undoButton: HTMLButtonElement;

  constructor(onPick: (hand: Hand) => void, onUndo: () => void) {
    const bar = byId('toolbar');
    TOOLS.forEach((tool, i) => {
      const button = createButton(tool.label, tool.price, tool.icon);
      button.title = i < 9 ? `${tool.label} (${i + 1})` : tool.label;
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
    const { hint, price } = TOOLS.find((tool) => tool.hand === hand)!;
    const line = byId('hint');
    // Small screens have no room for prices on the buttons, so the hint shows them there.
    line.replaceChildren(el('b', { textContent: price }), isTouchScreen() ? forTouch(hint) : hint);
    line.classList.toggle('idle', hand === null);
  }

  /** Marks the tool the tutorial is talking about. */
  suggest(hand: Hand): void {
    for (const [key, button] of this.buttons) button.classList.toggle('next', hand !== null && key === hand);
  }

  setUndoCount(edits: number): void {
    this.undoButton.disabled = edits === 0;
  }

  /** Shows which tools the city has not grown enough for yet. */
  setPeak(peak: number): void {
    for (const tool of TOOLS) {
      const needs = tool.hand ? unlocksAt(tool.hand) : 0;
      const button = this.buttons.get(tool.hand)!;
      const isLocked = peak < needs;
      if (button.disabled === isLocked) continue;
      button.disabled = isLocked;
      button.querySelector('small')!.textContent = isLocked ? `At ${needs.toLocaleString('en-US')}` : tool.price;
    }
  }

  isUnlocked(hand: Hand): boolean {
    return !this.buttons.get(hand)?.disabled;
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
