/**
 * Architecture guard (TECH-001, TECH-004): the simulation core must stay pure,
 * headless and deterministic. These checks fail the build if anyone adds a DOM
 * dependency, wall-clock read, unseeded randomness or engine-dependent float
 * math to src/sim.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
}

const SIM_FILES = walk('src/sim');

const BANNED: Array<[RegExp, string]> = [
  [/Math\.random\s*\(/, 'unseeded Math.random'],
  [/Date\.now\s*\(|new Date\s*\(/, 'wall-clock time'],
  [/performance\.now\s*\(/, 'wall-clock time'],
  [/Math\.(sin|cos|tan|exp|log|log2|log10|pow|sqrt|cbrt|atan2?|hypot)\s*\(/, 'engine-dependent float math'],
  [/\bwindow\.|\bdocument\.|localStorage|indexedDB/, 'DOM/browser API'],
  [/from\s+['"](\.\.\/)+app\//, 'import from presentation layer'],
  [/from\s+['"]pixi|from\s+['"]react/, 'render library import'],
];

describe('simulation purity', () => {
  it('has sim files to check', () => {
    expect(SIM_FILES.length).toBeGreaterThan(0);
  });

  for (const file of SIM_FILES) {
    it(`${file} uses no banned APIs`, () => {
      const src = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      for (const [re, label] of BANNED) {
        expect(re.test(src), `${label} in ${file}`).toBe(false);
      }
    });
  }
});
