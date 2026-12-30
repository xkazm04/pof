/**
 * `FloorL0`: one game's floor plan (prototype `data/SCHEMA.md`). Every area carries its honesty state; an area that
 * is not measured carries no value, no bar, no percent. The structure (groups, lots, sizes, symbols) is derived from
 * the game's data unless an agent overrode it with `setStructure` (`structure.by` and `structure.reason` say so).
 */
import { z } from 'zod';
import { AreaSizeSchema, AreaStateSchema, FloorGroupSchema } from '@pof-std/contracts';
import { Count, Id, ShortText, Text } from './shared';

export const MetricSchema = z.strictObject({
  label: ShortText,
  /** Absent = nothing measures it (never `0`). A word for verdict metrics ("fail", "bit-exact"). */
  value: z.union([z.number(), z.string().min(1).max(80)]).optional(),
  unit: ShortText.optional(),
  /** The split covers fewer entities than the total: say so, never scale it up. */
  of: Count.optional(),
  breakdown: z.record(z.string(), z.number()).optional(),
  target: z.number().optional(),
  better: z.enum(['higher', 'lower']).optional(),
  /** `alert` in a room of counts: something is lost. */
  kind: z.string().min(1).max(40).optional(),
  /** What the value is a count of ("files"). Only metrics a reader gives the same word are ever added up. */
  counts: ShortText.optional(),
  note: Text.optional(),
});

const StepItemSchema = z.strictObject({
  name: ShortText,
  state: z.enum(['done', 'reported', 'partial', 'todo']),
  act: Id.optional(),
  note: Text.optional(),
  /** A path in the game repo; `FloorL0.images` maps it to a served picture. */
  image: z.string().min(1).max(400).optional(),
});

const DecisionCountsSchema = z.record(z.string(), Count);

export const DecisionAreaSchema = z.strictObject({
  id: Id,
  label: ShortText,
  dimensions: Count,
  counts: DecisionCountsSchema,
  status: z.string().min(1).max(40),
});

/** What one room sends of a list the game keeps itself. All counts are over every record; the lists are capped. */
export const OWN_RECORDS_SENT = 60;
export const OWN_SHOTS_SENT = 12;
const OwnContentsSchema = z.strictObject({
  total: Count,
  /** How far each step (part) is over the records. Records not in any of these counts have not been reported on. */
  steps: z.array(z.strictObject({ label: ShortText, done: Count, reported: Count, partial: Count, missing: Count, na: Count })).max(24),
  /** The first records, in the order they were written; no `state` = nobody has graded it. */
  records: z.array(z.strictObject({ name: ShortText, state: z.enum(['done', 'reported', 'partial', 'missing', 'na', 'unreadable']).optional() })).max(OWN_RECORDS_SENT),
  /** Pictures of its records; `poof` = the file is kept by Poof, not the game's own. */
  shots: z.array(z.strictObject({ name: ShortText, path: z.string().min(1).max(400), poof: z.literal(true).optional() })).max(OWN_SHOTS_SENT),
  /** Records that name a picture, shown or not. */
  pictured: Count,
});
export type OwnContents = z.infer<typeof OwnContentsSchema>;

export const FloorL0AreaSchema = z.strictObject({
  id: Id,
  group: Id,
  label: ShortText,
  state: AreaStateSchema,
  note: Text.optional(),
  /** What of this area's data is lost or can not be read, in one sentence; absent = nothing is known to be. */
  damage: Text.optional(),
  source: Text.optional(),
  metrics: z.array(MetricSchema),
  /** Structure fields (`pof.floor-structure/1`): absent = placed by the derived default. */
  symbol: Id.optional(),
  lot: z.strictObject({ x: z.number().int(), y: z.number().int() }).optional(),
  size: AreaSizeSchema.optional(),
  /** Catalog rows made for another game (`read/l0/sharedCatalog.ts`); absent = the rows are this game's own. */
  shared: z.strictObject({ entries: Count, of: Count, madeFor: z.array(ShortText) }).optional(),
  items: z.array(StepItemSchema).optional(),
  /** A room of a list the game keeps itself. */
  contents: OwnContentsSchema.optional(),
  roster: z.array(z.strictObject({ id: Id, name: ShortText, role: ShortText.optional(), acts: z.array(Id), image: z.string().max(400).optional() })).optional(),
  perAct: z.array(z.strictObject({ id: Id, label: ShortText, beats: Count, byState: z.record(z.string(), Count) })).optional(),
  byQuest: z.array(z.strictObject({ questId: Id, title: ShortText, questOrder: Count, proven: Count, total: Count })).optional(),
  decisions: z.strictObject({
    area: ShortText, status: z.string().min(1).max(40), counts: DecisionCountsSchema, dimensions: Count,
    /** Failed checks of these decisions the Hall still lists, by name; `total` only when the names are capped. */
    failing: z.strictObject({ names: z.array(ShortText).min(1).max(8), total: Count.optional() }).optional(),
  }).optional(),
  stack: z.array(z.strictObject({ label: ShortText, value: ShortText })).optional(),
  allAreas: z.array(DecisionAreaSchema).optional(),
  balanceRows: z.array(z.strictObject({ label: ShortText, value: z.number() })).optional(),
});
export type FloorL0Area = z.infer<typeof FloorL0AreaSchema>;

/** A Hall figure: measured (with its value), or with no source at all (never shown as 0). */
export const HallFigureSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('measured'), value: Count, of: Count.optional(), unit: ShortText.optional(), source: Text }),
  z.strictObject({ state: z.literal('no-source'), note: Text }),
]);

export const DemoAgentSchema = z.strictObject({
  agent: ShortText,
  role: ShortText,
  /** An area id of the same game. */
  area: Id,
  task: ShortText,
  minutes: Count,
});

export const FloorL0HallSchema = z.strictObject({
  pendingDecisions: HallFigureSchema,
  workingAgents: z.strictObject({
    state: z.literal('measured'),
    value: Count,
    source: Text,
    /** Invented agents: any screen showing them says "demo". */
    demo: z.strictObject({ illustrative: z.literal(true), note: Text, agents: z.array(DemoAgentSchema) }).optional(),
  }),
});

export const BlockerSchema = z.strictObject({
  id: Id,
  rank: Count,
  kind: ShortText,
  dimension: Id,
  area: Id,
  severity: ShortText,
  title: Text,
  detail: Text.optional(),
  cause: Text.optional(),
  owner: ShortText.optional(),
  openedAt: z.string().max(40),
  /** The owner has answered it and the agent has not settled the answer yet: it asks nothing of the owner. */
  answered: z.literal(true).optional(),
  action: z.strictObject({
    who: ShortText,
    what: Text,
    needsHuman: z.boolean(),
    choices: z.array(z.strictObject({ label: ShortText, then: Text.optional() })),
  }).optional(),
});

export const FloorL0Schema = z.strictObject({
  gameId: Id,
  asOf: z.string().min(1).max(40),
  meta: z.strictObject({ title: ShortText, genre: ShortText.optional(), engine: ShortText.optional(), maturity: Text.optional(), pitch: Text.optional() }),
  groups: z.array(FloorGroupSchema).min(1),
  areas: z.array(FloorL0AreaSchema),
  hall: FloorL0HallSchema,
  /** Where the structure came from: Poof's derivation, or an agent's `setStructure` (who and why). */
  structure: z.strictObject({ source: z.enum(['derived', 'agent']), by: ShortText.optional(), reason: Text.optional(), at: z.string().max(40).optional() }),
  readiness: z.strictObject({ total: Count, settled: Count, proven: Count, pct: z.number().min(0).max(100) }).optional(),
  blockers: z.array(BlockerSchema).optional(),
  decisionAreas: z.array(DecisionAreaSchema).optional(),
  /** Game path -> served picture path, for `items[].image` and `roster[].image`. */
  images: z.record(z.string(), z.string().max(400)).optional(),
  /** The game's work rooms with a page of their own (`/voice`, `/art`); absent = none. */
  workRooms: z.array(z.enum(['voice', 'art'])).min(1).optional(),
  series: z.strictObject({ id: Id, title: ShortText }).optional(),
  /** What agents wrote that belongs to no decision, newest first; `newest`: the history id of the first line. */
  written: z.strictObject({
    newest: Count,
    more: Count,
    lines: z.array(z.strictObject({ at: z.string().max(40), who: ShortText, what: Text, times: Count })),
  }).optional(),
});
export type FloorL0 = z.infer<typeof FloorL0Schema>;
