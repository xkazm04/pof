/**
 * The council: the same brief run on several model x effort seats, for attempts, cross-judging,
 * blind comparison and synthesis. One runner serves the Decision Studio page, the chat agent
 * (pof-mcp `council` group) and skills. Wire types only; the runner is `src/lib/council/runner.ts`.
 *
 * Absent values: optional keys are omitted, never null.
 */

/** The CLI a seat drives. v1 ships `claude` and `codex`; the others are known names for later seats. */
export type SeatCli = 'claude' | 'codex' | 'grok' | 'muse' | 'agy';

export type SeatEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface Seat {
  /** Stable within a run: `s1`, `s2`, ... */
  id: string;
  cli: SeatCli;
  /** The model id the CLI takes (`claude-fable-5-2`, `gpt-6.3-astra`). */
  model: string;
  effort?: SeatEffort;
  /** Display name, e.g. "Fable 5.2 high". */
  label: string;
}

/** What a run produces per seat. */
export type OutputKind = 'text' | 'image' | 'spike';

/** `attempts`: every seat answers the brief. `judge`: every seat rates the other seats' outputs of an earlier run. `synthesis`: one seat fuses picked outputs into a new one. */
export type CouncilMode = 'attempts' | 'judge' | 'synthesis';

export interface CouncilBrief {
  /** The task, in plain words. */
  prompt: string;
  kind: OutputKind;
  /** Context files the seats may read (absolute paths inside the file area or the game folder), e.g. reference images. */
  refs?: string[];
  /** For `kind: 'text'`: a JSON-schema the answer must satisfy. */
  schema?: unknown;
  /** For `judge`: the run whose outputs are judged. For `synthesis`: the run and the output ids to fuse. */
  of?: { runId: string; outputIds?: string[] };
}

export interface CouncilRunInput {
  mode: CouncilMode;
  brief: CouncilBrief;
  seats: Seat[];
  /** Hide seat identity on outputs until `reveal` is called (the page's blind-until-pick). */
  blind?: boolean;
  /** Who asked: `studio:<explorationId>`, `mcp`, `skill:<name>`. */
  origin: string;
  /** Where outputs land (an absolute folder inside the file area). */
  outDir: string;
  /** Wall-clock cap for the whole run, ms (default 60 min). */
  timeoutMs?: number;
  /** Per-seat wall clock for this run, ms, from the moment a seat holds a slot; overrides the per-kind default (spike 40 min, others 10 min). Must not exceed the run timeout. */
  seatTimeoutMs?: number;
}

export type RunState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
/** A cancelled seat (`cancelSeat`) ends `failed` with `error: 'cancelled: <reason>'`; the rest of the run goes on. */
export type OutputState = 'pending' | 'running' | 'done' | 'failed';

export interface CouncilOutput {
  id: string;
  runId: string;
  seatId: string;
  /** Blind label `A`, `B`, ... assigned in seat order. */
  label: string;
  state: OutputState;
  kind: OutputKind;
  /** `text`: the answer. */
  text?: string;
  /** `image`: file path(s) relative to the run's outDir. `spike`: the entry html relative to outDir. */
  files?: string[];
  /** `judge` mode: the scores this seat gave, by judged output id. */
  scores?: Record<string, { score: number; reason: string }>;
  error?: string;
  /**
   * Set on a `failed` image/spike output that ended by timeout or cancel while its entry file (`image.png` /
   * `index.html`) already existed: `files` are kept, so the Studio can still land the work. Absent otherwise.
   */
  partial?: boolean;
  /** The seat's CLI transcript (stdout + stderr, capped), relative to the run's outDir: `_logs/<seatId>.log`. Outside the seat folder, so it never lands in a round. */
  log?: string;
  startedAt?: string;
  endedAt?: string;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface CouncilRun {
  id: string;
  mode: CouncilMode;
  brief: CouncilBrief;
  seats: Seat[];
  blind: boolean;
  /** Set by `reveal`. While a run is blind and not revealed, read APIs omit seat identity from outputs. */
  revealedAt?: string;
  origin: string;
  outDir: string;
  state: RunState;
  createdAt: string;
  endedAt?: string;
  outputs: CouncilOutput[];
}

/** A named seat set, e.g. "fable-high-vs-astra-xhigh". */
export interface CouncilPreset {
  id: string;
  label: string;
  seats: Omit<Seat, 'id'>[];
}
