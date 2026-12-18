/**
 * The Standard's import boundaries, checked over every `standard/packages/<pkg>/src` file:
 *  - no PoF app code: `@/…`, any path into `src/` outside the package, `next` / `next/*`;
 *  - only `engine-exec-*` and `engine-trial` import an executor package (`@pof-std/engine-exec-*`);
 *  - only `engine-exec-playcanvas` imports `playcanvas`;
 *  - only `engine-exec-*` and `engine-trial` import an executor package (`@pof-std/engine-exec-*`);
 *  - only `engine-exec-playcanvas` imports `playcanvas`;
 *  - packages marked `"pofStd": { "browser": true }` import no Node builtin (`node:*` or bare).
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
  rule: 'app-alias' | 'app-src' | 'next' | 'node-builtin' | 'executor-import' | 'playcanvas-import';
}

/** The package directory name a file sits in (`packages/<name>/…`), or null outside the packages tree. */
function packageOf(file: string): string | null {
  const rel = relative(PACKAGES, file);
  if (rel.startsWith('..')) return null;
  return rel.split(sep)[0] || null;
}

/** `file` is the absolute path of the importing file; it resolves relative specifiers. */
export function violationsOf(source: string, file: string, browser: boolean): Violation[] {
  const v: Violation[] = [];
  const pkg = packageOf(file);
  const mayImportExecutors = pkg !== null && (pkg.startsWith('engine-exec-') || pkg === 'engine-trial');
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
    if (/^@pof-std\/engine-exec-[^/]+/.test(s) && !mayImportExecutors) v.push({ specifier: s, rule: 'executor-import' });
    if ((s === 'playcanvas' || s.startsWith('playcanvas/')) && pkg !== 'engine-exec-playcanvas') {
      v.push({ specifier: s, rule: 'playcanvas-import' });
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

  it('catches an executor import from a package that is not an executor or the trial', () => {
    const src = [`import { createCpuExecutor } from '@pof-std/engine-exec-cpu';`, `import x from '@pof-std/engine-exec-playcanvas';`].join('\n');
    expect(rulesOf(src)).toEqual(['executor-import', 'executor-import']);
    const render3d = join(PACKAGES, 'engine-render3d', 'src', 'a.ts');
    expect(violationsOf(src, render3d, true).map((x) => x.rule)).toEqual(['executor-import', 'executor-import']);
  });

  it('allows executor imports inside engine-exec-* and engine-trial', () => {
    const src = `import { createCpuExecutor } from '@pof-std/engine-exec-cpu';`;
    for (const p of ['engine-exec-wgpu', 'engine-trial']) {
      expect(violationsOf(src, join(PACKAGES, p, 'src', 'a.ts'), true)).toEqual([]);
    }
  });

  it('catches playcanvas outside engine-exec-playcanvas and allows it inside', () => {
    expect(rulesOf(`import { Application } from 'playcanvas';`)).toEqual(['playcanvas-import']);
    expect(rulesOf(`import x from 'playcanvas/build/x.js';`)).toEqual(['playcanvas-import']);
    expect(rulesOf(`import playcanvasLike from 'playcanvas-like';`)).toEqual([]);
    const inside = join(PACKAGES, 'engine-exec-playcanvas', 'src', 'a.ts');
    expect(violationsOf(`import * as pc from 'playcanvas';`, inside, true)).toEqual([]);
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
    it(`${name}: no forbidden import under src/`, () => {
      const browser = isBrowserPackage(dir);
      const files = walk(join(dir, 'src'));
      expect(files.length).toBeGreaterThan(0);
      const found = files.flatMap((f) =>
        violationsOf(readFileSync(f, 'utf8'), f, browser).map((v) => `${relative(STANDARD, f).split(sep).join('/')}: ${v.rule} '${v.specifier}'`),
      );
      expect(found).toEqual([]);
    });
  }
});
