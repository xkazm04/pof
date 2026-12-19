/**
 * The verifier trusts nothing the cook says about itself, so nothing under src/verify/ may import the cook's
 * encoders, writer or process pool, the package index that re-exports them, or the world generator.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const VERIFY = join(SRC, 'verify');
const FORBIDDEN_FILES = ['meshStages.ts', 'pms1Encode.ts', 'texture.ts', 'ktxTool.ts', 'catalogWriter.ts', 'fakeKtx.ts', 'processPool.ts', 'index.ts'].map((f) => resolve(SRC, f));
const FORBIDDEN_PACKAGES = ['@pof-std/trial-world', '@pof-std/engine-cook'];

const PATTERNS = [
  /\b(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire(?:\.resolve)?\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

export function specifiers(source: string): string[] {
  return PATTERNS.flatMap((re) => [...source.matchAll(re)].map((m) => m[1]));
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : /\.(ts|js|mjs|cjs)$/.test(name) ? [path] : [];
  });
}

function forbidden(file: string, specifier: string): boolean {
  if (specifier.startsWith('.')) return FORBIDDEN_FILES.includes(resolve(file, '..', specifier));
  return FORBIDDEN_PACKAGES.some((p) => specifier === p || specifier.startsWith(`${p}/`));
}

describe('verifier independence', () => {
  it('finds the verifier sources', () => {
    const names = filesUnder(VERIFY).map((f) => f.slice(VERIFY.length + 1).replace(/\\/g, '/'));
    expect(names).toEqual(expect.arrayContaining(['verify.ts', 'transcode.ts', 'views.ts', 'report.ts']));
  });

  it('no file under src/verify/ imports an encoder, the writer, the process pool, the package index or the generator', () => {
    const bad = filesUnder(VERIFY).flatMap((file) => specifiers(readFileSync(file, 'utf8')).filter((s) => forbidden(file, s)).map((s) => `${file}: ${s}`));
    expect(bad).toEqual([]);
  });

  it('catches each forbidden form (self-test)', () => {
    const file = join(VERIFY, 'x.ts');
    for (const s of ["import { a } from '../texture.ts';", "export * from '../fakeKtx.ts';", "await import('../processPool.ts');", "import x from '@pof-std/trial-world';", "import type { T } from '../index.ts';"]) {
      expect(specifiers(s).some((sp) => forbidden(file, sp)), s).toBe(true);
    }
    expect(specifiers("import { openBlobStore } from '../store.ts';").some((sp) => forbidden(file, sp))).toBe(false);
  });
});
