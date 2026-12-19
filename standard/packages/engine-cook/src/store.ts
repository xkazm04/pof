import { createHash, randomBytes } from 'node:crypto';
import { link, mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BlobResolver } from '@pof-std/engine-world';
import { retryTransient } from './retry.ts';

export interface BlobStore {
  put(bytes: Uint8Array): Promise<{ sha256: string; bytes: number; existed: boolean }>;
  has(sha256: string): Promise<boolean>;
  /** Rejects when the blob is absent or when its content does not hash to its name. */
  get(sha256: string): Promise<Uint8Array>;
  /** `<root>/blobs/<first two hex>/<sha256>` */
  pathOf(sha256: string): string;
}

const HEX64 = /^[0-9a-f]{64}$/;

function sha256Of(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function checkName(sha256: string): void {
  if (!HEX64.test(sha256)) throw new Error(`not a sha256: ${sha256}`);
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export interface BlobStoreOptions {
  /** Test seam: called after the temporary file is fully written and before it is linked to its final name. */
  beforeCommit?: () => void | Promise<void>;
}

export function openBlobStore(root: string, options: BlobStoreOptions = {}): BlobStore {
  const pathOf = (sha256: string): string => {
    checkName(sha256);
    return join(root, 'blobs', sha256.slice(0, 2), sha256);
  };
  return {
    pathOf,
    async put(bytes) {
      const sha256 = sha256Of(bytes);
      const final = pathOf(sha256);
      if (await isFile(final)) return { sha256, bytes: bytes.byteLength, existed: true };
      await mkdir(join(root, 'blobs', sha256.slice(0, 2)), { recursive: true });
      const tmp = `${final}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
      await writeFile(tmp, bytes);
      await options.beforeCommit?.();
      // link() fails atomically with EEXIST where rename() would silently replace: EEXIST means another writer
      // landed the same content first.
      let existed = false;
      try {
        await retryTransient(`blob ${sha256}`, () => link(tmp, final));
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code !== 'EEXIST') {
          await unlink(tmp).catch(() => {});
          throw err;
        }
        existed = true;
      }
      await unlink(tmp).catch(() => {});
      return { sha256, bytes: bytes.byteLength, existed };
    },
    async has(sha256) {
      return isFile(pathOf(sha256));
    },
    async get(sha256) {
      const buf = await readFile(pathOf(sha256));
      const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      const actual = sha256Of(bytes);
      if (actual !== sha256) throw new Error(`blob ${sha256} fails its hash check (content hashes to ${actual})`);
      return bytes;
    },
  };
}

/** The first implementation of the blob-resolver seam: loose files under `root`. */
export function looseResolver(root: string): BlobResolver {
  const store = openBlobStore(root);
  return { get: (sha256) => store.get(sha256) };
}
