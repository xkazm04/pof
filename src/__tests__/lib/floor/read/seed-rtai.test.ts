/** The RTAI seed (`scripts/floor/seed-rtai.mjs`): the write ops refuse nulls, so its payloads carry none. */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const SEED = path.resolve(__dirname, '../../../../../scripts/floor/seed-rtai.mjs');
type SeedModule = { stripNulls: (v: unknown) => unknown };

describe('seed-rtai', () => {
  it('strips nulls deeply', async () => {
    const { stripNulls } = (await import(/* @vite-ignore */ pathToFileURL(SEED).href)) as SeedModule;
    expect(stripNulls({ a: null, b: [1, null, { c: null, d: 2 }] })).toEqual({ b: [1, { d: 2 }] });
  });
});
