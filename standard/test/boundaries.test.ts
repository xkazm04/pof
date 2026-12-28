/**
 * The Standard's import boundaries, checked over every file in each package's `src/`, `harness/` and `test/`:
 *  - no PoF app code: `@/…`, any path into `src/` outside the package, `next` / `next/*`;
 *  - packages marked `"pofStd": { "browser": true }` import no Node builtin (`node:*` or bare) in `src/` or
 *    `harness/`, the code that runs in a browser; their `test/` runs in Node and may.
 * A regex over import / export-from / dynamic-import / require specifiers; the self-tests below
 * prove each forbidden class is caught.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const STANDARD = fileURLToPath(new URL('..', import.meta.url));
const PACKAGES = join(STANDARD, 'packages');
const APP_SRC = resolve(STANDARD, '..', 'src');

const NODE_BUILTINS = ['fs', 'path', 'child_process', 'crypto', 'os', 'url', 'http', 'https', 'net', 'worker_threads'];
const SOURCE_EXT = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const SPECIFIER_PATTERNS = [
  // import x from '…' / import '…' / export … from '…' (multi-line clauses included)
  /\b(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g,
  // import('…')
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  // require('…')
  /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

export function importSpecifiers(source: string): string[] {
  const out: string[] = [];
  for (const re of SPECIFIER_PATTERNS) {
    for (const m of source.matchAll(re)) out.push(m[1]);
  }
  return out;
}

interface Violation {
  specifier: string;
  rule: 'app-alias' | 'app-src' | 'next' | 'node-builtin';
}

/** The folders of a package the walker scans; `browserCode` says whether the Node-builtin rule applies there. */
export const SCANNED = [
  { dir: 'src', browserCode: true },
  { dir: 'harness', browserCode: true },
  { dir: 'test', browserCode: false },
] as const;

/** `file` is the absolute path of the importing file; it resolves relative specifiers. `browser`: the builtin rule applies. */
export function violationsOf(source: string, file: string, browser: boolean): Violation[] {
  const v: Violation[] = [];
  for (const s of importSpecifiers(source)) {
    if (s === '@' || s.startsWith('@/')) v.push({ specifier: s, rule: 'app-alias' });
    else if (s === 'next' || s.startsWith('next/')) v.push({ specifier: s, rule: 'next' });
    else if (s.startsWith('.')) {
      const target = resolve(file, '..', s);
      if (target === APP_SRC || target.startsWith(APP_SRC + sep)) v.push({ specifier: s, rule: 'app-src' });
    } else if (/(^|[\\/])src([\\/]|$)/.test(s) && !s.startsWith('@pof-std/')) {
      // A bare or absolute specifier that reaches into a src tree (`src/lib/x`, `/repo/src/x`).
      v.push({ specifier: s, rule: 'app-src' });
    }
    if (browser) {
      const bare = s.startsWith('node:') ? s.slice('node:'.length) : s;
      const root = bare.split('/')[0];
      if (s.startsWith('node:') || NODE_BUILTINS.includes(root)) v.push({ specifier: s, rule: 'node-builtin' });
    }
  }
  return v;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return SOURCE_EXT.test(name) ? [p] : [];
  });
}

/** Every source file the walker checks in a package, with whether it is browser code. */
function scannedFiles(dir: string): { file: string; browserCode: boolean }[] {
  return SCANNED.flatMap((s) => walk(join(dir, s.dir)).map((file) => ({ file, browserCode: s.browserCode })));
}

function packageDirs(): string[] {
  return readdirSync(PACKAGES)
    .map((n) => join(PACKAGES, n))
    .filter((p) => statSync(p).isDirectory() && existsSync(join(p, 'package.json')));
}

function isBrowserPackage(dir: string): boolean {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { pofStd?: { browser?: unknown } };
  return pkg.pofStd?.browser === true;
}

describe('boundary detector (self-test: each forbidden class bites)', () => {
  const file = join(PACKAGES, 'sample', 'src', 'deep', 'mod.ts');
  const rulesOf = (src: string, browser = true) => violationsOf(src, file, browser).map((x) => x.rule);

  it('catches the @/ app alias', () => {
    expect(rulesOf(`import { logger } from '@/lib/logger';`)).toEqual(['app-alias']);
    expect(rulesOf(`export * from "@/types/api";`)).toEqual(['app-alias']);
  });

  it('catches a relative path into the app src/', () => {
    expect(rulesOf(`import x from '../../../../../src/lib/db.ts';`)).toEqual(['app-src']);
  });

  it('catches a bare path into a src tree', () => {
    expect(rulesOf(`import x from 'src/lib/db';`)).toEqual(['app-src']);
  });

  it('catches next and next/*', () => {
    expect(rulesOf(`import { NextResponse } from 'next/server';`)).toEqual(['next']);
    expect(rulesOf(`const n = await import('next');`)).toEqual(['next']);
  });

  it('catches node:* and bare builtins in a browser package', () => {
    expect(rulesOf(`import { readFileSync } from 'node:fs';`)).toEqual(['node-builtin']);
    expect(rulesOf(`import path from 'path';`)).toEqual(['node-builtin']);
    expect(rulesOf(`import { createHash } from 'crypto';`)).toEqual(['node-builtin']);
    expect(rulesOf(`const cp = require('child_process');`)).toEqual(['node-builtin']);
    expect(rulesOf(`const w = await import("worker_threads");`)).toEqual(['node-builtin']);
    expect(rulesOf(`import {\n  promises,\n} from 'fs/promises';`)).toEqual(['node-builtin']);
  });

  it('allows node builtins in a package that is not browser-safe', () => {
    expect(rulesOf(`import { readFileSync } from 'node:fs';`, false)).toEqual([]);
  });

  it('scans src, harness and test, and applies the builtin rule only to the code that runs in a browser', () => {
    expect(SCANNED.map((x) => x.dir)).toEqual(['src', 'harness', 'test']);
    const files = scannedFiles(join(PACKAGES, 'contracts'));
    expect(new Set(files.map((x) => relative(join(PACKAGES, 'contracts'), x.file).split(sep)[0]))).toEqual(new Set(['src', 'test']));
    expect(files.filter((x) => x.file.includes(`${sep}test${sep}`)).every((x) => !x.browserCode)).toBe(true);
  });

  it('allows zod, @pof-std/* and relative imports inside the package', () => {
    const src = [
      `import { z } from 'zod';`,
      `import type { Evidence } from '@pof-std/contracts';`,
      `import { a } from './a.ts';`,
      `export { b } from '../b.ts';`,
      `const nextValue = 1; // 'next' in prose is not an import`,
    ].join('\n');
    expect(rulesOf(src)).toEqual([]);
  });
});

describe('Standard packages respect their boundaries', () => {
  const dirs = packageDirs();

  it('finds the packages (contracts at least) and contracts is browser-safe', () => {
    const names = dirs.map((d) => relative(PACKAGES, d));
    expect(names).toContain('contracts');
    expect(isBrowserPackage(join(PACKAGES, 'contracts'))).toBe(true);
  });

  for (const dir of dirs) {
    const name = relative(PACKAGES, dir);
    it(`${name}: no forbidden import under src/, harness/ or test/`, () => {
      const browser = isBrowserPackage(dir);
      expect(walk(join(dir, 'src')).length).toBeGreaterThan(0);
      const found = scannedFiles(dir).flatMap(({ file: f, browserCode }) =>
        violationsOf(readFileSync(f, 'utf8'), f, browser && browserCode).map((v) => `${relative(STANDARD, f).split(sep).join('/')}: ${v.rule} '${v.specifier}'`),
      );
      expect(found).toEqual([]);
    });
  }
});
