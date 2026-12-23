/**
 * The server (src/lib, src/app/api) takes no running code from src/components: one 'use client' or browser-only import
 * added there would break a route. Types are fine.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const IMPORT = /^\s*(?:import|export)\s+(?!type\b)([^;]*?)from\s+'(@\/components\/[^']+)'|import\('(@\/components\/[^']+)'\)/gm;
const TYPES_ONLY = /^\{(\s*type\s[^,}]+,?)+\s*\}\s*$/;

const taken = (text: string): string[] => [...text.matchAll(IMPORT)].filter((m) => !TYPES_ONLY.test(m[1] ?? '')).map((m) => m[2] ?? m[3]);
const sources = ['src/lib', 'src/app/api'].flatMap((d) => readdirSync(d, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f)).map((f) => join(d, f).replace(/\\/g, '/')));

describe('server code and the page components', () => {
  it('the pattern tells running code from types', () => {
    expect(taken("import { a } from '@/components/x';\nexport * from '@/components/y';\nconst z = await import('@/components/z');"))
      .toEqual(['@/components/x', '@/components/y', '@/components/z']);
    expect(taken("import type { A } from '@/components/x';\nimport { type A, type B } from '@/components/y';\nimport { a } from '@/lib/x';")).toEqual([]);
  });

  it('takes no running code from src/components', () => {
    expect(sources.length).toBeGreaterThan(300);
    expect(sources.flatMap((f) => taken(readFileSync(f, 'utf8')).map((m) => `${f} -> ${m}`))).toEqual([]);
  });
});
