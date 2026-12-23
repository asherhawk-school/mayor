import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { COLORS } from '../config/view.ts';
import type { City } from '../sim/city.ts';
import { hash2 } from '../sim/rng.ts';
import { Terrain } from '../sim/tiles.ts';
import { surface } from './surface.ts';

const WATER_LEVEL = -0.14;
const LAKE_DEPTH = -0.6;
const BASE = -3;

/**
 * The land as one mesh. Each tile is four triangles around a middle point.
 * Anything that can be built on is flat at height 0. Heights come only from the
 * terrain types, so a loaded map always looks the same as when it was saved.
 */
export function createGround(city: City): Group {
  const { size, terrain, seed } = city;
  const middles = middleHeights(city);
  const corners = cornerHeights(city, middles);

  const triangles = size * size * 4 + size * 4 * 2;
  const positions = new Float32Array(triangles * 9);
  const colors = new Float32Array(triangles * 9);
  let at = 0;
  const color = new Color();
  const vertex = (x: number, y: number, z: number) => {
    positions[at] = x;
    positions[at + 1] = y;
    positions[at + 2] = z;
    colors[at] = color.r;
    colors[at + 1] = color.g;
    colors[at + 2] = color.b;
    at += 3;
  };

  const shades = palette();
  const cornerAt = (x: number, z: number) => corners[z * (size + 1) + x];
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const tile = z * size + x;
      const kind = terrain[tile];
      const middle = middles[tile];
      const nw = cornerAt(x, z);
      const ne = cornerAt(x + 1, z);
      const se = cornerAt(x + 1, z + 1);
      const sw = cornerAt(x, z + 1);
      const jitter = 0.97 + hash2(seed, x, z) * 0.06;
      const side = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
        if (kind === Terrain.Hill) color.lerpColors(shades.hillLow, shades.hillHigh, Math.min(1, (ay + by + middle) / 11));
        else if (kind === Terrain.Water) color.copy(ay + by === 0 ? shades.shore : shades.lakeBed);
        else color.copy(kind === Terrain.Trees ? shades.forestFloor : shades.grass);
        color.multiplyScalar(jitter);
        vertex(ax, ay, az);
        vertex(x + 0.5, middle, z + 0.5);
        vertex(bx, by, bz);
      };
      side(x, nw, z, x + 1, ne, z);
      side(x + 1, ne, z, x + 1, se, z + 1);
      side(x + 1, se, z + 1, x, sw, z + 1);
      side(x, sw, z + 1, x, nw, z);
    }
  }

  // Walls around the edge, so the map looks like a model sitting on a desk.
  color.copy(shades.earth);
  const wall = (ax: number, az: number, bx: number, bz: number) => {
    const a = Math.max(cornerAt(ax, az), WATER_LEVEL);
    const b = Math.max(cornerAt(bx, bz), WATER_LEVEL);
    vertex(ax, a, az);
    vertex(bx, b, bz);
    vertex(ax, BASE, az);
    vertex(bx, b, bz);
    vertex(bx, BASE, bz);
    vertex(ax, BASE, az);
  };
  for (let i = 0; i < size; i++) {
    wall(i, 0, i + 1, 0);
    wall(i + 1, size, i, size);
    wall(size, i, size, i + 1);
    wall(0, i + 1, 0, i);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const group = new Group();
  geometry.setAttribute('glow', new BufferAttribute(new Float32Array(triangles * 3), 1));
  const land = new Mesh(geometry, surface({ snow: 0.9 }));
  land.castShadow = land.receiveShadow = true;
  group.add(land);

  const water = new Mesh(
    new PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ color: COLORS.water, transparent: true, opacity: 0.82 }),
  );
  water.receiveShadow = true;
  water.position.set(size / 2, WATER_LEVEL, size / 2);
  group.add(water);
  return group;
}

function palette() {
  return {
    grass: new Color(COLORS.grass),
    forestFloor: new Color(COLORS.forestFloor),
    shore: new Color(COLORS.shore),
    lakeBed: new Color(COLORS.lakeBed),
    hillLow: new Color(COLORS.hillLow),
    hillHigh: new Color(COLORS.hillHigh),
    earth: new Color(COLORS.earth),
  };
}

/** Hills get taller the farther a tile is from the edge of the hill. */
function middleHeights({ size, terrain, seed }: City): Float32Array {
  const heights = new Float32Array(size * size);
  const steps = new Int16Array(size * size);
  let ring: number[] = [];
  const isHill = (x: number, z: number) =>
    x < 0 || z < 0 || x >= size || z >= size || terrain[z * size + x] === Terrain.Hill;
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] === Terrain.Water) heights[i] = LAKE_DEPTH;
    if (terrain[i] !== Terrain.Hill) continue;
    const x = i % size;
    const z = (i - x) / size;
    if (!isHill(x - 1, z) || !isHill(x + 1, z) || !isHill(x, z - 1) || !isHill(x, z + 1)) {
      steps[i] = 1;
      ring.push(i);
    }
  }
  while (ring.length > 0) {
    const next: number[] = [];
    for (const i of ring) {
      const x = i % size;
      const z = (i - x) / size;
      for (const [nx, nz] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
        if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
        const n = nz * size + nx;
        if (terrain[n] === Terrain.Hill && steps[n] === 0) {
          steps[n] = steps[i] + 1;
          next.push(n);
        }
      }
    }
    ring = next;
  }
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] !== Terrain.Hill) continue;
    const rough = hash2(seed ^ 0x77, i % size, Math.floor(i / size));
    // Rises quickly at the edge, then levels off, so big hills do not become spikes.
    heights[i] = (6 * steps[i]) / (steps[i] + 5) + (rough - 0.3) * 0.55;
  }
  return heights;
}

/** A corner is level with its four tiles only when they are all hill or all water. Otherwise it stays at 0. */
function cornerHeights({ size, terrain }: City, middles: Float32Array): Float32Array {
  const corners = new Float32Array((size + 1) * (size + 1));
  for (let z = 0; z <= size; z++) {
    for (let x = 0; x <= size; x++) {
      let kind = -1;
      let same = true;
      let sum = 0;
      let count = 0;
      for (const [tx, tz] of [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]) {
        if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
        const tile = tz * size + tx;
        if (kind === -1) kind = terrain[tile];
        else if (terrain[tile] !== kind) same = false;
        sum += middles[tile];
        count++;
      }
      if (same && (kind === Terrain.Hill || kind === Terrain.Water)) corners[z * (size + 1) + x] = sum / count;
    }
  }
  return corners;
}
