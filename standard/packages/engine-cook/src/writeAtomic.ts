import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { retryTransient } from './retry.ts';

/** The process id in the name of a temporary file: `writeAtomic`'s and the blob store's `<name>.<pid>.<random>.tmp`, the texture cooker's `tex-<pid>-<random>.<ext>`. */
const TEMPORARY = /\.(\d+)\.[0-9a-z]+\.tmp$|^tex-(\d+)-[0-9a-f]+\.(?:png|ktx2)$/;

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0); // signal 0 asks, it stops nothing
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

/** Removes what cooks that were killed left half written under a world's folder. The files of a process that runs are left alone. */
export async function clearStaleTemporaries(root: string): Promise<void> {
  const list = (dir: string): Promise<string[]> => readdir(dir).catch(() => []);
  const blobs = (await list(join(root, 'blobs'))).map((d) => join(root, 'blobs', d));
  for (const dir of [root, join(root, 'shards'), join(root, '.cache', 'cook'), join(root, '.cache', 'tmp'), ...blobs]) {
    for (const name of await list(dir)) {
      const m = TEMPORARY.exec(name);
      if (m !== null && !isRunning(Number(m[1] ?? m[2]))) await unlink(join(dir, name)).catch(() => {});
    }
  }
}

/** Writes a whole file or none: a temporary file beside it takes its name at the end, and goes away when that fails. */
export async function writeAtomic(path: string, content: Uint8Array | string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(tmp, content);
    await retryTransient(`rename ${path}`, () => rename(tmp, path));
  } catch (err) {
    await unlink(tmp).catch(() => {});
    throw err;
  }
}
