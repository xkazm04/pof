/**
 * `FloorL2` kind `dimension`: one design decision of a game: the question, the ruling in full (an agent's draft is
 * never an answer), who settled it and when, the checks and problems recorded on it, the options it was picked from,
 * its history, and what it reaches (rooms, economy items, decisions before and after it, its neighbours).
 */
import { z } from 'zod';
import { DECISION_STATES, ECONOMY_KINDS } from '@/lib/floor/states';
import { Open, RecordCore } from '../l2Base';
import { Count, Id, OpenFileSchema, ShortText, Text } from '../shared';

const At = z.string().min(1).max(40);

/** Another decision: its state, and the rooms that show it (the first one that fits is where its page opens). */
export const DimensionRefSchema = z.strictObject({
  id: Id, label: ShortText, state: z.enum(DECISION_STATES), settled: z.boolean(), rooms: z.array(Id),
  /** Its ruling or draft, without the bookkeeping; absent when nothing is written. */
  text: Text.optional(),
});
export type DimensionRef = z.infer<typeof DimensionRefSchema>;

export const DimensionSchema = Open({
  kind: z.literal('dimension'),
  ...RecordCore,
  dimension: Id,
  area: Id,
  areaLabel: ShortText,
  question: Text,
  /** Who settles it, in words ("the owner answers it"). */
  who: ShortText,
  state: z.enum(DECISION_STATES),
  settled: z.boolean(),
  /** `answer` recorded by the owner, `draft` proposed by an agent, `none` nothing written. */
  basis: z.enum(['answer', 'draft', 'none']),
  ruling: Text.optional(),
  ownerNote: Text.optional(),
  pick: z.strictObject({ round: Count, label: ShortText }).optional(),
  /** A draft waiting beside a recorded answer. */
  newerDraft: Text.optional(),
  reason: Text.optional(),
  decidedBy: ShortText.optional(),
  decidedAt: At.optional(),
  updatedAt: At.optional(),
  /** When the wording last changed (from the history); a check older than this is stale. */
  changedAt: At.optional(),
  origin: ShortText.optional(),
  /** Why its checks do not let it read as proven, one sentence each. */
  unproven: z.array(Text).optional(),
  /** The Hall's id for it (`at=hall/decision:<hallId>`). */
  hallId: Id,
  checks: z.array(z.strictObject({ name: Text, passed: z.boolean(), at: At, ref: Text.optional(), /** The report or log it names, when it is there. */ open: OpenFileSchema.optional(), /** Ran before the wording last changed. */ stale: z.boolean().optional(),
    /** Whether the file it names is still what it was, apart from whether it passed; on the newest result of each check. */
    content: z.strictObject({ state: ShortText, words: Text }).optional(),
  })),
  problems: z.array(z.strictObject({
    id: Id, title: Text, detail: Text.optional(), severity: ShortText, open: z.boolean(), openedAt: At, fixedAt: At.optional(),
    next: Text.optional(), who: ShortText.optional(), needsYou: z.boolean(),
    choices: z.array(z.strictObject({ label: Text, then: Text.optional() })),
  })),
  rounds: z.array(z.strictObject({
    n: Count, at: At.optional(), direction: Text.optional(),
    /** The exploration the round belongs to: its rounds are numbered on their own. */
    exploration: z.strictObject({ id: Id, question: Text }).optional(),
    /** A blind round whose question is open: who made the options is not said yet. */
    makersHidden: z.boolean().optional(),
    options: z.array(z.strictObject({
      label: ShortText, summary: Text, picked: z.boolean(), recommended: z.boolean(), kept: z.boolean(), note: Text.optional(),
      /** Picked, but the decision has been answered differently since. */
      pickedEarlier: z.boolean().optional(),
      maker: ShortText.optional(),
      /** A picture of the option, served by the Studio file route. */
      image: z.string().min(1).max(600).optional(),
    })),
  })),
  history: z.array(z.strictObject({ at: At, who: ShortText, kind: ShortText, what: Text, to: Text.optional() })),
  /** Rooms the decision is shown in (`shows`) or governs. */
  rooms: z.array(z.strictObject({ id: Id, label: ShortText, shows: z.boolean() })),
  /** Economy items read out of the ruling's sentences. */
  items: z.array(z.strictObject({ key: Id, name: ShortText, kind: z.enum(ECONOMY_KINDS), value: Text.optional() })),
  dependsOn: z.array(DimensionRefSchema),
  unblocks: z.array(DimensionRefSchema),
  neighbours: z.array(DimensionRefSchema),
});
export type DimensionItem = z.infer<typeof DimensionSchema>;
