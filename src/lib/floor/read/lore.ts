/**
 * Server-only: the Codex / lore room's builder (`GET /api/games/[gameId]/floor/lore`): the lore as an agent last wrote
 * it, `null` when none was written, and an error when a stored document no longer fits its contract (the room then says
 * that it could not be read, not that nobody has written it).
 */
import type { FloorLore } from '@/lib/floor/types';
import { failed, found, type FloorBuild } from './serve';
import { LORE_BROKEN, loreBroken, storedLore } from './sources';

export const loreBuild: FloorBuild<FloorLore> = (game) => (loreBroken(game) ? failed(LORE_BROKEN) : found(storedLore(game)?.lore ?? null));
