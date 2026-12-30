/**
 * The Hall's operations (port of `stage-hall.mjs`, operations section): everything the owner may act on that is not a
 * design decision, each with what it needs (`approve | choose | answer | review | acknowledge | none`) and whose move
 * it is. Sources: `gs_problems` (a problem whose action needs a human is an `ask`), `gs_inbox`, `studio_requests`,
 * `gs_work`, `gs_thoughts` + parts, `gs_evidence` (failing gates: per decision and check name, the newest result that
 * did not pass; another check that passes never closes it) and,
 * for the game that owns every catalog pipeline (`GameDef.records === 'all'`), the judge's latest verdicts per
 * catalog step (`judge_verdicts`).
 */
import { MERGE_WAIT_REASON } from '@/lib/dispatch/apply';
import { handedView } from '@/lib/dispatch/handedView';
import { logDamaged } from '@/lib/game-status/damaged';
import { ProblemActionSchema, RecipeSchema, THOUGHT_ENDED, type ThoughtItem, type ThoughtState, type WorkState } from '@pof-std/contracts';
import { APPLY_FAILED_MARK, applyStopOf } from '@/lib/dispatch/apply';
import { commandsMark, gateClick, mergeBranchOf } from '@/lib/dispatch/gateCommands';
import { findThoughtFile, thoughtFolders } from '@/lib/dispatch/thoughtFiles';
import { canTellSessionAgain, waitsUnread } from '@/lib/dispatch/thoughtPending';
import { checkKey } from '@/lib/game-status/proof';
import { wireDimension } from '@/lib/game-status/snapshot';
import { INBOX_TTL_MS, SUPERSEDED_NOTE } from '@/lib/game-status/writes';
import { openOf } from '../proof/open';
import type { EvidenceRow, InboxRow, ProblemRow, ThoughtPartRow, ThoughtRow, WorkRow } from '@/lib/game-status/statusDb';
import { jsonOf, looseObject, parseWith } from '@/lib/floor/door';
import { compact, trunc } from '@/lib/floor/read/derive';
import { hasTable, type FloorGame } from '@/lib/floor/read/game';
import { imagePath } from '@/lib/floor/read/l0/snapshotAreas';
import { pofGameDir } from '@/lib/floor/read/places';
import { catalogLabel } from '@/lib/records/vocabulary';
import type { HallOperation } from '@/lib/floor/types';
import { decisionId } from './decisions';
import { dependOnBranches } from '@/lib/floor/read/l2/projectFiles';
import { gateAnswers, gateState, type GateAnswer } from '@/lib/floor/read/gates';

const action = (json: string | null) => {
  const raw = jsonOf(json);
  if (!raw.ok) return undefined;
  const r = parseWith(ProblemActionSchema, raw.data);
  return r.ok ? r.data : undefined;
};
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
const op = (o: Record<string, unknown>): HallOperation => compact(o) as HallOperation;
const EXPIRED_NOTE = `No agent read it within ${INBOX_TTL_MS / 86_400_000} days, so it was not applied. Answer again if you still want it.`;

/** Work that has not ended. A paused run is one of them: every thought that waits for the owner mirrors to `paused`. */
const OPEN_WORK: ReadonlySet<string> = new Set<WorkState>(['planned', 'running', 'paused']);

/** What a thought waits for the owner with: a part to approve, or a stop only the owner can end (with its reason). */
function thoughtWait(state: string, reason: string | null, parts: readonly ThoughtPartRow[]): { needs: string; waitingOn?: string } {
  if (state === 'stuck') return { needs: 'review', waitingOn: trunc(`It is stuck and needs you${reason ? `: ${reason}` : '.'}`, 4000) };
  if (state === 'interrupted') return { needs: 'review', waitingOn: trunc(`It was interrupted and waits to be resumed${reason ? `: ${reason}` : '.'}`, 4000) };
  // Approved and applying, but another merge into the game has the turn: nothing for the owner to do, and said.
  if (state === 'applying' && reason === MERGE_WAIT_REASON) return { needs: 'none', waitingOn: `It ${MERGE_WAIT_REASON}.` };
  const part = parts.find((x) => x.state === 'review');
  return part ? { needs: 'approve', waitingOn: trunc(`The part "${part.title}" waits for your approval.`, 4000) } : { needs: 'none' };
}

/** A part's note holds at most this much (`ThoughtPartSchema`), the failure Poof adds under it included. */
const NOTE_MAX = 2000;

/** The items of the part under review, each field bounded by the contract's own limit. */
function reviewItems(game: FloorGame, t: ThoughtRow, json: string): Record<string, unknown>[] {
  const raw = jsonOf(json);
  const list = raw.ok && Array.isArray(raw.data) ? raw.data as Partial<ThoughtItem>[] : [];
  const folders = thoughtFolders(t, game.root, pofGameDir(game.id));
  // A part made again keeps its file names: the stamp tells the page that a picture it already holds is another one now.
  const stampOf = (rel: unknown) => {
    const f = typeof rel === 'string' ? findThoughtFile(folders, rel) : undefined;
    return f?.ok ? f.data.stamp : undefined;
  };
  // `{ path }` is the thought's own file; `{ asset }` is a picture of the game, shown when the media route has it.
  const picture = (v: unknown): Record<string, unknown> => {
    const ref = v as { path?: unknown; asset?: unknown } | undefined;
    if (!ref) return {};
    if (str(ref.path)) return compact({ image: ref.path, imageStamp: stampOf(ref.path) });
    const served = hasTable(game.db, 'gs_assets') ? imagePath(game, ref) : undefined;
    return served ? { gameImage: served } : { noPicture: true };
  };
  return list.slice(0, 12).map((i) => compact({
    id: str(i.id), label: trunc(i.label, 60), type: str(i.type), text: trunc(i.text, 8000),
    ...picture(i.image), audio: trunc(i.audio, 400), audioStamp: stampOf(i.audio),
    files: i.files?.slice(0, 60).map((f) => trunc(f, 400)),
    variants: i.variants?.slice(0, 6).map((v) => compact({ id: str(v.id), label: trunc(v.label, 60), text: trunc(v.text, 2000), ...picture(v.image) })),
    explorationId: str(i.explorationId), picked: str(i.picked),
  }));
}

/**
 * What a thought that is being worked has to show for it: since when, and the last thing its worker reported. A change
 * of part writes the run's note at the part's own time, so a later note is the worker's (`thoughtProgress`). The
 * checks and the merge touch no part: the run's time is their start, or for a session its last word on them.
 */
function thoughtNow(db: FloorGame['db'], t: ThoughtRow, parts: readonly ThoughtPartRow[]): Record<string, unknown> | undefined {
  const part = parts.find((x) => x.idx === t.part_index);
  if (!part || (t.state !== 'running' && t.state !== 'applying')) return undefined;
  const run = hasTable(db, 'gs_work') ? db.prepare('SELECT note, updated_at FROM gs_work WHERE game_id = ? AND id = ?').get(t.game_id, t.work_run_id) as Pick<WorkRow, 'note' | 'updated_at'> | undefined : undefined;
  const said = run && str(run.note) ? { note: trunc(run.note, 400), at: run.updated_at } : undefined;
  if (t.state === 'applying') return t.worker === 'session' ? said : run && { since: run.updated_at };
  return { since: part.updated_at, ...(said && said.at > part.updated_at ? said : {}) };
}

/**
 * What the owner's review of a thought needs. Items are sent only for a part that can be answered now (waiting for
 * review, or approved and stopped in apply), so the text of the other parts does not travel with the Hall.
 */
function thoughtReview(game: FloorGame, t: ThoughtRow, parts: readonly ThoughtPartRow[]): Record<string, unknown> {
  const unread = hasTable(game.db, 'gs_inbox') && waitsUnread(game.db, t as Parameters<typeof waitsUnread>[1]);
  const current = parts.find((x) => x.idx === t.part_index);
  const canSendBack = t.state === 'stuck' && current?.state === 'approved' && current.idx === parts.at(-1)?.idx && applyStopOf(t.reason) !== null;
  // Poof adds the failure under the owner's words on such a send-back; both count against one limit.
  const noteMax = canSendBack ? NOTE_MAX - `\n\n${APPLY_FAILED_MARK} ${t.reason}`.length : NOTE_MAX;
  return {
    subKind: t.kind, partIndex: t.part_index, updatedAt: t.updated_at, branch: trunc(t.branch, 120), canSendBack, noteMax,
    worker: t.worker === 'session' ? 'session' : 'poof',
    // A session thought's worker learns of it from the inbox; until it reads the item, nobody is on it.
    unread: unread || undefined,
    now: unread ? undefined : thoughtNow(game.db, t, parts),
    parts: parts.map((x) => {
      const [own, failed] = (x.note ?? '').split(APPLY_FAILED_MARK);
      const answerable = x === current && (t.state === 'review' || canSendBack);
      return compact({
        id: x.part_id, index: x.idx, title: trunc(x.title, 600), gate: trunc(x.gate, 600), state: x.state,
        note: trunc([unreadItems(game, t.id, x), str(own?.trim())].filter(Boolean).join(' ') || undefined, NOTE_MAX), applyFailed: trunc(str(failed?.trim()), NOTE_MAX),
        items: answerable ? reviewItems(game, t, x.items_json) : undefined,
      });
    }),
  };
}

/**
 * The shell commands the owner's next click leads to, in full (never cut), parsed as the runner parses them: what is
 * shown is what runs. `mark` goes back with the click.
 */
function thoughtRuns(game: FloorGame, t: ThoughtRow, parts: readonly ThoughtPartRow[]): Record<string, unknown> | undefined {
  const worker = t.worker === 'session' ? 'session' : 'poof';
  const click = gateClick({ state: t.state, worker, partIndex: t.part_index, parts: parts.map((p) => ({ index: p.idx, id: p.part_id, state: p.state })) });
  if (!click) return undefined;
  const raw = jsonOf(t.recipe_json);
  const recipe = raw.ok ? RecipeSchema.safeParse(raw.data) : undefined;
  const commands = recipe?.success ? recipe.data.apply.gates : undefined;
  if (worker === 'poof' && game.root) dependOnBranches(game.root);
  return compact({
    move: click.move, fit: click.fit || undefined, commands, mark: commands && commandsMark(commands),
    branch: worker === 'poof' ? mergeBranchOf(game.id, game.root) : undefined,
  });
}

/** A part whose stored items can not be read says so: an empty review would look like nothing to look at. */
function unreadItems(game: FloorGame, thought: string, part: ThoughtPartRow): string | undefined {
  const raw = jsonOf(part.items_json);
  if (raw.ok && Array.isArray(raw.data)) return undefined;
  logDamaged(game.id, 'items of the thought', `${thought} part ${part.idx}`, part.items_json);
  return 'What this part made can not be read. Send it back to have it made again.';
}

/** The thought an inbox item of kind `thought` is about. */
const thoughtOf = (q: InboxRow) => (q.kind === 'thought' ? str(looseObject(q.payload_json)?.thoughtId) : undefined);

/** Each thought's state, for what its inbox items still ask of anyone. */
function thoughtStates(db: FloorGame['db'], g: string): Map<string, string> {
  if (!hasTable(db, 'gs_thoughts')) return new Map();
  const rows = db.prepare('SELECT id, state FROM gs_thoughts WHERE game_id = ?').all(g) as { id: string; state: string }[];
  return new Map(rows.map((r) => [r.id, r.state]));
}

/**
 * What an expired or failed thought item says. It never asks the owner by itself: a thought it left stuck or
 * interrupted waits for them on its own page, so they are asked once.
 */
function thoughtItemNote(q: InboxRow, state: string | undefined, replaced: boolean): string | undefined {
  if (q.state !== 'failed' && q.state !== 'expired') return undefined;
  const why = q.state === 'failed' ? 'Your session could not work it' : `No session read it within ${INBOX_TTL_MS / 86_400_000} days`;
  if (replaced) return 'replaced by a newer item of this thought; nothing to do';
  if (state === 'interrupted') return `${why}. The thought is interrupted and waits for Resume; open it.`;
  if (state === 'stuck') return `${why}. The thought is stuck and waits for you; open it.`;
  return `${why}. The thought has moved on; nothing to do.`;
}

/** What a click was aimed at, matched as `recordOwnerAction` and `recordGateAction` replace pending clicks. */
function targetOf(q: InboxRow): string | undefined {
  if (q.kind === 'recheck' || q.kind === 'reviewed') {
    const gate = str(looseObject(q.payload_json)?.gate);
    return gate ? `gate:${gate}` : undefined;
  }
  const thought = thoughtOf(q);
  if (thought) return `thought:${thought}`;
  if (q.kind === 'voice') {
    const p = looseObject(q.payload_json);
    const about = str(p?.quest) ?? str(p?.character);
    return about ? `voice:${str(p?.quest) ? 'quest' : p?.event === 'cast' ? 'cast' : 'character'}:${about}` : undefined;
  }
  if (q.problem_id) return `problem:${q.problem_id}`;
  return q.dimension ? `decision:${wireDimension(q.dimension)}` : undefined;
}

/** Why a failed click is no longer asked for; nothing while it still is. The stored row is never changed for this. */
function dealtWith(q: InboxRow, latest: ReadonlyMap<string, string>): string | undefined {
  if (q.settled_note === SUPERSEDED_NOTE) return 'replaced by your later answer; nothing to do';
  if (q.dismissed_at) return 'you dismissed this; nothing to do';
  const target = targetOf(q);
  return target && latest.get(target) !== q.id ? 'you answered again after this; nothing to do' : undefined;
}

export function buildOperations(game: FloorGame): { operations: HallOperation[]; used: Set<string> } {
  const used = new Set<string>();
  const ops: HallOperation[] = [];
  const { db, id: g } = game;
  const answers = gateAnswers(db, g);
  const blockerRank = new Map((game.snapshot?.blockers ?? []).map((b) => [b.id, b.rank]));

  if (hasTable(db, 'gs_problems')) {
    for (const p of db.prepare('SELECT * FROM gs_problems WHERE game_id = ? ORDER BY opened_at, id').all(g) as ProblemRow[]) {
      const a = action(p.action_json);
      const lost = p.action_json && !a ? 'The choices of this problem can not be read. Ask the agent to open it again with its choices.' : undefined;
      const open = p.status === 'open';
      const dim = wireDimension(p.dimension);
      ops.push(op({
        id: `${g}:problem:${p.id}`, kind: a?.needsHuman ? 'ask' : 'problem', subKind: p.kind,
        title: trunc(p.title, 4000), detail: trunc([lost, p.detail].filter(Boolean).join(' '), 4000), cause: trunc(p.cause, 4000),
        needs: open ? (a?.needsHuman ? (a.choices.length ? 'choose' : 'answer') : 'none') : 'none',
        lane: a?.needsHuman ? 'you' : 'agent',
        action: a ? compact({ who: a.who, what: a.what, choices: a.choices.map((c) => compact({ label: c.label, then: c.then })) }) : undefined,
        open, status: p.status, severity: p.severity,
        urgency: blockerRank.has(p.id) ? { rank: blockerRank.get(p.id) as number, basis: 'hall lane rank (status snapshot ranking rule)' } : undefined,
        at: p.opened_at, settledAt: p.fixed_at ?? undefined,
        links: compact({ decision: decisionId(g, dim), area: dim.split('.')[0] }),
        src: ['db:gs_problems', ...(blockerRank.has(p.id) ? ['api:status'] : [])],
      }));
      used.add('db:gs_problems');
    }
  }
  if (hasTable(db, 'gs_inbox')) {
    const states = thoughtStates(db, g);
    const clicks = db.prepare('SELECT * FROM gs_inbox WHERE game_id = ? ORDER BY created_at, rowid').all(g) as InboxRow[];
    const latest = new Map<string, string>();
    for (const q of clicks) { const target = targetOf(q); if (target) latest.set(target, q.id); }
    for (const q of clicks) {
      const read = looseObject(q.payload_json), pl = read ?? {};
      if (!read) logDamaged(g, 'owner answer', q.id, q.payload_json);
      const pending = q.state === 'pending';
      const thought = thoughtOf(q);
      const replaced = q.settled_note === SUPERSEDED_NOTE || latest.get(`thought:${thought}`) !== q.id;
      const done = thought ? thoughtItemNote(q, states.get(thought), replaced) : q.state === 'failed' ? dealtWith(q, latest) : undefined;
      const failedLive = q.state === 'failed' && !done;
      const dim = q.dimension ? wireDimension(q.dimension) : undefined;
      ops.push(op({
        id: `${g}:inbox:${q.id}`, kind: 'inbox', subKind: q.kind,
        title: trunc(str(pl.applied) ?? str(pl.value) ?? str(pl.choice) ?? q.kind, 4000), detail: read ? trunc(str(pl.then), 4000) : 'What this answer said can not be read. Answer again if you still want it.',
        needs: failedLive ? 'acknowledge' : 'none', lane: pending ? 'agent' : undefined,
        waitingOn: pending ? 'the agent has not applied it yet' : undefined,
        open: pending || failedLive, status: q.state, settledNote: trunc(q.settled_note, 4000), expiresAt: q.expires_at,
        at: q.created_at, settledAt: q.settled_at ?? undefined,
        links: compact({ decision: dim ? decisionId(g, dim) : undefined, problem: q.problem_id ? `${g}:problem:${q.problem_id}` : undefined, gate: str(pl.gate) ? `${g}:gate:${str(pl.gate)}` : undefined, thought: thought ? `${g}:thought:${thought}` : undefined, voice: q.kind === 'voice' && str(pl.character) ? `${g}:voice:${str(pl.character)}` : undefined, area: dim?.split('.')[0] }),
        note: done ?? (q.state === 'expired' ? EXPIRED_NOTE : undefined),
        yourNote: trunc(str(pl.note), 4000),
        src: ['db:gs_inbox'],
      }));
      used.add('db:gs_inbox');
    }
  }
  if (hasTable(db, 'studio_requests')) {
    const dims = new Map<string, string>();
    if (hasTable(db, 'studio_explorations')) {
      for (const e of db.prepare('SELECT id, dimension FROM studio_explorations WHERE game_id = ?').all(g) as { id: string; dimension: string }[]) dims.set(e.id, e.dimension);
    }
    for (const q of db.prepare('SELECT * FROM studio_requests WHERE game_id = ? ORDER BY created_at, id').all(g) as { id: string; exploration_id: string; direction: string; kind: string | null; state: string; created_at: string; settled_at: string | null; note: string | null }[]) {
      const open = q.state === 'pending';
      const dim = dims.get(q.exploration_id);
      ops.push(op({
        id: `${g}:request:${q.id}`, kind: q.kind === 'handoff' ? 'handoff' : 'agent-request',
        title: trunc(q.direction, 140) ?? 'Request', detail: trunc(q.direction, 4000), agentReply: trunc(q.note, 4000),
        needs: 'none', lane: open ? 'agent' : undefined, open, status: q.state, at: q.created_at, settledAt: q.settled_at ?? undefined,
        links: compact({ decision: dim ? decisionId(g, dim) : undefined, exploration: q.exploration_id || undefined, area: dim?.split('.')[0] }),
        src: ['db:studio'],
      }));
      used.add('db:studio');
    }
  }
  if (hasTable(db, 'gs_work')) {
    const reports = hasTable(db, 'gs_task_reports')
      ? db.prepare('SELECT work_id, text FROM gs_task_reports WHERE game_id = ?').all(g) as { work_id: string; text: string }[] : [];
    const reportOf = new Map(reports.map((r) => [r.work_id, r.text]));
    for (const w of db.prepare('SELECT * FROM gs_work WHERE game_id = ? ORDER BY started_at, id').all(g) as WorkRow[]) {
      ops.push(op({
        id: `${g}:work:${w.id}`, kind: 'work-run', title: trunc(w.title, 4000), detail: trunc(w.note, 4000), taskReport: reportOf.get(w.id),
        needs: 'none', by: w.by, open: OPEN_WORK.has(w.state),
        status: w.state, at: w.started_at, settledAt: w.ended_at ?? undefined,
        links: compact({ room: w.room ?? undefined, thought: w.thought_id ? `${g}:thought:${w.thought_id}` : undefined }),
        src: ['db:gs_work'],
      }));
      used.add('db:gs_work');
    }
  }
  if (hasTable(db, 'gs_thoughts')) {
    const partsQ = hasTable(db, 'gs_thought_parts') ? db.prepare('SELECT * FROM gs_thought_parts WHERE game_id = ? AND thought_id = ? ORDER BY idx') : null;
    for (const t of db.prepare('SELECT * FROM gs_thoughts WHERE game_id = ? ORDER BY created_at, id').all(g) as ThoughtRow[]) {
      const parts = partsQ ? partsQ.all(g, t.id) as ThoughtPartRow[] : [];
      const open = !THOUGHT_ENDED.has(t.state as ThoughtState);
      const recipe = looseObject(t.recipe_json);
      ops.push(op({
        id: `${g}:thought:${t.id}`, kind: 'thought-recipe', title: trunc(t.title, 4000), detail: trunc(t.text, 4000),
        ...(open ? thoughtWait(t.state, t.reason, parts) : { needs: 'none' }), open, status: t.state,
        reason: t.state === 'failed' || t.state === 'cancelled' ? trunc(str(t.reason), 4000) : undefined,
        recipe: recipe ? compact({ title: trunc(str(recipe.title), 600), summary: trunc(str(recipe.summary), 4000) }) : undefined,
        ...thoughtReview(game, t, parts),
        handed: handedView(game, t.records_json),
        runs: open ? thoughtRuns(game, t, parts) : undefined,
        // The resume route's own rule: a session that read every message and went quiet can be told again.
        tellAgain: hasTable(db, 'gs_inbox') && canTellSessionAgain(db, t as Parameters<typeof canTellSessionAgain>[1]) || undefined,
        at: t.created_at, settledAt: t.ended_at ?? undefined,
        links: compact({ room: t.room, work: t.work_run_id ? `${g}:work:${t.work_run_id}` : undefined }),
        src: ['db:gs_thoughts'],
      }));
      used.add('db:gs_thoughts');
    }
  }
  if (hasTable(db, 'gs_evidence')) {
    const ev = db.prepare('SELECT rowid AS rid, * FROM gs_evidence WHERE game_id = ? ORDER BY at, rowid').all(g) as (EvidenceRow & { rid: number })[];
    const latest = new Map<string, number>();
    for (const e of ev) latest.set(checkKey(wireDimension(e.dimension), e.name), e.rid);
    // A decision the owner marked "not needed" takes no new evidence, so its old failure could never be closed: it is no longer asked for.
    const notNeeded = new Set(Object.entries(game.snapshot?.dimensions ?? {}).filter(([, d]) => d.state === 'na').map(([dim]) => dim));
    for (const e of ev) {
      if (e.passed) continue;
      const dim = wireDimension(e.dimension);
      const isLatest = latest.get(checkKey(dim, e.name)) === e.rid && !notNeeded.has(dim);
      ops.push(op({
        id: `${g}:gate:evidence-${e.rid}`, kind: 'failing-gate', subKind: 'evidence', title: trunc(e.name, 4000),
        ...(isLatest ? gateState(answers.get(`evidence-${e.rid}`), e.at) : { needs: 'none', open: false, status: notNeeded.has(dim) ? 'not needed' : 'superseded' }),
        // The file the check names, when it may be opened. A superseded line is not looked up: its newer one is.
        at: e.at, checkedAt: e.checked ?? undefined, report: isLatest ? openOf(game, e.run_ref) : undefined,
        links: compact({ decision: decisionId(g, dim), area: dim.split('.')[0] }),
        src: ['db:gs_evidence'],
      }));
      used.add('db:gs_evidence');
    }
  }
  if (game.def.records === 'all' && hasTable(db, 'judge_verdicts')) ops.push(...judgeGates(game, used, answers));
  return { operations: ops, used };
}

interface Verdict { catalog_id: string; entity_id: string; step: string; judge: string; verdict: string; score: number; findings: string; model: string; judged_at: string }

/** One operation per catalog whose latest judge verdicts condemn at least one step; staleness measured from now. */
function judgeGates(game: FloorGame, used: Set<string>, answers: ReadonlyMap<string, GateAnswer>): HallOperation[] {
  const rows = game.db.prepare(`SELECT j.* FROM judge_verdicts j JOIN (SELECT catalog_id, entity_id, step, max(judged_at) m FROM judge_verdicts GROUP BY 1, 2, 3) x
    ON x.catalog_id = j.catalog_id AND x.entity_id = j.entity_id AND x.step = j.step AND x.m = j.judged_at ORDER BY j.catalog_id`).all() as Verdict[];
  // Verdict times are whole seconds, so two judges may tie on one step: it is still one step, and a failure decides it.
  const newest = new Map<string, Verdict>();
  for (const v of rows) {
    const key = JSON.stringify([v.catalog_id, v.entity_id, v.step]), had = newest.get(key);
    if (!had || (v.verdict === 'fail' && (had.verdict !== 'fail' || v.score < had.score))) newest.set(key, v);
  }
  const byCat = new Map<string, Verdict[]>();
  for (const v of newest.values()) byCat.set(v.catalog_id, [...(byCat.get(v.catalog_id) ?? []), v]);
  const out: HallOperation[] = [];
  for (const [cat, vs] of byCat) {
    const fails = vs.filter((v) => v.verdict === 'fail').sort((a, b) => a.score - b.score);
    if (!fails.length) continue;
    used.add('db:judge_verdicts');
    const last = fails.map((v) => v.judged_at).sort().at(-1) as string;
    const lastAt = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(last) ? last.replace(' ', 'T') : `${last.replace(' ', 'T')}Z`);
    const ageDays = Number.isNaN(lastAt.getTime()) ? undefined : Math.max(0, Math.round((game.now.getTime() - lastAt.getTime()) / 86_400_000));
    const worst = fails[0];
    out.push(op({
      id: `${game.id}:gate:judge-${cat}`, kind: 'failing-gate', subKind: 'judge',
      title: `${catalogLabel(cat)}: ${fails.length} of ${vs.length} judged steps fail the gate`,
      detail: trunc(`Worst: ${worst.entity_id} / ${worst.step} scored ${worst.score} (${worst.judge}${worst.model ? `, ${worst.model}` : ''}): ${worst.findings}`, 4000),
      failing: fails.slice(0, 200).map((v) => ({ entity: v.entity_id, step: v.step, score: v.score, judgedAt: v.judged_at })),
      passing: vs.length - fails.length,
      ...gateState(answers.get(`judge-${cat}`), last), stale: ageDays !== undefined && ageDays > 30, ageDays, at: last,
      links: { catalog: cat },
      src: ['db:judge_verdicts'],
    }));
  }
  return out;
}
