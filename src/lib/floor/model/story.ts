/**
 * What the Story map shows (`GET /api/games/[gameId]/floor/story`): every quest of a game on one board, places down and
 * acts across, with what each quest needs first. Read from what the game already recorded (its own records, its act plan,
 * its quest files, an imported story); nothing here is guessed. A fact nobody recorded is `null`, and the board says so.
 *
 * Built for 240 quests and more, tested at 800 (owner, 2026-12-24).
 */
import { z } from 'zod';
import { COVERAGE_STATES } from '../states';

/** An act of the story, in play order as far as it is known (`notRecorded.order`). */
export const StoryActSchema = z.object({ id: z.string().min(1), title: z.string().min(1) });
/** Where quests happen: the rows of the board. */
export const StoryPlaceSchema = z.object({ id: z.string().min(1), name: z.string().min(1) });
/** A run of quests that belong together, usually one person's: the rows inside a place. `place` null: not recorded. */
export const StoryLineSchema = z.object({ id: z.string().min(1), name: z.string().min(1), place: z.string().nullable() });

/** Where a quest has a page of its own on the Floor Plan (`FloorAt`, layer `item`). */
const PageSchema = z.object({ room: z.string(), kind: z.string(), key: z.string() });

/** One answer of a choice: its words, where it leads (quests by id, other parts by their title) and what it does to endings. */
const AnswerSchema = z.object({
  say: z.string(),
  to: z.array(z.string()).optional(), parts: z.array(z.string()).optional(),
  opens: z.array(z.string()).optional(), closes: z.array(z.string()).optional(),
});

/** What one choice of a quest changes, as the imported story says it. */
export const StoryChoiceSchema = z.object({
  ask: z.string(),
  answers: z.array(AnswerSchema),
  /** Absent: what it changes can only be said in code terms. */
  verdict: z.enum(['ending', 'later', 'nothing']).optional(),
  /** Later quests that depend on it, and how many more than are listed. */
  on: z.array(z.string()).optional(), more: z.number().optional(),
  /** Something later in this same quest depends on it. */
  here: z.boolean().optional(),
  /** It also changes something that can not be put into words. */
  unsaid: z.boolean().optional(),
});

/** One ending of the imported story and the quests that lead straight to it. */
export const StoryEndingSchema = z.object({
  id: z.string(), name: z.string(),
  from: z.array(z.string()), more: z.number().optional(),
  /** No way of the story leads to it. */
  unreached: z.boolean().optional(),
});

export const StoryQuestSchema = z.object({
  /** Unique on the board and stable between reads: it stands in the address. */
  id: z.string().min(1),
  title: z.string().min(1),
  /** `main`: a scene of the main story, drawn in the row on top. */
  kind: z.enum(['main', 'quest']),
  act: z.string().nullable(), place: z.string().nullable(), line: z.string().nullable(),
  /** Every one of these comes first. */
  needs: z.array(z.string()),
  /** One of these leads here (branches of an imported story). Empty: nothing says so. */
  after: z.array(z.string()),
  state: z.enum(COVERAGE_STATES),
  /** Who says so and what proves it, or why it is not known. */
  why: z.string().optional(),
  summary: z.string().optional(),
  /** What happens in it, in order. */
  steps: z.array(z.string()).optional(),
  /** The player chooses something in it. */
  choice: z.boolean().optional(),
  choices: z.array(StoryChoiceSchema).optional(),
  /** Only the owner can move it on: what is asked, and the Hall item when there is one. */
  you: z.object({ say: z.string(), hall: z.object({ kind: z.string(), id: z.string() }).optional() }).optional(),
  /** The player can not get here. `cause`: this quest itself is wrong. `after`: a quest before it is. */
  stuck: z.object({ kind: z.enum(['cause', 'after']), say: z.string() }).optional(),
  page: PageSchema.optional(),
  /** What a thought about it hands over (`records` of a thought); absent when it is no record of the game. */
  tell: z.object({ room: z.string(), id: z.string(), name: z.string() }).optional(),
  source: z.string(),
});

/** One thing wrong with the story. The page has this one list: its heading, its marks and its list all count these. */
export const StoryProblemSchema = z.object({
  id: z.string(),
  kind: z.enum(['needs-later', 'loop', 'lost-need', 'story-check']),
  /** In words for the owner; the first quest it is about comes first in `quests`. */
  say: z.string(),
  quests: z.array(z.string()),
});

export const FloorStorySchema = z.object({
  gameId: z.string(),
  acts: z.array(StoryActSchema), places: z.array(StoryPlaceSchema), lines: z.array(StoryLineSchema), quests: z.array(StoryQuestSchema),
  problems: z.array(StoryProblemSchema),
  /** Present only for an imported story that names endings. */
  endings: z.array(StoryEndingSchema).optional(),
  /** How many quests lack each fact, so the board can ask an agent for it. `order`: acts nobody gave a place among the others. */
  notRecorded: z.object({ act: z.number(), place: z.number(), line: z.number(), needs: z.number(), order: z.number() }),
  /** Where the quests were read, in words. */
  sources: z.array(z.string()),
  /** A source that is there and could not be read, or that was left out, with the reason. */
  notes: z.array(z.string()),
  /** The imported story behind the links, when there is one: what a play-through runs over. */
  imported: z.object({ project: z.string(), graphId: z.string(), hash: z.string(), name: z.string(), updatedAt: z.string() }).optional(),
});

export type StoryAct = z.infer<typeof StoryActSchema>;
export type StoryPlace = z.infer<typeof StoryPlaceSchema>;
export type StoryLine = z.infer<typeof StoryLineSchema>;
export type StoryChoice = z.infer<typeof StoryChoiceSchema>;
export type StoryEndingItem = z.infer<typeof StoryEndingSchema>;
export type StoryQuest = z.infer<typeof StoryQuestSchema>;
export type StoryProblem = z.infer<typeof StoryProblemSchema>;
export type FloorStory = z.infer<typeof FloorStorySchema>;
