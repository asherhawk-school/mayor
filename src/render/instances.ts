import { Color, DynamicDrawUsage, InstancedMesh, type BufferGeometry, type Material, type Matrix4 } from 'three';

/**
 * Many copies of one shape, drawn in a single call. Copies are added and
 * removed by key. Live copies are kept packed at the front, so removed ones
 * cost nothing to draw.
 */
export class Instances {
  readonly mesh: InstancedMesh;
  private readonly slotOf = new Map<number, number>();
  private readonly keys: number[] = [];

  constructor(geometry: BufferGeometry, material: Material, capacity: number) {
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, new Color(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  get count(): number {
    return this.keys.length;
  }

  set(key: number, matrix: Matrix4, color: Color): void {
    let slot = this.slotOf.get(key);
    if (slot === undefined) {
      slot = this.keys.length;
      this.keys.push(key);
      this.slotOf.set(key, slot);
      this.mesh.count = this.keys.length;
    }
    this.mesh.setMatrixAt(slot, matrix);
    this.mesh.setColorAt(slot, color);
    this.markChanged();
  }

  delete(key: number): void {
    const slot = this.slotOf.get(key);
    if (slot === undefined) return;
    const last = this.keys.length - 1;
    if (slot !== last) {
      const matrices = this.mesh.instanceMatrix.array;
      const colors = this.mesh.instanceColor!.array;
      matrices.copyWithin(slot * 16, last * 16, last * 16 + 16);
      colors.copyWithin(slot * 3, last * 3, last * 3 + 3);
      this.keys[slot] = this.keys[last];
      this.slotOf.set(this.keys[slot], slot);
    }
    this.keys.pop();
    this.slotOf.delete(key);
    this.mesh.count = this.keys.length;
    this.markChanged();
  }

  clear(): void {
    this.keys.length = 0;
    this.slotOf.clear();
    this.mesh.count = 0;
  }

  private markChanged(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
