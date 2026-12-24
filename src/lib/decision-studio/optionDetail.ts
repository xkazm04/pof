/**
 * Server-only: everything one option holds, read when the owner opens it (the Hall's own read carries a short excerpt
 * and the first few files only). Never names who made it.
 */
import { exploreRoot } from './fileArea';
import { optionFiles, type OptionFile, type Unshown } from './optionFiles';
import { getStudioDb, type VariantRow } from './studioDb';

export interface OptionDetail { id: string; body: string; files: OptionFile[]; unshown: Unshown[]; entry?: string }

export function readOption(gameId: string, variantId: string): OptionDetail | undefined {
  const row = getStudioDb().prepare(`SELECT v.*, r.exploration_id AS ex FROM studio_variants v JOIN studio_rounds r ON r.id = v.round_id
    JOIN studio_explorations e ON e.id = r.exploration_id WHERE v.id = ? AND e.game_id = ?`).get(variantId, gameId) as (VariantRow & { ex: string }) | undefined;
  if (!row) return undefined;
  let files: string[] = [];
  let lost: string | undefined;
  if (row.files_json) {
    try {
      const raw: unknown = JSON.parse(row.files_json);
      if (Array.isArray(raw)) files = raw.filter((f): f is string => typeof f === 'string');
    } catch {
      lost = 'The files of this option can not be read. Ask the agent to add them again.';
    }
  }
  const found = optionFiles({ gameId, explorationId: row.ex, roundId: row.round_id, kind: row.kind, root: exploreRoot(gameId) }, files);
  return { id: row.id, body: [lost, row.body].filter(Boolean).join('\n\n'), files: found.shown, unshown: found.unshown, ...(found.entry ? { entry: found.entry } : {}) };
}
