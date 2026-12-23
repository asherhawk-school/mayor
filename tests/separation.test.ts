import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

it('keeps the simulation free of graphics, page, and worker code', () => {
  const files = readdirSync('src/sim');
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const source = readFileSync(`src/sim/${file}`, 'utf8');
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
    for (const path of imports) expect(path, `${file} imports ${path}`).toMatch(/^(\.\/|\.\.\/config\/(balance|laws|dilemmas|rivals)\.ts$)/);
    expect(source, file).not.toMatch(/\b(document|window|postMessage|Math\.random|Date\.now)\b/);
  }
});
