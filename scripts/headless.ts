/**
 * Runs a city with no graphics.
 *
 *   npm run headless                 print the map for seed 1 and build on it
 *   npm run headless -- 42 5000      use seed 42 and 5,000 random edits
 */
import { createCity } from '../src/sim/city.ts';
import { CitySim } from '../src/sim/citySim.ts';
import { createRng, parseSeed } from '../src/sim/rng.ts';
import type { Tool } from '../src/sim/stroke.ts';
import { Built, Terrain } from '../src/sim/tiles.ts';

const seed = parseSeed(process.argv[2] ?? '1');
const strokes = Number(process.argv[3] ?? 200);

const start = performance.now();
const sim = new CitySim(createCity(seed));
const built = performance.now();
const { city } = sim;

const rng = createRng(seed);
const tools: Tool[] = ['road', 'road', 'homes', 'shops', 'industry', 'remove'];
const point = () => ({ x: Math.floor(rng() * city.size), z: Math.floor(rng() * city.size) });
let applied = 0;
for (let i = 0; i < strokes; i++) {
  const from = point();
  const to = { x: from.x + Math.floor(rng() * 21) - 10, z: from.z + Math.floor(rng() * 21) - 10 };
  if (sim.apply({ tool: tools[Math.floor(rng() * tools.length)], from, to }).ok) applied++;
}
const done = performance.now();

const land = { [Terrain.Grass]: '.', [Terrain.Water]: '~', [Terrain.Trees]: '^', [Terrain.Hill]: 'M' };
const buildings = { [Built.None]: '', [Built.Road]: '#', [Built.Homes]: 'h', [Built.Shops]: 's', [Built.Industry]: 'i' };
for (let z = 0; z < city.size; z += 2) {
  let row = '';
  for (let x = 0; x < city.size; x++) {
    const tile = z * city.size + x;
    row += buildings[city.built[tile] as keyof typeof buildings] || land[city.terrain[tile] as keyof typeof land];
  }
  console.log(row);
}
console.log(`\n${city.name}, seed ${seed}. Every second row is shown.`);
console.log(`Map made in ${(built - start).toFixed(1)} ms. ${applied} of ${strokes} random edits applied in ${(done - built).toFixed(1)} ms.`);
console.log(`Money left: $${city.money.toLocaleString('en-US')}`);
