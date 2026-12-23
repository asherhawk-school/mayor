import {
  BufferAttribute, BufferGeometry, Color, Group, LineBasicMaterial, LineSegments, Matrix4, MeshBasicMaterial,
} from 'three';
import { COLORS } from '../config/view.ts';
import type { StrokePlan, Tool } from '../sim/stroke.ts';
import { square } from './cityLayers.ts';
import { Instances } from './instances.ts';

const BLOCKED = new Color(COLORS.blocked);
const service = new Color(COLORS.service);
const TOOL_COLORS: Record<Tool, Color> = {
  road: new Color(COLORS.road),
  homes: new Color(COLORS.homes),
  shops: new Color(COLORS.shops),
  industry: new Color(COLORS.industry),
  park: new Color(COLORS.park),
  fire: service,
  police: service,
  clinic: service,
  school: service,
  bus: service,
  remove: new Color(COLORS.remove),
};

/** The see-through tiles shown while dragging, and the grid shown while a tool is in hand. */
export class Preview {
  readonly group = new Group();
  private readonly size: number;
  private readonly tiles: Instances;
  private readonly grid: LineSegments;

  constructor(size: number) {
    this.size = size;
    this.tiles = new Instances(
      square(0.98, 0.98),
      new MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false }),
      size * size,
    );
    this.tiles.mesh.renderOrder = 2;
    this.grid = createGrid(size);
    this.group.add(this.grid, this.tiles.mesh);
  }

  showGrid(visible: boolean): void {
    this.grid.visible = visible;
  }

  show(tool: Tool, plan: StrokePlan): void {
    this.tiles.clear();
    const color = plan.shortBy > 0 ? BLOCKED : TOOL_COLORS[tool];
    for (const tile of plan.tiles) this.add(tile, color);
    for (const tile of plan.blocked) this.add(tile, BLOCKED);
  }

  clear(): void {
    this.tiles.clear();
  }

  private add(tile: number, color: Color): void {
    const x = tile % this.size;
    const z = (tile - x) / this.size;
    this.tiles.set(tile, new Matrix4().makeTranslation(x + 0.5, 0.09, z + 0.5), color);
  }
}

function createGrid(size: number): LineSegments {
  const points: number[] = [];
  for (let i = 0; i <= size; i++) points.push(i, 0, 0, i, 0, size, 0, 0, i, size, 0, i);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  const grid = new LineSegments(
    geometry,
    new LineBasicMaterial({ color: COLORS.grid, transparent: true, opacity: 0.13, depthWrite: false }),
  );
  grid.position.y = 0.06;
  grid.renderOrder = 1;
  grid.visible = false;
  return grid;
}
