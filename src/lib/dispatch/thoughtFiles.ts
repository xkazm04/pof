/**
 * Server-only (fs): the pictures and sounds a thought hands in. One rule for where they are, used three times: the file
 * route serves them, the Hall puts each file's stamp in its address, and `handIn.ts` refuses a part that names a file
 * nobody can be shown. Kept light for the Hall, which does not load the store.
 *
 * Poof's run hands in files of its worktree until the merge, then of the game's folder. A session's are in the game's
 * folder or, for what only helps to make the game, in Poof's folder for it. Docs: `docs/architecture/dispatch.md`, "Files".
 */
import fs from 'node:fs';
import path from 'node:path';
import { isInside, lexicalInside } from '@/lib/decision-studio/fileArea';
import { dependOnFile, fileStamp } from '@/lib/floor/read/deps';
import { err, ok, type Result } from '@/types/result';

const TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
};
const MAX_BYTES = 16 * 1024 * 1024;

export interface ThoughtFile { abs: string; type: string; size: number; /** Changes when the file is replaced. */ stamp: string }

/** The folders a thought's files are looked for in, in order; none when the game's folder is not known. */
export function thoughtFolders(t: { worker?: string; worktree?: string | null }, gameRoot: string | null, pofDir: string): string[] {
  if (t.worker === 'session') return gameRoot ? [gameRoot, pofDir] : [pofDir];
  const own = t.worktree && fs.existsSync(t.worktree) ? t.worktree : gameRoot;
  return own ? [own] : [];
}

/** The file at `rel`, or why it can not be shown. The real path, links followed, must stay inside its folder. */
export function findThoughtFile(folders: readonly string[], rel: string): Result<ThoughtFile, { error: string; status: 400 | 404 }> {
  const type = TYPES[path.extname(rel).toLowerCase()];
  for (const root of folders) {
    const lex = lexicalInside(root, rel);
    if (!lex.ok) return err({ error: lex.error.replace('file area', 'folder'), status: 400 });
    if (!type) return err({ error: `only ${Object.keys(TYPES).join(' ')} files are served`, status: 400 });
    dependOnFile(lex.data);
    let abs: string, real: string, stat: fs.Stats;
    try {
      real = fs.realpathSync(root);
      abs = fs.realpathSync(lex.data);
      stat = fs.statSync(abs);
    } catch { continue; }
    if (!isInside(real, abs)) return err({ error: 'the path leaves the folder (through a link)', status: 400 });
    if (!stat.isFile()) continue;
    if (stat.size > MAX_BYTES) return err({ error: `${rel} is larger than ${MAX_BYTES / (1024 * 1024)} MB`, status: 400 });
    return ok({ abs, type, size: stat.size, stamp: fileStamp(abs).replace(/[^0-9]/g, '.') });
  }
  return err({ error: `no file ${rel}`, status: 404 });
}
