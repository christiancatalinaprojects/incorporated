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

describe('presentation layering (D-102, D-105)', () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const files = (dir: string) => walk(dir);
  it('screens are pure views: no DOM, storage or timers', () => {
    for (const f of files('src/app/game/screens')) {
      const src = strip(readFileSync(f, 'utf8'));
      expect(/\bdocument\.|\bwindow\.|localStorage|indexedDB|setTimeout|addEventListener/.test(src), f).toBe(false);
    }
  });
  it('core UI kit does not depend on the game or the simulation', () => {
    for (const f of files('src/app/core')) expect(/from\s+['"]\.\.\/(game|\.\.\/sim)/.test(readFileSync(f, 'utf8')), f).toBe(false);
  });
  it('battle layers only read the battle: no stepping, no gameplay RNG', () => {
    for (const f of [...files('src/app/battle/layers'), 'src/app/battle/fx.ts', 'src/app/battle/camera.ts', 'src/app/battle/interp.ts']) {
      const src = strip(readFileSync(f, 'utf8'));
      expect(/\.step\(|\.drainEvents\(|withStream|sfc32|Math\.random/.test(src), f).toBe(false);
    }
  });
});
