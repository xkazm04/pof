/**
 * `FloorL1`: one room's collection (prototype `data/SCHEMA-L1.md`): facets, rows with a coverage value for every
 * facet, the layout hint, and info content (facts, lists, cards). Rows carry their collection's own category fields
 * (rarity, tier, act, ...) beside the typed core, so a row is an open object. Economy rooms also carry `economy`, one
 * entry per currency, source, sink and decision (the prototype's `story.js` derivation).
 *
 * A synthetic collection (`synthetic: true`, ids `syn-`) is a dev and test fixture, never the game's (decision 6).
 */
import { z } from 'zod';
import { MilestoneSchema } from '@pof-std/contracts';
import { ECONOMY_KINDS } from '@/lib/floor/states';
import { Count, Id, JsonValueSchema, RawState, ShortText, Text } from './shared';

export const L1_COVERAGE_VALUES = ['done', 'reported', 'partial', 'missing', 'n/a', 'unknown'] as const;
export const L1CoverageSchema = z.enum(L1_COVERAGE_VALUES);
export type L1Coverage = z.infer<typeof L1CoverageSchema>;

export const FacetSchema = z.strictObject({
  key: Id,
  label: ShortText,
  /** Starts with `real:`, `derived:` or `unknown:`. */
  source: Text,
  /** `owner` facets are the owner's columns (shown first); `step` facets the raw production steps they roll up. */
  group: z.enum(['owner', 'step']).optional(),
  measured: z.boolean().optional(),
  derivedFrom: z.array(ShortText).optional(),
});
export type Facet = z.infer<typeof FacetSchema>;

/** A row: the typed core plus the collection's category fields. A global key is `<gameId>/<node>/<id>`. */
export const RowSchema = z.object({
  id: Id,
  name: ShortText,
  subtitle: Text.optional(),
  searchWords: z.array(z.string()).optional(),
  /** Relative to the game's media root; only a picture the game itself holds (never generated for the row). */
  image: z.string().min(1).max(400).optional(),
  imageFrom: Text.optional(),
  /** Its page shows a video or a 3D model: `image` is then a still of it, when there is one. */
  shows: z.enum(['video', 'model']).optional(),
  /** A 3D model the page may draw a small picture of, when there is no `image`. */
  drawFrom: z.string().min(1).max(400).optional(),
  coverage: z.record(z.string(), L1CoverageSchema),
  detail: z.record(z.string(), Text).optional(),
  /** Story rows: `act`, `beat`, `quest`, `quest-beat`. */
  kind: ShortText.optional(),
  act: Id.optional(),
  order: z.number().optional(),
  /** Inventory or economy state, the source's word. */
  state: RawState.optional(),
  /** `diablo1-ingest` rows are reference values, not the game's design. */
  origin: ShortText.optional(),
  syn: z.literal(true).optional(),
}).catchall(JsonValueSchema);
export type Row = z.infer<typeof RowSchema>;

export const FactSchema = z.strictObject({
  label: ShortText,
  value: z.union([z.string().min(1).max(600), z.number()]).optional(),
  unit: ShortText.optional(),
  kind: ShortText.optional(),
  note: Text.optional(),
  at: z.string().max(40).optional(),
  /** An indicator's target and its direction. A target never comes without its direction; a direction may come alone; whether it is met is `model/target`'s `meetsTarget`, never stored. */
  target: z.number().optional(),
  better: z.enum(['higher', 'lower']).optional(),
  /** The device it was measured on: the same indicator on two devices is two facts. */
  device: ShortText.optional(),
  /** Earlier values, oldest first; the current one is `value`. */
  history: z.array(z.strictObject({ at: z.string().max(40), value: z.number() })).max(30).optional(),
  source: Text,
});

export const CardSchema = z.strictObject({
  title: ShortText,
  body: Text,
  /** A decision state (`open`, `proposed`, `confirmed`, ...) or `meets` / `misses` for a metric card. */
  state: RawState,
  key: Id.optional(),
  question: Text.optional(),
  source: Text,
});

/** One economy entry: a decision card or a ledger row, each with an L2 page of its own. */
export const EconomyItemSchema = z.strictObject({
  key: Id,
  /** The L1 row id (`eco-cash`) or the card's index (`c0`). */
  rowId: Id,
  kind: z.enum(ECONOMY_KINDS),
  name: ShortText,
  state: RawState,
  /** Absent = "Not stated" (no source states it); never `0`. */
  value: Text.optional(),
  question: Text.optional(),
  decision: Id.optional(),
  source: Text,
});
export type EconomyItem = z.infer<typeof EconomyItemSchema>;

/** When the game is to be out and the steps on the way, as the status record states them; what it does not state is absent. */
export const TimelineSchema = z.strictObject({
  launchAt: z.string().max(40).optional(),
  launchLabel: ShortText.optional(),
  milestones: z.array(MilestoneSchema).min(1).optional(),
});

/** The newest result of one check the game runs on itself, read from the file its tool wrote. */
export const GameCheckSchema = z.strictObject({
  key: Id,
  label: ShortText,
  /** Absent = the file can not be read as a result. `unverifiable` = it says pass and not what it counted, or it counted nothing. `why` says why. */
  result: z.enum(['passed', 'failed', 'unverifiable']).optional(),
  why: Text.optional(),
  /** Which version of the game it ran on: the one it is at, one it has moved on from, one not in its history, or not known. */
  on: z.enum(['now', 'older', 'elsewhere', 'unknown']).optional(),
  /** Commits made since, for `older`. */
  behind: Count.optional(),
  commit: ShortText.optional(),
  at: z.string().max(40).optional(),
  said: Text.optional(),
  counts: z.strictObject({ passed: Count, failed: Count, skipped: Count }).optional(),
  /** Relative to the game's folder. */
  file: z.string().min(1).max(600),
});
export type GameCheckLine = z.infer<typeof GameCheckSchema>;

export const FloorL1Schema = z.strictObject({
  gameId: Id,
  /** The L0 area id the room opens from. */
  node: Id,
  title: ShortText,
  source: Text,
  real: z.boolean(),
  synthetic: z.literal(true).optional(),
  /** The node is not on the game's L0 (a synthetic room). */
  proposedNode: z.boolean().optional(),
  kindHint: z.enum(['table', 'library', 'story', 'info']),
  kindHintBasis: ShortText.optional(),
  timeline: TimelineSchema.optional(),
  rows: z.array(RowSchema),
  /** Fields of the rows' own that a table may show as columns and a filter may name (a game's own data has its own names). */
  columns: z.array(Id).optional(),
  /** Rows in the full collection when `rows` is a page or a trimmed fixture. */
  total: Count.optional(),
  facets: z.array(FacetSchema),
  groups: z.union([
    z.strictObject({ by: ShortText, counts: z.record(z.string(), Count) }),
    z.strictObject({ by: z.literal('act'), order: z.array(z.strictObject({ id: Id, label: ShortText })) }),
  ]).optional(),
  facts: z.array(FactSchema).optional(),
  lists: z.array(z.strictObject({ title: ShortText, items: z.array(Text), source: Text })).optional(),
  cards: z.array(CardSchema).optional(),
  /** The checks the game runs on itself, worst first; `left` = how many more there are. */
  checks: z.strictObject({ items: z.array(GameCheckSchema).min(1), left: Count.optional() }).optional(),
  note: Text.optional(),
  /** The rows are another game's (a shared catalog): the sentence that says so, shown at the top of the room. */
  shared: Text.optional(),
  /** What this is NOT (studio-wide spend is not this game's cost). */
  partial: Text.optional(),
  derivedNote: Text.optional(),
  economy: z.array(EconomyItemSchema).optional(),
});
export type FloorL1 = z.infer<typeof FloorL1Schema>;
