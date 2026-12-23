// The server (src/lib, src/app/api) must not take running code from the lab's component folder: one 'use client' or
// browser-only import added there would break an API route. Types are fine. Pure logic both sides need lives in
// src/lib/catalog, and the lab re-exports it.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** `file -> module` pairs still allowed, each with its reason. Shrink only. */
const ALLOWED: Record<string, string> = {
  'src/app/api/one-shot/step/route.ts -> itemsLabelOwner': 'reads the bespoke Items specs, which still live beside their step components',
};

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);

function valueImports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const out: string[] = [];
  for (const m of text.matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)from\s+'@\/components\/layout-lab\/([^']+)'/gm)) {
    const typesOnly = /^\{(\s*type\s[^,}]+,?)+\s*\}\s*$/.test(m[1]);
    if (!typesOnly) out.push(`${file.replace(/\\/g, '/')} -> ${m[2].split('/').pop()}`);
  }
  return out;
}

describe('server code and the lab component folder', () => {
  it('takes no running code from components/layout-lab outside the named exceptions', () => {
    const found = [...walk('src/lib'), ...walk('src/app/api')].flatMap(valueImports);
    expect(found.filter((x) => !(x in ALLOWED))).toEqual([]);
    expect(Object.keys(ALLOWED).filter((x) => !found.includes(x)), 'an exception that is no longer needed').toEqual([]);
  });
});
