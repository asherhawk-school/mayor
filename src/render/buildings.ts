import { BoxGeometry, Color, Group, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';
import { COLORS } from '../config/view.ts';
import type { City } from '../sim/city.ts';
import { hash2 } from '../sim/rng.ts';
import { Built } from '../sim/tiles.ts';
import { Instances } from './instances.ts';

/** What the page knows about buildings. A copy of what the simulation has. */
export interface PlaceView {
  kind: Uint8Array;
  level: Uint8Array;
}

/** Width, height, and color of the plain box for each kind of building, by level. */
const BOXES: Record<number, { width: number[]; height: number[]; color: number }> = {
  [Built.Homes]: { width: [0.56, 0.7, 0.62], height: [0.42, 1.1, 2.6], color: COLORS.homes },
  [Built.Shops]: { width: [0.66, 0.74, 0.76], height: [0.36, 0.8, 1.7], color: COLORS.shops },
  [Built.Industry]: { width: [0.74, 0.8, 0.84], height: [0.5, 0.85, 1.3], color: COLORS.industry },
  [Built.Park]: { width: [0.9], height: [0.05], color: COLORS.park },
  [Built.FireStation]: { width: [0.78], height: [0.6], color: 0xc8443a },
  [Built.PoliceStation]: { width: [0.78], height: [0.6], color: 0x35578f },
  [Built.Clinic]: { width: [0.78], height: [0.6], color: 0xf4f1ea },
  [Built.School]: { width: [0.84], height: [0.5], color: 0xc77b43 },
  [Built.BusStop]: { width: [0.3], height: [0.4], color: 0xe8b63a },
};

/** How tall a building is drawn. */
export function heightOf(kind: number, level: number): number {
  const box = BOXES[kind];
  return box ? (box.height[level - 1] ?? box.height[0]) : 0;
}

/** One instanced shape for each kind and size of building. */
export class Buildings {
  readonly group = new Group();
  private readonly layers = new Map<number, Instances>();
  private readonly shownAs: Int16Array;
  private readonly tiles: number;

  constructor(tiles: number) {
    this.tiles = tiles;
    this.shownAs = new Int16Array(tiles).fill(-1);
  }

  clear(): void {
    for (const layer of this.layers.values()) layer.clear();
    this.shownAs.fill(-1);
  }

  draw(tile: number, city: City, places: PlaceView): void {
    const level = places.level[tile];
    const kind = places.kind[tile];
    const shape = level > 0 ? kind * 4 + level : -1;
    if (this.shownAs[tile] !== -1 && this.shownAs[tile] !== shape) this.layers.get(this.shownAs[tile])!.delete(tile);
    this.shownAs[tile] = shape;
    if (shape === -1) return;
    const box = BOXES[kind];
    let layer = this.layers.get(shape);
    if (!layer) {
      layer = new Instances(this.shape(kind, level), new MeshLambertMaterial(), this.tiles);
      this.layers.set(shape, layer);
      this.group.add(layer.mesh);
    }
    const x = tile % city.size;
    const z = Math.floor(tile / city.size);
    const height = 0.9 + hash2(city.seed, x, z) * 0.25;
    matrix.compose(position.set(x + 0.5, 0.02, z + 0.5), rotation.setFromAxisAngle(UP, facing(tile, city)), scale.set(1, height, 1));
    layer.set(tile, matrix, color.setHex(box.color).multiplyScalar(0.9 + hash2(city.seed ^ 7, x, z) * 0.2));
  }

  private shape(kind: number, level: number): BufferGeometry {
    const { width, height } = BOXES[kind];
    const w = width[level - 1] ?? width[0];
    const h = height[level - 1] ?? height[0];
    return new BoxGeometry(w, h, w).translate(0, h / 2, 0);
  }
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();
const color = new Color();
const UP = new Vector3(0, 1, 0);

/** Buildings turn to face their road. The front of every shape looks toward positive z. */
export function facing(tile: number, { size, built }: City): number {
  const x = tile % size;
  if (tile >= size && built[tile - size] === Built.Road) return Math.PI;
  if (x < size - 1 && built[tile + 1] === Built.Road) return Math.PI / 2;
  if (tile < size * (size - 1) && built[tile + size] === Built.Road) return 0;
  if (x > 0 && built[tile - 1] === Built.Road) return -Math.PI / 2;
  return 0;
}
