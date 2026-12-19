import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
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

  it('rejects an absent blob', async () => {
    const store = openBlobStore(root);
    expect(await store.has(SHA)).toBe(false);
    await expect(store.get(SHA)).rejects.toThrow();
  });

  it('writes to a temporary name and renames; a leftover temp file is not a blob', async () => {
    const store = openBlobStore(root);
    const pending = store.put(new Uint8Array([1, 2, 3]));
    expect(existsSync(store.pathOf(SHA))).toBe(false); // nothing at the final name before the write lands
    await pending;
    expect(existsSync(store.pathOf(SHA))).toBe(true);
    expect((await readdir(dirname(store.pathOf(SHA)))).filter((f) => f.endsWith('.tmp'))).toEqual([]);

    const other = openBlobStore(join(root, 'second'));
    const { mkdir } = await import('node:fs/promises');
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
