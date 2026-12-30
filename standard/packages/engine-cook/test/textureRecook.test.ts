import { constants } from 'node:fs';
import type { PathLike } from 'node:fs';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createGateLog, createTextureCooker, openBlobStore, openCookCache, writeFakeKtxTool } from '../src/index.ts';

vi.mock(import('node:fs/promises'), async (importOriginal) => {
  const fs = await importOriginal();
  // The test sandbox disallows hard links. Preserve EEXIST so BlobStore.put still exercises its repair path.
  return { ...fs, link: (source: PathLike, target: PathLike) => fs.copyFile(source, target, constants.COPYFILE_EXCL) };
});

it.each(['missing', 'empty', 'same-length corruption'] as const)(
  'restores hash-validated texture bytes when the cached blob has damage of type %s',
  { timeout: 30_000 },
  async (damage) => {
    const root = await mkdtemp(join(tmpdir(), 'pof-texture-recook-'));
    try {
      const tool = await writeFakeKtxTool(join(root, 'tool'));
      const store = openBlobStore(root);
      const job = {
        image: { width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4).fill(255) },
        role: 'baseColor',
        channels: 'rgb',
        supercompression: 'none',
        gutter: 0,
      } as const;
      const cook = async () => {
        const cooker = createTextureCooker({
          tool, store, cache: openCookCache(join(root, 'cache')), jobs: 1,
          tmpDir: join(root, 'scratch'), log: createGateLog(),
        });
        try {
          return await cooker.cook(job);
        } finally {
          await cooker.close();
        }
      };

      const first = await cook();
      const original = await store.get(first.sha256);
      const spawnLog = join(root, 'tool', 'spawns.log');
      const firstRun = await readFile(spawnLog, 'utf8');
      expect(await cook()).toEqual(first);
      expect(await readFile(spawnLog, 'utf8')).toBe(firstRun);
      const path = store.pathOf(first.sha256);
      if (damage === 'missing') {
        await unlink(path);
      } else if (damage === 'empty') {
        await writeFile(path, new Uint8Array(0));
      } else {
        const damaged = original.slice();
        damaged[0] ^= 0xff;
        await writeFile(path, damaged);
        expect(await store.has(first.sha256, first.bytes)).toBe(true);
      }
      await expect(store.get(first.sha256)).rejects.toThrow();

      const recooked = await cook();
      expect(recooked).toEqual(first);
      await expect(store.get(recooked.sha256)).resolves.toEqual(original);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
