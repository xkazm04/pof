/**
 * What playing through an imported story found, said about the quests of the board (`GET .../floor/story/play/[jobId]`),
 * and whether a story file belongs to this game (`GET .../floor/story/file`). Every item is a LEAD of the walker, never a
 * proven problem: the board shows them apart from `problems` and never counts them into it.
 */
import { z } from 'zod';

export const StoryLeadItemSchema = z.object({
  id: z.string(),
  kind: z.enum(['unreached', 'stuck', 'ending', 'part', 'answer']),
  /** In words for the owner. */
  say: z.string(),
  /** The quest of the board it is about; `null` for an ending that is in no quest. */
  quest: z.string().nullable(),
});

export const StoryPlaySchema = z.object({
  /** The version of the story that was played. */
  hash: z.string(),
  /** A newer version was added since: these leads are not about what the board shows, so there are none. */
  outdated: z.boolean(),
  plays: z.number(),
  /** Some conditions of the story are free text, which a play passes through. */
  rough: z.boolean(),
  items: z.array(StoryLeadItemSchema),
  /** Leads about parts of the story that are no quest of the game. */
  elsewhere: z.number(),
});

export const StoryFileSchema = z.object({
  /** The file's `project` is this game. */
  here: z.boolean(),
  /** The title of the game it names, when Poof has that game. */
  title: z.string().nullable(),
});

export type StoryLeadItem = z.infer<typeof StoryLeadItemSchema>;
export type StoryPlay = z.infer<typeof StoryPlaySchema>;
export type StoryFile = z.infer<typeof StoryFileSchema>;
