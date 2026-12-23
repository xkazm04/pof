import { dirname, join } from 'node:path';
import { resolveDbPath } from '@/lib/db';

/**
 * Where clip bytes live: `POF_AUDIO_DIR`, else `audio/` beside the app database.
 *
 * Derived from the same resolution `getDb()` uses, so the containment floor that redirects
 * the DB (`POF_DB_PATH` in vitest, e2e and the pof-mcp suite) redirects the clips with it.
 * With no override this is `~/.pof/audio` exactly as before; asset rows store paths
 * RELATIVE to it (`<setId>/<file>`), so no existing row changes meaning.
 */
export function resolveAudioDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return env.POF_AUDIO_DIR || join(dirname(resolveDbPath(env)), 'audio');
}

export const AUDIO_DIR = resolveAudioDir();
