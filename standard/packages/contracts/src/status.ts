/**
 * `pof.status-snapshot/4` - one game's project status as the Floor Plan page reads it: the meta,
 * readiness, the eight areas rolled up, every design decision with its provenance, the one thing
 * that matters most (`dominant`), the ranked open problems (`blockers`), the append-only history,
 * and a summary of the owner's inbox. The server builds it from its store; nothing here is
 * computed by a reader except ages (every time is an ISO instant, the UI turns it into "3 days ago").
 *
 * Also here: the inbox item (`InboxItemSchema`) - an owner's click in the UI, waiting for the agent - and the
 * views (`StatusViewSchema`): what the agent wants a room and the centre hall to show for an area or a decision,
 * as typed blocks Poof draws (a key figure, a checklist, a story spine, images, cast cards, bars, swatches).
 *
 * /4 (2026-12-17) over /3: eight areas (`dimensions.ts` `DIMENSION_RENAMES`), `views`, and `meta.launchLabel` +
 * `meta.milestones`. Added within /4 (2026-12-19, optional keys): `production` and `work` (`production.ts`).
 *
 * Absent values are OMITTED keys, never `null` or `0` (the `common.ts` rule).
 *
 * Deferred from the tested snapshot (v1 does not store them): `team`, `milestones`, `palette`,
 * per-decision `contents` (asset lists, counts, builds, budgets, checklists), `activity` (folded into
 * `history`), `viewer.lastVisitDaysAgo` (a UI-local fact), the scenario fields `tags`, `perspective`,
 * `complexity`, `mentality`, `stores`, `playtimeAi`, the day counters `day` / `launchInDays`
 * (replaced by `meta.launchAt` + `asOf`), and a blocker's `rootDimension`. Per-decision `contents` arrive as views.
 */
import { z } from 'zod';
import { IsoTime, Slug, runParse, type ParseResult } from './common.ts';
import { DimensionId, DimensionWhoSchema } from './dimensions.ts';
import { ProductionSchema, ViewImageRefSchema, WorkRunSchema } from './production.ts';
import { ThoughtSchema } from './dispatch.ts';

export const STATUS_SNAPSHOT_FORMAT = 'pof.status-snapshot/4' as const;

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

/**
 * `recheck` and `reviewed` answer a failed check (`payload.gate` names it). `thought`: something happened on a thought
 * the owner's session works (`ThoughtClickSchema`, `dispatch.ts`). `voice`: what the owner did with the game's voices
 * (`VoiceClickSchema`, `voiceClick.ts`). The others answer a decision or a problem.
 */
export const InboxKindSchema = z.enum(['answer', 'decide-for-me', 'move', 'recheck', 'reviewed', 'thought', 'voice']);
export type InboxKind = z.infer<typeof InboxKindSchema>;

export const InboxStateSchema = z.enum(['pending', 'applied', 'expired', 'failed']);
export type InboxState = z.infer<typeof InboxStateSchema>;

/** An area's roll-up, first match wins: na, blocked, attention, asked, done, waiting, partial. */
export const AreaStatusSchema = z.enum(['na', 'blocked', 'attention', 'asked', 'done', 'waiting', 'partial']);
export type AreaStatus = z.infer<typeof AreaStatusSchema>;

export const HistoryKindSchema = z.enum([
  'decision-asked', 'decision-proposed', 'decision-confirmed', 'decision-changed', 'decision-locked',
  'decision-na', 'decision-blocked', 'decision-reopened', 'proven', 'evidence-added',
  'problem-opened', 'problem-fixed', 'assets-imported', 'meta-set', 'view-set',
  'owner-action', 'inbox-settled', 'inbox-expired', 'production-set', 'work-logged',
  'thought-sent', 'thought-part', 'thought-reviewed', 'thought-ended',
  'structure-set', 'lore-set', 'survey-set', 'records-set', 'records-removed', 'rules-set', 'rules-removed', 'rule-departed', 'net-looked',
  'canon-set', 'canon-removed', 'canon-carried',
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
  /** Whether the file `runRef` names is still what it was when the check was written: a second answer, apart from `passed`. */
  content: z.strictObject({ state: z.enum(['unchanged', 'changed', 'missing', 'not-known', 'too-large']), words: z.string().min(1) }).optional(),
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
  /** Why the checks do not let it read as proven, one plain sentence each (a failing check). Absent: nothing stands against it. */
  unproven: z.array(z.string().min(1)).min(1).optional(),
  /** The names of its checks whose newest result fails. Absent: none, or the decision is not needed. */
  failing: z.array(z.string().min(1)).min(1).optional(),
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

/** A calendar date, `YYYY-MM-DD` (a milestone is a day, not an instant). */
export const DateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date: YYYY-MM-DD');

export const MilestoneSchema = z.strictObject({
  label: z.string().min(1).max(80),
  date: DateOnly,
  done: z.boolean().optional(),
});
export type Milestone = z.infer<typeof MilestoneSchema>;

export const StatusMetaSchema = z.strictObject({
  pitch: z.string().min(1).optional(),
  genre: z.string().min(1).optional(),
  engine: z.string().min(1).optional(),
  phase: z.string().min(1).optional(),
  launchAt: IsoTime.optional(),
  /** What `launchAt` is: "Steam Next Fest", "Release", "Demo". */
  launchLabel: z.string().min(1).max(60).optional(),
  /** The steps to launch, in date order (at most 8). */
  milestones: z.array(MilestoneSchema).min(1).max(8).optional(),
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
  /**
   * Of `total`: files that were there and are in neither folder now; files never found in either; and files nothing can
   * be said about because the game's folder can not be reached. The tallies leave out the first two. Omitted when none.
   */
  gone: Count.optional(),
  inNeither: Count.optional(),
  notKnown: Count.optional(),
});
export type AssetSummary = z.infer<typeof AssetSummarySchema>;

/* ------------------------------------------------------------ views: what a room and the hall show */

/**
 * The state of one item inside a block (a checklist line, a story stop, a chip, a card). Poof draws each the same
 * way everywhere: `done` solid tick, `partial` half, `todo` empty, `failing` red, `decided` settled but not built,
 * `missing` a dashed gap that is itself the content ("No portrait yet"), `info` neutral.
 */
export const ViewItemStateSchema = z.enum(['done', 'partial', 'todo', 'failing', 'decided', 'missing', 'info']);
export type ViewItemState = z.infer<typeof ViewItemStateSchema>;

const Short = (max: number) => z.string().min(1).max(max);
/** `ViewImageRefSchema` lives in `production.ts` (the production's portraits use it too). */

const Title = Short(80).optional();

export const ViewBlockSchema = z.discriminatedUnion('type', [
  /** The one number a room is about: "5/10 ready", "2,115 assets", "179 days". */
  z.strictObject({ type: z.literal('figure'), value: Short(24), unit: Short(40).optional(), label: Short(80).optional() }),
  z.strictObject({ type: z.literal('text'), text: Short(600), quote: z.boolean().optional() }),
  z.strictObject({ type: z.literal('facts'), title: Title, rows: z.array(z.strictObject({ label: Short(40), value: Short(200) })).min(1).max(12) }),
  z.strictObject({ type: z.literal('chips'), title: Title, items: z.array(z.strictObject({ label: Short(60), state: ViewItemStateSchema.optional() })).min(1).max(24) }),
  /** A loop (`cycle`) or a route (`spine`): a core loop, a story from prologue to finale, a quest's beats. */
  z.strictObject({
    type: z.literal('steps'), title: Title, shape: z.enum(['cycle', 'spine']),
    items: z.array(z.strictObject({
      label: Short(60), state: ViewItemStateSchema.optional(), note: Short(120).optional(),
      image: ViewImageRefSchema.optional(),
      steps: z.array(z.strictObject({ label: Short(60), state: ViewItemStateSchema.optional() })).min(1).max(12).optional(),
    })).min(1).max(12),
  }),
  /** What a production-ready project on this engine (or for this store) still needs, with the proof per line. */
  z.strictObject({
    type: z.literal('checklist'), title: Title, source: Short(80).optional(),
    items: z.array(z.strictObject({
      label: Short(80), state: ViewItemStateSchema, evidence: Short(160).optional(),
      /** The open problem this line is waiting on (a blocker id). */
      problem: z.string().min(1).max(64).optional(),
    })).min(1).max(30),
  }),
  z.strictObject({
    type: z.literal('images'), title: Title,
    items: z.array(z.strictObject({ ref: ViewImageRefSchema, label: Short(60).optional(), tag: Short(30).optional() })).min(1).max(24),
  }),
  /** People, providers, tools: a card each, with an optional picture and up to four short lines. */
  z.strictObject({
    type: z.literal('cards'), title: Title,
    items: z.array(z.strictObject({
      name: Short(60), role: Short(80).optional(), image: ViewImageRefSchema.optional(), tag: Short(30).optional(),
      lines: z.array(Short(120)).min(1).max(4).optional(), state: ViewItemStateSchema.optional(),
    })).min(1).max(40),
  }),
  z.strictObject({
    type: z.literal('bars'), title: Title, unit: Short(20).optional(),
    items: z.array(z.strictObject({ label: Short(40), value: z.number().nonnegative(), highlight: z.boolean().optional() })).min(1).max(40),
  }),
  z.strictObject({
    type: z.literal('swatches'), title: Title,
    items: z.array(z.strictObject({ name: Short(30), color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be #rrggbb'), rule: Short(60).optional() })).min(1).max(12),
  }),
  /**
   * How far toward the whole: `built` so far, `designed` on paper (built included), and the `estimate` of the whole,
   * in one `unit` (minutes, quests, levels, assets). The estimate is uncertain unless `firm`; `estimateMax` makes it a
   * range ("~250-300"). Poof draws one track: built solid, designed-but-unbuilt hatched, the rest outlined.
   */
  z.strictObject({
    type: z.literal('progress'), title: Title, unit: Short(20), label: Short(80).optional(),
    /** The word for the solid part when it is not "built": "recorded", "accepted", "playtested". */
    verb: Short(20).optional(),
    built: z.number().nonnegative(), designed: z.number().nonnegative().optional(),
    estimate: z.number().positive(), estimateMax: z.number().positive().optional(), firm: z.boolean().optional(),
    /**
     * The same scope split into its parts (acts, worlds, chapters), in play order: each part's own built / designed /
     * estimate in the block's unit. Poof draws one track with a segment per part sized by its estimate, so the owner
     * sees WHERE the built and designed share sits; the hall lists the parts as rows.
     */
    parts: z.array(z.strictObject({
      label: Short(40), built: z.number().nonnegative(), designed: z.number().nonnegative().optional(), estimate: z.number().positive(),
    }).refine((p) => p.designed === undefined || p.built <= p.designed, { message: 'built must not exceed designed', path: ['built'] }))
      .min(1).max(12).optional(),
    /** The estimate as the previous write stated it, and the day of that write: Poof shows the scope's drift ("was ~240"). */
    was: z.number().positive().optional(),
    wasOn: DateOnly.optional(),
  }).refine((b) => b.designed === undefined || b.built <= b.designed, { message: 'built must not exceed designed (designed includes built)', path: ['built'] })
    .refine((b) => b.estimateMax === undefined || b.estimateMax >= b.estimate, { message: 'estimateMax must be at least estimate', path: ['estimateMax'] }),
  /**
   * Designed vs built per group: quests per act, levels per world. One tile per item; an item with `designed: 0` is
   * not drawn. `entries` name what the group holds (a quest each, with its state) for the hall.
   */
  z.strictObject({
    type: z.literal('tally'), title: Title, unit: Short(20).optional(),
    /** The word for `built` when it is not "built": "playtested", "recorded". */
    verb: Short(20).optional(),
    items: z.array(z.strictObject({
      label: Short(40), designed: z.number().int().nonnegative(), built: z.number().int().nonnegative(),
      state: ViewItemStateSchema.optional(), note: Short(120).optional(),
      /** How many the group is expected to hold in the end (designed or not yet): "5 designed of ~9". */
      estimate: z.number().int().positive().optional(),
      entries: z.array(z.strictObject({
        label: Short(60), state: ViewItemStateSchema.optional(),
        /** One line of detail the hall shows beside the entry: "4 beats · ~6 min · playtested 2 Aug". */
        note: Short(120).optional(),
      })).min(1).max(16).optional(),
    }).refine((i) => i.built <= i.designed, { message: 'built must not exceed designed', path: ['built'] })).min(1).max(24),
  }),
  /**
   * A measured value over time, newest last: frame time, test count, provenance coverage, playtest minutes. `better`
   * says which way is good; `target` is the budget line. Poof computes the newest value, its age, its distance to the
   * target and its direction over the series, so the agent writes the points and never a verdict.
   */
  z.strictObject({
    type: z.literal('trend'), title: Title, unit: Short(20), label: Short(80).optional(),
    better: z.enum(['up', 'down']), target: z.number().optional(),
    points: z.array(z.strictObject({ at: DateOnly, value: z.number(), fail: z.boolean().optional() })).min(2).max(90),
  }),
  /**
   * What the agent needs from the owner to estimate or fill this room, each with what the answer unlocks; `dimension`
   * links the decision the answer lands on (the hall answers it in place). Never drawn in a room at rest.
   */
  z.strictObject({
    type: z.literal('asks'), title: Title,
    items: z.array(z.strictObject({
      question: Short(160), unlocks: Short(120), dimension: z.string().min(1).max(80).optional(),
    })).min(1).max(6),
  }),
]);
export type ViewBlock = z.infer<typeof ViewBlockSchema>;
export type ViewBlockType = ViewBlock['type'];

/** How many blocks a room shows at rest, and how many the hall shows when the room or decision is open. */
export const VIEW_ROOM_MAX = 3;
export const VIEW_HALL_MAX = 12;

/**
 * One target's view. The target is an area id (its room at rest, and the hall when the room is open) or a
 * dimension id (the hall when that decision is open: a cast sheet for `story.cast`). A dimension view has no room.
 */
export const StatusViewSchema = z.strictObject({
  room: z.array(ViewBlockSchema).min(1).max(VIEW_ROOM_MAX).optional(),
  hall: z.array(ViewBlockSchema).min(1).max(VIEW_HALL_MAX).optional(),
  by: z.string().min(1),
  updatedAt: IsoTime,
});
export type StatusView = z.infer<typeof StatusViewSchema>;

/** A view target: an area id or a dimension id. */
export const ViewTargetSchema = z.string().regex(/^[a-z][a-z0-9]{1,31}(\.[a-z][A-Za-z0-9]{1,47})?$/, 'must be an area id or a dimension id');

/* ------------------------------------------------------------ the inbox item */

export const InboxItemSchema = z.strictObject({
  id: z.string().min(1),
  gameId: Slug,
  createdAt: IsoTime,
  kind: InboxKindSchema,
  dimension: DimensionId.optional(),
  problemId: z.string().min(1).optional(),
  /** What the click was and what it changed (`{ value?, choice?, from?, to?, note?, applied }`, `note` = the owner's own words); `{ unreadable: true }` when
   *  the stored details are damaged. */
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

/**
 * Something stored for the game that can no longer be read. It is never dropped silently: `words` says it to the
 * owner in plain words, `id` and `name` are what the row still has of them.
 */
export const UnreadableSchema = z.strictObject({
  what: z.enum(['record', 'collection-parts', 'production', 'work', 'milestones', 'view', 'problem-choices', 'media', 'lore', 'survey', 'structure']),
  id: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  words: z.string().min(1),
  /** The write that repairs it, for the agent. */
  repair: z.string().min(1).optional(),
});
export type Unreadable = z.infer<typeof UnreadableSchema>;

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
    /** Required design rules currently broken, when any are. */
    brokenMustRules: z.number().int().positive().optional(),
    inbox: InboxSummarySchema,
    assets: AssetSummarySchema,
    /** Keyed by view target (area or dimension id); `{}` when the agent has written none. */
    views: z.record(ViewTargetSchema, StatusViewSchema),
    /** What the game is made of (acts, characters, art and sound), when the agent has written it (`production.ts`). */
    production: ProductionSchema.optional(),
    /** Agent work: running and paused runs, then the rest of the last week, newest first; omitted when none. */
    work: z.array(WorkRunSchema).min(1).optional(),
    /** The owner's thoughts being worked or changed within a week (`dispatch.ts`), newest first; omitted when none. */
    thoughts: z.array(ThoughtSchema).min(1).optional(),
    /** Stored data that can not be read any more; omitted when all of it reads. Added within /4 (2026-12-23). */
    unreadable: z.array(UnreadableSchema).min(1).max(100).optional(),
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
