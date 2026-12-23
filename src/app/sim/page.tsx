import type { Metadata } from 'next';
import { SimPage } from '@/components/sim/SimPage';
import { oneOf, placeOf, type Query } from '@/lib/floor/pageBack';
import { isWellFormedGameId } from '@/lib/games/types';
import { serveCombatLab } from '@/lib/games/combatLab/serveCombatLab';
import type { CombatLabRead } from '@/lib/games/combatLab/combatTypes';
import { logger } from '@/lib/logger';

export const metadata: Metadata = {
  title: 'Combat lab · Poof',
  description: 'A game\'s combat tables, time to kill, arena stations and play sessions.',
};

/**
 * /sim?g=<game>&from=<floor place>: the game's combat lab. Declared in `src/lib/shell/surfaces.ts`.
 * The first read is part of the page, so the tables are there before any script has run; the client re-reads from then on.
 * `g` must be a well-formed game id; `from` is the place in the Floor Plan the way back returns to, dropped when malformed.
 */

/** The first read, or null when it failed: the client then reads it itself and shows the reason. */
async function firstRead(gameId: string): Promise<CombatLabRead | null> {
  try {
    const answer = await serveCombatLab(gameId);
    return answer.ok ? answer.data : null;
  } catch (e) {
    logger.warn('[sim] first combat lab read failed', e);
    return null;
  }
}

export default async function Sim({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const g = oneOf(q.g);
  const gameId = isWellFormedGameId(g) ? g : null;
  return <SimPage gameId={gameId} from={placeOf(oneOf(q.from))} first={gameId ? await firstRead(gameId) : null} />;
}
