import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { looseResolver, openBlobStore } from '../src/index.ts';

const SHA = '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81';
let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cook-store-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('blob store', () => {
  it('puts, dedupes and reads back', async () => {
    const store = openBlobStore(root);
    expect(await store.put(new Uint8Array([1, 2, 3]))).toEqual({ sha256: SHA, bytes: 3, existed: false });
    expect(await store.put(new Uint8Array([1, 2, 3]))).toEqual({ sha256: SHA, bytes: 3, existed: true });
    expect(await readdir(dirname(store.pathOf(SHA)))).toEqual([SHA]);
    expect(Array.from(await store.get(SHA))).toEqual([1, 2, 3]);
    expect(await store.has(SHA)).toBe(true);
    expect(store.pathOf(SHA).replace(/\\/g, '/').endsWith(`blobs/03/${SHA}`)).toBe(true);
  });

  it('rejects a blob whose content no longer hashes to its name', async () => {
    const store = openBlobStore(root);
    await store.put(new Uint8Array([1, 2, 3]));
    await writeFile(store.pathOf(SHA), new Uint8Array([9, 9]));
    await expect(store.get(SHA)).rejects.toThrow(/hash/);
  });

  it('writes a damaged blob again, and does not count one of the wrong size as present', async () => {
    const store = openBlobStore(root);
    await store.put(new Uint8Array([1, 2, 3]));
    for (const damage of [new Uint8Array(0), new Uint8Array([1, 2]), new Uint8Array([9, 9, 9])]) {
      await writeFile(store.pathOf(SHA), damage);
      expect(await store.has(SHA, 3), `${damage.length} bytes`).toBe(damage.length === 3);
      expect(await store.put(new Uint8Array([1, 2, 3]))).toEqual({ sha256: SHA, bytes: 3, existed: false });
      expect(Array.from(await store.get(SHA))).toEqual([1, 2, 3]);
      expect(await readdir(dirname(store.pathOf(SHA)))).toEqual([SHA]);
    }
  });

  it('leaves no temporary file behind when a write fails', async () => {
    const store = openBlobStore(root, { beforeCommit: () => Promise.reject(new Error('disk full')) });
    await expect(store.put(new Uint8Array([1, 2, 3]))).rejects.toThrow('disk full');
    expect(await readdir(dirname(store.pathOf(SHA)))).toEqual([]);
  });

  it('rejects an absent blob', async () => {
    const store = openBlobStore(root);
    expect(await store.has(SHA)).toBe(false);
    await expect(store.get(SHA)).rejects.toThrow();
  });

  it('writes to a temporary sibling and links it only at the end', async () => {
    let seen: { finalExists: boolean; siblings: string[] } | undefined;
    const store = openBlobStore(root, {
      beforeCommit: async () => {
        const files = await readdir(dirname(store.pathOf(SHA)));
        seen = { finalExists: existsSync(store.pathOf(SHA)), siblings: files };
      },
    });
    await store.put(new Uint8Array([1, 2, 3]));
    expect(seen?.finalExists).toBe(false);
    expect(seen?.siblings).toHaveLength(1);
    expect(seen?.siblings[0]).toMatch(new RegExp(`^${SHA}\\.\\d+\\.[0-9a-f]+\\.tmp$`));
    expect(await readdir(dirname(store.pathOf(SHA)))).toEqual([SHA]);
  });

  it('answers existed for exactly one of two racing puts of the same bytes', async () => {
    let arrived = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const store = openBlobStore(root, {
      beforeCommit: async () => {
        if (++arrived === 2) release();
        await gate;
      },
    });
    const results = await Promise.all([store.put(new Uint8Array([1, 2, 3])), store.put(new Uint8Array([1, 2, 3]))]);
    expect(results.map((r) => r.existed).sort()).toEqual([false, true]);
    expect(await readdir(dirname(store.pathOf(SHA)))).toEqual([SHA]);
    expect(Array.from(await store.get(SHA))).toEqual([1, 2, 3]);
  });

  it('does not count a leftover temporary file as a blob', async () => {
    const other = openBlobStore(root);
    await mkdir(dirname(other.pathOf(SHA)), { recursive: true });
    await writeFile(`${other.pathOf(SHA)}.123.abcdef.tmp`, new Uint8Array([1, 2, 3]));
    expect(await other.has(SHA)).toBe(false);
    expect((await other.put(new Uint8Array([1, 2, 3]))).existed).toBe(false);
  });

  it('refuses a name that is not a sha256', async () => {
    expect(() => openBlobStore(root).pathOf('../x')).toThrow();
  });

  it('serves the blob resolver seam', async () => {
    await openBlobStore(root).put(new Uint8Array([1, 2, 3]));
    expect(Array.from(await looseResolver(root).get(SHA))).toEqual([1, 2, 3]);
  });
});
