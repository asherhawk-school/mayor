import { BALANCE } from '../config/balance.ts';
import type { CityMap } from '../sim/city.ts';
import type { StrokePlan, Tool } from '../sim/stroke.ts';
import { Built, Terrain } from '../sim/tiles.ts';
import { byId, count, dollars } from './page.ts';

interface Line {
  text: string;
  bad?: boolean;
}

/** The words shown next to the pointer. The first line is the headline. */
/** `draggedOver` is the tile under the pointer during a drag. */
export function describePlan(city: CityMap, tool: Tool, plan: StrokePlan, draggedOver?: number): Line[] {
  const { tiles, blocked, cost, treesCleared, bridges, shortBy } = plan;
  if (tiles.length === 0 && blocked.length === 0) {
    const onRoad = tool !== 'road' && draggedOver !== undefined && city.built[draggedOver] === Built.Road;
    return onRoad ? [{ text: 'Drag beside the road, not on it', bad: true }] : [];
  }
  if (tiles.length === 0) {
    const onlyWater = blocked.every((tile) => city.terrain[tile] === Terrain.Water);
    return [{ text: onlyWater ? "Can't build on water" : "Can't build here", bad: true }];
  }
  const lines: Line[] = [{ text: cost === 0 ? 'Free' : dollars(cost), bad: shortBy > 0 }];
  if (shortBy > 0) lines.push({ text: `You need ${dollars(shortBy)} more`, bad: true });
  lines.push({ text: `${count(tiles.length, 'tile')}${tool === 'remove' ? ' to remove' : ''}` });
  if (bridges > 0) lines.push({ text: `Includes ${dollars(bridges * BALANCE.build.bridge)} for ${count(bridges, 'bridge tile')}` });
  if (treesCleared > 0) lines.push({ text: `Includes ${dollars(treesCleared * BALANCE.build.clearTrees)} to clear trees` });
  if (blocked.length > 0) {
    lines.push({ text: tool === 'road' ? 'The road stops where the way is blocked' : `Skips ${count(blocked.length, 'tile')} of water or hill` });
  }
  return lines;
}

export class CostLabel {
  private readonly element = byId('cost');

  /** `isTouch` keeps the words out from under the finger. */
  show(lines: Line[], pointerX: number, pointerY: number, isTouch = false): void {
    this.element.hidden = lines.length === 0;
    if (lines.length === 0) return;
    this.element.replaceChildren(
      ...lines.map((line, i) => {
        const part = document.createElement(i === 0 ? 'strong' : 'div');
        part.textContent = line.text;
        if (line.bad) part.className = 'bad';
        return part;
      }),
    );
    this.move(pointerX, pointerY, isTouch);
  }

  move(pointerX: number, pointerY: number, isTouch = false): void {
    if (this.element.hidden) return;
    const { offsetWidth, offsetHeight } = this.element;
    if (isTouch) {
      const above = pointerY - 44 - offsetHeight;
      return this.put(Math.min(innerWidth - offsetWidth - 4, pointerX - offsetWidth / 2), above < 4 ? pointerY + 52 : above);
    }
    // Sits to the lower right of the pointer, and flips to the other side near an edge.
    const x = pointerX + 20 + offsetWidth > innerWidth ? pointerX - 14 - offsetWidth : pointerX + 20;
    const y = pointerY + 18 + offsetHeight > innerHeight ? pointerY - 12 - offsetHeight : pointerY + 18;
    this.put(x, y);
  }

  private put(x: number, y: number): void {
    this.element.style.transform = `translate(${Math.max(4, x)}px, ${Math.max(4, y)}px)`;
  }

  hide(): void {
    this.element.hidden = true;
  }
}
