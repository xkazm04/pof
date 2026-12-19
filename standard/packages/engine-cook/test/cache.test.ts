import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canonicalJson, openCookCache } from '../src/index.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cook-cache-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('canonicalJson', () => {
  it('sorts keys recursively, keeps array order, omits undefined, has no whitespace', () => {
    expect(canonicalJson({ b: [3, { z: 1, a: undefined, y: 2 }], a: 'x' })).toBe('{"a":"x","b":[3,{"y":2,"z":1}]}');
  });
  it('throws on a non-finite number', () => {
    expect(() => canonicalJson({ a: NaN })).toThrow();
    expect(() => canonicalJson([Infinity])).toThrow();
  });
});

describe('cook cache', () => {
  it('finds a value under a key with the same content in another order', async () => {
    const cache = openCookCache(root);
    await cache.set({ b: 1, a: 2 }, { out: [1, 2] });
    expect(await cache.get({ a: 2, b: 1 })).toEqual({ out: [1, 2] });
    expect(await cache.get({ a: 2, b: 2 })).toBeUndefined();
  });

  it('treats a corrupt cache file as a miss', async () => {
    const cache = openCookCache(root);
    await cache.set('k', 1);
    const [file] = await readdir(root);
    await writeFile(join(root, file), '{not json');
    expect(await cache.get('k')).toBeUndefined();
  });
});
