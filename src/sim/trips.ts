/** Trips that started lately, packed flat so they can be handed to the page cheaply. */
export interface TripBatch {
  /** Six numbers per trip: person, how they travel, start step, end step, and where their tiles start and end in `tiles`. */
  trips: Int32Array;
  tiles: Uint16Array;
}

export const TRIP_FIELDS = 6;

export class TripLog {
  private trips: number[] = [];
  private tiles: number[] = [];

  /** `forward` says whether the shared route already runs from start to finish. */
  add(r: number, by: number, start: number, end: number, from: number, route: Uint16Array, forward: boolean, to: number): void {
    const first = this.tiles.length;
    this.tiles.push(from);
    if (forward) for (let i = 0; i < route.length; i++) this.tiles.push(route[i]);
    else for (let i = route.length - 1; i >= 0; i--) this.tiles.push(route[i]);
    this.tiles.push(to);
    this.trips.push(r, by, start, end, first, this.tiles.length);
  }

  /** Hands over everything recorded since the last call. */
  take(): TripBatch | null {
    if (this.trips.length === 0) return null;
    const batch = { trips: Int32Array.from(this.trips), tiles: Uint16Array.from(this.tiles) };
    this.trips = [];
    this.tiles = [];
    return batch;
  }
}
