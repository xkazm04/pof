/**
 * Server-only: the combat lab's read for a game id, as `GET /api/games/<id>/combat-lab` answers it and as `/sim` puts it
 * in its first render. A registered game whose root is a built-in game's folder reads that game's lab
 * (`combatLabGameId`); `gameId` in the answer stays the id that was asked for.
 */
import { getGame } from '@/lib/games/registry';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { gameRootFor } from '@/lib/games/gameRoot';
import { readLanesBoardLive } from '@/lib/games/runners/liveBoard';
import { readCombatLab } from './readCombatLab';
import { resolveSources } from './combatSources';
import { combatLabGameId } from './combatLabGame';
import type { CombatLabRead } from './combatTypes';

export type CombatLabAnswer = { ok: true; data: CombatLabRead } | { ok: false; error: string; status: 404 };

export async function serveCombatLab(gameId: string, ask = 'auto'): Promise<CombatLabAnswer> {
  if (!isWellFormedGameId(gameId) || !resolveGame(gameId).ok) return { ok: false, error: 'Unknown game', status: 404 };
  const labId = combatLabGameId(gameId);
  if (!labId) {
    return { ok: true, data: {
      gameId, readAt: new Date().toISOString(), configured: false, reason: `${gameId} declares no combat lab (GameDef.combatLab)`,
      source: ask, sources: [], tables: [], telemetry: { dirs: [], sessions: [], expected: '' },
    } };
  }
  const cfg = getGame(labId).combatLab!;
  const set = resolveSources(cfg, gameRootFor(labId), await readLanesBoardLive(labId), ask);
  if (!set) return { ok: false, error: `Unknown source "${ask}" (or its folder is not on disk)`, status: 404 };
  return { ok: true, data: { ...readCombatLab(labId, cfg, set.selected, set.pickable, ask), gameId } };
}
