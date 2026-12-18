/** Read `<gameDir>/game.poof.json` and validate it as `pof.engine-game/1`; refuse with the parse issues. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EngineGame, ParseResult } from '@pof-std/contracts';

export const GAME_MANIFEST = 'game.poof.json';

export type ManifestRead = { ok: true; game: EngineGame } | { ok: false; problems: string[] };

/** `parse` is `parseEngineGame` (passed in, so the CLI can load it through vite's resolver). */
export function readGameManifest(gameDir: string, parse: (input: unknown) => ParseResult<EngineGame>): ManifestRead {
  const file = join(gameDir, GAME_MANIFEST);
  if (!existsSync(file)) return { ok: false, problems: [`${file} does not exist`] };
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { ok: false, problems: [`${file} is not JSON: ${e instanceof Error ? e.message : String(e)}`] };
  }
  const r = parse(json);
  if (!r.ok) return { ok: false, problems: r.issues.map((i) => `${GAME_MANIFEST}${i.path === '' ? '' : `.${i.path}`}: ${i.message}`) };
  if (!existsSync(join(gameDir, 'index.html'))) return { ok: false, problems: [`${join(gameDir, 'index.html')} does not exist (the game page)`] };
  return { ok: true, game: r.value };
}
