/**
 * Server-only (fs): the game's combat tables, looked for in each SOURCE (the game root = `main`, and every lane
 * worktree), saying which source each came from. Per table the first source that has it wins (game root first, since
 * after the merge main is the truth). Read-only; a table that is not there reads `missing` with the paths looked in.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { GameCombatLab } from '@/lib/games/types';
import { COMBAT_TABLE_KEYS, type CombatSource, type CombatTable, type CombatTableKey } from './combatTypes';
import { parseTable } from './parseTable';
import { readLaneJsonFile } from '@/lib/games/laneJson';

/** `telemetryDirs`: a folder that only holds test runs (the engine's user:// folder), never read for tables. */
export interface SourceDir extends CombatSource { root: string; telemetryDirs?: readonly string[] }
const MAX_FILE_BYTES = 2_000_000;

function readJson(file: string): { ok: true; doc: unknown } | { ok: false; reason: string } | null {
  let st: fs.Stats;
  try { st = fs.statSync(file); } catch { return null; }
  if (!st.isFile()) return null;
  if (st.size > MAX_FILE_BYTES) return { ok: false, reason: `larger than ${MAX_FILE_BYTES / 1_000_000} MB` };
  try { return { ok: true, doc: readLaneJsonFile(file) }; } catch (e) {
    return { ok: false, reason: `unparseable JSON: ${e instanceof Error ? e.message : 'parse failed'}` };
  }
}

export function readTable(key: CombatTableKey, rel: string, sources: SourceDir[]): CombatTable {
  const empty = { columns: [], hiddenColumns: 0, rows: [] };
  let invalid: CombatTable | null = null;
  for (const s of sources.filter((x) => !x.telemetryDirs)) {
    const r = readJson(path.join(s.root, rel));
    if (!r) continue;
    const from = { id: s.id, label: s.label };
    if (!r.ok) { invalid ??= { key, file: rel, from, state: 'invalid', reason: r.reason, ...empty }; continue; }
    const parsed = parseTable(key, rel, r.doc);
    if (parsed.state === 'ok') return { key, file: rel, from, ...parsed };
    invalid ??= { key, file: rel, from, ...parsed };
  }
  return invalid ?? { key, file: rel, state: 'missing', reason: `not in ${sources.filter((s) => !s.telemetryDirs).map((s) => s.label).join(', ') || 'any source'}; expected at ${rel}`, ...empty };
}

export function readCombatLab(cfg: GameCombatLab, sources: SourceDir[]): CombatTable[] {
  return COMBAT_TABLE_KEYS.flatMap((k) => { const rel = cfg.tables[k]; return rel ? [readTable(k, rel, sources)] : []; });
}
