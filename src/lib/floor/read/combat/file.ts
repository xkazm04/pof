/** Server-only: one result file of a game, found through `places` (game folder first), read and parsed. */
import fs from 'node:fs';
import type { Result } from '@/types/result';
import { resolveGameFile, type PlacesDeps, type ResolvedFile } from '../places';
import { COMBAT_FILE_MAX_BYTES, parseCombat, type RawCombat } from './format';

export function readCombatFile(gameId: string, rel: string, places: PlacesDeps = {}): Result<{ raw: RawCombat; place: ResolvedFile['place'] }, string> {
  const found = resolveGameFile(gameId, rel, places);
  if (!found.ok) return { ok: false, error: found.error.status === 404 ? `the file ${rel} is not in the game's folder` : found.error.error };
  if (found.data.size > COMBAT_FILE_MAX_BYTES) return { ok: false, error: `${rel} is larger than ${COMBAT_FILE_MAX_BYTES / 1_000_000} MB` };
  let source: string;
  try { source = fs.readFileSync(found.data.abs, 'utf8'); } catch { return { ok: false, error: `${rel} can not be read` }; }
  const raw = parseCombat(source);
  return raw.ok ? { ok: true, data: { raw: raw.data, place: found.data.place } } : { ok: false, error: `${rel}: ${raw.error}` };
}
