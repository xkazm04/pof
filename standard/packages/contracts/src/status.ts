/**
 * `pof.status-snapshot/3` - one game's project status as the Floor Plan page reads it: the meta,
 * readiness, the ten areas rolled up, every design decision with its provenance, the one thing
 * that matters most (`dominant`), the ranked open problems (`blockers`), the append-only history,
 * and a summary of the owner's inbox. The server builds it from its store; nothing here is
 * computed by a reader except ages (every time is an ISO instant, the UI turns it into "3 days ago").
 *
 * Also here: the inbox item (`InboxItemSchema`) - an owner's click in the UI, waiting for the agent.
 *
 * Absent values are OMITTED keys, never `null` or `0` (the `common.ts` rule).
 *
 * Deferred from the tested snapshot (v1 does not store them): `team`, `milestones`, `palette`,
 * per-decision `contents` (asset lists, counts, builds, budgets, checklists), `activity` (folded into
 * `history`), `viewer.lastVisitDaysAgo` (a UI-local fact), the scenario fields `tags`, `perspective`,
 * `complexity`, `mentality`, `stores`, `playtimeAi`, the day counters `day` / `launchInDays`
 * (replaced by `meta.launchAt` + `asOf`), and a blocker's `rootDimension`.
 */
import { z } from 'zod';
import { IsoTime, Slug, runParse, type ParseResult } from './common.ts';
import { DimensionId, DimensionWhoSchema } from './dimensions.ts';

export const STATUS_SNAPSHOT_FORMAT = 'pof.status-snapshot/3' as const;

/* ------------------------------------------------------------ wire values */

export const DecisionStateSchema = z.enum(['open', 'asked', 'proposed', 'confirmed', 'locked', 'evidenced', 'blocked', 'na']);
export type DecisionState = z.infer<typeof DecisionStateSchema>;

/** `decidedBy` is `you`, a person's name, or `Claude Code`. */
export const DECIDED_BY_OWNER = 'you';
export const DECIDED_BY_AGENT = 'Claude Code';
export const DecidedBySchema = z.string().min(1).max(80);

export const ProblemSeveritySchema = z.enum(['blocked', 'attention']);
export type ProblemSeverity = z.infer<typeof ProblemSeveritySchema>;

export const ProblemStatusSchema = z.enum(['open', 'fixed']);
export type ProblemStatus = z.infer<typeof ProblemStatusSchema>;

export const InboxKindSchema = z.enum(['answer', 'decide-for-me', 'move']);
export type InboxKind = z.infer<typeof InboxKindSchema>;

export const InboxStateSchema = z.enum(['pending', 'applied', 'expired', 'failed']);
export type InboxState = z.infer<typeof InboxStateSchema>;

/** An area's roll-up, first match wins: na, blocked, attention, asked, done, waiting, partial. */
export const AreaStatusSchema = z.enum(['na', 'blocked', 'attention', 'asked', 'done', 'waiting', 'partial']);
export type AreaStatus = z.infer<typeof AreaStatusSchema>;

export const HistoryKindSchema = z.enum([
  'decision-asked', 'decision-proposed', 'decision-confirmed', 'decision-changed', 'decision-locked',
  'decision-na', 'decision-blocked', 'decision-reopened', 'proven', 'evidence-added',
  'problem-opened', 'problem-fixed', 'assets-imported', 'meta-set',
  'owner-action', 'inbox-settled', 'inbox-expired',
]);
export type HistoryKind = z.infer<typeof HistoryKindSchema>;

/* ------------------------------------------------------------ ranking and readiness */

/**
 * Launch impact by problem kind, lower ranks first (the tested generator's `IMPACT`). A kind not
 * listed ranks after every listed one (`UNLISTED_PROBLEM_IMPACT`).
 */
export const PROBLEM_IMPACT: Readonly<Record<string, number>> = {
  buildfail: 0, desync: 0, endings: 1, unlicensed: 1, fps: 2, slip: 2, parry: 3, novoice: 3, offpalette: 4, trailer: 4,
};
export const UNLISTED_PROBLEM_IMPACT = 5;

export const STATUS_RANKING_RULE =
  'Blocked before needs-attention; then launch impact (builds, netcode > story reachability, rights > performance, schedule > feel, voice > art, store > any other kind); then oldest first';

/**
 * Readiness percent: `(settled + proven) / (2 x total)`, rounded half to even (the generator's
 * Python `round`, so 62.5 -> 62 and 63.5 -> 64). `total` 0 is 0.
 */
export function readinessPct(settled: number, proven: number, total: number): number {
  if (total <= 0) return 0;
  const x = (100 * (settled + proven)) / (2 * total);
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/* ------------------------------------------------------------ parts */

export const EvidenceRefSchema = z.strictObject({
  name: z.string().min(1),
  runRef: z.string().min(1).optional(),
  checked: z.string().min(1).optional(),
  passed: z.boolean(),
  at: IsoTime,
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

export const ProvenanceSchema = z.strictObject({
  decidedBy: DecidedBySchema.optional(),
  decidedAt: IsoTime.optional(),
  /** Where the decision came from: `chat`, `ui`, `design-doc`, `onboarding`, … (free text, kept as written). */
  source: z.string().min(1).optional(),
  /** The newest evidence recorded for this decision. */
  evidence: EvidenceRefSchema.optional(),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const DecisionViewSchema = z.strictObject({
  area: z.string().min(1),
  label: z.string().min(1),
  question: z.string().min(1),
  who: DimensionWhoSchema,
  state: DecisionStateSchema,
  answer: z.string().min(1).optional(),
  proposal: z.string().min(1).optional(),
  reason: z.string().min(1).optional(),
  provenance: ProvenanceSchema.optional(),
});
export type DecisionView = z.infer<typeof DecisionViewSchema>;

export const ProblemChoiceSchema = z.strictObject({ label: z.string().min(1), then: z.string().min(1) });
export type ProblemChoice = z.infer<typeof ProblemChoiceSchema>;

export const ProblemActionSchema = z.strictObject({
  who: z.string().min(1),
  what: z.string().min(1),
  needsHuman: z.boolean(),
  choices: z.array(ProblemChoiceSchema),
});
export type ProblemAction = z.infer<typeof ProblemActionSchema>;

/** An open problem as the page shows it, ranked (`rank` 1 = the most important). */
export const BlockerSchema = z.strictObject({
  id: z.string().min(1),
  rank: z.number().int().positive(),
  kind: z.string().min(1),
  dimension: DimensionId,
  area: z.string().min(1),
  severity: ProblemSeveritySchema,
  title: z.string().min(1),
  detail: z.string().min(1).optional(),
  cause: z.string().min(1).optional(),
  owner: z.string().min(1).optional(),
  openedAt: IsoTime,
  action: ProblemActionSchema.optional(),
});
export type Blocker = z.infer<typeof BlockerSchema>;

export const DominantSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('blocker'),
    dimension: DimensionId,
    title: z.string().min(1),
    detail: z.string().min(1).optional(),
    /** The problem id (`blockers[0].id`). */
    blocker: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal('question'),
    dimension: DimensionId,
    /** The decision's question. */
    title: z.string().min(1),
    proposal: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
  }),
]);
export type Dominant = z.infer<typeof DominantSchema>;

export const HistoryEntrySchema = z.strictObject({
  id: z.number().int().positive(),
  at: IsoTime,
  who: z.string().min(1),
  kind: HistoryKindSchema,
  dimension: DimensionId.optional(),
  from: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
  what: z.string().min(1),
});
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

const Count = z.number().int().nonnegative();

export const AreaRollupSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  /** Decisions in the area that apply (every state but `na`). */
  dimensions: Count,
  counts: z.strictObject({
    open: Count, asked: Count, proposed: Count, confirmed: Count, locked: Count, evidenced: Count, blocked: Count,
  }),
  status: AreaStatusSchema,
});
export type AreaRollup = z.infer<typeof AreaRollupSchema>;

export const StatusMetaSchema = z.strictObject({
  pitch: z.string().min(1).optional(),
  genre: z.string().min(1).optional(),
  engine: z.string().min(1).optional(),
  phase: z.string().min(1).optional(),
  launchAt: IsoTime.optional(),
  onboardedAt: IsoTime,
  updatedAt: IsoTime,
});
export type StatusMeta = z.infer<typeof StatusMetaSchema>;

export const ReadinessSchema = z
  .strictObject({ total: Count, settled: Count, proven: Count, pct: z.number().int().min(0).max(100) })
  .superRefine((r, ctx) => {
    if (r.settled > r.total) ctx.addIssue({ code: 'custom', path: ['settled'], message: 'settled exceeds total' });
    if (r.proven > r.settled) ctx.addIssue({ code: 'custom', path: ['proven'], message: 'proven exceeds settled' });
    if (r.pct !== readinessPct(r.settled, r.proven, r.total)) {
      ctx.addIssue({ code: 'custom', path: ['pct'], message: `pct must be readinessPct(settled, proven, total) = ${readinessPct(r.settled, r.proven, r.total)}` });
    }
  });
export type Readiness = z.infer<typeof ReadinessSchema>;

export const InboxSummarySchema = z.strictObject({
  pending: Count,
  oldestPendingAt: IsoTime.optional(),
  /** Decisions with a click still waiting for the agent (omitted when none). */
  pendingDimensions: z.array(DimensionId).min(1).optional(),
  /** Problem ids with a click still waiting for the agent (omitted when none). */
  pendingProblems: z.array(z.string().min(1)).min(1).optional(),
});
export type InboxSummary = z.infer<typeof InboxSummarySchema>;

/** Imported asset records, counted (per-asset contents are deferred). */
export const AssetSummarySchema = z.strictObject({
  total: Count,
  byStage: z.record(z.string(), Count),
  byCategory: z.record(z.string(), Count),
});
export type AssetSummary = z.infer<typeof AssetSummarySchema>;

/* ------------------------------------------------------------ the inbox item */

export const InboxItemSchema = z.strictObject({
  id: z.string().min(1),
  gameId: Slug,
  createdAt: IsoTime,
  kind: InboxKindSchema,
  dimension: DimensionId.optional(),
  problemId: z.string().min(1).optional(),
  /** What the click was and what it changed (`{ value?, choice?, from?, to?, applied }`). */
  payload: z.record(z.string(), z.unknown()),
  state: InboxStateSchema,
  expiresAt: IsoTime,
  settledAt: IsoTime.optional(),
  settledNote: z.string().min(1).optional(),
});
export type InboxItem = z.infer<typeof InboxItemSchema>;

export function parseInboxItem(input: unknown): ParseResult<InboxItem> {
  return runParse(InboxItemSchema, input);
}

/* ------------------------------------------------------------ the snapshot */

export const StatusSnapshotSchema = z
  .strictObject({
    format: z.literal(STATUS_SNAPSHOT_FORMAT),
    gameId: Slug,
    asOf: IsoTime,
    meta: StatusMetaSchema,
    readiness: ReadinessSchema,
    areas: z.array(AreaRollupSchema),
    /** Every decision of the set, keyed by dimension id, in display order (`orderedDimensions`). */
    dimensions: z.record(DimensionId, DecisionViewSchema),
    /** Absent only when nothing is open, asked or wrong. */
    dominant: DominantSchema.optional(),
    blockers: z.array(BlockerSchema),
    /** Newest first, capped (the store keeps every line). */
    history: z.array(HistoryEntrySchema),
    ranking: z.string().min(1),
    inbox: InboxSummarySchema,
    assets: AssetSummarySchema,
  })
  .superRefine((s, ctx) => {
    s.blockers.forEach((b, i) => {
      if (b.rank !== i + 1) ctx.addIssue({ code: 'custom', path: ['blockers', i, 'rank'], message: `rank must be ${i + 1} (blockers are listed in rank order)` });
    });
    if (s.dominant?.kind === 'blocker' && s.dominant.blocker !== s.blockers[0]?.id) {
      ctx.addIssue({ code: 'custom', path: ['dominant', 'blocker'], message: 'a blocker dominant must be the rank-1 blocker' });
    }
    if (s.dominant && !(s.dominant.dimension in s.dimensions)) {
      ctx.addIssue({ code: 'custom', path: ['dominant', 'dimension'], message: 'unknown dimension' });
    }
  });
export type StatusSnapshot = z.infer<typeof StatusSnapshotSchema>;

export function parseStatusSnapshot(input: unknown): ParseResult<StatusSnapshot> {
  return runParse(StatusSnapshotSchema, input);
}
