import { createCity, type City } from '../src/sim/city.ts';
import { CitySim } from '../src/sim/citySim.ts';
import type { Stroke, Tool } from '../src/sim/stroke.ts';

/** A city on plain grass, with optional terrain drawn on top. */
export function grassCity(terrain: Record<string, number> = {}, money = 50_000): CitySim {
  const city = createCity(1, 'Testville');
  city.terrain.fill(0);
  city.money = money;
  for (const [key, value] of Object.entries(terrain)) {
    const [x, z] = key.split(',').map(Number);
    city.terrain[z * city.size + x] = value;
  }
  return new CitySim(city);
}

export function stroke(tool: Tool, x1: number, z1: number, x2 = x1, z2 = z1, bend?: 'x' | 'z'): Stroke {
  return { tool, from: { x: x1, z: z1 }, to: { x: x2, z: z2 }, bend };
}

export function randomStroke(rng: () => number, size: number): Stroke {
  const tools: Tool[] = ['road', 'homes', 'shops', 'industry', 'remove'];
  const x = Math.floor(rng() * size);
  const z = Math.floor(rng() * size);
  return stroke(tools[Math.floor(rng() * tools.length)], x, z, x + Math.floor(rng() * 25) - 12, z + Math.floor(rng() * 25) - 12);
}

/** Compares every byte of both maps. Much faster than a deep comparison. */
export function sameCity(a: City, b: City): boolean {
  return (
    a.name === b.name &&
    a.seed === b.seed &&
    a.size === b.size &&
    a.money === b.money &&
    Buffer.compare(a.terrain, b.terrain) === 0 &&
    Buffer.compare(a.built, b.built) === 0
  );
}

/** Deep equality for saves. Compares lists of numbers byte by byte, which is far faster than one number at a time. */
export function sameData(a: unknown, b: unknown): boolean {
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    const bytes = (view: ArrayBufferView) => Buffer.from(view.buffer, view.byteOffset, view.byteLength);
    return a.constructor === b.constructor && Buffer.compare(bytes(a), bytes(b)) === 0;
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return Object.is(a, b);
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => key in b && sameData((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  );
}
