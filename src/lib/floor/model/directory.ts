/**
 * `FloorDirectory`: every record a game's rooms open, in one cheap read (`GET /api/games/[gameId]/floor/directory`).
 * The Desk's pager, Browse and links read it, and it carries the L2 index, so a room and the Desk share one request.
 * `rows[room]` lists the room's indexed rows in the room's own row order: `[rowId, name?, picture path?]`; a row whose
 * name no source states has none (the page shows its key).
 */
import { z } from 'zod';
import { FloorL2IndexSchema } from './l2';

export const DirectoryRowSchema = z.union([
  z.tuple([z.string().min(1)]), z.tuple([z.string().min(1), z.string()]), z.tuple([z.string().min(1), z.string(), z.string().min(1)]),
]);
export const FloorDirectorySchema = z.strictObject({
  index: FloorL2IndexSchema,
  /** Room titles by room id, as the room itself is titled. */
  rooms: z.record(z.string(), z.string()),
  rows: z.record(z.string(), z.array(DirectoryRowSchema)),
  /** The game's Graphics page has pictures to show; absent when it would be empty. */
  graphics: z.literal(true).optional(),
});
export type DirectoryRow = z.infer<typeof DirectoryRowSchema>;
export type FloorDirectory = z.infer<typeof FloorDirectorySchema>;
