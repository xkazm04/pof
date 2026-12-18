/**
 * `pof.save/1`: one save of a game built on the Poof engine, the same envelope in every store
 * (local, host, exported file).
 *
 * `v` is the version of the GAME's payload schema. A reader that meets a `v` newer than it knows
 * refuses the save ("written by a newer version") and never half-reads or overwrites it; an older
 * `v` goes through the game's migration chain. `hash` is the sha256 of the canonical JSON of
 * `payload` (keys sorted, no whitespace), so a damaged or hand-edited save is detected on load.
 * `gameRev` names the content the save was made against, so the engine can reconcile a save with
 * changed content.
 */
import { z } from 'zod';
import { IsoTime, Sha256, Slug, runParse, type ParseResult } from './common.ts';

export const SAVE_FORMAT = 'pof.save/1' as const;

/** `auto-N`, `quick-N` or `manual-N`, N = 1..99. */
export const SaveSlotSchema = z
  .string()
  .regex(/^(auto|quick|manual)-[1-9][0-9]?$/, 'must be a slot: auto-N, quick-N or manual-N (N 1..99)');
export type SaveSlot = z.infer<typeof SaveSlotSchema>;

export const SaveSchema = z.strictObject({
  format: z.literal(SAVE_FORMAT),
  v: z.number().int().positive(),
  gameId: Slug,
  gameRev: z.string().min(1).max(200),
  slot: SaveSlotSchema,
  at: IsoTime,
  playMs: z.number().int().nonnegative(),
  payload: z.unknown(),
  hash: Sha256,
});
export type SaveDoc = z.infer<typeof SaveSchema>;

/** The listing of one slot: what a menu shows without loading the payload. */
export const SaveSummarySchema = z.strictObject({
  slot: SaveSlotSchema,
  v: z.number().int().positive(),
  at: IsoTime,
  playMs: z.number().int().nonnegative(),
});
export type SaveSummary = z.infer<typeof SaveSummarySchema>;

export function parseSave(input: unknown): ParseResult<SaveDoc> {
  return runParse(SaveSchema, input);
}
