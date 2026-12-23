/** `writeReferences` puts a new folder in the place of the old one by renaming; here the last rename fails, as a locked file makes it on Windows. */
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS_V1 } from '@pof-std/engine-world';
import { expect, it, vi } from 'vitest';
import { openReferenceWorld, withGround, writeReferences } from '../src/references.ts';
import { CAMERA, type NamedView } from '../src/views.ts';

vi.mock('node:fs', async (load) => {
  const real = await load<typeof import('node:fs')>();
  return { ...real, renameSync: vi.fn(real.renameSync) };
});

const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));

it('puts the previous references back when the new folder cannot take their place', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pof-ref-swap-'));
  try {
    cpSync(MINI, dir, { recursive: true });
    const w = await openReferenceWorld(dir);
    const { spawn } = w.world;
    const poses: NamedView[] = await withGround(w, (ground) => [{
      id: 'eye', pose: { x: spawn.x, y: ground(spawn.x, spawn.z) + CAMERA.eyeHeight, z: spawn.z, yaw: spawn.yaw, pitch: 0, fovY: CAMERA.fovY, near: CAMERA.near, far: CAMERA.far },
    }]);
    const write = () => writeReferences({ worldDir: dir, policy: LEVELS_V1, target: 'bc7', what: 'views', poses });
    await write();
    const out = join(dir, '.refs', LEVELS_V1.id);
    const before = readFileSync(join(out, 'index.json'), 'utf8');

    const real = vi.mocked(renameSync).getMockImplementation()!;
    let refused = 0;
    vi.mocked(renameSync).mockImplementation((from, to) => {
      if (String(from).includes('.tmp-') && String(to) === out) {
        refused++;
        throw Object.assign(new Error('EPERM: a file is locked'), { code: 'EPERM' });
      }
      real(from, to);
    });
    await expect(write()).rejects.toThrow('EPERM');
    expect(refused).toBe(1);
    expect(existsSync(out)).toBe(true);
    expect(readFileSync(join(out, 'index.json'), 'utf8')).toBe(before);
    expect(readdirSync(join(dir, '.refs'))).toEqual([LEVELS_V1.id]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);
