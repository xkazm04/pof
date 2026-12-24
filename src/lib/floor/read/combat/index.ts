/**
 * Server-only: the Combat lab read model (`FloorCombat`): the grids of the test runs a game handed over (or, for the game whose
 * files Poof reads itself, the one its enemy register names), the other arena test runs and what the test arena has.
 * `null` when the game has none of it. Nothing here works a time to kill out: a number is one the game measured.
 */
import type { FloorCombat } from '@/lib/floor/model/combat';
import type { FloorGame } from '../game';
import { dependOnGameFiles } from '../sources';
import { combatArena, combatSessions } from './sessions';
import { combatResults } from './results';

export function buildCombat(game: FloorGame): FloorCombat | null {
  dependOnGameFiles(game);
  const notes: string[] = [];
  const results = combatResults(game, notes);
  const sessions = combatSessions(game, notes);
  const arena = combatArena(game, notes);
  if (!results.length && !sessions.length && !arena.length && !notes.length) return null;
  return { gameId: game.id, results, sessions, arena, notes };
}
