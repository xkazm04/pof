/**
 * `pof.lore/1`: how much of a game's story world is written, and where the holes are. The shape of the Floor Plan
 * prototype's `data/lore.json` (`SCHEMA-LORE.md`), built from the game's own documents by an agent (`setLore`).
 *
 * It measures what the documents say, not what is built. Facet states: `done` written (a quote is attached),
 * `partial` started, `missing` measured absent (a document says it is open, or a template slot is empty), `unknown`
 * nothing measures it (never read, counted or coloured as missing). Timeline states are story states:
 * `written`, `outlined`, `missing`. Nothing is dated: order is explicit, source order or inferred, and says which.
 */
import { z } from 'zod';
import { IsoTime } from './common.ts';

const Text = (max: number) => z.string().min(1).max(max);
const Id = Text(120);
const Ids = z.array(Id).max(400);

export const LORE_FACET_STATES = ['done', 'partial', 'missing', 'unknown'] as const;
export const LoreFacetStateSchema = z.enum(LORE_FACET_STATES);
export type LoreFacetState = z.infer<typeof LoreFacetStateSchema>;

export const LORE_TIMELINE_STATES = ['written', 'outlined', 'missing'] as const;
export const LoreTimelineStateSchema = z.enum(LORE_TIMELINE_STATES);
export type LoreTimelineState = z.infer<typeof LoreTimelineStateSchema>;

export const LORE_GAP_KINDS = ['unwritten', 'open-decision', 'unmeasured', 'conflict', 'stale', 'unapproved', 'measured-missing'] as const;
export const LORE_THREAD_FLAGS = ['protectedCanon', 'proposal', 'open', 'conflict'] as const;

/** `<root>/<path>:<line>` or `<root>/<path>:<from>-<to>`, or `status:<path into the status snapshot>`. */
const Source = Text(400);

/** A cited claim: the source and, for a written claim, the verbatim quote (`…` marks a cut). */
export const LoreEvidenceSchema = z.strictObject({ source: Source, excerpt: Text(1200).optional() });
export type LoreEvidence = z.infer<typeof LoreEvidenceSchema>;

export const LoreFacetSchema = z.strictObject({
  state: LoreFacetStateSchema,
  source: Source.optional(),
  excerpt: Text(1200).optional(),
  also: z.array(LoreEvidenceSchema).max(20).optional(),
  /** What is not there, or why nothing measures it. */
  note: Text(600).optional(),
});
export type LoreFacet = z.infer<typeof LoreFacetSchema>;

const Score = z.strictObject({ done: z.number().int().min(0), partial: z.number().int().min(0), missing: z.number().int().min(0), unknown: z.number().int().min(0) });
const L1Ref = z.strictObject({ node: Id, id: Id });

export const LORE_CHARACTER_FACETS = ['identity', 'backstory', 'motivation', 'voice', 'relationships', 'secret', 'appearances', 'look'] as const;
export const LORE_PLACE_FACETS = ['description', 'history', 'who', 'look', 'events', 'map'] as const;
export const LORE_FACTION_FACETS = ['identity', 'goal', 'relations'] as const;

const facetsOf = <K extends string>(keys: readonly K[]) =>
  z.strictObject(Object.fromEntries(keys.map((k) => [k, LoreFacetSchema])) as Record<K, typeof LoreFacetSchema>);

export const LoreCharacterSchema = z.strictObject({
  id: Id,
  name: Text(120),
  /** protagonist, ghost, antagonist, boss, mini-boss, giver, ally, radio, enemy, ... (the builder's mapping). */
  kind: Text(40),
  faction: Id.optional(),
  factionBasis: Text(300).optional(),
  /** The L1 row it opens; absent for a document-only character. */
  l1: L1Ref.optional(),
  docs: z.array(z.strictObject({ doc: Source, status: Text(60), tag: Text(120) })).max(40),
  facets: facetsOf(LORE_CHARACTER_FACETS),
  mentions: z.strictObject({ events: Ids, places: Ids, threads: Ids }),
  score: Score,
});

export const LorePlaceSchema = z.strictObject({
  id: Id,
  name: Text(160),
  kind: Text(40),
  acts: Ids,
  proposal: z.boolean().optional(),
  l1: L1Ref.optional(),
  relatedL1: Id.optional(),
  factions: Ids,
  facets: facetsOf(LORE_PLACE_FACETS),
  mentions: z.strictObject({ events: Ids, characters: Ids }),
  score: Score,
});

export const LoreEventSchema = z.strictObject({
  order: z.number().int().min(1),
  id: Id,
  label: Text(300),
  /** `before` (backstory), `prologue`, ..., `finale`. */
  act: Id,
  quest: Id.optional(),
  orderBasis: z.enum(['explicit', 'source-order', 'inferred']),
  orderNote: Text(300).optional(),
  state: LoreTimelineStateSchema,
  open: z.boolean().optional(),
  proposal: z.boolean().optional(),
  characters: Ids,
  places: Ids,
  l1Id: Id.optional(),
  alsoL1Id: Id.optional(),
  source: Source,
  excerpt: Text(1200).optional(),
  also: z.array(LoreEvidenceSchema).max(20).optional(),
  note: Text(600).optional(),
});

export const LoreFactionSchema = z.strictObject({
  id: Id,
  name: Text(160),
  leader: Id.optional(),
  territory: Ids,
  proposal: z.boolean().optional(),
  facets: facetsOf(LORE_FACTION_FACETS),
  members: Ids,
});

export const LoreThreadSchema = z.strictObject({
  id: Id,
  label: Text(300),
  flags: z.array(z.enum(LORE_THREAD_FLAGS)).max(4),
  setup: z.array(LoreEvidenceSchema).max(40),
  payoff: z.array(LoreEvidenceSchema).max(40),
  payoffState: LoreTimelineStateSchema,
  payoffEvents: Ids,
  characters: Ids,
  conflictWith: z.array(LoreEvidenceSchema).max(20).optional(),
  note: Text(600).optional(),
});

export const LoreGapSchema = z.strictObject({
  id: Id,
  kind: z.enum(LORE_GAP_KINDS),
  title: Text(300),
  /** What the gap is about; absent when it is about the whole game (an empty canon register). */
  about: z.strictObject({ characters: Ids.optional(), places: Ids.optional(), timeline: Ids.optional(), threads: Ids.optional() }).optional(),
  evidence: z.array(LoreEvidenceSchema).max(40),
  derived: z.boolean().optional(),
  note: Text(600).optional(),
});

const Tally = z.record(z.string(), z.number().int().min(0));
const FacetTally = z.strictObject({ cells: z.number().int().min(0), all: Score, perFacet: z.record(z.string(), Score) });

/** Tallies the reader can recompute from the rows (the builder's check does). */
export const LoreCountsSchema = z.strictObject({
  characters: z.strictObject({ total: z.number().int(), inL1: z.number().int(), documentOnly: z.number().int(), byKind: Tally, facets: FacetTally, l1Facets: FacetTally }),
  places: z.strictObject({ total: z.number().int(), inL1: z.number().int(), documentOnly: z.number().int(), facets: FacetTally }),
  timeline: z.strictObject({ total: z.number().int(), byState: Tally, byAct: z.record(z.string(), Tally), byOrderBasis: Tally, excludedStatusBeats: z.number().int() }),
  factions: z.strictObject({ total: z.number().int(), facets: FacetTally }),
  threads: z.strictObject({ total: z.number().int(), byPayoffState: Tally }),
  gaps: z.strictObject({ total: z.number().int(), byKind: Tally }),
});

export const LoreSchema = z.strictObject({
  format: z.literal('pof.lore/1').optional(),
  /** The game id; the door's URL names it too. */
  game: Id.optional(),
  asOf: IsoTime,
  /** The state words with their meanings, as the builder wrote them (the app's own words live in its state module). */
  states: z.record(z.string(), Text(400)).optional(),
  timelineStates: z.record(z.string(), Text(400)).optional(),
  facetKeys: z.strictObject({ characters: Ids, places: Ids, factions: Ids }),
  /** How to resolve a source string's root (`pof`, `gtai`, `status`). */
  sourceRoots: z.record(z.string(), Text(400)).optional(),
  counts: LoreCountsSchema,
  characters: z.array(LoreCharacterSchema).max(2000),
  places: z.array(LorePlaceSchema).max(2000),
  timeline: z.array(LoreEventSchema).max(2000),
  factions: z.array(LoreFactionSchema).max(400),
  threads: z.array(LoreThreadSchema).max(400),
  gaps: z.array(LoreGapSchema).max(400),
  excludedL1Rows: z.strictObject({ characters: z.record(z.string(), Text(300)), places: z.record(z.string(), Text(300)) }).optional(),
  excludedStatusBeats: z.array(z.strictObject({ l1Id: Id, label: Text(300), productionState: Text(40), reason: Text(300) })).max(400).optional(),
  sources: z.array(z.strictObject({ file: Text(400), citations: z.number().int().min(0), role: Text(400) })).max(2000),
  filesRead: z.array(Text(400)).max(4000).optional(),
  consultedNotCited: z.array(z.strictObject({ file: Text(400), why: Text(400) })).max(400).optional(),
});
export type Lore = z.infer<typeof LoreSchema>;
export type LoreCharacter = z.infer<typeof LoreCharacterSchema>;
export type LorePlace = z.infer<typeof LorePlaceSchema>;
export type LoreEvent = z.infer<typeof LoreEventSchema>;
export type LoreFaction = z.infer<typeof LoreFactionSchema>;
export type LoreThread = z.infer<typeof LoreThreadSchema>;
export type LoreGap = z.infer<typeof LoreGapSchema>;

/**
 * A lore document as an agent SENDS it: the same document without the figures Poof works out from the rows (`counts`
 * and each entry's `score`; a writer strips them before it parses) and with `facetKeys` optional (they are fixed).
 * What is stored and read is always `LoreSchema`.
 */
export const LoreWriteSchema = LoreSchema.omit({ counts: true, facetKeys: true, characters: true, places: true }).extend({
  facetKeys: LoreSchema.shape.facetKeys.optional(),
  characters: z.array(LoreCharacterSchema.omit({ score: true })).max(2000),
  places: z.array(LorePlaceSchema.omit({ score: true })).max(2000),
});
export type LoreWrite = z.infer<typeof LoreWriteSchema>;

/** Keys of the sections a change can touch by id. */
const LoreRemoveSchema = z.strictObject({
  characters: z.array(Id).max(2000), places: z.array(Id).max(2000), timeline: z.array(Id).max(2000),
  factions: z.array(Id).max(400), threads: z.array(Id).max(400), gaps: z.array(Id).max(400),
}).partial();
const Sent = z.array(z.looseObject({ id: Id })).max(2000);

/**
 * `changeLore`: only what changes in the stored document. An entry sent replaces the stored entry with the same id
 * WHOLE, a new id is added, `remove` takes ids out, everything not named stays (`sources` go by `file`). The entries are
 * checked as part of the merged document (`LoreWriteSchema`), not here.
 */
export const LoreChangeSchema = z.strictObject({
  asOf: IsoTime,
  characters: Sent.optional(), places: Sent.optional(), timeline: Sent.optional(),
  factions: Sent.optional(), threads: Sent.optional(), gaps: Sent.optional(),
  sources: z.array(z.looseObject({ file: Text(400) })).max(2000).optional(),
  remove: LoreRemoveSchema.optional(),
});
export type LoreChange = z.infer<typeof LoreChangeSchema>;
