import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, type BufferGeometry } from 'three';
import { COLORS } from '../config/view.ts';
import { hash2 } from '../sim/rng.ts';
import { Built } from '../sim/tiles.ts';
import { LAMP, LEAF, gable, join, paint, panel } from './surface.ts';

const GLASS = 0x86a9bb;
const CREAM = 0xf4e8d0;
const WHITE = 0xf6f2e8;
const DOOR = 0x7d5238;
const BRICK = 0xb9674a;
const CONCRETE = 0xcfcabd;

const box = (w: number, h: number, d: number, x: number, bottom: number, z: number, hex: number, glow = 0) =>
  paint(new BoxGeometry(w, h, d).translate(x, bottom + h / 2, z), hex, glow);
const tube = (radius: number, h: number, x: number, bottom: number, z: number, hex: number, top = radius) =>
  paint(new CylinderGeometry(top, radius, h, 8).translate(x, bottom + h / 2, z), hex);
const ball = (radius: number, x: number, y: number, z: number, hex: number) => paint(new IcosahedronGeometry(radius, 0).translate(x, y, z), hex, LEAF);

let windowCount = 0;
/** Rows of windows on all four sides of a box. Each gets its own number, so they do not all light up together. */
function windows(width: number, depth: number, bottom: number, floors: number, floorHeight: number, across: [number, number], size: [number, number]): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (let side = 0; side < 4; side++) {
    const along = side % 2 === 0 ? width : depth;
    const reach = (side % 2 === 0 ? depth : width) / 2 + 0.004;
    const count = across[side % 2];
    for (let floor = 0; floor < floors; floor++) {
      for (let i = 0; i < count; i++) {
        const glow = 0.02 + hash2(++windowCount, floor, side) * 0.96;
        parts.push(panel(size[0], size[1], ((i + 0.5) / count - 0.5) * along * 0.92, bottom + (floor + 0.5) * floorHeight, reach, side, GLASS, glow));
      }
    }
  }
  return parts;
}

/** Saw-shaped factory roof. */
const sawRoof = (width: number, depth: number, y: number, teeth: number, hex: number) =>
  Array.from({ length: teeth }, (_, i) => gable(width / teeth, 0.13, depth, ((i + 0.5) / teeth - 0.5) * width, y, 0, hex, true));

const tree = (x: number, z: number, size: number) => [tube(0.018, 0.14 * size, x, 0.04, z, COLORS.trunk), ball(0.13 * size, x, 0.04 + 0.22 * size, z, 0x5f9a57)];

/** Every model faces positive z and fits on one tile. The color of the roof tells you what a building is for. */
const MODELS: Record<number, (() => BufferGeometry[])[]> = {
  [Built.Homes]: [
    () => [
      box(0.5, 0.27, 0.4, 0, 0, 0, CREAM),
      gable(0.58, 0.21, 0.5, 0, 0.27, 0, COLORS.homes),
      box(0.06, 0.16, 0.06, 0.15, 0.36, -0.09, BRICK),
      panel(0.09, 0.17, 0, 0.085, 0.204, 0, DOOR),
      panel(0.1, 0.09, -0.15, 0.16, 0.204, 0, GLASS, 0.31),
      panel(0.1, 0.09, 0.15, 0.16, 0.204, 0, GLASS, 0.77),
      panel(0.12, 0.09, 0, 0.16, 0.254, 1, GLASS, 0.12),
      panel(0.12, 0.09, 0, 0.16, 0.254, 3, GLASS, 0.58),
      panel(0.1, 0.09, 0.1, 0.16, 0.204, 2, GLASS, 0.9),
      box(0.2, 0.06, 0.05, -0.2, 0, 0.32, 0x6f9b5e),
      box(0.2, 0.06, 0.05, 0.2, 0, 0.32, 0x6f9b5e),
    ],
    () => [
      box(0.68, 0.98, 0.54, 0, 0, 0, CREAM),
      box(0.73, 0.07, 0.59, 0, 0.98, 0, COLORS.homes),
      box(0.18, 0.1, 0.16, 0.15, 1.05, -0.08, CONCRETE),
      ...windows(0.68, 0.54, 0.26, 3, 0.24, [3, 2], [0.12, 0.13]),
      panel(0.14, 0.2, 0, 0.1, 0.275, 0, DOOR),
      panel(0.12, 0.12, -0.22, 0.13, 0.275, 0, GLASS, 0.4),
      panel(0.12, 0.12, 0.22, 0.13, 0.275, 0, GLASS, 0.66),
      ...[0, 1, 2].flatMap((floor) => [-1, 1].map((side) => box(0.17, 0.05, 0.07, side * 0.209, 0.285 + floor * 0.24, 0.3, COLORS.homes))),
    ],
    () => [
      box(0.74, 0.2, 0.74, 0, 0, 0, CONCRETE),
      box(0.56, 2.3, 0.56, 0, 0.2, 0, CREAM),
      box(0.61, 0.07, 0.61, 0, 2.5, 0, COLORS.homes),
      box(0.22, 0.12, 0.22, 0, 2.57, 0, CONCRETE),
      box(0.2, 2.32, 0.03, 0, 0.2, 0.285, COLORS.homes),
      ...windows(0.56, 0.56, 0.24, 9, 0.248, [4, 4], [0.08, 0.13]),
      panel(0.3, 0.13, 0, 0.08, 0.374, 0, GLASS, LAMP),
    ],
  ],
  [Built.Shops]: [
    () => [
      box(0.64, 0.33, 0.48, 0, 0, -0.03, WHITE),
      box(0.69, 0.08, 0.53, 0, 0.33, -0.03, COLORS.shops),
      panel(0.36, 0.15, -0.1, 0.12, 0.215, 0, GLASS, 0.2),
      panel(0.1, 0.2, 0.2, 0.1, 0.215, 0, DOOR),
      panel(0.14, 0.1, 0, 0.18, 0.324, 1, GLASS, 0.5),
      panel(0.14, 0.1, 0, 0.18, 0.324, 3, GLASS, 0.8),
      ...[0, 1, 2, 3, 4].map((i) => paint(new BoxGeometry(0.116, 0.014, 0.15).rotateX(0.5).translate((i - 2) * 0.116, 0.255, 0.27), i % 2 === 0 ? COLORS.shops : WHITE)),
    ],
    () => [
      box(0.7, 0.72, 0.56, 0, 0, 0, WHITE),
      box(0.75, 0.08, 0.61, 0, 0.72, 0, COLORS.shops),
      box(0.75, 0.05, 0.63, 0, 0.32, 0, COLORS.shops),
      ...windows(0.7, 0.56, 0.4, 1, 0.3, [4, 3], [0.12, 0.2]),
      panel(0.24, 0.22, -0.19, 0.15, 0.284, 0, GLASS, 0.15),
      panel(0.24, 0.22, 0.19, 0.15, 0.284, 0, GLASS, 0.35),
      panel(0.09, 0.22, 0, 0.12, 0.284, 0, DOOR),
      box(0.05, 0.34, 0.12, 0.38, 0.4, 0.2, 0xe8b63a, 0.6),
    ],
    () => [
      box(0.7, 1.62, 0.62, 0, 0, 0, 0xdfe6e8),
      ...Array.from({ length: 7 }, (_, i) => box(0.735, 0.035, 0.655, 0, 0.2 + i * 0.225, 0, WHITE)),
      ...windows(0.7, 0.62, 0.235, 6, 0.225, [4, 3], [0.15, 0.16]),
      box(0.735, 0.09, 0.655, 0, 1.62, 0, COLORS.shops),
      box(0.26, 0.12, 0.2, 0.1, 1.71, 0, CONCRETE),
      panel(0.4, 0.15, 0, 0.09, 0.314, 0, GLASS, LAMP),
    ],
  ],
  [Built.Industry]: [
    () => [
      box(0.76, 0.3, 0.6, 0, 0, 0, 0xd9cdd6),
      ...sawRoof(0.78, 0.62, 0.3, 3, COLORS.industry),
      panel(0.24, 0.2, -0.16, 0.1, 0.304, 0, 0x75697a),
      panel(0.2, 0.08, 0.2, 0.2, 0.304, 0, GLASS, 0.3),
      panel(0.4, 0.07, 0, 0.21, 0.384, 1, GLASS, 0.7),
      panel(0.4, 0.07, 0, 0.21, 0.384, 3, GLASS, 0.1),
      tube(0.05, 0.62, 0.26, 0, -0.34, BRICK, 0.038),
    ],
    () => [
      box(0.82, 0.44, 0.62, 0, 0, 0.04, 0xd9cdd6),
      ...sawRoof(0.84, 0.64, 0.44, 4, COLORS.industry).map((tooth) => tooth.translate(0, 0, 0.04)),
      panel(0.2, 0.24, -0.24, 0.12, 0.354, 0, 0x75697a),
      panel(0.2, 0.24, 0.02, 0.12, 0.354, 0, 0x75697a),
      panel(0.16, 0.08, 0.27, 0.3, 0.354, 0, GLASS, 0.45),
      ...[0.1, 0.55, 0.85].flatMap((glow, i) => [1, 3].map((side) => panel(0.13, 0.08, (i - 1) * 0.18, 0.31, 0.414, side, GLASS, glow))),
      tube(0.055, 0.95, 0.28, 0, -0.36, BRICK, 0.04),
      tube(0.055, 0.8, 0.12, 0, -0.36, BRICK, 0.04),
      tube(0.09, 0.3, -0.25, 0, -0.36, CONCRETE),
    ],
    () => [
      box(0.86, 0.62, 0.56, 0, 0, 0.12, 0xd9cdd6),
      box(0.89, 0.09, 0.59, 0, 0.62, 0.12, COLORS.industry),
      box(0.4, 0.34, 0.3, -0.2, 0.71, 0.1, 0xc9bcc6),
      box(0.43, 0.06, 0.33, -0.2, 1.05, 0.1, COLORS.industry),
      ...windows(0.86, 0.56, 0.3, 1, 0.24, [5, 3], [0.1, 0.1]).map((pane) => pane.translate(0, 0, 0.12)),
      panel(0.22, 0.26, -0.22, 0.13, 0.404, 0, 0x75697a),
      panel(0.22, 0.26, 0.1, 0.13, 0.404, 0, 0x75697a),
      tube(0.07, 1.42, 0.32, 0, -0.28, BRICK, 0.05),
      tube(0.07, 1.24, 0.13, 0, -0.28, BRICK, 0.05),
      tube(0.1, 0.62, -0.1, 0, -0.3, CONCRETE),
      tube(0.1, 0.62, -0.32, 0, -0.3, CONCRETE),
    ],
  ],
  [Built.Park]: [
    () => [
      box(0.92, 0.04, 0.92, 0, 0, 0, COLORS.park),
      paint(new BoxGeometry(0.12, 0.006, 1.02).rotateY(0.6).translate(0, 0.042, 0), 0xe2d3ab),
      ...tree(-0.26, -0.2, 1.25),
      ...tree(0.28, 0.02, 1),
      ...tree(-0.1, 0.32, 0.85),
      box(0.18, 0.025, 0.06, 0.2, 0.09, 0.3, 0x9a6b42),
      box(0.02, 0.05, 0.05, 0.13, 0.04, 0.3, 0x55606a),
      box(0.02, 0.05, 0.05, 0.27, 0.04, 0.3, 0x55606a),
      paint(new CylinderGeometry(0.1, 0.12, 0.04, 9).translate(0.22, 0.06, -0.3), 0x6fb1c6),
    ],
  ],
  [Built.FireStation]: [
    () => [
      box(0.76, 0.42, 0.56, 0, 0, 0, 0xc8443a),
      box(0.8, 0.06, 0.6, 0, 0.42, 0, WHITE),
      panel(0.22, 0.26, -0.2, 0.13, 0.284, 0, 0xf0ede4),
      panel(0.22, 0.26, 0.07, 0.13, 0.284, 0, 0xf0ede4),
      panel(0.1, 0.1, 0.29, 0.25, 0.284, 0, GLASS, 0.1),
      panel(0.3, 0.1, 0, 0.27, 0.384, 1, GLASS, 0.45),
      box(0.18, 0.86, 0.18, 0.27, 0, -0.24, 0xb63a31),
      gable(0.24, 0.12, 0.24, 0.27, 0.86, -0.24, WHITE),
      box(0.06, 0.05, 0.06, -0.07, 0.48, 0.22, 0xff5a3c, LAMP),
    ],
  ],
  [Built.PoliceStation]: [
    () => [
      box(0.76, 0.46, 0.56, 0, 0, 0, 0xe4e8ec),
      box(0.78, 0.12, 0.58, 0, 0.3, 0, 0x35578f),
      box(0.8, 0.05, 0.6, 0, 0.46, 0, 0x35578f),
      ...windows(0.76, 0.56, 0.06, 1, 0.24, [5, 3], [0.09, 0.12]),
      panel(0.14, 0.22, 0, 0.11, 0.292, 0, 0x2b4470),
      box(0.09, 0.05, 0.06, 0, 0.51, 0.2, 0x4f8cff, LAMP),
      tube(0.012, 0.36, 0.3, 0.5, -0.2, 0x55606a),
    ],
  ],
  [Built.Clinic]: [
    () => [
      box(0.76, 0.52, 0.56, 0, 0, 0, WHITE),
      box(0.8, 0.05, 0.6, 0, 0.52, 0, 0x4fa394),
      ...windows(0.76, 0.56, 0.26, 1, 0.24, [2, 3], [0.14, 0.12]),
      box(0.07, 0.2, 0.02, 0, 0.27, 0.285, 0x2f8a7a),
      box(0.2, 0.07, 0.02, 0, 0.335, 0.285, 0x2f8a7a),
      panel(0.2, 0.2, 0, 0.1, 0.286, 0, GLASS, LAMP),
      box(0.3, 0.025, 0.14, 0, 0.21, 0.33, 0x4fa394),
    ],
  ],
  [Built.School]: [
    () => [
      box(0.84, 0.34, 0.46, 0, 0, -0.08, BRICK),
      gable(0.88, 0.14, 0.52, 0, 0.34, -0.08, 0xc77b43),
      ...windows(0.84, 0.46, 0.08, 1, 0.24, [6, 2], [0.08, 0.14]).map((pane) => pane.translate(0, 0, -0.08)),
      box(0.2, 0.52, 0.12, 0, 0, 0.16, BRICK),
      gable(0.24, 0.1, 0.16, 0, 0.52, 0.16, 0xc77b43, true),
      panel(0.1, 0.1, 0, 0.44, 0.224, 0, WHITE, LAMP),
      panel(0.1, 0.18, 0, 0.09, 0.224, 0, DOOR),
      tube(0.01, 0.55, 0.34, 0, 0.3, 0x55606a),
      box(0.12, 0.07, 0.01, 0.4, 0.47, 0.3, 0x3a6ea5),
    ],
  ],
  [Built.BusStop]: [
    () => [
      box(0.42, 0.025, 0.2, 0, 0.32, 0.22, 0xe8b63a),
      box(0.02, 0.32, 0.02, -0.19, 0, 0.14, 0x55606a),
      box(0.02, 0.32, 0.02, 0.19, 0, 0.14, 0x55606a),
      panel(0.36, 0.2, 0, 0.18, 0.14, 0, 0xb9cdd6, 0.3),
      box(0.3, 0.025, 0.07, 0, 0.09, 0.19, 0x9a6b42),
      box(0.02, 0.44, 0.02, 0.3, 0, 0.32, 0x55606a),
      box(0.12, 0.1, 0.02, 0.3, 0.4, 0.32, 0xe8b63a, LAMP),
    ],
  ],
};

const HEIGHTS: Record<number, number[]> = {
  [Built.Homes]: [0.45, 1.1, 2.65],
  [Built.Shops]: [0.42, 0.8, 1.75],
  [Built.Industry]: [0.45, 0.6, 1.1],
  [Built.Park]: [0.05],
  [Built.BusStop]: [0.35],
};

/** How tall a building is, for flames and the marker. */
export function heightOf(kind: number, level: number): number {
  const heights = HEIGHTS[kind] ?? [0.5];
  return heights[level - 1] ?? heights[0];
}

export function buildingShape(kind: number, level: number): BufferGeometry {
  const sizes = MODELS[kind];
  return join((sizes[level - 1] ?? sizes[0])());
}

/** A street light. */
export function lampShape(): BufferGeometry {
  return join([box(0.018, 0.42, 0.018, 0, 0, 0, 0x4c555b), box(0.1, 0.016, 0.018, 0.04, 0.41, 0, 0x4c555b), box(0.05, 0.02, 0.035, 0.08, 0.392, 0, 0xf3e3b5, LAMP)]);
}

/** One side of a bridge, running left to right: the edge of the deck and a railing. */
export function railShape(): BufferGeometry {
  const posts = [-0.48, -0.16, 0.16, 0.48].map((x) => box(0.03, 0.12, 0.03, x, 0.03, 0, 0xe4dfd2));
  return join([box(1, 0.13, 0.05, 0, -0.1, 0, 0xa39c8e), box(1, 0.022, 0.04, 0, 0.14, 0, 0xe4dfd2), ...posts]);
}

/** Holds a bridge up. Set across the way the road runs. */
export function pierShape(): BufferGeometry {
  return join([box(0.72, 0.5, 0.14, 0, -0.62, 0, 0x8f897c), box(0.86, 0.1, 0.22, 0, -0.12, 0, 0xa39c8e)]);
}
