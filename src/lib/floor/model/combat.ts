/**
 * What the Combat lab shows (`GET /api/games/[gameId]/floor/combat`): how long each weapon takes to kill each enemy, as the
 * game itself MEASURED it in a test run and handed over as a file. Poof never calculates a time to kill: a second copy of
 * the game's damage rules would answer for a game nobody plays. Built for 18 x 12, tested at 100 x 100.
 */
import { z } from 'zod';

/** Where a weapon or enemy has a page of its own on the Floor Plan (`FloorAt`, layer `item`). */
const PageSchema = z.object({ room: z.string(), kind: z.string(), key: z.string() });
export const CombatSideSchema = z.object({
  id: z.string().min(1), name: z.string().min(1), page: PageSchema.optional(),
  /** What a thought about it hands over; absent when it is no record of the game. */
  tell: z.object({ room: z.string(), id: z.string(), name: z.string() }).optional(),
});

/** Seconds; `alive`: the enemy was still alive when the time ran out; `null`: nobody measured this pair. */
export const CombatValueSchema = z.union([z.number().nonnegative(), z.literal('alive'), z.null()]);

export const CombatResultSchema = z.object({
  id: z.string().min(1), title: z.string().min(1),
  /** The result file, relative to the game's folder: the proof. */
  file: z.string(),
  /** When the test ran, and who says so; `null` when neither the file nor the game's history does. Never the copy's own time. */
  ranAt: z.object({ iso: z.string(), from: z.enum(['file', 'history']) }).nullable(),
  /** How long a fight was given, in seconds; `null` when the file does not say. */
  limit: z.number().positive().nullable(),
  /** The fewest and the most runs behind one number; `null` when the file does not say. */
  runs: z.object({ least: z.number().int(), most: z.number().int() }).nullable(),
  /** Whether the numbers are the middle one of the runs, or their average; `null` when not said. */
  middle: z.enum(['median', 'mean']).nullable(),
  weapons: z.array(CombatSideSchema), enemies: z.array(CombatSideSchema),
  /** One grid per way of measuring (from the front, from the rear); at least one. `rows[weapon][enemy]`. */
  views: z.array(z.object({ id: z.string(), label: z.string(), rows: z.array(z.array(CombatValueSchema)) })).min(1),
  /** Why these numbers may no longer hold ("The weapon table changed on 12 December, after this test."). */
  older: z.array(z.string()),
  /** Weapons and enemies the game has now and this test did not measure. */
  unmeasured: z.object({ weapons: z.array(z.string()), enemies: z.array(z.string()) }),
  by: z.string().optional(), note: z.string().optional(),
});

/** Another test run of the arena that is no grid: its facts in words. */
export const CombatSessionSchema = z.object({
  id: z.string(), title: z.string(), file: z.string(), ranAt: z.object({ iso: z.string(), from: z.enum(['file', 'history']) }).nullable(),
  facts: z.array(z.object({ label: z.string(), value: z.string() })),
});

export const FloorCombatSchema = z.object({
  gameId: z.string(),
  /** Newest test first; the page opens on the first. */
  results: z.array(CombatResultSchema),
  sessions: z.array(CombatSessionSchema),
  /** What the test arena has, in words; empty when the game has none. */
  arena: z.array(z.object({ name: z.string(), facts: z.array(z.object({ label: z.string(), value: z.string() })) })),
  /** A file that is there and can not be read, or that was left out, with the reason. */
  notes: z.array(z.string()),
});

export type CombatSide = z.infer<typeof CombatSideSchema>;
export type CombatValue = z.infer<typeof CombatValueSchema>;
export type CombatResult = z.infer<typeof CombatResultSchema>;
export type CombatSession = z.infer<typeof CombatSessionSchema>;
export type FloorCombat = z.infer<typeof FloorCombatSchema>;
