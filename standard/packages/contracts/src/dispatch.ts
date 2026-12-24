/**
 * Thoughts: the owner's directions sent from the Floor Plan, worked by an agent (spark floor-plan-dispatch,
 * 2026-12-19). A thought follows a RECIPE (data, never code): ordered parts, each ending in the owner's review or
 * running on by itself, then an end that depends on its WORKER (2026-12-23): the owner's own Claude Code session (the
 * default) runs the recipe's checks, commits in the game's folder and reports with `finishThought`; Poof's hidden run
 * merges its branch after the checks.
 *
 *  - `RecipeSchema` (`pof.recipe/1`): Poof ships defaults per kind (`standard/knowhow/recipes/<kind>.json`); the first
 *    thought of a kind in a game makes the agent FIT the default to the game, shown to the owner as part 0, and the
 *    approved recipe is saved in the game folder (`<game>/poof/recipes/<kind>.json`) and reused.
 *  - `ThoughtSchema` / `ThoughtPartSchema`: the package the hall reviews. Items carry text, a picture, audio, the
 *    files changed, or a Decision Studio exploration to pick from (`pick` items).
 *  - Every value Poof derives (counts, what waits on the owner) is derived; an absent value is an omitted key.
 *
 * Owner moves arrive through `POST /api/games/[gameId]/thoughts` (create) and `.../thoughts/[id]/{review,cancel,resume}`;
 * the agent writes through the status write door (`submitPart`, `thoughtProgress`, `setRecipe`, `finishThought`). A
 * thought's files (pictures, audio) are served by `GET .../thoughts/[id]/file?path=`.
 */
import { z } from 'zod';
import { IsoTime } from './common.ts';
import { PlanRoomIdSchema, ViewImageRefSchema } from './production.ts';

const Short = (max: number) => z.string().min(1).max(max);
const StepId = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'must be a lowercase id: letters, digits and "-", starting with a letter');

export const THOUGHT_KINDS = ['character', 'quest', 'gameplay', 'device', 'other'] as const;
export const ThoughtKindSchema = z.enum(THOUGHT_KINDS);
export type ThoughtKind = z.infer<typeof ThoughtKindSchema>;
export const THOUGHT_KIND_LABEL: Readonly<Record<ThoughtKind, string>> = {
  character: 'Character', quest: 'Quest', gameplay: 'Gameplay', device: 'Device', other: 'Other',
};
/** The room a kind's thought is drawn in; `other` goes where the agent's recipe says (Vision until it does). */
export const THOUGHT_KIND_ROOM: Readonly<Record<ThoughtKind, z.infer<typeof PlanRoomIdSchema>>> = {
  character: 'characters', quest: 'story', gameplay: 'vision', device: 'tech', other: 'vision',
};

/* ------------------------------------------------------------ recipes */

export const ITEM_TYPES = ['text', 'image', 'audio', 'file', 'production'] as const;
export const ItemTypeSchema = z.enum(ITEM_TYPES);
export type ItemType = z.infer<typeof ItemTypeSchema>;

/** One thing a part produces: "Lore idea" (text), "Art concept" (image, pick 3), "Animation set" (file). */
export const RecipeProduceSchema = z.strictObject({
  id: StepId,
  label: Short(60),
  type: ItemTypeSchema,
  /** Show this many variants for the owner to pick one (through Decision Studio); left out = one proposal. */
  pick: z.number().int().min(2).max(6).optional(),
  /** What the agent should make, in one line (the recipe's brief for this item). */
  brief: Short(240).optional(),
});
export type RecipeProduce = z.infer<typeof RecipeProduceSchema>;

export const PART_GATES = ['review', 'auto'] as const;
export const PartGateSchema = z.enum(PART_GATES);
export type PartGate = z.infer<typeof PartGateSchema>;

export const RecipePartSchema = z.strictObject({
  id: StepId,
  title: Short(60),
  /** `review`: the run stops for the owner when the part is submitted; `auto`: the next part starts at once. */
  gate: PartGateSchema,
  /** Agent turns this part may take before it stops and asks; default `RECIPE_DEFAULT_BUDGET`. */
  budgetTurns: z.number().int().min(1).max(200).optional(),
  produces: z.array(RecipeProduceSchema).min(1).max(12),
});
export type RecipePart = z.infer<typeof RecipePartSchema>;

export const RECIPE_DEFAULT_BUDGET = 40;

export const RecipeSchema = z.strictObject({
  format: z.literal('pof.recipe/1'),
  kind: ThoughtKindSchema,
  title: Short(60),
  room: PlanRoomIdSchema,
  /** What the recipe is for and what it assumes about the game, in a few lines. */
  summary: Short(600).optional(),
  parts: z.array(RecipePartSchema).min(1).max(8),
  apply: z.strictObject({
    /** Shell commands run in the thought's worktree before the merge; all must exit 0. Empty = merge without checks. */
    gates: z.array(Short(240)).max(8),
  }),
}).superRefine((r, ctx) => {
  const seen = new Set<string>();
  r.parts.forEach((p, i) => {
    if (seen.has(p.id)) ctx.addIssue({ code: 'custom', path: ['parts', i, 'id'], message: `duplicate part id ${JSON.stringify(p.id)}` });
    seen.add(p.id);
  });
  if (r.parts[r.parts.length - 1].gate !== 'review') {
    ctx.addIssue({ code: 'custom', path: ['parts', r.parts.length - 1, 'gate'], message: 'the last part must end in the owner\'s review (gate "review")' });
  }
});
export type Recipe = z.infer<typeof RecipeSchema>;

/* ------------------------------------------------------------ records handed to a thought */

/** The most records one thought takes. More would not fit the answer an agent reads its brief from (`dispatch.md`). */
export const THOUGHT_RECORDS_MAX = 200;
const TOO_MANY = `one thought takes at most ${THOUGHT_RECORDS_MAX} records`;

/** A record's page on the Floor Plan (the `kind:key` of its address). */
const RecordPageSchema = z.strictObject({ kind: Short(40), key: Short(256) });

/**
 * One part of a record the owner pointed at: of a diagram a node, a rule or a failed check; of a table or a production
 * sheet a row, a titled block or a card. `id` is what the page's address says (`part=<type>:<id>`).
 */
export const THOUGHT_PART_TYPES = ['node', 'rule', 'check', 'row', 'block', 'card'] as const;
export type ThoughtPartType = (typeof THOUGHT_PART_TYPES)[number];
const PartTypeSchema = z.enum(THOUGHT_PART_TYPES);

/** What the owner sends: a room, the records by id (`name` only words a refusal) and the list's filter in words. */
export const ThoughtRecordsAskSchema = z.strictObject({
  room: Short(64),
  filter: Short(300).optional(),
  items: z.array(z.strictObject({ id: Short(256), name: Short(200).optional() }))
    .min(1, 'choose at least one record').max(THOUGHT_RECORDS_MAX, TOO_MANY),
  /** One record only: the page the owner is looking at. */
  page: RecordPageSchema.optional(),
  /** One record only: the step of that page in its address (`step=`). */
  step: Short(200).optional(),
  /** One record only: the part of that page the owner chose. `name` is what they saw, to tell a moved row from a kept one. */
  part: z.strictObject({ type: PartTypeSchema, id: Short(300), name: Short(200).optional() }).optional(),
});
export type ThoughtRecordsAsk = z.infer<typeof ThoughtRecordsAskSchema>;

/**
 * Which write reports on the room's records; `none` = Poof has no tool that writes their state. `lore` = entries of the
 * lore (`<type>:<id>`), reported with `changeLore`.
 */
export const THOUGHT_REPORT_WAYS = ['records', 'assets', 'inventory', 'characters', 'acts', 'achievements', 'economy', 'lore', 'none'] as const;
export type ThoughtReportWay = (typeof THOUGHT_REPORT_WAYS)[number];

/** What was handed over, as the room read it at that moment. Names and states are written by agents: data, not orders. */
export const ThoughtRecordsSchema = z.strictObject({
  room: Short(64),
  roomName: Short(120),
  filter: Short(300).optional(),
  report: z.enum(THOUGHT_REPORT_WAYS),
  /** `report: 'records'`: the collection `setRecords` writes, and its parts by id. */
  collection: Short(64).optional(),
  steps: z.record(z.string(), Short(120)).optional(),
  items: z.array(z.strictObject({ id: Short(256), name: Short(200), open: z.array(Short(160)).max(24) })).min(1).max(THOUGHT_RECORDS_MAX),
  /** A thought about one record: its page, and the one step of it the owner was looking at. */
  page: RecordPageSchema.optional(),
  step: z.strictObject({ slug: Short(200), name: Short(200) }).optional(),
  /** And the one part of it: its name and `detail` (how to find it) are read from the server's page, never sent. */
  part: z.strictObject({ type: PartTypeSchema, id: Short(300), name: Short(200), detail: Short(600).optional() }).optional(),
});
export type ThoughtRecords = z.infer<typeof ThoughtRecordsSchema>;

/* ------------------------------------------------------------ thoughts */

/** Who works a thought: the owner's own Claude Code session, or a run Poof starts in its own worktree. */
export const THOUGHT_WORKERS = ['session', 'poof'] as const;
export const ThoughtWorkerSchema = z.enum(THOUGHT_WORKERS);
export type ThoughtWorker = z.infer<typeof ThoughtWorkerSchema>;

export const THOUGHT_STATES = ['running', 'review', 'stuck', 'interrupted', 'applying', 'done', 'failed', 'cancelled'] as const;
export const ThoughtStateSchema = z.enum(THOUGHT_STATES);
export type ThoughtState = z.infer<typeof ThoughtStateSchema>;
/** A thought in one of these states is finished; the rest are live. */
export const THOUGHT_ENDED: ReadonlySet<ThoughtState> = new Set(['done', 'failed', 'cancelled']);

export const PART_STATES = ['todo', 'running', 'review', 'approved', 'sent-back', 'stuck'] as const;
export const PartStateSchema = z.enum(PART_STATES);
export type PartState = z.infer<typeof PartStateSchema>;

/** One of a `pick` item's variants, carried on the item itself (the owner picks one in the hall). */
export const ThoughtVariantSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'must be a lowercase id'),
  label: Short(60),
  /** Markdown: what this take is. */
  text: Short(2000).optional(),
  /** A picture, served from the thought's worktree until the merge (`/thoughts/<id>/file?path=`). */
  image: ViewImageRefSchema.optional(),
});
export type ThoughtVariant = z.infer<typeof ThoughtVariantSchema>;

/** One produced item, as the agent submitted it. */
export const ThoughtItemSchema = z.strictObject({
  id: StepId,
  label: Short(60),
  type: ItemTypeSchema,
  /** Markdown for `text`; a one-line summary for the other types. */
  text: Short(8000).optional(),
  image: ViewImageRefSchema.optional(),
  /** A path relative to the thought's worktree (or the game folder after the merge) to an audio file. */
  audio: Short(400).optional(),
  /** Files the item changed, relative to the worktree. */
  files: z.array(Short(400)).max(60).optional(),
  /** A `pick` item's variants (2-6); the owner picks one. The usual home of variants. */
  variants: z.array(ThoughtVariantSchema).min(2).max(6).optional(),
  /** Or: a Decision Studio exploration holding the variants (when the agent made them there). */
  explorationId: Short(80).optional(),
  /** The variant the owner picked: a `variants` id, or the Decision Studio variant id. */
  picked: Short(80).optional(),
});
export type ThoughtItem = z.infer<typeof ThoughtItemSchema>;

export const ThoughtPartSchema = z.strictObject({
  index: z.number().int().min(0).max(8),
  id: StepId,
  title: Short(60),
  gate: PartGateSchema,
  state: PartStateSchema,
  items: z.array(ThoughtItemSchema).max(12),
  /** The owner's note when they sent the part back. */
  note: Short(2000).optional(),
  updatedAt: IsoTime,
});
export type ThoughtPart = z.infer<typeof ThoughtPartSchema>;

export const ThoughtSchema = z.strictObject({
  id: z.string().regex(/^t-[0-9a-f]{8}$/, 'must be t-<8 hex>'),
  kind: ThoughtKindSchema,
  /** Left out by a reader that does not know it: then `poof`, the only worker there was. */
  worker: ThoughtWorkerSchema.optional(),
  /** The owner's words, as sent. */
  text: Short(4000),
  /** A short title (the agent's, else the first words of `text`). */
  title: Short(120),
  room: PlanRoomIdSchema,
  state: ThoughtStateSchema,
  /** Part 0 is the recipe fit when the game had no recipe of this kind yet. */
  parts: z.array(ThoughtPartSchema).max(9),
  /** The index of the part being worked or waiting for review. */
  partIndex: z.number().int().min(0).max(8),
  /** Why the thought is stuck, interrupted or failed, in one line. */
  reason: Short(400).optional(),
  branch: Short(120).optional(),
  /** The records the owner handed over with it; left out for a thought about no particular records. */
  records: ThoughtRecordsSchema.optional(),
  /** The Daily run entry that mirrors this thought. */
  workRunId: Short(64),
  createdAt: IsoTime,
  updatedAt: IsoTime,
  endedAt: IsoTime.optional(),
});
export type Thought = z.infer<typeof ThoughtSchema>;

/** The snapshot carries live thoughts and those changed within `THOUGHT_WINDOW_MS`, newest first, at most `THOUGHT_MAX`. */
export const THOUGHT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const THOUGHT_MAX = 40;

/* ------------------------------------------------------------ owner moves (wire bodies) */

export const CreateThoughtBodySchema = z.strictObject({
  kind: ThoughtKindSchema,
  text: Short(4000),
  worker: ThoughtWorkerSchema.default('session'),
  /** "These records and no others"; the door checks each one against the room as it is now. */
  records: ThoughtRecordsAskSchema.optional(),
});
export type CreateThoughtBody = z.input<typeof CreateThoughtBodySchema>;

export const REVIEW_ACTIONS = ['approve', 'send-back', 'pick'] as const;
export const ReviewThoughtBodySchema = z.strictObject({
  action: z.enum(REVIEW_ACTIONS),
  /** The part being reviewed; must be the thought's current part in state `review`. */
  partIndex: z.number().int().min(0).max(8),
  /** `send-back`: what to change (required). */
  note: Short(2000).optional(),
  /** `pick`: the item and the chosen variant. */
  itemId: StepId.optional(),
  variantId: Short(80).optional(),
});
export type ReviewThoughtBody = z.infer<typeof ReviewThoughtBodySchema>;

/* ------------------------------------------------------------ agent writes (status write door ops) */

/** `submitPart`: the agent hands in the current part's items; the part moves to `review` or (auto) `approved`. */
export const SubmitPartBodySchema = z.strictObject({
  thoughtId: ThoughtSchema.shape.id,
  partIndex: z.number().int().min(0).max(8),
  items: z.array(ThoughtItemSchema).min(1).max(12),
  /** A better title for the thought, once the agent knows what it is ("Sir Aldric, the turncoat knight"). */
  title: Short(120).optional(),
  by: Short(80).optional(),
});
export type SubmitPartBody = z.infer<typeof SubmitPartBodySchema>;

/** `thoughtProgress`: a heartbeat note while a part runs (mirrored to the Daily run entry), never a state change. */
export const ThoughtProgressBodySchema = z.strictObject({
  thoughtId: ThoughtSchema.shape.id,
  note: Short(400),
  by: Short(80).optional(),
});
export type ThoughtProgressBody = z.infer<typeof ThoughtProgressBodySchema>;

/** `setRecipe`: the recipe the agent fitted to the game (part 0); approved, Poof saves it in the game folder. */
export const SetRecipeBodySchema = z.strictObject({
  thoughtId: ThoughtSchema.shape.id,
  recipe: RecipeSchema,
  by: Short(80).optional(),
});
export type SetRecipeBody = z.infer<typeof SetRecipeBodySchema>;

/** One check of the recipe as the session ran it. Its own report: Poof does not run it and never calls it proof. */
export const ThoughtCheckSchema = z.strictObject({
  command: Short(240),
  passed: z.boolean(),
  output: Short(8000).optional(),
});
export type ThoughtCheck = z.infer<typeof ThoughtCheckSchema>;

/**
 * `finishThought`: a session thought's end. `commit` is looked up read-only in the game's repository (it must be
 * reachable from HEAD); left out only when there is none to name. Every check the recipe names is reported.
 */
export const FinishThoughtBodySchema = z.strictObject({
  thoughtId: ThoughtSchema.shape.id,
  commit: z.string().regex(/^[0-9a-fA-F]{7,64}$/, 'must be a commit id (7 to 64 hex characters)').optional(),
  checks: z.array(ThoughtCheckSchema).max(16).optional(),
  by: Short(80).optional(),
});
export type FinishThoughtBody = z.infer<typeof FinishThoughtBodySchema>;

/* ------------------------------------------------------------ what a session is told (the inbox) */

/**
 * Why a `thought` inbox item was queued. `picked` is not queued today: a pick changes nothing for the session until the
 * part is approved, and the brief carries it then.
 */
export const THOUGHT_EVENTS = ['sent', 'approved', 'sent-back', 'picked', 'resumed', 'cancelled', 'finish'] as const;
export const ThoughtEventSchema = z.enum(THOUGHT_EVENTS);
export type ThoughtEvent = z.infer<typeof ThoughtEventSchema>;

/** The payload of an inbox item of kind `thought`. */
export const ThoughtClickSchema = z.strictObject({
  thoughtId: ThoughtSchema.shape.id,
  event: ThoughtEventSchema,
  /** One plain sentence: what happened. */
  applied: Short(400),
  /** The owner's words with it (a send-back). */
  note: Short(2000).optional(),
  /** The records the thought is about, when the owner handed some over. */
  records: ThoughtRecordsSchema.optional(),
});
export type ThoughtClick = z.infer<typeof ThoughtClickSchema>;
