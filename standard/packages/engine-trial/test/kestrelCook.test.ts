import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cookCast } from '../src/kestrelCook.ts';

it('an export that cannot be read is named by its file', () => {
  const folder = mkdtempSync(join(tmpdir(), 'pof-kestrel-'));
  try {
    writeFileSync(join(folder, 'kestrel-A.glb'), 'not a model');
    expect(() => cookCast(folder)).toThrow(/^kestrel-A\.glb: Expected a GLB 2\.0 file$/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
