import { Color, Matrix4, MeshBasicMaterial } from 'three';
import { TROUBLE_RAMP } from '../config/view.ts';
import { square } from './cityLayers.ts';
import { Instances } from './instances.ts';

const RAMP = TROUBLE_RAMP.map((hex) => new Color(hex));
const matrix = new Matrix4();
const color = new Color();

/** Colors the ground by how badly something is going there: pale is fine, dark red is bad. */
export class Overlay {
  private readonly size: number;
  private readonly tiles: Instances;

  constructor(size: number) {
    this.size = size;
    this.tiles = new Instances(square(0.98, 0.98), new MeshBasicMaterial(), size * size);
    this.tiles.mesh.renderOrder = 1;
  }

  get mesh() {
    return this.tiles.mesh;
  }

  /** One number per tile: 0 shows nothing, 1 is fine, and 255 is as bad as it gets. */
  show(values: Uint8Array | null): void {
    this.tiles.clear();
    if (!values) return;
    for (let tile = 0; tile < values.length; tile++) {
      if (values[tile] === 0) continue;
      const along = ((values[tile] - 1) / 254) * (RAMP.length - 1);
      const i = Math.min(RAMP.length - 2, Math.floor(along));
      matrix.makeTranslation((tile % this.size) + 0.5, 0.07, Math.floor(tile / this.size) + 0.5);
      this.tiles.set(tile, matrix, color.lerpColors(RAMP[i], RAMP[i + 1], along - i));
    }
  }
}
