/**
 * The council runner: one brief on several model x effort seats, for the Decision Studio page,
 * the pof-mcp `council` tools and skills alike.
 *
 *  - `startRun` validates, persists the run and one output row per seat (labels A, B, ... in seat
 *    order), then runs the seats in the background: in parallel, under the machine-wide cap of
 *    concurrent CLI children (`slots.ts`), each with its own timeout, all under the run timeout.
 *  - Reads (`getRun`, `listRuns`) strip seat identity while a run is blind and not revealed.
 *  - `cancelRun` aborts the run: every child's process tree is killed by its PID (the Bridge's
 *    `runChild` reaper) before the call returns. `cancelSeat` does the same for ONE seat (each seat
 *    has its own abort and PID set); the other seats go on.
 *  - Every seat's CLI transcript lands in `<outDir>/_logs/<seatId>.log` (`seatLog.ts`).
 *  - A spike/image seat stopped by timeout or cancel keeps its files when its entry file exists
 *    (`state: 'failed'`, `partial: true`), so the Studio can still land the work.
 *  - The job registry lives in this server process. A run still `running` in the DB with no job
 *    here was orphaned by a restart and is marked `failed` ("server restarted") on its next read;
 *    a web page or picture one of its seats had already written is kept as partial.
 *  - A folder is used by one run only: an old file in it would pass as a new result.
 *  - Every change of a seat or a run is announced to the game the run's folder belongs to (`runGame.ts`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { logger } from '@/lib/logger';
import { listGameSummaries } from '@/lib/games/gameList';
import { checkOutDir, checkRefs, fileAreaRoot } from '@/lib/council/area';
import {
  failOpenOutputs, insertRun, outDirUsed, readRun, readRuns, runOwnerPid, setRevealed, updateOutput, updateRunState, type OutputPatch,
} from '@/lib/council/councilDb';
import { SEAT_EFFORTS, SUPPORTED_CLIS, labelFor } from '@/lib/council/presets';
import { attemptJob, judgeJob, parseScores, sourceItem, synthesisJob, type SourceItem } from '@/lib/council/prompts';
import { acquireSlot, pidAlive } from '@/lib/council/slots';
import { announceRun } from '@/lib/council/runGame';
import { defaultSeatAdapters } from '@/lib/council/seats';
import { IMAGE_FILE, SPIKE_ENTRY, listOutputFiles } from '@/lib/council/seats/common';
import { finishSeatLog, noteSeatLog, seatLogRel, startSeatLog } from '@/lib/council/seatLog';
import type { SeatAdapters, SeatJob, SeatJobKind, SeatTranscript } from '@/lib/council/seats/types';
import type {
  CouncilBrief, CouncilMode, CouncilOutput, CouncilRun, CouncilRunInput, OutputKind, Seat,
} from '@/lib/council/types';
import type { Result } from '@/types/result';

// ── configuration ───────────────────────────────────────────────────────────────────────────────

const MODES: readonly CouncilMode[] = ['attempts', 'judge', 'synthesis'];
const KINDS: readonly OutputKind[] = ['text', 'image', 'spike'];
export const MAX_SEATS = 6;
export const DEFAULT_RUN_TIMEOUT_MS = 60 * 60 * 1000;
export const MAX_RUN_TIMEOUT_MS = 2 * 60 * 60 * 1000;
export const MIN_RUN_TIMEOUT_MS = 1000;
export const MIN_SEAT_TIMEOUT_MS = 1000;
/** Per-seat wall clock, from the moment the seat holds a slot. `CouncilRunInput.seatTimeoutMs` overrides it for one run. */
export const SEAT_TIMEOUT_MS: Record<SeatJobKind, number> = {
  text: 10 * 60 * 1000,
  judge: 10 * 60 * 1000,
  image: 10 * 60 * 1000,
  spike: 40 * 60 * 1000,
};
export const DEFAULT_CANCEL_REASON = 'cancelled by the operator';
const MAX_REASON = 200;
/** Model ids reach a shell command line on Windows: a strict charset, no quoting games. */
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._\-[\]]{0,79}$/;
const SEAT_ID = /^[a-z0-9][a-z0-9-]{0,15}$/;
/** Characters cmd.exe treats specially even inside quotes; refused in any path that reaches a command line. */
const SHELL_UNSAFE_PATH = /["%!^&|<>]/;

export interface RunnerDeps {
  adapters?: SeatAdapters;
  /** The file area root `outDir` must live under. Default `fileAreaRoot()`. */
  areaRoot?: string;
  /** Roots a ref may live under, besides the file area. Default: every known game folder. */
  refRoots?: () => string[];
  slotDir?: string;
  slots?: number;
  seatTimeoutMs?: Partial<Record<SeatJobKind, number>>;
}

let deps: RunnerDeps = {};

/** Replace the runner's dependencies (tests inject fake adapters, a temp slot dir and area root). */
export function configureCouncilRunner(next: RunnerDeps): void {
  deps = { ...next };
}

function adapters(): SeatAdapters {
  return deps.adapters ?? defaultSeatAdapters();
}

function knownGameRoots(): string[] {
  try {
    return listGameSummaries().flatMap((g) => (g.root ? [g.root] : []));
  } catch (e) {
    logger.warn('council: could not list game folders for ref checks', e);
    return [];
  }
}

// ── the job registry (this process) ─────────────────────────────────────────────────────────────

/** One seat of a live run: its own abort (per-seat cancel and timeout), its own child PIDs. */
interface LiveSeat {
  controller: AbortController;
  pids: Set<number>;
  /** Set by `cancelSeat`. */
  cancelReason?: string;
  /** Settles when the seat's output row is final. */
  done: Promise<void>;
}

interface ActiveRun {
  controller: AbortController;
  /** Every child PID of the run (all seats). */
  pids: Set<number>;
  seats: Map<string, LiveSeat>;
  reason?: 'cancelled' | 'timeout';
  timeoutMs: number;
  done: Promise<void>;
}

const REGISTRY_KEY = '__poofCouncilRuns';
function registry(): Map<string, ActiveRun> {
  const g = globalThis as unknown as Record<string, Map<string, ActiveRun> | undefined>;
  if (!g[REGISTRY_KEY]) g[REGISTRY_KEY] = new Map();
  return g[REGISTRY_KEY];
}

// ── validation ──────────────────────────────────────────────────────────────────────────────────

function isObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function checkSeats(raw: unknown): Result<Seat[], string> {
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, error: 'seats must be a non-empty array' };
  if (raw.length > MAX_SEATS) return { ok: false, error: `at most ${MAX_SEATS} seats per run` };
  const seats: Seat[] = [];
  const ids = new Set<string>();
  for (const s of raw) {
    if (!isObj(s)) return { ok: false, error: 'every seat must be an object { id, cli, model, effort?, label }' };
    const { id, cli, model, effort, label } = s;
    if (typeof id !== 'string' || !SEAT_ID.test(id)) return { ok: false, error: `seat id "${String(id)}" must be a short slug like "s1"` };
    if (ids.has(id)) return { ok: false, error: `seat id "${id}" is used twice` };
    ids.add(id);
    if (!SUPPORTED_CLIS.includes(cli as Seat['cli'])) return { ok: false, error: `seat ${id}: cli "${String(cli)}" is not supported yet (v1: ${SUPPORTED_CLIS.join(', ')})` };
    if (typeof model !== 'string' || !MODEL_ID.test(model)) return { ok: false, error: `seat ${id}: model "${String(model)}" is not a model id` };
    if (effort !== undefined && !SEAT_EFFORTS.includes(effort as Seat['effort'] & string)) {
      return { ok: false, error: `seat ${id}: effort must be one of ${SEAT_EFFORTS.join(', ')}` };
    }
    if (typeof label !== 'string' || label.trim() === '' || label.length > 80) return { ok: false, error: `seat ${id}: label (1-80 characters) is required` };
    seats.push({ id, cli: cli as Seat['cli'], model, ...(effort !== undefined ? { effort: effort as Seat['effort'] } : {}), label });
  }
  return { ok: true, data: seats };
}

interface Plan {
  input: CouncilRunInput;
  /** The seats that get an output row (synthesis: the first seat only). */
  working: Seat[];
  /** judge / synthesis: the run being judged or fused, and the outputs in play. */
  source?: { run: CouncilRun; outputs: CouncilOutput[] };
}

function checkInput(raw: unknown): Result<Plan, string> {
  if (!isObj(raw)) return { ok: false, error: 'body must be a council run input object' };
  const mode = raw.mode as CouncilMode;
  if (!MODES.includes(mode)) return { ok: false, error: `mode must be one of ${MODES.join(', ')}` };
  const b = raw.brief;
  if (!isObj(b)) return { ok: false, error: 'brief must be an object { prompt, kind, refs?, schema?, of? }' };
  if (typeof b.prompt !== 'string' || (mode !== 'judge' && b.prompt.trim() === '')) return { ok: false, error: 'brief.prompt (the task in plain words) is required' };
  if (!KINDS.includes(b.kind as OutputKind)) return { ok: false, error: `brief.kind must be one of ${KINDS.join(', ')}` };
  const seats = checkSeats(raw.seats);
  if (!seats.ok) return seats;
  if (typeof raw.origin !== 'string' || raw.origin.trim() === '' || raw.origin.length > 200) return { ok: false, error: 'origin (who asked: studio:<id>, mcp, skill:<name>) is required' };
  const area = deps.areaRoot ?? fileAreaRoot();
  const outDir = checkOutDir(raw.outDir, area);
  if (!outDir.ok) return outDir;
  if (SHELL_UNSAFE_PATH.test(outDir.data)) return { ok: false, error: 'outDir may not contain any of " % ! ^ & | < >' };
  const refs = checkRefs(b.refs, [area, ...(deps.refRoots ?? knownGameRoots)()]);
  if (!refs.ok) return refs;
  if (refs.data.some((r) => SHELL_UNSAFE_PATH.test(r))) return { ok: false, error: 'brief.refs may not contain any of " % ! ^ & | < >' };
  let timeoutMs = DEFAULT_RUN_TIMEOUT_MS;
  if (raw.timeoutMs !== undefined) {
    if (typeof raw.timeoutMs !== 'number' || !Number.isFinite(raw.timeoutMs) || raw.timeoutMs < MIN_RUN_TIMEOUT_MS || raw.timeoutMs > MAX_RUN_TIMEOUT_MS) {
      return { ok: false, error: `timeoutMs must be ${MIN_RUN_TIMEOUT_MS}..${MAX_RUN_TIMEOUT_MS}` };
    }
    timeoutMs = raw.timeoutMs;
  }
  let seatTimeoutMs: number | undefined;
  if (raw.seatTimeoutMs !== undefined) {
    const s = raw.seatTimeoutMs;
    if (typeof s !== 'number' || !Number.isFinite(s) || s < MIN_SEAT_TIMEOUT_MS) return { ok: false, error: `seatTimeoutMs must be a number of ms, at least ${MIN_SEAT_TIMEOUT_MS}` };
    if (s > timeoutMs) return { ok: false, error: `seatTimeoutMs (${s}) may not exceed the run timeout (${timeoutMs} ms)` };
    seatTimeoutMs = s;
  }
  const brief: CouncilBrief = {
    prompt: b.prompt,
    kind: b.kind as OutputKind,
    ...(refs.data.length ? { refs: refs.data } : {}),
    ...(b.schema !== undefined ? { schema: b.schema } : {}),
  };
  let source: Plan['source'];
  if (mode === 'judge' || mode === 'synthesis') {
    const of = b.of;
    if (!isObj(of) || typeof of.runId !== 'string') return { ok: false, error: `brief.of.runId (the run to ${mode === 'judge' ? 'judge' : 'fuse'}) is required for ${mode}` };
    const src = readRun(of.runId);
    if (!src) return { ok: false, error: `brief.of.runId: no council run ${of.runId}` };
    const done = src.outputs.filter((o) => o.state === 'done');
    let picked = done;
    if (of.outputIds !== undefined) {
      if (!Array.isArray(of.outputIds) || of.outputIds.some((x) => typeof x !== 'string')) return { ok: false, error: 'brief.of.outputIds must be an array of output ids' };
      const ids = of.outputIds as string[];
      const missing = ids.filter((id) => !done.some((o) => o.id === id));
      if (missing.length) return { ok: false, error: `brief.of.outputIds: not finished outputs of run ${src.id}: ${missing.join(', ')}` };
      picked = done.filter((o) => ids.includes(o.id));
    }
    if (picked.length === 0) return { ok: false, error: `run ${src.id} has no finished outputs to ${mode === 'judge' ? 'judge' : 'fuse'}` };
    brief.of = { runId: src.id, ...(of.outputIds !== undefined ? { outputIds: picked.map((o) => o.id) } : {}) };
    source = { run: src, outputs: picked };
  } else if (b.of !== undefined) {
    return { ok: false, error: 'brief.of is only for judge and synthesis runs' };
  }
  const input: CouncilRunInput = {
    mode, brief, seats: seats.data, blind: raw.blind === true, origin: raw.origin, outDir: outDir.data, timeoutMs,
    ...(seatTimeoutMs !== undefined ? { seatTimeoutMs } : {}),
  };
  const working = mode === 'synthesis' ? [seats.data[0]] : seats.data;
  if (brief.kind === 'image' && mode !== 'judge' && working.some((s) => s.cli === 'claude')) {
    return { ok: false, error: `${NO_CLAUDE_IMAGES} Give an image brief codex seats only.` };
  }
  // An old file in the folder would be listed as what this run made.
  if (outDirUsed(outDir.data) || working.some((s) => hasFiles(path.join(outDir.data, s.id)))) {
    return { ok: false, error: `outDir ${outDir.data} was already used by a council run; give a fresh folder` };
  }
  return { ok: true, data: { input, working, ...(source ? { source } : {}) } };
}

export const NO_CLAUDE_IMAGES = 'A claude seat cannot make images (Claude Code has no image-generation tool).';

function hasFiles(dir: string): boolean {
  try {
    return fs.readdirSync(dir).length > 0;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== 'ENOENT';
  }
}

// ── jobs ─────────────────────────────────────────────────────────────────────────────────────────

/** Same model, same CLI: a seat's own work, whatever the effort. */
function sameModel(a: Pick<Seat, 'cli' | 'model'>, b: Pick<Seat, 'cli' | 'model'>): boolean {
  return a.cli === b.cli && a.model === b.model;
}

/** The outputs a judge seat may see: never one its own model made. Exported for tests. */
export function judgedFor(seat: Seat, source: { run: CouncilRun; outputs: CouncilOutput[] }): CouncilOutput[] {
  return source.outputs.filter((o) => {
    const maker = source.run.seats.find((s) => s.id === o.seatId);
    return !maker || !sameModel(maker, seat);
  });
}

function jobFor(plan: Plan, seat: Seat): { job: SeatJob; judged?: SourceItem[] } | { error: string } {
  const { input, source } = plan;
  if (input.mode === 'attempts') return { job: attemptJob(input.brief) };
  if (!source) return { error: 'internal: no source run' };
  if (input.mode === 'judge') {
    const items = judgedFor(seat, source).map((o) => sourceItem(o, source.run.outDir));
    if (items.length === 0) return { error: 'nothing to judge: every output of that run was made by this seat\'s own model' };
    return { job: judgeJob(input.brief, source.run.brief, items), judged: items };
  }
  return { job: synthesisJob(input.brief, source.run.brief, source.outputs.map((o) => sourceItem(o, source.run.outDir))) };
}

function nowIso(): string {
  return new Date().toISOString();
}

/** A stopped spike/image seat's work so far: its files when the entry file exists, else undefined. */
function partialFiles(kind: SeatJobKind, seatDir: string, runOutDir: string): string[] | undefined {
  if (kind === 'spike' && fs.existsSync(path.join(seatDir, SPIKE_ENTRY))) return listOutputFiles(seatDir, runOutDir, SPIKE_ENTRY);
  if (kind === 'image' && fs.existsSync(path.join(seatDir, IMAGE_FILE))) {
    return [path.relative(runOutDir, path.join(seatDir, IMAGE_FILE)).split(path.sep).join('/')];
  }
  return undefined;
}

async function runSeat(plan: Plan, run: CouncilRun, output: CouncilOutput, seat: Seat, active: ActiveRun, live: LiveSeat): Promise<void> {
  const outDir = run.outDir;
  const planned = jobFor(plan, seat);
  startSeatLog(outDir, seat, 'error' in planned ? plan.input.brief.kind : planned.job.kind, nowIso());
  updateOutput(output.id, { log: seatLogRel(seat.id) });
  let transcript: SeatTranscript | undefined;
  const fail = (patch: OutputPatch & { error: string }): void => {
    const end = nowIso();
    updateOutput(output.id, { ...patch, state: 'failed', endedAt: end });
    announceRun(outDir, deps.areaRoot);
    finishSeatLog(outDir, seat.id, transcript, `failed: ${patch.error}${patch.partial ? ' (partial output kept)' : ''}`, end);
  };
  const succeed = (patch: OutputPatch): void => {
    const end = nowIso();
    updateOutput(output.id, { ...patch, state: 'done', endedAt: end });
    announceRun(outDir, deps.areaRoot);
    finishSeatLog(outDir, seat.id, transcript, 'done', end);
  };
  if ('error' in planned) {
    fail({ error: planned.error });
    return;
  }
  const adapter = adapters()[seat.cli];
  if (!adapter) {
    fail({ error: `no adapter for cli ${seat.cli}` });
    return;
  }
  const kind = planned.job.kind;
  const seatCtl = live.controller;
  const onRunAbort = (): void => seatCtl.abort();
  active.controller.signal.addEventListener('abort', onRunAbort, { once: true });
  if (active.controller.signal.aborted) seatCtl.abort();
  const seatMs = plan.input.seatTimeoutMs ?? deps.seatTimeoutMs?.[kind] ?? SEAT_TIMEOUT_MS[kind];
  const seatDir = path.join(outDir, seat.id);
  let seatTimedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let release: (() => void) | undefined;
  const stopReason = (): string => {
    if (live.cancelReason !== undefined) return `cancelled: ${live.cancelReason}`;
    if (seatTimedOut) return `seat timed out after ${Math.round(seatMs / 1000)} s`;
    return abortReason(active);
  };
  /** Stopped by cancel or a timeout: keep a spike/image seat's work so far when its entry file exists. */
  const failStopped = (): void => {
    const files = partialFiles(kind, seatDir, outDir);
    fail({ error: stopReason(), ...(files ? { files, partial: true } : {}) });
  };
  try {
    if (seatCtl.signal.aborted) {
      failStopped(); // cancelled before it began: it never starts
      return;
    }
    release = await acquireSlot(seatCtl.signal, { ...(deps.slotDir ? { dir: deps.slotDir } : {}), ...(deps.slots ? { slots: deps.slots } : {}) });
    if (seatCtl.signal.aborted) {
      failStopped();
      return;
    }
    timer = setTimeout(() => {
      seatTimedOut = true;
      seatCtl.abort();
    }, seatMs);
    fs.mkdirSync(seatDir, { recursive: true });
    const startedAt = nowIso();
    noteSeatLog(outDir, seat.id, `started ${startedAt} (holds a slot; seat timeout ${Math.round(seatMs / 1000)} s)`);
    updateOutput(output.id, { state: 'running', startedAt });
    announceRun(outDir, deps.areaRoot);
    const r = await adapter.run(seat, planned.job, {
      seatDir,
      runOutDir: outDir,
      signal: seatCtl.signal,
      onSpawn: (pid) => {
        active.pids.add(pid);
        live.pids.add(pid);
        noteSeatLog(outDir, seat.id, `child pid ${pid}`);
      },
    });
    transcript = r.transcript;
    if (seatCtl.signal.aborted) {
      failStopped();
      return;
    }
    if (!r.ok) {
      // A CLI that ended in an error may have written its file first: it is kept, named unfinished.
      const files = partialFiles(kind, seatDir, outDir);
      fail({ error: r.error, ...(r.usage ? { usage: r.usage } : {}), ...(files ? { files, partial: true } : {}) });
      return;
    }
    if (planned.judged) {
      const scores = parseScores(r.json, planned.judged.map((j) => j.id));
      if (!scores.ok) {
        fail({ error: scores.error, ...(r.text !== undefined ? { text: r.text } : {}) });
        return;
      }
      succeed({ scores: scores.data, ...(r.usage ? { usage: r.usage } : {}) });
      return;
    }
    succeed({
      ...(r.text !== undefined ? { text: r.text } : {}),
      ...(r.files ? { files: r.files } : {}),
      ...(r.usage ? { usage: r.usage } : {}),
    });
  } catch (e) {
    if (seatCtl.signal.aborted) failStopped();
    else fail({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    if (timer) clearTimeout(timer);
    release?.();
    active.controller.signal.removeEventListener('abort', onRunAbort);
  }
}

function abortReason(active: ActiveRun): string {
  return active.reason === 'timeout' ? `run timed out after ${Math.round(active.timeoutMs / 1000)} s` : 'cancelled';
}

async function execute(plan: Plan, run: CouncilRun, active: ActiveRun): Promise<void> {
  const timer = setTimeout(() => {
    active.reason = 'timeout';
    active.controller.abort();
  }, active.timeoutMs);
  try {
    // Every seat's `done` is assigned synchronously here, before any await: `cancelSeat` can wait on it at once.
    await Promise.all(run.outputs.map((o) => {
      const seat = run.seats.find((s) => s.id === o.seatId) as Seat;
      const live = active.seats.get(seat.id) as LiveSeat;
      live.done = runSeat(plan, run, o, seat, active, live).catch((e) => logger.error(`council seat ${seat.id} crashed`, e));
      return live.done;
    }));
  } catch (e) {
    logger.error('council run crashed', e);
  } finally {
    clearTimeout(timer);
  }
  const end = nowIso();
  if (active.reason === 'cancelled') {
    failOpenOutputs(run.id, 'cancelled', end);
    updateRunState(run.id, 'cancelled', end);
  } else if (active.reason === 'timeout') {
    failOpenOutputs(run.id, abortReason(active), end);
    updateRunState(run.id, 'failed', end);
  } else {
    const after = readRun(run.id);
    const anyDone = after?.outputs.some((o) => o.state === 'done') ?? false;
    failOpenOutputs(run.id, 'the seat never finished', end);
    updateRunState(run.id, anyDone ? 'done' : 'failed', end);
  }
  announceRun(run.outDir, deps.areaRoot);
}

// ── the read path ────────────────────────────────────────────────────────────────────────────────

/**
 * True when a run is being worked on by another live server on this database. A run can last `MAX_RUN_TIMEOUT_MS` at
 * most, so past that a process id that looks alive is one used again by something else.
 */
function ownedElsewhere(run: CouncilRun): boolean {
  if ((run.state !== 'running' && run.state !== 'queued') || registry().has(run.id)) return false;
  const pid = runOwnerPid(run.id);
  return pid !== null && pid !== process.pid && Date.now() - Date.parse(run.createdAt) < MAX_RUN_TIMEOUT_MS + 60_000 && pidAlive(pid);
}

/** A run still `running` in the DB with no job in this process, nor in another live server, was orphaned by a restart. */
function settleOrphan(run: CouncilRun): CouncilRun {
  if ((run.state !== 'running' && run.state !== 'queued') || registry().has(run.id) || ownedElsewhere(run)) return run;
  const end = nowIso();
  // What an open seat had already written stays, named unfinished (judge seats write no files).
  for (const o of run.outputs) {
    if (run.mode === 'judge' || (o.state !== 'running' && o.state !== 'pending') || !o.seatId) continue;
    const files = partialFiles(o.kind, path.join(run.outDir, o.seatId), run.outDir);
    if (files) updateOutput(o.id, { files, partial: true });
  }
  failOpenOutputs(run.id, 'server restarted', end);
  updateRunState(run.id, 'failed', end);
  announceRun(run.outDir, deps.areaRoot);
  return readRun(run.id) ?? run;
}

/** Words that name a model or its maker: an error text says them though no seat is named. */
const MAKER_WORDS = /\b(claude|codex|anthropic|openai|chatgpt|gpt)\b/gi;

function scrub(text: string, seats: readonly Seat[]): string {
  let out = text;
  for (const s of seats) for (const word of [s.model, s.label]) if (word) out = out.split(word).join('<seat>');
  return out.replace(MAKER_WORDS, '<seat>');
}

/** The run as a reader may see it: while blind and not revealed, no seat identity at all. */
export function presentRun(run: CouncilRun, reveal = false): CouncilRun {
  if (!run.blind || run.revealedAt !== undefined || reveal) return run;
  return {
    ...run,
    seats: [],
    // `log` is dropped too: the transcript names the model.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructured to OMIT the key
    outputs: run.outputs.map(({ log: _log, ...o }) => ({ ...o, seatId: '', ...(o.error !== undefined ? { error: scrub(o.error, run.seats) } : {}) })),
  };
}

// ── public API ───────────────────────────────────────────────────────────────────────────────────

/** A refused `startRun` input (bad shape, outDir outside the file area, unknown source run, ...). */
export class CouncilInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CouncilInputError';
  }
}

/** Validate, persist and start a run. Answers at once with the run (`running`, outputs `pending`); throws `CouncilInputError` on a refused input. */
export function startRun(input: CouncilRunInput): CouncilRun {
  const r = tryStartRun(input);
  if (!r.ok) throw new CouncilInputError(r.error);
  return r.data;
}

/** `startRun` for untrusted input (the API): a refusal comes back as the error, never thrown. */
export function tryStartRun(raw: unknown): Result<CouncilRun, string> {
  const checked = checkInput(raw);
  if (!checked.ok) return checked;
  const plan = checked.data;
  const { input } = plan;
  const run: CouncilRun = {
    id: `cr-${randomUUID()}`,
    mode: input.mode,
    brief: input.brief,
    seats: input.seats,
    blind: input.blind === true,
    origin: input.origin,
    outDir: input.outDir,
    state: 'running',
    createdAt: nowIso(),
    outputs: plan.working.map((seat, i) => ({
      id: `co-${randomUUID()}`, runId: '', seatId: seat.id, label: labelFor(i), state: 'pending', kind: input.brief.kind,
    })),
  };
  run.outputs = run.outputs.map((o) => ({ ...o, runId: run.id }));
  try {
    fs.mkdirSync(run.outDir, { recursive: true });
  } catch (e) {
    return { ok: false, error: `could not create outDir ${run.outDir}: ${(e as Error).message}` };
  }
  insertRun(run);
  const active: ActiveRun = {
    controller: new AbortController(),
    pids: new Set(),
    seats: new Map(plan.working.map((s) => [s.id, { controller: new AbortController(), pids: new Set<number>(), done: Promise.resolve() }])),
    timeoutMs: input.timeoutMs ?? DEFAULT_RUN_TIMEOUT_MS,
    done: Promise.resolve(),
  };
  registry().set(run.id, active);
  active.done = execute(plan, run, active)
    .catch((e) => logger.error('council run failed to settle', e))
    .finally(() => registry().delete(run.id));
  return { ok: true, data: presentRun(readRun(run.id) ?? run) };
}

/** One run. `reveal: true` is for server-side callers that store identity themselves (the Studio). */
export function getRun(id: string, opts: { reveal?: boolean } = {}): CouncilRun | undefined {
  const run = readRun(id);
  return run ? presentRun(settleOrphan(run), opts.reveal === true) : undefined;
}

export function listRuns(opts: { origin?: string; limit?: number } = {}): CouncilRun[] {
  return readRuns(opts).map((r) => presentRun(settleOrphan(r)));
}

/** Cancel a live run: kills every child by PID and waits for the kills. A finished run is returned unchanged. */
export async function cancelRun(id: string): Promise<Result<CouncilRun, string>> {
  const active = registry().get(id);
  if (active) {
    active.reason = 'cancelled';
    active.controller.abort();
    await active.done;
  }
  const run = getRun(id);
  if (run && ownedElsewhere(run)) return { ok: false, error: `council run ${id} is worked on by another Poof server on this machine; cancel it there` };
  return run ? { ok: true, data: run } : { ok: false, error: `no council run ${id}` };
}

/**
 * Cancel ONE seat of a live run (the owner descopes it); the other seats go on and the run ends `done` or
 * `failed` by them. A pending seat never starts; a running seat's children are killed by their own PIDs (the
 * seat's abort reaches `runChild`'s reaper) before this answers. The output ends `failed` with
 * `error: 'cancelled: <reason>'`, keeping a spike/image seat's work so far as a `partial` output.
 * `seat` is the seat id (`s2`) or the output's label (`B`, for blind runs). A seat that already finished, or a
 * run that is no longer live, is answered unchanged.
 */
export async function cancelSeat(runId: string, seat: string, reason?: string): Promise<Result<CouncilRun, string>> {
  const why = (reason ?? '').trim().slice(0, MAX_REASON) || DEFAULT_CANCEL_REASON;
  const stored = readRun(runId);
  if (!stored) return { ok: false, error: `no council run ${runId}` };
  const output = stored.outputs.find((o) => o.seatId === seat) ?? stored.outputs.find((o) => o.label === seat);
  if (!output) return { ok: false, error: `council run ${runId} has no seat or output label "${seat}"` };
  const live = registry().get(runId)?.seats.get(output.seatId);
  if (live && (output.state === 'pending' || output.state === 'running')) {
    live.cancelReason ??= why;
    live.controller.abort();
    await live.done;
  }
  const run = getRun(runId);
  return run ? { ok: true, data: run } : { ok: false, error: `no council run ${runId}` };
}

/** The PIDs one seat of a live run has spawned (for diagnostics and tests). */
export function seatPids(runId: string, seatId: string): number[] {
  return [...(registry().get(runId)?.seats.get(seatId)?.pids ?? [])];
}

/** Lift the blind: seat identity shows on every later read. */
export function revealRun(id: string): Result<CouncilRun, string> {
  if (!readRun(id)) return { ok: false, error: `no council run ${id}` };
  setRevealed(id, nowIso());
  return { ok: true, data: getRun(id) as CouncilRun };
}

/** Resolves when the run's job has settled (immediately if it is not live here). */
export async function waitForRun(id: string): Promise<CouncilRun | undefined> {
  await registry().get(id)?.done;
  return getRun(id, { reveal: true });
}

/** The PIDs a live run has spawned (for diagnostics and tests). */
export function runPids(id: string): number[] {
  return [...(registry().get(id)?.pids ?? [])];
}
