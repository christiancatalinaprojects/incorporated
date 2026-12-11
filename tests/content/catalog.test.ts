import { loadSeedCatalogs } from '../../src/content/load-seeds-node';
import { validateCatalogs } from '../../src/content/validate';
import { LOCKED_COUNTS } from '../../src/content/schema/catalog';

const catalogs = loadSeedCatalogs();
const report = validateCatalogs(catalogs, 'seed');

describe('content catalogs (QA §3 content acceptance, seed stage)', () => {
  it('has no structural errors', () => {
    expect(report.errors).toEqual([]);
  });

  it.each(Object.entries(LOCKED_COUNTS))('%s matches the locked count %i', (name, n) => {
    expect((catalogs[name] as unknown[]).length).toBe(n);
  });

  it('production gate fails while seeds remain (no false "content complete" claim)', () => {
    const prod = validateCatalogs(catalogs, 'production');
    expect(prod.errors.some((e) => e.includes('seed stage') || e.includes('awaiting final art'))).toBe(true);
  });

  it('detects a broken reference', () => {
    const broken = structuredClone(catalogs) as Record<string, Array<Record<string, unknown>>>;
    broken.uniques![0]!.signature = 'SIG-999';
    expect(validateCatalogs(broken).errors.some((e) => e.includes('SIG-999'))).toBe(true);
  });

  it('detects a wrong locked count', () => {
    const broken = structuredClone(catalogs) as Record<string, unknown[]>;
    broken.weapons = broken.weapons!.slice(1);
    expect(validateCatalogs(broken).errors.some((e) => e.startsWith('weapons: expected 96'))).toBe(true);
  });

  it('detects conflicting traits on a unique', () => {
    const broken = structuredClone(catalogs) as Record<string, Array<Record<string, unknown>>>;
    broken.uniques![0]!.startingTraits = ['TRT-001', 'TRT-031']; // Hardworking + Lazy
    expect(validateCatalogs(broken).errors.some((e) => e.includes('conflicting traits'))).toBe(true);
  });

  it('every weapon family is proficient for some department (COM-004)', () => {
    expect(report.warnings.filter((w) => w.includes('no department is proficient'))).toEqual([]);
  });
});
