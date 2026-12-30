/**
 * `FloorHall`: everything waiting for the owner in one game (prototype `data/SCHEMA-HALL.md`): decisions, Studio
 * explorations (rounds, variants), voice casting, operations, and agents. The Hall replaces `/decide`.
 *
 * Real / derived / demo: only `agents.demo` is invented and every row says `demo: true`; the measured count of working
 * agents is the real reading. A game with no decision source says so (`decisions.state = 'no-source'`), never "0".
 * A decision's answer is shown only as recorded; a proposal is a draft, not an answer.
 */
import { z } from 'zod';
import { CANDIDATE_VERDICTS, CASTING_STATES, DECISION_STATES, OPERATION_KINDS, VARIANT_VERDICTS } from '@/lib/floor/states';
import { Count, Id, JsonValueSchema, RawState, ShortText, Text } from './shared';
import { DecisionAreaSchema } from './l0';

const Open = <T extends z.ZodRawShape>(shape: T) => z.object(shape).catchall(JsonValueSchema);
const At = z.string().min(1).max(40);
const Src = z.array(Id);

export const HallOptionSchema = z.strictObject({
  label: ShortText,
  summary: Text,
  kind: ShortText.optional(),
  recommended: z.boolean().optional(),
  variantId: Id.optional(),
  /** What happens if this option is chosen. */
  then: Text.optional(),
});

export const HallDecisionSchema = Open({
  id: Id,
  dimension: Id,
  area: Id,
  areaLabel: ShortText,
  label: ShortText,
  question: Text,
  studioQuestion: Text.optional(),
  /** ask (the owner answers) / propose (an agent drafts, the owner confirms) / derive. */
  who: ShortText,
  state: z.enum(DECISION_STATES),
  stateLabel: ShortText,
  settled: z.boolean(),
  stateBasis: ShortText,
  /** The agent's draft: not an answer. */
  proposal: Text.optional(),
  answer: Text.optional(),
  answeredBy: ShortText.optional(),
  answeredAt: At.optional(),
  reason: Text.optional(),
  /** Why its checks do not let it read as proven, one sentence each (the snapshot's `unproven`). */
  unproven: z.array(Text).optional(),
  options: z.array(HallOptionSchema),
  dependsOn: z.array(Id),
  blockedBy: z.array(Id),
  unblocks: z.array(Id),
  explorationIds: z.array(Id),
  history: z.array(Open({ at: At, who: ShortText, kind: ShortText, what: Text.optional() })),
  links: Open({ area: Id.optional(), l0: z.array(Id).optional(), l0Area: z.array(Id).optional() }),
  src: Src,
});
export type HallDecision = z.infer<typeof HallDecisionSchema>;

export const HallMediaSchema = Open({
  path: z.string().min(1).max(400),
  kind: z.enum(['image', 'page-poster', 'video-poster', 'video-clip', 'audio', 'model']),
  bytes: Count,
});

export const HallVariantSchema = Open({
  id: Id,
  label: ShortText,
  kind: z.enum(['text', 'image', 'spike']),
  summary: Text.optional(),
  body: Text.optional(),
  recommended: z.boolean(),
  verdict: z.enum(VARIANT_VERDICTS),
  ownerNote: Text.optional(),
  picked: z.boolean(),
  /** Who made it, in words. Absent while a blind round keeps its makers. */
  maker: ShortText.optional(),
  files: Count.optional(),
  /** The first pictures, videos, sounds and models; `GET studio/option` has them all. */
  media: z.array(HallMediaSchema).optional(),
  /** The page of a playable option, to be framed (`?play=1`). */
  entry: z.string().min(1).max(600).optional(),
  /** `body` is only the start of the text. */
  longer: z.boolean().optional(),
  /** How many of its files can be opened, and how many can not. */
  holds: Count.optional(),
  unshown: Count.optional(),
});

export const HallRoundSchema = Open({
  id: Id,
  n: Count,
  direction: Text.optional(),
  by: ShortText,
  blind: z.boolean(),
  createdAt: At,
  variants: z.array(HallVariantSchema),
});

/** One thing the owner asked the agent for on a question ("New round", or a note with no pick). */
export const HallRequestSchema = Open({
  id: Id,
  kind: ShortText.optional(),
  state: z.enum(['pending', 'done', 'failed']),
  direction: Text,
  createdAt: At,
  settledAt: At.optional(),
  /** The agent's note from settling it. */
  agentReply: Text.optional(),
});
export type HallRequest = z.infer<typeof HallRequestSchema>;

export const HallExplorationSchema = Open({
  id: Id,
  dimension: Id,
  decisionId: Id,
  question: Text,
  state: z.enum(['exploring', 'picked', 'parked']),
  /** Derived: answered, deferred, generating, with-agent, new-round, waiting-on-you (`read/hall/explorations.ts`). */
  studioStatus: ShortText,
  pickedVariantId: Id.optional(),
  /** Several options were kept: all of them (each variant also says `picked`). */
  pickedVariantIds: z.array(Id).optional(),
  /** Picked, but the decision has been answered differently since: the current answer, none when it is open again. */
  superseded: z.strictObject({ answer: Text.optional() }).optional(),
  /** Who asked, as they named themselves. */
  openedBy: ShortText.optional(),
  ownerNote: Text.optional(),
  rounds: z.array(HallRoundSchema),
  /** Oldest first. */
  requests: z.array(HallRequestSchema),
  src: Src,
});
export type HallExploration = z.infer<typeof HallExplorationSchema>;

export const HallCandidateSchema = Open({
  voiceId: Id,
  label: ShortText,
  verdict: z.enum(CANDIDATE_VERDICTS).optional(),
  note: Text.optional(),
  description: Text.optional(),
  audio: Open({ path: z.string().min(1).max(400), seconds: z.number().optional() }).optional(),
});

export const HallVoiceSchema = Open({
  id: Id,
  characterId: Id,
  name: ShortText,
  role: Text.optional(),
  question: Text,
  /** picked = cast; temp = a stock voice stands in (not a cast); open = neither. */
  state: z.enum(CASTING_STATES),
  rounds: z.array(Open({ n: Count, status: ShortText, candidates: z.array(HallCandidateSchema) })),
  src: Src,
});
export type HallVoice = z.infer<typeof HallVoiceSchema>;

export const HallOperationSchema = Open({
  id: Id,
  kind: z.enum(OPERATION_KINDS),
  subKind: ShortText.optional(),
  title: Text,
  detail: Text.optional(),
  /** approve / choose / answer / review / acknowledge / none. */
  needs: ShortText,
  /** "you" (your move) or "agent" (the agent's move). */
  lane: ShortText.optional(),
  open: z.boolean(),
  status: RawState,
  at: At,
  settledAt: At.optional(),
  src: Src,
});
export type HallOperation = z.infer<typeof HallOperationSchema>;

export const HallDemoAgentSchema = z.strictObject({
  id: Id,
  demo: z.literal(true),
  agent: ShortText,
  role: ShortText,
  area: Id,
  task: ShortText,
  minutes: Count,
  links: Open({}).optional(),
});

export const FloorHallSchema = z.strictObject({
  gameId: Id,
  asOf: At,
  game: Open({
    title: ShortText,
    readiness: z.strictObject({ total: Count, settled: Count, proven: Count, pct: z.number() }).optional(),
    areas: z.array(DecisionAreaSchema),
    /** Present only when the game has no decision source: show that, never a 0. */
    decisions: z.strictObject({ state: z.literal('no-source'), note: Text }).optional(),
  }),
  /** The decision areas (vision, play, story, systems, look, tech, ship, rights). */
  areas: z.array(z.strictObject({ id: Id, label: ShortText, purpose: Text })),
  decisionStates: z.array(z.strictObject({ id: z.enum(DECISION_STATES), label: ShortText, meaning: Text })),
  decisions: z.array(HallDecisionSchema),
  explorations: z.array(HallExplorationSchema),
  voice: z.array(HallVoiceSchema),
  /**
   * Open story holes only the owner can close (a decision, an approval), as one line, never a Hall item: `waiting` for
   * the owner, `withAgent` already in a live thought. `only` names the one that waits. Absent: none, or no lore.
   */
  holes: z.strictObject({ waiting: Count, withAgent: Count, only: Id.optional() }).optional(),
  /** Lore is stored and can not be read, so nobody knows about holes. Absent: nothing of the kind. */
  loreUnread: z.literal(true).optional(),
  /** Lines whose recordings wait for the owner's verdict on the Voice page: one line too, never a Hall item. Absent: none. */
  takes: z.strictObject({ lines: Count }).optional(),
  operations: z.array(HallOperationSchema),
  agents: z.strictObject({
    measured: z.strictObject({ value: Count, state: z.literal('measured'), at: At.optional(), source: Text }),
    demo: z.array(HallDemoAgentSchema),
  }),
  /** Source keys used in `src[]`: a DB table, an API GET, a file, or a staging derivation. */
  sources: z.record(z.string(), Open({ kind: ShortText, ref: Text })),
});
export type FloorHall = z.infer<typeof FloorHallSchema>;
