/**
 * Server-only accessor binding the voice room's tables to the shared `getDb()` connection (the
 * `statusDb.ts` precedent), plus the repo root the quest packages are read from.
 */
import { tablesOf } from '@/lib/db-tables';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { createVoiceDb } from '@/lib/voice/voice-db';
import { createCastingDb } from '@/lib/voice/castingDb';

export const getVoiceDb = tablesOf((db) => {
  createVoiceDb(db);
  createCastingDb(db);
});

/** The PoF repo root holding `games/gtai/quests` and `games/gtai/voices`. */
export const questRoot = (): string => resolveGamesRoot();

/** The voice room exists for GTAI only (its quest loop is GTAI-only). */
export const VOICE_GAMES: readonly string[] = ['gtai'];
