/**
 * The seam between the PoF app and the Standard: the app resolves `@pof-std/contracts` (root
 * tsconfig `paths` + the vitest alias) and parses a Standard fixture with it.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PACKAGE_MANIFEST_FILE,
  STANDARD_VERSION,
  parseAnyEvidence,
  parsePackageManifest,
  type PackageManifest,
} from '@pof-std/contracts';

const FIXTURES = path.resolve(process.cwd(), 'standard/packages/contracts/fixtures');
const fixture = (name: string): unknown => JSON.parse(readFileSync(path.join(FIXTURES, name), 'utf8'));

describe('@pof-std/contracts from the PoF app', () => {
  it('exposes the Standard version and the manifest file name', () => {
    expect(STANDARD_VERSION).toBe('0.1.0');
    expect(PACKAGE_MANIFEST_FILE).toBe('pof.package.json');
  });

  it('parses the valid package fixture into a typed manifest', () => {
    const r = parsePackageManifest(fixture('package.valid.json'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m: PackageManifest = r.value;
    expect(m.format).toBe('pof.package/1');
    expect(m.engine.kind).toBe('story');
  });

  it('reports the invalid package fixture as issues, without throwing', () => {
    const r = parsePackageManifest(fixture('package.invalid.json'));
    expect(r.ok).toBe(false);
    expect(r.ok ? [] : r.issues.map((i) => i.path)).toContain('engine.entry');
  });

  it('reads a legacy pof.godot-evidence/1 file as pof.evidence/1', () => {
    const r = parseAnyEvidence(fixture('godot-evidence.legacy.json'));
    expect(r.ok && r.value.engine).toEqual({ kind: 'godot', version: '4.7.2' });
  });
});
