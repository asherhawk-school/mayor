import { BoxGeometry, BufferAttribute, Color, Group, Matrix4, MeshLambertMaterial, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CROWD } from '../config/view.ts';
import { By } from '../sim/people.ts';
import { TRIP_FIELDS, type TripBatch } from '../sim/trips.ts';
import type { View } from './cameraRig.ts';
import { Instances } from './instances.ts';

interface Trip {
  person: number;
  by: number;
  start: number;
  end: number;
  path: Uint16Array;
}

export interface Spot {
  x: number;
  z: number;
  /** Radians, the way they are facing. */
  turn: number;
}

const SHIRTS = [0xd8574a, 0x3f7fbf, 0xe3a93c, 0x5a9a68, 0x8c62a8, 0xe6e1d3, 0x6fb3b8, 0xd98aa5].map((hex) => new Color(hex));
const CARS = [0xc9493d, 0x3a6ea5, 0xf0ede4, 0x6f8792, 0xb9c6cc, 0xd9a441, 0x4f7f5e].map((hex) => new Color(hex));
const BUS = new Color(0xe8b63a);
const ENGINE = new Color(0xd42a1e);

/** Draws everyone who is on their way somewhere. Every car on screen is a real trip by a real resident. */
export class Crowd {
  readonly group = new Group();
  private readonly size: number;
  private readonly trips: Trip[] = [];
  private readonly byPerson = new Map<number, Trip>();
  private readonly people: Instances;
  private readonly cars: Instances;

  constructor(size: number) {
    this.size = size;
    const paint = () => new MeshLambertMaterial({ vertexColors: true });
    this.people = new Instances(personShape(), paint(), CROWD.maxPeople);
    this.cars = new Instances(carShape(), paint(), CROWD.maxCars);
    this.group.add(this.people.mesh, this.cars.mesh);
  }

  clear(): void {
    this.trips.length = 0;
    this.byPerson.clear();
  }

  add({ trips, tiles }: TripBatch): void {
    for (let i = 0; i < trips.length; i += TRIP_FIELDS) {
      const [person, by, start, end, first, last] = trips.subarray(i, i + TRIP_FIELDS);
      const trip = { person, by, start, end, path: tiles.subarray(first, last) };
      this.trips.push(trip);
      // Fire engines belong to nobody.
      if (person >= 0) this.byPerson.set(person, trip);
    }
  }

  /** `clock` is in steps, with a fraction for the time between steps. */
  update(clock: number, view: View): void {
    this.people.clear();
    this.cars.clear();
    const showPeople = view.distance < CROWD.peopleDistance;
    const peopleReach = Math.min(45, view.distance * 0.9 + 6);
    const carReach = view.distance * 1.3 + 12;
    for (let i = 0; i < this.trips.length; i++) {
      const trip = this.trips[i];
      if (clock >= trip.end) {
        if (this.byPerson.get(trip.person) === trip) this.byPerson.delete(trip.person);
        this.trips[i] = this.trips[this.trips.length - 1];
        this.trips.pop();
        i--;
        continue;
      }
      const walking = trip.by === By.Foot;
      if (clock < trip.start || (walking && !showPeople)) continue;
      const layer = walking ? this.people : this.cars;
      if (layer.count >= (walking ? CROWD.maxPeople : CROWD.maxCars)) continue;
      const spot = this.along(trip, clock);
      const reach = walking ? peopleReach : carReach;
      if (Math.abs(spot.x - view.x) > reach || Math.abs(spot.z - view.z) > reach) continue;
      if (walking) {
        const bob = Math.abs(Math.sin(clock * 40 + trip.person)) * 0.025;
        layer.set(layer.count, place(spot.x, 0.04 + bob, spot.z, spot.turn), SHIRTS[trip.person % SHIRTS.length]);
      } else {
        const color = trip.by === By.Bus ? BUS : trip.by === By.Engine ? ENGINE : CARS[trip.person % CARS.length];
        layer.set(layer.count, place(spot.x, 0.05, spot.z, spot.turn, trip.by >= By.Bus ? 1.5 : 1), color);
      }
    }
  }

  /** Where someone is right now, or null when they are not on the road. */
  find(person: number, clock: number): Spot | null {
    const trip = this.byPerson.get(person);
    return trip && clock >= trip.start && clock < trip.end ? this.along(trip, clock) : null;
  }

  /** The traveler closest to a spot on the ground, or -1 if nobody is within reach. */
  nearest(x: number, z: number, reach: number, clock: number, view: View): number {
    let best = -1;
    let bestDistance = reach;
    for (const trip of this.trips) {
      if (trip.person < 0 || clock < trip.start || clock >= trip.end || (trip.by === By.Foot && view.distance >= CROWD.peopleDistance)) continue;
      const spot = this.along(trip, clock);
      const distance = Math.hypot(spot.x - x, spot.z - z);
      if (distance < bestDistance) {
        best = trip.person;
        bestDistance = distance;
      }
    }
    return best;
  }

  private along(trip: Trip, clock: number): Spot {
    const { path, start, end, by } = trip;
    const progress = ((clock - start) / (end - start)) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.max(0, Math.floor(progress)));
    const part = Math.min(1, progress - i);
    const ax = path[i] % this.size;
    const az = Math.floor(path[i] / this.size);
    const dx = (path[i + 1] % this.size) - ax;
    const dz = Math.floor(path[i + 1] / this.size) - az;
    // Keep right: cars in their lane, people on the edge of the road.
    const lane = by === By.Foot ? 0.4 : 0.2;
    return { x: ax + 0.5 + dx * part - dz * lane, z: az + 0.5 + dz * part + dx * lane, turn: Math.atan2(dx, dz) };
  }
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();
const UP = new Vector3(0, 1, 0);

function place(x: number, y: number, z: number, turn: number, length = 1): Matrix4 {
  return matrix.compose(position.set(x, y, z), rotation.setFromAxisAngle(UP, turn), scale.set(1, length > 1 ? 1.5 : 1, length));
}

/** Light parts take the instance color. Dark parts stay dark. */
export function shade(geometry: BufferGeometry, hex: number): BufferGeometry {
  const color = new Color(hex);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

export function personShape(): BufferGeometry {
  const body = shade(new BoxGeometry(0.11, 0.17, 0.08).translate(0, 0.15, 0), 0xffffff);
  const legs = shade(new BoxGeometry(0.09, 0.09, 0.06).translate(0, 0.045, 0), 0x7d8794);
  const head = shade(new SphereGeometry(0.052, 6, 5).translate(0, 0.285, 0).toNonIndexed(), 0xe8c9a8);
  return mergeGeometries([body.toNonIndexed(), legs.toNonIndexed(), head]);
}

function carShape(): BufferGeometry {
  const body = shade(new BoxGeometry(0.19, 0.09, 0.4).translate(0, 0.075, 0), 0xffffff);
  const cabin = shade(new BoxGeometry(0.16, 0.08, 0.2).translate(0, 0.155, -0.02), 0xa9bac4);
  return mergeGeometries([body, cabin]);
}
