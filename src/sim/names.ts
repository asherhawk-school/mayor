import { createRng, hash2 } from './rng.ts';

const TOWN_FIRST = ['Maple', 'Otter', 'Stone', 'Clear', 'Amber', 'Fern', 'Copper', 'Elder', 'Quarry', 'Heron', 'Mill', 'Juniper', 'Salt', 'Wren', 'Birch', 'Lantern'];
const TOWN_LAST = [' Falls', 'field', ' Hollow', 'brook', ' Crossing', 'ton', ' Bay', 'ridge', ' Landing', 'wick', ' Springs', 'ford'];

export const FIRST_NAMES = [
  'Ada', 'Amir', 'Ana', 'Andre', 'Asha', 'Ben', 'Bianca', 'Caleb', 'Carmen', 'Chen', 'Chloe', 'Dara', 'Diego', 'Dina', 'Elena', 'Eli',
  'Emeka', 'Esther', 'Farah', 'Felix', 'Fiona', 'Gabriel', 'Grace', 'Hana', 'Hugo', 'Ida', 'Imani', 'Ines', 'Isaac', 'Ivy', 'Jamal', 'Jonah',
  'Julia', 'Kai', 'Kofi', 'Lara', 'Leo', 'Lina', 'Lucia', 'Malik', 'Marta', 'Mateo', 'Maya', 'Mina', 'Nadia', 'Noah', 'Nora', 'Omar',
  'Oscar', 'Paolo', 'Petra', 'Priya', 'Rafael', 'Rosa', 'Ruth', 'Sam', 'Sofia', 'Tariq', 'Tessa', 'Theo', 'Uma', 'Victor', 'Yuki', 'Zoe',
];
export const LAST_NAMES = [
  'Abara', 'Adler', 'Alvarez', 'Banerjee', 'Barnes', 'Bell', 'Bianchi', 'Brandt', 'Castro', 'Chowdhury', 'Cole', 'Costa', 'Cruz', 'Dalton', 'Diaz', 'Doyle',
  'Eaton', 'Farouk', 'Fischer', 'Flores', 'Garcia', 'Grant', 'Gupta', 'Hale', 'Haddad', 'Hoffman', 'Ibrahim', 'Ito', 'Jansen', 'Jordan', 'Kaya', 'Kim',
  'Kowalski', 'Larsen', 'Lee', 'Lopez', 'Marsh', 'Mbeki', 'Mehta', 'Moreau', 'Nakamura', 'Nguyen', 'Novak', 'Okafor', 'Ortiz', 'Park', 'Patel', 'Quinn',
  'Reyes', 'Rossi', 'Sato', 'Schmidt', 'Silva', 'Singh', 'Stone', 'Tanaka', 'Torres', 'Usman', 'Vargas', 'Wagner', 'Walsh', 'Wright', 'Yilmaz', 'Zhang',
];

const SHOP_KINDS = ['Bakery', 'Books', 'Cafe', 'Grocer', 'Hardware', 'Diner', 'Florist', 'Pharmacy', 'Bikes', 'Records', 'Tailor', 'Deli'];
const FACTORY_KINDS = ['Furniture', 'Machine Works', 'Foundry', 'Packing', 'Textiles', 'Glass', 'Tools', 'Printing', 'Bottling', 'Paper'];

const AREA_FIRST = ['North', 'South', 'East', 'West', 'Old', 'New', 'Upper', 'Lower', 'Green', 'River', 'Market', 'Chapel', 'Orchard', 'Station', 'Harbor', 'Meadow'];
const AREA_LAST = [' End', 'side', ' Hill', ' Row', ' Quarter', ' Park', 'gate', ' Heights'];

/** A town name that always matches its seed. */
export function townName(seed: number): string {
  const rng = createRng(seed ^ 0x51ab3c);
  return TOWN_FIRST[Math.floor(rng() * TOWN_FIRST.length)] + TOWN_LAST[Math.floor(rng() * TOWN_LAST.length)];
}

export function shopName(seed: number, tile: number): string {
  return `${pickBy(LAST_NAMES, seed, tile, 1)} ${pickBy(SHOP_KINDS, seed, tile, 2)}`;
}

export function factoryName(seed: number, tile: number): string {
  return `${pickBy(LAST_NAMES, seed, tile, 3)} ${pickBy(FACTORY_KINDS, seed, tile, 4)}`;
}

/** Every neighborhood on a map gets a different name. */
export function areaName(seed: number, area: number): string {
  const all = AREA_FIRST.length * AREA_LAST.length;
  // Stepping by an odd number that shares no factor with the total never repeats.
  const index = (Math.floor(hash2(seed, 5, 5) * all) + area * 37) % all;
  return AREA_FIRST[index % AREA_FIRST.length] + AREA_LAST[Math.floor(index / AREA_FIRST.length)];
}

function pickBy(list: string[], seed: number, tile: number, salt: number): string {
  return list[Math.floor(hash2(seed + salt, tile, salt) * list.length)];
}
