import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_KNOWHOW_ROOT, FRAMEWORKS_DIR } from '@pof-std/knowhow';

/** A throwaway know-how root; with `copy`, it starts as a copy of the real `frameworks/`. */
export function tmpRoot(copy = false): { root: string; dispose: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'pof-knowhow-'));
  if (copy) cpSync(join(DEFAULT_KNOWHOW_ROOT, FRAMEWORKS_DIR), join(root, FRAMEWORKS_DIR), { recursive: true });
  return { root, dispose: () => rmSync(root, { recursive: true, force: true }) };
}

export function writePack(root: string, id: string, pack: unknown): void {
  const dir = join(root, FRAMEWORKS_DIR, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'framework.json'), typeof pack === 'string' ? pack : JSON.stringify(pack, null, 2));
}
