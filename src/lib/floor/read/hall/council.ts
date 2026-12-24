/**
 * The council runs of one game, as Hall operations (`kind: 'council-run'`, the run in `council`): every run that is
 * still working, the newest few that ended, and the newest one of each open question. Runs the owner started from the
 * Hall and runs an agent started with its tools are read from the same table; a run belongs to the game its folder is
 * in (`@/lib/council/runGame`). A run whose folder names no known game is listed, while it works, in every game's Hall
 * and is said to name none; once ended it is only counted.
 *
 * Before reading, a run that nothing works on any more is settled and a finished Studio run is landed as its round,
 * so the page never says "working" about a process that is gone. A blind run is read without its seats' identity.
 */
import { presentRun, getRun } from '@/lib/council/runner';
import { readRun } from '@/lib/council/councilDb';
import { gameFolderOf } from '@/lib/council/runGame';
import { fileAreaRoot } from '@/lib/council/area';
import type { CouncilRunView, CouncilSeatView } from '@/lib/council/view';
import type { CouncilOutput, CouncilRun } from '@/lib/council/types';
import { syncRounds } from '@/lib/decision-studio/studio';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { compact, trunc } from '@/lib/floor/read/derive';
import { dependOnNow } from '@/lib/floor/read/deps';
import { hasTable, marks, type FloorGame } from '@/lib/floor/read/game';
import { HallOperationSchema, type HallOperation } from '@/lib/floor/types';
import { decisionId } from './decisions';

/** How many ended runs of a game stand in the list. */
export const COUNCIL_ENDED_SHOWN = 5;

const OPEN = new Set(['running', 'queued']);
interface Row { id: string; origin: string; out_dir: string; state: string; created_at: string; ended_at: string | null }
interface StudioRow { run_id: string; game_id: string; exploration_id: string; direction: string; dimension: string | null; question: string | null }

const areaRoot = () => fileAreaRoot();

/** Settle orphaned runs and land finished Studio runs, before anything of this Hall is read. */
export function settleCouncil(game: FloorGame): void {
  if (!hasTable(game.db, 'council_runs')) return;
  const open = game.db.prepare(`SELECT id FROM council_runs WHERE state IN ('running', 'queued')`).all() as { id: string }[];
  // Reading is what settles a run whose process died, so a Hall with one at work is read each time.
  if (open.length) dependOnNow('council');
  for (const r of open) getRun(r.id);
  if (!hasTable(game.db, 'studio_council_runs')) return;
  for (const id of game.dataIds) {
    if (game.db.prepare(`SELECT 1 FROM studio_council_runs WHERE game_id = ? AND state = 'running' LIMIT 1`).get(id)) { dependOnNow('council'); syncRounds(id); }
  }
}

function seatView(o: CouncilOutput, names: ReadonlyMap<string, string>): CouncilSeatView {
  const used = (o.usage?.inputTokens ?? 0) + (o.usage?.outputTokens ?? 0);
  return compact({
    label: o.label, name: names.get(o.seatId), state: o.state, startedAt: o.startedAt, endedAt: o.endedAt,
    error: o.error === undefined ? undefined : trunc(o.error, 600), partial: o.partial,
    // A call can not use 0 tokens: a CLI that said nothing is "not reported".
    inputTokens: used ? o.usage?.inputTokens : undefined, outputTokens: used ? o.usage?.outputTokens : undefined,
  }) as CouncilSeatView;
}

function viewOf(run: CouncilRun, studio: StudioRow | undefined, extra: { noGame?: boolean; notListed: number; unnamed: number }): CouncilRunView {
  const shown = presentRun(run);
  const blind = shown.seats.length === 0 && run.seats.length > 0;
  const names = new Map(shown.seats.map((s) => [s.id, s.label]));
  const seats = shown.outputs.map((o) => seatView(o, names));
  const reported = seats.filter((s) => s.inputTokens !== undefined || s.outputTokens !== undefined);
  const total = (k: 'inputTokens' | 'outputTokens') => (reported.length ? reported.reduce((n, s) => n + (s[k] ?? 0), 0) : undefined);
  return compact({
    runId: run.id, state: run.state, mode: run.mode, kind: run.brief.kind, blind,
    startedBy: studio ? 'owner' as const : 'agent' as const, origin: trunc(run.origin, 200) ?? '',
    brief: trunc(studio?.direction ?? run.brief.prompt, 600) ?? '',
    models: run.seats.map((s) => s.label).sort(), seats,
    calls: seats.filter((s) => s.startedAt).length, reported: reported.length,
    inputTokens: total('inputTokens'), outputTokens: total('outputTokens'),
    noGame: extra.noGame || undefined, notListed: extra.notListed, unnamed: extra.unnamed,
  }) as CouncilRunView;
}

export function buildCouncil(game: FloorGame): { operations: HallOperation[]; used: Set<string> } {
  const out = { operations: [] as HallOperation[], used: new Set<string>() };
  const { db, id: g } = game;
  if (!hasTable(db, 'council_runs')) return out;
  const rows = db.prepare('SELECT id, origin, out_dir, state, created_at, ended_at FROM council_runs ORDER BY created_at DESC, rowid DESC').all() as Row[];
  if (!rows.length) return out;

  const root = areaRoot();
  const known = new Map<string, boolean>();
  const knownGame = (id: string) => {
    let is = known.get(id);
    if (is === undefined) known.set(id, (is = resolveGame(id).ok));
    return is;
  };
  const mine: Row[] = [];
  const nameless: Row[] = [];
  for (const r of rows) {
    const folder = gameFolderOf(r.out_dir, root);
    if (folder && game.dataIds.includes(folder)) mine.push(r);
    else if (!folder || !knownGame(folder)) nameless.push(r);
  }

  const studio = new Map<string, StudioRow>();
  if (mine.length && hasTable(db, 'studio_council_runs') && hasTable(db, 'studio_explorations')) {
    for (const s of db.prepare(`SELECT c.run_id, c.game_id, c.exploration_id, c.direction, e.dimension, e.question
      FROM studio_council_runs c LEFT JOIN studio_explorations e ON e.id = c.exploration_id
      WHERE c.game_id IN (${marks(game.dataIds)})`).all(...game.dataIds) as StudioRow[]) studio.set(s.run_id, s);
  }

  // Every working run, the newest ended ones, and the newest of each question still open to the owner.
  const listed = new Set(mine.filter((r) => OPEN.has(r.state)).map((r) => r.id));
  for (const r of mine.filter((x) => !OPEN.has(x.state)).slice(0, COUNCIL_ENDED_SHOWN)) listed.add(r.id);
  const asked = new Set<string>();
  for (const r of mine) {
    const ex = studio.get(r.id)?.exploration_id;
    if (!ex || asked.has(ex)) continue;
    asked.add(ex);
    if (db.prepare(`SELECT 1 FROM studio_explorations WHERE id = ? AND state = 'exploring'`).get(ex)) listed.add(r.id);
  }
  const working = nameless.filter((r) => OPEN.has(r.state));
  const counts = { notListed: mine.filter((r) => !listed.has(r.id)).length, unnamed: nameless.length - working.length };

  for (const r of [...mine.filter((x) => listed.has(x.id)), ...working]) {
    const run = readRun(r.id);
    if (!run) continue;
    const s = studio.get(r.id);
    const noGame = working.includes(r);
    const dim = s?.dimension ?? undefined;
    const open = OPEN.has(run.state);
    out.operations.push(HallOperationSchema.parse(compact({
      id: `${g}:council:${run.id}`, kind: 'council-run' as const, subKind: run.mode,
      title: trunc(s?.question ? `Council on: ${s.question}` : `Council run: ${run.brief.prompt.split('\n').find((l) => l.trim()) ?? run.mode}`, 140) ?? 'Council run',
      needs: 'none', lane: open ? 'agent' : undefined, open, status: run.state, at: run.createdAt, settledAt: run.endedAt,
      links: compact({ decision: dim ? decisionId(g, dim) : undefined, exploration: s?.exploration_id, area: dim?.split('.')[0] }),
      council: viewOf(run, s, { ...counts, noGame }),
      src: ['db:council'],
    })));
    out.used.add('db:council');
  }
  return out;
}
