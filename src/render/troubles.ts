import { BoxGeometry, Color, ConeGeometry, Group, IcosahedronGeometry, Matrix4, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash2 } from '../sim/rng.ts';
import { personShape, shade } from './crowd.ts';
import { Instances } from './instances.ts';

const FLAMES = 7;
const PUFFS = 6;
const MARCHERS = 16;
const FLAME_COLORS = [0xf6b12c, 0xef6b22, 0xd93a1c].map((hex) => new Color(hex));
const SMOKE = new Color(0x4c4a48);
const COATS = [0xd8574a, 0x3f7fbf, 0xe3a93c, 0x5a9a68, 0x8c62a8, 0xe6e1d3].map((hex) => new Color(hex));
const WHITE = new Color(0xffffff);

/** Burning buildings and people blocking a road. */
export class Troubles {
  readonly group = new Group();
  private readonly size: number;
  private readonly flames = new Instances(new ConeGeometry(0.16, 0.5, 5).translate(0, 0.25, 0), new MeshBasicMaterial(), 40 * FLAMES);
  private readonly smoke = new Instances(new IcosahedronGeometry(0.2, 0), new MeshLambertMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), 40 * PUFFS);
  private readonly marchers = new Instances(personShape(), new MeshLambertMaterial({ vertexColors: true }), 10 * MARCHERS);
  private readonly signs = new Instances(signShape(), new MeshLambertMaterial({ vertexColors: true }), 10 * MARCHERS);
  private fires: number[] = [];
  private protests: number[] = [];

  constructor(size: number) {
    this.size = size;
    this.group.add(this.flames.mesh, this.smoke.mesh, this.marchers.mesh, this.signs.mesh);
  }

  /** `heights` is how tall each burning building is. */
  show(fires: number[], protests: number[]): void {
    this.fires = fires.slice(0, 40);
    this.protests = protests.slice(0, 10);
  }

  update(seconds: number, heightOf: (tile: number) => number): void {
    for (const layer of [this.flames, this.smoke, this.marchers, this.signs]) if (layer.count > 0) layer.clear();
    for (const tile of this.fires) this.burn(tile, seconds, heightOf(tile));
    for (const tile of this.protests) this.march(tile, seconds);
  }

  private burn(tile: number, time: number, height: number): void {
    const x = (tile % this.size) + 0.5;
    const z = Math.floor(tile / this.size) + 0.5;
    for (let i = 0; i < FLAMES; i++) {
      const roll = hash2(tile, i, 3);
      const angle = roll * Math.PI * 2;
      const flicker = 0.75 + 0.45 * Math.sin(time * (9 + roll * 5) + i * 2);
      const onRoof = i < 4;
      const reach = onRoof ? 0.18 : 0.36;
      this.flames.set(
        this.flames.count,
        place(x + Math.cos(angle) * reach, onRoof ? height * 0.95 : height * 0.35, z + Math.sin(angle) * reach, angle, 0.9 + roll * 0.4, flicker),
        FLAME_COLORS[i % FLAME_COLORS.length],
      );
    }
    for (let i = 0; i < PUFFS; i++) {
      const rise = (time * 0.35 + i / PUFFS) % 1;
      this.smoke.set(this.smoke.count, place(x + rise * 0.7, height + 0.3 + rise * 2.4, z + Math.sin(i * 2 + time) * 0.08, i, 0.6 + rise * 1.9, 0.6 + rise * 1.9), SMOKE);
    }
  }

  private march(tile: number, time: number): void {
    const x = (tile % this.size) + 0.5;
    const z = Math.floor(tile / this.size) + 0.5;
    for (let i = 0; i < MARCHERS; i++) {
      const roll = hash2(tile, i, 9);
      const px = x + ((i % 4) - 1.5) * 0.23 + (roll - 0.5) * 0.08;
      const pz = z + (Math.floor(i / 4) - 1.5) * 0.23;
      const hop = Math.abs(Math.sin(time * 5 + roll * 6)) * 0.05;
      const turn = roll * 1.2 - 0.6;
      this.marchers.set(this.marchers.count, place(px, 0.05 + hop, pz, turn, 1, 1), COATS[i % COATS.length]);
      if (i % 2 === 0) this.signs.set(this.signs.count, place(px + 0.05, 0.05 + hop, pz, turn, 1, 1), WHITE);
    }
  }
}

function signShape() {
  const stick = shade(new BoxGeometry(0.015, 0.34, 0.015).translate(0, 0.32, 0.05), 0x8a6a45);
  const board = shade(new BoxGeometry(0.19, 0.13, 0.015).translate(0, 0.52, 0.05), 0xfaf6ea);
  const words = shade(new BoxGeometry(0.13, 0.03, 0.018).translate(0, 0.53, 0.05), 0xc8443a);
  return mergeGeometries([stick, board, words]);
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();
const UP = new Vector3(0, 1, 0);

function place(x: number, y: number, z: number, turn: number, width: number, height: number): Matrix4 {
  return matrix.compose(position.set(x, y, z), rotation.setFromAxisAngle(UP, turn), scale.set(width, height, width));
}
