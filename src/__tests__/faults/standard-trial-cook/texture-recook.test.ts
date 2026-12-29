import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import {
  createGateLog,
  createTextureCooker,
  openBlobStore,
  openCookCache,
  writeFakeKtxTool,
  type TextureJob,
} from '../../../../standard/packages/engine-cook/src/index';

it('recooks a cached texture when its stored blob has been damaged without changing size', async () => {
  const root = await mkdtemp(join(tmpdir(), 'texture-recook-'));
  const tool = await writeFakeKtxTool(join(root, 'tool'));
  const store = openBlobStore(root);
  const job: TextureJob = {
    image: { width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4).fill(255) },
    role: 'baseColor',
    channels: 'rgb',
    supercompression: 'none',
    gutter: 0,
  };
  const cook = async () => {
    const cooker = createTextureCooker({
      tool,
      store: {
        ...store,
        // Use the real store for reads. The test sandbox disallows creating hard links.
        async put(bytes) {
          const sha256 = createHash('sha256').update(bytes).digest('hex');
          const path = store.pathOf(sha256);
          await mkdir(dirname(path), { recursive: true });
          await writeFile(path, bytes);
          return { sha256, bytes: bytes.length, existed: false };
        },
      },
      cache: openCookCache(join(root, 'cache')),
      jobs: 1,
      tmpDir: join(root, 'scratch'),
      log: createGateLog(),
    });
    try {
      return await cooker.cook(job);
    } finally {
      await cooker.close();
    }
  };

  const first = await cook();
  const original = await store.get(first.sha256);
  const damaged = original.slice();
  damaged[0] ^= 0xff;
  await writeFile(store.pathOf(first.sha256), damaged);

  const recooked = await cook();
  await expect(store.get(recooked.sha256).then((bytes) => bytes.length)).resolves.toBe(recooked.bytes);
});
