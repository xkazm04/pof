/**
 * Server-only: what the owner answered to a failed check, and how the check reads after it. The Hall's operations and
 * the plan's failing checks both ask here, so they never disagree about which check is still open.
 */
import { checkKey } from '@/lib/game-status/proof';
import { wireDimension } from '@/lib/game-status/snapshot';
import { SUPERSEDED_NOTE } from '@/lib/game-status/writes';
import type { EvidenceRow, InboxRow } from '@/lib/game-status/statusDb';
import { looseObject } from '@/lib/floor/door';
import { hasTable, type FloorGame } from './game';

export type GateAnswer = Pick<InboxRow, 'kind' | 'state' | 'created_at'>;

/** The owner's last answer to each failed check (`payload.gate`), the replaced ones left out. */
export function gateAnswers(db: FloorGame['db'], g: string): Map<string, GateAnswer> {
  const out = new Map<string, GateAnswer>();
  if (!hasTable(db, 'gs_inbox')) return out;
  const rows = db.prepare("SELECT * FROM gs_inbox WHERE game_id = ? AND kind IN ('recheck', 'reviewed') ORDER BY created_at, rowid").all(g) as InboxRow[];
  for (const r of rows) {
    const payload = looseObject(r.payload_json)?.gate;
    if (typeof payload === 'string' && payload && r.settled_note !== SUPERSEDED_NOTE) out.set(payload, r);
  }
  return out;
}

/**
 * How an open failed check reads after the owner answered it. The answer holds for the result it was given on: a newer
 * failure waits for the owner again. A review closes it; a recheck is the agent's until the agent settles it.
 */
export function gateState(a: GateAnswer | undefined, resultAt: string): Record<string, unknown> {
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(resultAt) ? resultAt : `${resultAt.replace(' ', 'T')}Z`);
  if (a && !(Date.parse(a.created_at) < t)) {
    if (a.kind === 'reviewed') return { needs: 'none', open: false, status: 'reviewed', ownerAnswer: 'Marked reviewed', settledAt: a.created_at };
    if (a.state === 'pending') return { needs: 'none', open: true, status: 'recheck requested', ownerAnswer: 'Recheck requested', lane: 'agent', waitingOn: 'the agent has not checked it again yet' };
  }
  return { needs: 'review', open: true, status: 'failing' };
}

/** The checks (`checkKey`) whose newest result fails and which the owner's review closed: nothing asks about them. */
export function reviewedChecks({ db, id }: Pick<FloorGame, 'db' | 'id'>): Set<string> {
  const answers = gateAnswers(db, id);
  if (!answers.size || !hasTable(db, 'gs_evidence')) return new Set();
  const latest = new Map<string, EvidenceRow & { rid: number }>();
  for (const e of db.prepare('SELECT rowid AS rid, * FROM gs_evidence WHERE game_id = ? ORDER BY at, rowid').all(id) as (EvidenceRow & { rid: number })[]) latest.set(checkKey(wireDimension(e.dimension), e.name), e);
  return new Set([...latest].filter(([, e]) => !e.passed && !gateState(answers.get(`evidence-${e.rid}`), e.at).open).map(([key]) => key));
}
