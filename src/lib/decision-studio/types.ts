/**
 * The Decision Studio: explorations of a game's design decisions through rounds of variants, answered by the
 * owner in the Floor Plan's Hall (`/decide` was deleted 2026-12-21). Metadata in Poof's DB (`src/lib/decision-studio/studioDb.ts`), media in the game's
 * file area (`~/.pof/games/<gameId>/explore/<explorationId>/<roundId>/`), never in the game repo.
 * A pick becomes the decision's answer through the owner door (`recordOwnerAction`, kind `answer`),
 * so the Floor Plan and the agent's inbox see it with no status-contract change.
 *
 * Wire types only. Absent values: optional keys are omitted, never null.
 */
import type { OutputKind } from '@/lib/council/types';

export const STUDIO_FORMAT = 'pof.studio/1' as const;

/** `exploring`: rounds open. `picked`: a variant was picked and written as the answer. `parked`: set aside. */
export type ExplorationState = 'exploring' | 'picked' | 'parked';

export interface Exploration {
  id: string;
  gameId: string;
  /** A decision id (`look.animation`). One exploration per decision at a time. */
  dimension: string;
  /** The question in plain words, as the page shows it. */
  question: string;
  state: ExplorationState;
  createdAt: string;
  updatedAt: string;
  rounds: Round[];
  /** Set when picked: the variant id written as the answer (the first of them when several were kept). */
  pickedVariantId?: string;
  /** Set when the question ended with several options kept: all of them, in order of round and label. */
  pickedVariantIds?: string[];
  /** The owner's latest exploration-level note (sent with any submit; the history is kept server-side). */
  ownerNote?: string;
}

export interface Round {
  id: string;
  explorationId: string;
  /** 1, 2, ... */
  n: number;
  /** What this round asked for (the owner's direction, or the agent's brief). */
  direction: string;
  /** The council run that produced it, when it came from the council. */
  councilRunId?: string;
  /** Who made the round: `agent`, `council`, `owner` (an override written as a variant). */
  by: 'agent' | 'council' | 'owner';
  blind: boolean;
  createdAt: string;
  variants: Variant[];
}

export type VariantVerdict = 'none' | 'keep' | 'drop';

export interface Variant {
  id: string;
  roundId: string;
  /** `A`, `B`, ... within the round. */
  label: string;
  kind: OutputKind;
  /** One line: what this variant answers. Becomes the decision's answer when picked. */
  summary: string;
  /** Longer text (trade-offs, rationale). */
  body?: string;
  /** Paths relative to the round's folder: images, or a spike's entry html first. */
  files?: string[];
  /** Who made it, hidden by the API while the round is blind and nothing is picked. */
  source?: { seat: string; model: string; effort?: string };
  verdict: VariantVerdict;
  note?: string;
  /** The agent's recommendation among the round's options (the page shows a quiet "Recommended" badge). */
  recommended?: boolean;
}

/** A request the chat agent should serve (text variants need the agent's game context). */
export interface StudioRequest {
  id: string;
  gameId: string;
  explorationId: string;
  direction: string;
  /** The kind of round the owner asked for; `handoff` = the Floor Plan hand-off, which has no exploration. Absent = open. */
  kind?: OutputKind | 'handoff';
  state: 'pending' | 'done' | 'failed';
  createdAt: string;
  note?: string;
}

/** The page's batch submit for one exploration. */
export interface StudioSubmit {
  explorationId: string;
  /** Per-variant verdicts and notes. */
  verdicts: { variantId: string; verdict: VariantVerdict; note?: string }[];
  /** At most one: the pick. */
  pickVariantId?: string;
  /** The owner's own answer instead of a pick (written as an `owner` variant, then picked). */
  override?: string;
  /** Ask for another round. `preset` = a council preset id; omitted = the chat agent serves it. */
  more?: { direction: string; preset?: string; kind?: OutputKind };
  /**
   * `'kept'` ends the question with every option of any round whose verdict is `keep`, this submit's verdicts counted
   * first. One kept is the same as picking it; none is refused. Not with a pick, an override, `more` or `park`.
   */
  finish?: 'kept';
  /** true sets an open exploration aside (`parked`), false takes it up again. Not with a pick, an override or `more`. */
  park?: boolean;
  /**
   * An exploration-level note that travels with any submit (pick, override, more, or verdicts alone): stored as the
   * exploration's `ownerNote` (latest wins, history kept). With a pick it is also appended to the decision's answer.
   */
  note?: string;
}
