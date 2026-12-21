/**
 * Server-only: a game's own Floor Plan theme (owner decision 8): `<gameRoot>/pof.theme.json`, format `pof.theme/1`
 * (`PofThemeSchema` in `@pof-std/contracts`), beside `pof.game.json` in the game repo.
 *
 *  - no game root, or no file: null (the universal theme);
 *  - a file that is not JSON or does not parse: an error naming the issues (the route answers 500, never a half theme);
 *  - `art.dir` must stay inside the game root (relative, no `..`, and its real path inside the root's); the page reads
 *    each symbol as `floorRoutes.media(gameId, `${art.dir}/${key}.webp`)`, served from the game root by the media route.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PofThemeSchema, type PofTheme } from '@pof-std/contracts';
import { isInside, lexicalInside } from '@/lib/decision-studio/fileArea';
import { parseWith, readJsonFile } from '@/lib/floor/door';
import type { Result } from '@/types/result';

export const THEME_FILE = 'pof.theme.json';

export function readGameTheme(root: string | null): Result<PofTheme | null, string> {
  if (!root) return { ok: true, data: null };
  const file = path.join(root, THEME_FILE);
  if (!fs.existsSync(file)) return { ok: true, data: null };
  const raw = readJsonFile(file);
  if (!raw.ok) return { ok: false, error: `${THEME_FILE}: ${raw.error}` };
  const theme = parseWith(PofThemeSchema, raw.data);
  if (!theme.ok) return { ok: false, error: `${THEME_FILE} is not pof.theme/1: ${theme.error}` };
  const dir = theme.data.art?.dir;
  if (dir !== undefined) {
    const lex = lexicalInside(root, dir);
    if (!lex.ok) return { ok: false, error: `${THEME_FILE} art.dir: ${lex.error.replace('file area', 'game folder')}` };
    try {
      const real = fs.realpathSync(lex.data);
      if (!isInside(fs.realpathSync(root), real)) return { ok: false, error: `${THEME_FILE} art.dir leaves the game folder (through a link)` };
    } catch {
      return { ok: false, error: `${THEME_FILE} art.dir ${dir} is not in the game folder` };
    }
  }
  return { ok: true, data: theme.data };
}
