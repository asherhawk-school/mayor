import {
  CircleGeometry, Color, ConeGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3,
  type BufferGeometry,
} from 'three';
import { COLORS } from '../config/view.ts';
import type { City } from '../sim/city.ts';
import { hash2 } from '../sim/rng.ts';
import { forEachNeighbor } from '../sim/terrain.ts';
import { Built, Terrain } from '../sim/tiles.ts';
import { Buildings, type PlaceView } from './buildings.ts';
import { createGround } from './ground.ts';
import { Instances } from './instances.ts';
import { lampShape, pierShape, railShape } from './models.ts';
import { ROAD_REACH, SIDES, roadLook } from './roadLook.ts';
import { lampLight } from './sky.ts';
import { LEAF, join, paint, surface } from './surface.ts';

const TREES_PER_TILE = 3;
const UP = new Vector3(0, 1, 0);

const LOT = new Color(COLORS.lot);
const GRASS = new Color(COLORS.grass);
const ZONE_COLORS: Record<number, Color> = {
  [Built.Homes]: new Color(COLORS.homes),
  [Built.Shops]: new Color(COLORS.shops),
  [Built.Industry]: new Color(COLORS.industry),
};
const ROAD = new Color(COLORS.road);
const ROAD_LINE = new Color(COLORS.roadLine);
const PLAIN = new Color(0xffffff);

/** Draws the land, trees, roads, and zones of one city, and redraws only the tiles that change. */
export class CityLayers {
  readonly group = new Group();
  private city: City;
  private places: PlaceView;
  private ground: Group;
  private readonly trees: Instances;
  private readonly roads: Instances;
  private readonly roadLines: Instances;
  private readonly laneLines: Instances;
  private readonly rails: Instances;
  private readonly piers: Instances;
  private readonly zones: Instances;
  private isFlat = false;
  /** Counts up whenever something that casts a shadow may have changed. */
  version = 0;
  private readonly buildings: Buildings;
  private readonly lamps: Instances;
  private readonly lampLight: Instances;

  constructor(city: City, places: PlaceView) {
    this.city = city;
    this.places = places;
    this.ground = createGround(city);
    const tiles = city.size * city.size;
    const flat = () => new MeshLambertMaterial();
    this.trees = new Instances(treeShape(), surface({ flatShading: true, snow: 0.45 }), tiles * TREES_PER_TILE);
    this.roads = new Instances(square(1, 1), flat(), tiles);
    this.roadLines = new Instances(square(0.07, 0.3), flat(), tiles * 4);
    this.laneLines = new Instances(square(0.05, 1), flat(), tiles * 2);
    this.rails = new Instances(railShape(), surface({ snow: 0.4 }), tiles * 4);
    this.piers = new Instances(pierShape(), surface(), tiles);
    this.zones = new Instances(square(0.92, 0.92), flat(), tiles);
    this.buildings = new Buildings(tiles);
    this.lamps = new Instances(lampShape(), surface(), tiles);
    this.lampLight = new Instances(new CircleGeometry(1, 14).rotateX(-Math.PI / 2), lampLight(), tiles);
    this.group.add(this.lamps.mesh, this.lampLight.mesh, this.ground, this.trees.mesh, this.roads.mesh, this.roadLines.mesh, this.laneLines.mesh, this.rails.mesh, this.piers.mesh, this.zones.mesh, this.buildings.group);
    for (const layer of [this.roads, this.roadLines, this.laneLines, this.zones, this.lamps]) layer.mesh.receiveShadow = true;
    for (const layer of [this.trees, this.rails, this.piers]) layer.mesh.receiveShadow = layer.mesh.castShadow = true;
    this.drawAll();
  }

  get size(): number {
    return this.city.size;
  }

  /** Light on the street is only drawn when it is dark. */
  showLampLight(visible: boolean): void {
    this.lampLight.mesh.visible = visible;
  }

  flatten(flat: boolean): void {
    this.lamps.mesh.visible = !flat;
    this.buildings.group.scale.y = flat ? 0.06 : 1;
    if (flat === this.isFlat) return;
    this.isFlat = flat;
    this.version++;
    const { size, built } = this.city;
    for (let tile = 0; tile < built.length; tile++) {
      if (built[tile] === Built.None || built[tile] === Built.Road) continue;
      const x = tile % size;
      this.zones.set(tile, place(x + 0.5, 0.025, (tile - x) / size + 0.5), this.lotColor(tile));
    }
  }

  /** Switches to a different city of the same size. */
  show(city: City, places: PlaceView): void {
    this.group.remove(this.ground);
    this.ground.traverse((part) => {
      if (part instanceof Mesh) {
        part.geometry.dispose();
        part.material.dispose();
      }
    });
    this.city = city;
    this.places = places;
    this.ground = createGround(city);
    this.group.add(this.ground);
    this.buildings.clear();
    for (const layer of [this.trees, this.roads, this.roadLines, this.laneLines, this.rails, this.piers, this.zones, this.lamps, this.lampLight]) layer.clear();
    this.drawAll();
  }

  /** Call after these tiles changed. Neighbors are redrawn too, and so are roads a little farther off, because their lines join up. */
  refresh(tiles: number[]): void {
    const { size, built } = this.city;
    const affected = new Set(tiles);
    const roads = new Set<number>();
    for (const tile of tiles) {
      forEachNeighbor(tile, size, (next) => affected.add(next));
      const x = tile % size;
      const z = (tile - x) / size;
      for (let far = -ROAD_REACH; far <= ROAD_REACH; far++) {
        for (let near = -1; near <= 1; near++) {
          for (const [nx, nz] of [[x + far, z + near], [x + near, z + far]]) {
            if (nx >= 0 && nz >= 0 && nx < size && nz < size && built[nz * size + nx] === Built.Road) roads.add(nz * size + nx);
          }
        }
      }
    }
    this.version++;
    for (const tile of affected) this.drawTile(tile);
    for (const tile of roads) if (!affected.has(tile)) this.drawRoad(tile);
  }

  private drawAll(): void {
    this.version++;
    for (let tile = 0; tile < this.city.built.length; tile++) this.drawTile(tile);
  }

  private drawTile(tile: number): void {
    const { size, terrain, built, seed } = this.city;
    const x = tile % size;
    const z = (tile - x) / size;
    const now = built[tile];

    for (let n = 0; n < TREES_PER_TILE; n++) {
      const key = tile * TREES_PER_TILE + n;
      const roll = (salt: number) => hash2(seed + salt * 101 + n * 7, x, z);
      if (terrain[tile] === Terrain.Trees && (n < 1 || roll(0) < 0.6)) {
        // Each tree keeps to its own third of the tile, so they do not grow through each other.
        const angle = (n / TREES_PER_TILE + roll(1) * 0.2) * Math.PI * 2;
        const height = 0.65 + roll(2) * 0.6;
        const shade = 0.82 + roll(3) * 0.36;
        this.trees.set(
          key,
          place(x + 0.5 + Math.cos(angle) * 0.27, 0, z + 0.5 + Math.sin(angle) * 0.27, roll(4) * 6, height),
          new Color(shade, shade, shade),
        );
      } else {
        this.trees.delete(key);
      }
    }

    if (now === Built.None || now === Built.Road) this.zones.delete(tile);
    else this.zones.set(tile, place(x + 0.5, 0.025, z + 0.5), this.lotColor(tile));
    this.buildings.draw(tile, this.city, this.places);
    this.drawRoad(tile);
  }

  private drawRoad(tile: number): void {
    const { size, built } = this.city;
    const x = tile % size;
    const z = (tile - x) / size;
    if (built[tile] !== Built.Road) {
      for (const layer of [this.roads, this.lamps, this.lampLight, this.piers]) layer.delete(tile);
      for (let side = 0; side < 4; side++) for (const layer of [this.roadLines, this.rails]) layer.delete(tile * 4 + side);
      this.laneLines.delete(tile * 2);
      this.laneLines.delete(tile * 2 + 1);
      return;
    }
    const { joined, dashes, solid, runs, isBridge } = roadLook(this.city, tile);
    this.roads.set(tile, place(x + 0.5, 0.03, z + 0.5), ROAD);

    // Lines mark the middle of the road. Junctions are left clear, as on real streets.
    SIDES.forEach(([dx, dz], side) => {
      const key = tile * 4 + side;
      const turn = dx === 0 ? 0 : Math.PI / 2;
      if (dashes[side]) this.roadLines.set(key, place(x + 0.5 + dx * 0.25, 0.045, z + 0.5 + dz * 0.25, turn), ROAD_LINE);
      else this.roadLines.delete(key);
      if (isBridge && !joined[side]) this.rails.set(key, place(x + 0.5 + dx * 0.48, 0, z + 0.5 + dz * 0.48, turn), PLAIN);
      else this.rails.delete(key);
    });
    solid.forEach((isSolid, i) => {
      if (isSolid) this.laneLines.set(tile * 2 + i, place(x + (i === 0 ? 1 : 0.5), 0.045, z + (i === 0 ? 0.5 : 1), i === 0 ? 0 : Math.PI / 2), ROAD_LINE);
      else this.laneLines.delete(tile * 2 + i);
    });
    if (isBridge && (x + z) % 2 === 0) this.piers.set(tile, place(x + 0.5, 0, z + 0.5, runs === 'x' ? Math.PI / 2 : 0), PLAIN);
    else this.piers.delete(tile);

    // Lamps stand on the curb and reach over the road, so a lane between two others has none.
    const alongX = runs === 'x';
    const curbs = [1, -1].filter((side) => !joined[alongX ? (side === 1 ? 2 : 0) : side === 1 ? 1 : 3]);
    if (runs !== null && curbs.length > 0 && (x + z * 2) % 4 === 0) {
      const side = curbs[(x + z) % 8 < 4 ? 0 : curbs.length - 1];
      const turn = alongX ? (side * Math.PI) / 2 : side === 1 ? Math.PI : 0;
      this.lamps.set(tile, place(x + 0.5 + (alongX ? 0 : side * 0.46), 0.02, z + 0.5 + (alongX ? side * 0.46 : 0), turn), PLAIN);
      this.lampLight.set(tile, place(x + 0.5, 0.055, z + 0.5, 0, 1.25), PLAIN);
    } else {
      this.lamps.delete(tile);
      this.lampLight.delete(tile);
    }
  }

  /** Bright land is waiting for a building. Faded land touches no road, so nothing can be built there. */
  private lotColor(tile: number): Color {
    const zone = ZONE_COLORS[this.city.built[tile]];
    if (!zone) return LOT;
    // In a map view, bright zone colors would be mistaken for the colors of the view.
    if (this.isFlat || this.places.level[tile] > 0) return lotColor.lerpColors(LOT, zone, 0.25);
    let touchesRoad = false;
    forEachNeighbor(tile, this.city.size, (next) => {
      if (this.city.built[next] === Built.Road) touchesRoad = true;
    });
    return touchesRoad ? zone : lotColor.lerpColors(GRASS, zone, 0.4);
  }
}

const lotColor = new Color();
const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();

function place(x: number, y: number, z: number, turn = 0, size = 1): Matrix4 {
  return matrix.compose(position.set(x, y, z), rotation.setFromAxisAngle(UP, turn), scale.setScalar(size));
}

export function square(width: number, depth: number): PlaneGeometry {
  return new PlaneGeometry(width, depth).rotateX(-Math.PI / 2) as PlaneGeometry;
}

function treeShape(): BufferGeometry {
  const trunk = paint(new CylinderGeometry(0.05, 0.07, 0.3, 4, 1, true).translate(0, 0.15, 0), COLORS.trunk);
  const low = paint(new ConeGeometry(0.28, 0.6, 6).translate(0, 0.52, 0), COLORS.tree, LEAF);
  const high = paint(new ConeGeometry(0.2, 0.52, 6).translate(0, 0.88, 0), COLORS.tree, LEAF);
  return join([trunk, low, high]);
}
