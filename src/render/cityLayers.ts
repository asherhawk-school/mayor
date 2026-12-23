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
import { lampShape } from './models.ts';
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
  private readonly zones: Instances;
  private isFlat = false;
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
    this.zones = new Instances(square(0.92, 0.92), flat(), tiles);
    this.buildings = new Buildings(tiles);
    this.lamps = new Instances(lampShape(), surface(), tiles);
    this.lampLight = new Instances(new CircleGeometry(1, 14).rotateX(-Math.PI / 2), lampLight(), tiles);
    this.group.add(this.lamps.mesh, this.lampLight.mesh, this.ground, this.trees.mesh, this.roads.mesh, this.roadLines.mesh, this.zones.mesh, this.buildings.group);
    this.drawAll();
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
    for (const layer of [this.trees, this.roads, this.roadLines, this.zones, this.lamps, this.lampLight]) layer.clear();
    this.drawAll();
  }

  /** Call after these tiles changed. Neighbors are redrawn too, because road lines join up. */
  refresh(tiles: number[]): void {
    const affected = new Set(tiles);
    for (const tile of tiles) forEachNeighbor(tile, this.city.size, (next) => affected.add(next));
    for (const tile of affected) this.drawTile(tile);
  }

  private drawAll(): void {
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

    const joined = [false, false, false, false];
    if (now === Built.Road) {
      this.roads.set(tile, place(x + 0.5, 0.03, z + 0.5), ROAD);
      forEachNeighbor(tile, size, (next, dx, dz) => {
        if (built[next] === Built.Road) joined[dx === 0 ? (dz < 0 ? 0 : 2) : dx > 0 ? 1 : 3] = true;
      });
    } else {
      this.roads.delete(tile);
    }
    // Lines mark the middle of the road. Junctions are left clear, as on real streets.
    const plain = joined.filter(Boolean).length <= 2;
    if (now === Built.Road && plain && (x + z * 2) % 4 === 0) {
      // On the curb, reaching over the road.
      const runsAlongX = joined[1] || joined[3];
      const side = (x + z) % 8 < 4 ? 1 : -1;
      const lampX = x + 0.5 + (runsAlongX ? 0 : side * 0.46);
      const lampZ = z + 0.5 + (runsAlongX ? side * 0.46 : 0);
      const turn = runsAlongX ? (side * Math.PI) / 2 : side === 1 ? Math.PI : 0;
      this.lamps.set(tile, place(lampX, 0.02, lampZ, turn), PLAIN);
      this.lampLight.set(tile, place(x + 0.5, 0.055, z + 0.5, 0, 1.25), PLAIN);
    } else {
      this.lamps.delete(tile);
      this.lampLight.delete(tile);
    }
    joined.forEach((isJoined, side) => {
      const key = tile * 4 + side;
      if (!isJoined || !plain) return this.roadLines.delete(key);
      const dx = side === 1 ? 1 : side === 3 ? -1 : 0;
      const dz = side === 0 ? -1 : side === 2 ? 1 : 0;
      this.roadLines.set(key, place(x + 0.5 + dx * 0.25, 0.045, z + 0.5 + dz * 0.25, dx === 0 ? 0 : Math.PI / 2), ROAD_LINE);
    });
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
