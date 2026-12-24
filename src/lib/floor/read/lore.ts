/**
 * Server-only: the Codex / lore room's builder (`GET /api/games/[gameId]/floor/lore`): the lore as an agent last wrote
 * it, `null` when none was written, and an error when a stored document no longer fits its contract (the room then says
 * that it could not be read, not that nobody has written it).
 */
import { z } from 'zod';
import { FloorLoreSchema, type FloorLore } from '@/lib/floor/types';
import { failed, found, type FloorBuild } from './serve';
import { LORE_BROKEN, loreBroken, storedLore } from './sources';

export const loreBuild: FloorBuild<FloorLore> = (game) => (loreBroken(game) ? failed(LORE_BROKEN) : found(storedLore(game)?.lore ?? null));

/** The same, with who wrote it and when: what an agent reads back (`?written=1`). */
export const WrittenLoreSchema = z.object({ lore: FloorLoreSchema, by: z.string(), at: z.string() });
export const writtenLoreBuild: FloorBuild<z.infer<typeof WrittenLoreSchema>> = (game) => (loreBroken(game) ? failed(LORE_BROKEN) : found(storedLore(game) ?? null));
