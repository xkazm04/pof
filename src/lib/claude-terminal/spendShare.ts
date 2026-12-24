/**
 * Server-only: what the spend log (`cli_spend`) knows about one game. A run names its game only when a thought
 * started it: task `thought-part`, session key `<gameId>/<thoughtId>`. Every other run names no game, and no share of
 * it is given to one. A run with no amount (stopped, killed, or ended without its report) is counted apart: its cost
 * is not known, not zero.
 */
import { getDb } from '@/lib/db';
import { ensureCliSpendTables } from '@/lib/cli-spend-db';

export interface SpendPart {
  runs: number;
  /** The sum of the runs with a known cost. */
  usd: number;
  unknown: number;
}

export interface SpendShare {
  studio: SpendPart;
  game: SpendPart;
  unnamed: SpendPart;
  /** Tokens written, as far as they were seen, by the runs whose cost is not known. */
  unknownTokensOut: number;
  /** Runs with no known cost, by task type and by day. */
  unknownByTask: Record<string, number>;
  unknownByDay: Record<string, number>;
}

const THOUGHT_KEY = /^([^/]+)\/t-[0-9a-f]{8}$/;

interface Row { task: string; key: string | null; day: string; usd: number; tokens: number }

const none = (): SpendPart => ({ runs: 0, usd: 0, unknown: 0 });

function add(p: SpendPart, usd: number): void {
  p.runs++;
  if (usd > 0) p.usd += usd; else p.unknown++;
}

export function spendShare(gameIds: readonly string[]): SpendShare {
  ensureCliSpendTables();
  const rows = getDb().prepare(
    `SELECT task_type AS task, session_key AS key, substr(recorded_at,1,10) AS day, cost_usd AS usd, tokens_out AS tokens FROM cli_spend`,
  ).all() as Row[];
  const out: SpendShare = { studio: none(), game: none(), unnamed: none(), unknownTokensOut: 0, unknownByTask: {}, unknownByDay: {} };
  for (const r of rows) {
    add(out.studio, r.usd);
    const named = r.task === 'thought-part' ? THOUGHT_KEY.exec(r.key ?? '')?.[1] : undefined;
    if (!named) add(out.unnamed, r.usd);
    else if (gameIds.includes(named)) add(out.game, r.usd);
    if (r.usd > 0) continue;
    out.unknownTokensOut += r.tokens;
    out.unknownByTask[r.task] = (out.unknownByTask[r.task] ?? 0) + 1;
    out.unknownByDay[r.day] = (out.unknownByDay[r.day] ?? 0) + 1;
  }
  return out;
}

export const COST_NOT_KNOWN = 'cost not known';

/** A part's amount, or the words for it when no run of it has one. Never 0 for runs that were not priced. */
export const amountOf = (p: SpendPart): number | typeof COST_NOT_KNOWN =>
  p.runs > 0 && p.runs === p.unknown ? COST_NOT_KNOWN : Math.round(p.usd * 100) / 100;
