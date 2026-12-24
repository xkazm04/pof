/**
 * What the Hall shows of the council, as wire types (client-safe): the facts the owner reads before a start, and one
 * run as it stands. Absent values: a key that is not known is left out, never 0.
 */
import type { OutputKind, SeatCli, SeatEffort } from '@/lib/council/types';

export type CliState = 'ready' | 'not-installed' | 'not-signed-in' | 'unknown';
export interface CliStatus {
  state: CliState;
  /** Signed in with an API key: billed per use, not from a subscription. */
  apiKey?: boolean;
}

/** What one earlier run with the same models used, in the stored units. */
export interface PastUse {
  at: string; kind: OutputKind; seats: number;
  /** How many of those seats reported tokens. */
  reported: number;
  inputTokens?: number; outputTokens?: number;
}

export interface PresetFacts {
  id: string; label: string;
  seats: { cli: SeatCli; model: string; effort?: SeatEffort; label: string }[];
  /** For each kind of result: whether this preset can make it here, and why not. */
  kinds: Record<OutputKind, { ok: boolean; why?: string }>;
  /** The newest runs with the same models that reported use, and how many such runs there are. */
  past: PastUse[]; pastRuns: number;
}

export interface CouncilFacts {
  presets: PresetFacts[];
  clis: Partial<Record<SeatCli, CliStatus>>;
  limits: { runMinutes: number; seatMinutes: Record<OutputKind, number>; atOnce: number };
}

export interface CouncilSeatView {
  /** `A`, `B`: what Stop takes. */
  label: string;
  /** Which model it is; absent while the run is blind. */
  name?: string;
  state: 'pending' | 'running' | 'done' | 'failed';
  startedAt?: string; endedAt?: string; error?: string;
  /** A file it had already written is kept, unfinished. */
  partial?: boolean;
  inputTokens?: number; outputTokens?: number;
}

export interface CouncilRunView {
  runId: string;
  state: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  mode: 'attempts' | 'judge' | 'synthesis';
  kind: OutputKind;
  blind: boolean;
  /** `owner`: started by a click in the Hall. Otherwise the agent or tool named itself `origin`. */
  startedBy: 'owner' | 'agent';
  origin: string;
  brief: string;
  /** The models in the run, in no order that says which seat is which. */
  models: string[];
  seats: CouncilSeatView[];
  /** Seats that were started (each is one CLI run), and what those that reported it used. */
  calls: number; reported: number; inputTokens?: number; outputTokens?: number;
  /** The folder names no game Poof knows. */
  noGame?: boolean;
  /** Finished runs of this game the Hall does not list, and finished runs that name no game. */
  notListed: number; unnamed: number;
}
