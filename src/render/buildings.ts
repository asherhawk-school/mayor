import { Color, Group, Matrix4, Quaternion, Vector3 } from 'three';
import type { City } from '../sim/city.ts';
import { hash2 } from '../sim/rng.ts';
import { Built, isZone } from '../sim/tiles.ts';
import { Instances } from './instances.ts';
import { buildingShape } from './models.ts';
import { surface } from './surface.ts';

/** What the page knows about buildings. A copy of what the simulation has. */
export interface PlaceView {
  kind: Uint8Array;
  level: Uint8Array;
}

/** Slight differences between neighbors, so a street does not look copied. */
const TINTS = [0xffffff, 0xfff1df, 0xeaf3f7, 0xf6ebe4, 0xf1f4e6].map((hex) => new Color(hex));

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
    let layer = this.layers.get(shape);
    if (!layer) {
      layer = new Instances(buildingShape(kind, level), surface({ snow: 0.5 }), this.tiles);
      layer.mesh.castShadow = layer.mesh.receiveShadow = true;
      this.layers.set(shape, layer);
      this.group.add(layer.mesh);
    }
    const x = tile % city.size;
    const z = Math.floor(tile / city.size);
    const height = isZone(kind) ? 0.92 + hash2(city.seed, x, z) * 0.2 : 1;
    matrix.compose(position.set(x + 0.5, 0.02, z + 0.5), rotation.setFromAxisAngle(UP, facing(tile, city)), scale.set(1, height, 1));
    layer.set(tile, matrix, color.copy(TINTS[Math.floor(hash2(city.seed ^ 7, x, z) * TINTS.length)]).multiplyScalar(0.94 + hash2(city.seed ^ 9, x, z) * 0.1));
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
