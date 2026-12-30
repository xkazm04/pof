/**
 * Server-only: `buildSnapshot(gameId, now)` reads a game's status store into `pof.status-snapshot/4`.
 *
 * Outside net reads it first runs `expireInbox(now)` for the game (a write), then reads. The rules (all from the tested generator,
 * `simulate.py`, so the page shows what the golden-path rounds measured):
 *  - Effective state: an open `blocked` problem shows its decision as `blocked`; any open problem on a `proven`
 *    decision, or a check of it whose newest result fails (`./proof`), shows it as `confirmed` (the proof does not
 *    stand). All are derived, never stored, so fixing the problem or passing the check restores the decision with no
 *    second write. So does a stored `evidenced` with no passing check that names a file Poof can read. `unproven` says
 *    which check fails or what is missing.
 *  - Readiness over the decisions that apply (every state but `na`): settled = confirmed + locked + evidenced,
 *    proven = evidenced, pct = `readinessPct` = (settled + proven) / (2 x total), rounded half to even.
 *  - Ranking of open problems: blocked before attention, then `PROBLEM_IMPACT` by kind, then oldest first (then id).
 *  - Dominant: the rank-1 problem; else the first `asked` decision; else the first `open` decision whose `who` is
 *    `ask` ("first" = `orderedDimensions` order). Absent when none.
 *  - Area status, first match: na (nothing applies), blocked, attention, asked, done (nothing open, proposed or
 *    blocked), waiting (nothing settled), partial.
 *  - Ids: every dimension read from the store goes through `wireDimension` (a renamed id reads as its new one, a
 *    retired id as its home), so history lines written before the eight-area change (never rewritten) stay valid.
 *  - Views: one per `gs_views` row, keyed by target; a row that no longer parses against `StatusViewSchema` (or
 *    whose target left the set) is skipped, never fatal. Meta milestones that no longer parse are omitted.
 *  - Production (`gs_production`, one row, read part by part: `./productionRead`) and work runs (`gs_work`, with the
 *    `thoughtId` they work).
 *  - What can not be read any more is never dropped silently: `unreadable` names it (`./unreadable`), once logged. Thoughts (`gs_thoughts` + parts, `readThoughts`): live ones and those changed
 *    within `THOUGHT_WINDOW_MS`, newest first, omitted when none.
 */
import type Database from 'better-sqlite3';
import {
  DEFAULT_DIMENSIONS, MilestoneSchema, PROBLEM_IMPACT, STATUS_RANKING_RULE,
  STATUS_SNAPSHOT_FORMAT, StatusViewSchema, UNLISTED_PROBLEM_IMPACT, orderedDimensions, readinessPct,
  WORK_MAX, WORK_WINDOW_MS, WorkRunSchema, type Production, type Unreadable, type WorkRun,
  type AreaRollup, type AreaStatus, type Blocker, type DecisionState, type DecisionView, type Dominant, type HistoryEntry,
  type HistoryKind, type Milestone, type Provenance, type StatusSnapshot, type StatusView,
} from '@pof-std/contracts';
import type { PlacesDeps } from '@/lib/floor/read/places';
import { assetSummary, type SummaryRow } from './assetsThere';
import { logDamaged, storedJson } from './damaged';
import { readStoredProduction } from './productionRead';
import { unreadableOf } from './unreadable';
import { fileReader, latestChecks, ofAnotherAnswer, readsAs, standingAnswer, unprovenReasons, wireDimension } from './proof';
import { expireInbox, storedAction } from './writes';
import { readThoughts } from '@/lib/dispatch/thoughtStore';
import {
  ensureStatusTables, getStatusDb, type DecisionRow, type EvidenceRow, type HistoryRow, type MetaRow, type ProblemRow,
  type ViewRow, type ProductionRow, type WorkRow,
} from './statusDb';

/** How many history lines the snapshot carries (newest first). The store keeps every line. */
export const SNAPSHOT_HISTORY_LIMIT = 200;

const SETTLED: readonly DecisionState[] = ['confirmed', 'locked', 'evidenced'];

/** Drop the keys whose value is null/undefined/'' - absent values are omitted keys. */
function compact<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '')) as T;
}

export { wireDimension };

const AREA_IDS = new Set(DEFAULT_DIMENSIONS.areas.map((a) => a.id));
const DIMENSION_IDS = new Set(DEFAULT_DIMENSIONS.dimensions.map((d) => d.id));

/** The stored views, keyed by target. A damaged row goes to `bad`; one whose target left the set is left out. */
export function readViews(rows: readonly ViewRow[], bad: Unreadable[] = []): Record<string, StatusView> {
  const out: Record<string, StatusView> = {};
  for (const r of rows) {
    const target = AREA_IDS.has(r.target) ? r.target : wireDimension(r.target);
    if (!AREA_IDS.has(target) && !DIMENSION_IDS.has(target)) continue;
    const room = storedJson(r.room_json), hall = storedJson(r.hall_json);
    const v = room.ok && hall.ok ? StatusViewSchema.safeParse(compact({ room: room.value ?? undefined, hall: hall.value ?? undefined, by: r.by, updatedAt: r.updated_at })) : undefined;
    if (v?.success && (v.data.room || v.data.hall)) { out[target] = v.data; continue; }
    if (v?.success) continue;
    logDamaged(r.game_id, 'view', target, `${r.room_json}${r.hall_json}`);
    bad.push({ what: 'view', id: target, words: `The view of "${target}" can not be read. Ask the agent to write it again.`, repair: 'setView' });
  }
  return out;
}

/** The stored production as far as it can be read (`./productionRead`). */
export const readProduction = (row: ProductionRow | undefined): Production | undefined => readStoredProduction(row).production;

/**
 * Planned, running and paused runs, then the others updated within `WORK_WINDOW_MS`, each newest first, at most
 * `WORK_MAX`. `rows` come newest first; the live ones are put first before the cut, so finished runs never push one out.
 */
export function readWork(rows: readonly WorkRow[], now: Date, bad: Unreadable[] = []): WorkRun[] | undefined {
  const since = now.getTime() - WORK_WINDOW_MS;
  const live = (r: WorkRow) => r.state === 'planned' || r.state === 'running' || r.state === 'paused';
  const keep = [...rows.filter(live), ...rows.filter((r) => !live(r) && Date.parse(r.updated_at) >= since)];
  const out = keep.slice(0, WORK_MAX).flatMap((r) => {
    const w = WorkRunSchema.safeParse(compact({
      id: r.id, title: r.title, by: r.by, state: r.state, room: r.room ?? undefined, note: r.note ?? undefined, thoughtId: r.thought_id ?? undefined,
      startedAt: r.started_at, updatedAt: r.updated_at, endedAt: r.ended_at ?? undefined,
    }));
    if (w.success) return [w.data];
    logDamaged(r.game_id, 'work run', r.id, JSON.stringify(r), w.error.issues[0]?.message);
    bad.push({ what: 'work', id: r.id, ...(r.title ? { name: r.title } : {}), words: `The work run "${r.title || r.id}" can not be read. Ask the agent to log it again.`, repair: 'logWork' });
    return [];
  });
  return out.length ? out : undefined;
}

function readMilestones(gameId: string, text: string | null, bad: Unreadable[]): Milestone[] | undefined {
  if (text === null) return undefined;
  const json = storedJson(text), r = json.ok ? MilestoneSchema.array().min(1).max(8).safeParse(json.value) : undefined;
  if (r?.success) return r.data;
  logDamaged(gameId, 'milestones', 'all of them', text);
  bad.push({ what: 'milestones', words: 'The stored milestones can not be read. Ask the agent to write them again.', repair: 'setMeta milestones' });
  return undefined;
}

export function rankProblems(open: Pick<ProblemRow, 'id' | 'kind' | 'severity' | 'opened_at'>[]): typeof open {
  const impact = (k: string) => PROBLEM_IMPACT[k] ?? UNLISTED_PROBLEM_IMPACT;
  return [...open].sort((a, b) => Number(a.severity !== 'blocked') - Number(b.severity !== 'blocked')
    || impact(a.kind) - impact(b.kind)
    || (a.opened_at < b.opened_at ? -1 : a.opened_at > b.opened_at ? 1 : 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** True once a game has a status (its `gs_meta` row). */
export function hasStatus(gameId: string, opts: { db?: Database.Database } = {}): boolean {
  const db = opts.db ?? getStatusDb();
  return db.prepare('SELECT 1 FROM gs_meta WHERE game_id = ?').get(gameId) !== undefined;
}

/** The snapshot, or `null` when the game has no status. Throws only if the store itself cannot be read. */
export function buildSnapshot(gameId: string, now: Date = new Date(), opts: { db?: Database.Database; places?: PlacesDeps; files?: boolean; net?: boolean } = {}): StatusSnapshot | null {
  const db = opts.db ?? getStatusDb();
  if (opts.db && !opts.net) ensureStatusTables(db);
  // Handed on only when it was given: the shared connection has its tables, and a given one is checked by each.
  const own = opts.db ? { db } : {};
  if (!opts.net) {
    const exp = expireInbox(now, { ...own, gameId });
    if (!exp.ok) throw new Error(exp.error);
  }

  const meta = db.prepare('SELECT * FROM gs_meta WHERE game_id = ?').get(gameId) as MetaRow | undefined;
  if (!meta) return null;

  const stored = new Map((db.prepare('SELECT * FROM gs_decisions WHERE game_id = ?').all(gameId) as DecisionRow[]).map((r) => [r.dimension, r]));
  // The migration has already re-homed these; mapping again costs nothing and keeps a stray row valid.
  const openProblems = (db.prepare(`SELECT * FROM gs_problems WHERE game_id = ? AND status = 'open'`).all(gameId) as ProblemRow[])
    .map((p) => ({ ...p, dimension: wireDimension(p.dimension) }));
  const latestEvidence = new Map<string, EvidenceRow>();
  const evidence = db.prepare('SELECT * FROM gs_evidence WHERE game_id = ? ORDER BY at, rowid').all(gameId) as EvidenceRow[];
  for (const e of evidence) latestEvidence.set(wireDimension(e.dimension), e);
  const checks = latestChecks(evidence, wireDimension);
  const file = fileReader(gameId, opts.places);

  // Decisions, in display order, with the derived (effective) state.
  const order = orderedDimensions(DEFAULT_DIMENSIONS);
  const areaOf = new Map(order.map((d) => [d.id, d.area]));
  const dimensions: Record<string, DecisionView> = {};
  for (const d of order) {
    const row = stored.get(d.id);
    const na = row?.state === 'na';
    const mine = checks.get(d.id) ?? [];
    const stands = standingAnswer(row), passed = mine.filter((e) => e.passed === 1);
    // What claims proof: a decision stored as proven, a locked one that has a passing check, and a confirmed one whose
    // check passed for another answer. Without the last, a changed answer would look checked to who asks what is left.
    const claimed = row?.state === 'evidenced' || (row?.state === 'locked' && passed.length > 0)
      || (row?.state === 'confirmed' && passed.some((e) => ofAnotherAnswer(e, stands)));
    const unproven = na ? [] : unprovenReasons(mine, claimed, file, stands);
    const failing = na ? [] : mine.filter((e) => e.passed !== 1).map((e) => e.name);
    const state = readsAs((row?.state ?? 'open') as DecisionState, openProblems.filter((p) => p.dimension === d.id), unproven);
    const ev = latestEvidence.get(d.id);
    const provenance = compact<Provenance>({
      decidedBy: row?.decided_by ?? undefined,
      decidedAt: row?.decided_at ?? undefined,
      source: row?.source ?? undefined,
      evidence: ev ? compact({ name: ev.name, runRef: ev.run_ref ?? undefined, checked: ev.checked ?? undefined, passed: ev.passed === 1, at: ev.at, content: file.content(ev) }) : undefined,
    });
    dimensions[d.id] = compact<DecisionView>({
      area: d.area, label: d.label, question: d.question, who: d.who, state,
      answer: row?.answer ?? undefined, proposal: row?.proposal ?? undefined, reason: row?.reason ?? undefined,
      provenance: Object.keys(provenance).length ? provenance : undefined,
      unproven: unproven.length ? unproven : undefined,
      failing: failing.length ? failing : undefined,
    });
  }

  const applying = order.filter((d) => dimensions[d.id].state !== 'na');
  const settled = applying.filter((d) => SETTLED.includes(dimensions[d.id].state)).length;
  const proven = applying.filter((d) => dimensions[d.id].state === 'evidenced').length;

  const blockers: Blocker[] = (rankProblems(openProblems) as ProblemRow[]).map((p, i) => compact<Blocker>({
    id: p.id, rank: i + 1, kind: p.kind, dimension: p.dimension, area: areaOf.get(p.dimension) ?? p.dimension.split('.')[0],
    severity: p.severity as Blocker['severity'], title: p.title, detail: p.detail ?? undefined, cause: p.cause ?? undefined,
    owner: p.owner ?? undefined, openedAt: p.opened_at,
    action: storedAction(p.action_json),
  }));

  const areas: AreaRollup[] = DEFAULT_DIMENSIONS.areas.map((a) => {
    const ds = applying.filter((d) => d.area === a.id).map((d) => dimensions[d.id].state);
    const n = (s: DecisionState) => ds.filter((x) => x === s).length;
    const counts = { open: n('open'), asked: n('asked'), proposed: n('proposed'), confirmed: n('confirmed'), locked: n('locked'), evidenced: n('evidenced'), blocked: n('blocked') };
    const inArea = blockers.filter((b) => b.area === a.id);
    const status: AreaStatus = ds.length === 0 ? 'na'
      : inArea.some((b) => b.severity === 'blocked') ? 'blocked'
        : inArea.length > 0 ? 'attention'
          : counts.asked > 0 ? 'asked'
            : counts.open + counts.proposed + counts.blocked === 0 ? 'done'
              : counts.confirmed + counts.locked + counts.evidenced === 0 ? 'waiting'
                : 'partial';
    return { id: a.id, label: a.label, dimensions: ds.length, counts, status };
  });

  let dominant: Dominant | undefined;
  if (blockers[0]) {
    const b = blockers[0];
    dominant = compact<Dominant>({ kind: 'blocker', dimension: b.dimension, title: b.title, detail: b.detail, blocker: b.id });
  } else {
    const q = order.find((d) => dimensions[d.id].state === 'asked')
      ?? order.find((d) => dimensions[d.id].state === 'open' && d.who === 'ask');
    if (q) {
      const v = dimensions[q.id];
      dominant = compact<Dominant>({ kind: 'question', dimension: q.id, title: q.question, proposal: v.proposal, reason: v.reason });
    }
  }

  const history: HistoryEntry[] = opts.net ? [] : (db.prepare('SELECT * FROM gs_history WHERE game_id = ? ORDER BY id DESC LIMIT ?')
    .all(gameId, SNAPSHOT_HISTORY_LIMIT) as HistoryRow[]).map((h) => compact<HistoryEntry>({
    id: h.id, at: h.at, who: h.who, kind: h.kind as HistoryKind, dimension: h.dimension ? wireDimension(h.dimension) : undefined,
    from: h.from_val ?? undefined, to: h.to_val ?? undefined, what: h.what,
  }));

  const pending = opts.net ? { c: 0, oldest: null } : db.prepare(`SELECT count(*) AS c, min(created_at) AS oldest FROM gs_inbox WHERE game_id = ? AND state = 'pending'`)
    .get(gameId) as { c: number; oldest: string | null };
  // Which targets are waiting, so the page marks exactly those (a problem click is keyed by its problem id).
  const waiting = opts.net ? [] : db.prepare(`SELECT dimension, problem_id FROM gs_inbox WHERE game_id = ? AND state = 'pending'`)
    .all(gameId) as { dimension: string | null; problem_id: string | null }[];
  const pendingDimensions = [...new Set(waiting.filter((w) => !w.problem_id && w.dimension).map((w) => wireDimension(w.dimension as string)))].sort();
  const pendingProblems = [...new Set(waiting.filter((w) => w.problem_id).map((w) => w.problem_id as string))].sort();

  const assetRows = db.prepare('SELECT id, path, home, stage, category FROM gs_assets WHERE game_id = ? ORDER BY rowid').all(gameId) as SummaryRow[];

  const other: Unreadable[] = [];
  const milestones = readMilestones(gameId, meta.milestones_json, other);
  const views = opts.net ? {} : readViews(db.prepare('SELECT * FROM gs_views WHERE game_id = ? ORDER BY target').all(gameId) as ViewRow[], other);
  const production = readStoredProduction(db.prepare('SELECT * FROM gs_production WHERE game_id = ?').get(gameId) as ProductionRow | undefined);
  const work = opts.net ? undefined : readWork(db.prepare('SELECT * FROM gs_work WHERE game_id = ? ORDER BY updated_at DESC').all(gameId) as WorkRow[], now, other);
  const badChoices = openProblems.filter((p) => p.action_json && !storedAction(p.action_json));

  return compact<StatusSnapshot>({
    format: STATUS_SNAPSHOT_FORMAT,
    gameId,
    asOf: now.toISOString(),
    meta: compact({
      pitch: meta.pitch ?? undefined, genre: meta.genre ?? undefined, engine: meta.engine ?? undefined,
      phase: meta.phase ?? undefined, launchAt: meta.launch_at ?? undefined, launchLabel: meta.launch_label ?? undefined,
      milestones, onboardedAt: meta.onboarded_at, updatedAt: meta.updated_at,
    }),
    readiness: { total: applying.length, settled, proven, pct: readinessPct(settled, proven, applying.length) },
    areas,
    dimensions,
    dominant,
    blockers,
    history,
    ranking: STATUS_RANKING_RULE,
    inbox: compact({
      pending: pending.c, oldestPendingAt: pending.oldest ?? undefined,
      pendingDimensions: pendingDimensions.length ? pendingDimensions : undefined,
      pendingProblems: pendingProblems.length ? pendingProblems : undefined,
    }),
    assets: assetSummary(gameId, assetRows, opts.files !== false, opts.places),
    views,
    production: production.production,
    work,
    thoughts: opts.net ? undefined : readThoughts(gameId, now, own),
    unreadable: opts.net ? undefined : unreadableOf(db, gameId, { production, badChoices, other }),
  });
}
