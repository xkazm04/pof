/**
 * Server-only: how a decision stands now, beside what the Studio holds. A pick is written as the decision's answer; the
 * owner may answer again elsewhere, and then the Studio's pick is history, not the answer.
 */
import type Database from 'better-sqlite3';
import { isSettled, type DecisionState } from '@/lib/floor/states';
import { wireDimension } from '@/lib/game-status/snapshot';
import { keptTail, pickedIds } from './kept';

export interface DecisionNow { state: string; settled: boolean; answer?: string }

const has = (db: Database.Database, table: string) =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !== undefined;

export function decisionNow(db: Database.Database, gameId: string, dimension: string): DecisionNow {
  const id = wireDimension(dimension);
  const rows = has(db, 'gs_decisions')
    ? db.prepare('SELECT dimension, state, answer FROM gs_decisions WHERE game_id = ?').all(gameId) as { dimension: string; state: string; answer: string | null }[]
    : [];
  const row = rows.find((r) => wireDimension(r.dimension) === id);
  const state = row?.state ?? 'open';
  return { state, settled: isSettled(state as DecisionState), ...(row?.answer ? { answer: row.answer } : {}) };
}

export interface PickedRow { dimension: string; picked_variant_id: string | null; picked_ids_json?: string | null; pick_inbox_id?: string | null }

/** The answer a pick wrote: kept on its inbox item. */
function written(db: Database.Database, inboxId: string | null | undefined): string | undefined {
  if (!inboxId || !has(db, 'gs_inbox')) return undefined;
  const row = db.prepare('SELECT payload_json FROM gs_inbox WHERE id = ?').get(inboxId) as { payload_json: string } | undefined;
  try {
    const v = (JSON.parse(row?.payload_json ?? 'null') as { value?: unknown } | null)?.value;
    return typeof v === 'string' ? v : undefined;
  } catch {
    return undefined;
  }
}

/** True while the exploration's pick is still the decision's answer. */
export function pickStands(db: Database.Database, gameId: string, ex: PickedRow): boolean {
  if (!ex.picked_variant_id) return false;
  const { answer } = decisionNow(db, gameId, ex.dimension);
  const wrote = written(db, ex.pick_inbox_id);
  if (wrote !== undefined) return answer === wrote;
  // A pick from before its inbox item was kept: the answer still names the round and option it was picked from.
  const count = pickedIds(ex).length;
  if (count > 1) return !!answer?.endsWith(keptTail(count, ex.dimension));
  const v = db.prepare('SELECT v.label, r.n FROM studio_variants v JOIN studio_rounds r ON r.id = v.round_id WHERE v.id = ?')
    .get(ex.picked_variant_id) as { label: string; n: number } | undefined;
  return !!v && !!answer?.endsWith(`(picked in Decision Studio: ${ex.dimension} round ${v.n} ${v.label})`);
}
