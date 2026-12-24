/**
 * The seat adapter contract. The runner composes the full prompt (brief, judged outputs, sources)
 * in `prompts.ts`; an adapter only drives its CLI for one job and reports what came back.
 */
import type { OutputKind, Seat } from '@/lib/council/types';

/** `judge` is a text call whose answer must be the scores JSON. */
export type SeatJobKind = OutputKind | 'judge';

export interface SeatJob {
  kind: SeatJobKind;
  /** The whole prompt; it travels on stdin, never on the argument vector. */
  prompt: string;
  /** Image files the seat should look at (codex: `-i`; claude: the Read tool on their folders). */
  images?: string[];
  /** The answer must be JSON (text with a schema, and every judge job). */
  json?: boolean;
}

export interface SeatContext {
  /** The seat's own folder, `<run outDir>/<seatId>` (already created). Image and spike output land here. */
  seatDir: string;
  /** The run's outDir: returned `files` are relative to it, with forward slashes. */
  runOutDir: string;
  /** Aborting kills the child's whole process tree by its PID. */
  signal: AbortSignal;
  /** Called with each child PID as it starts. */
  onSpawn?: (pid: number) => void;
}

/** What the CLI printed, for the seat's log (`<runOutDir>/_logs/<seatId>.log`); the runner caps and writes it. */
export interface SeatTranscript {
  /** The argument vector (never the prompt: that travels on stdin). */
  argv?: readonly string[];
  stdout: string;
  stderr: string;
  code?: number | null;
}

export type SeatResult =
  | {
      ok: true;
      text?: string;
      /** The parsed answer when `job.json`. */
      json?: unknown;
      files?: string[];
      usage?: { inputTokens?: number; outputTokens?: number };
      transcript?: SeatTranscript;
    }
  | { ok: false; error: string; usage?: { inputTokens?: number; outputTokens?: number }; transcript?: SeatTranscript };

export interface SeatAdapter {
  run(seat: Seat, job: SeatJob, ctx: SeatContext): Promise<SeatResult>;
}

export type SeatAdapters = Partial<Record<Seat['cli'], SeatAdapter>>;
