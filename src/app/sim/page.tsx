import type { Metadata } from 'next';
import { SimPage } from '@/components/sim/SimPage';
import { isWellFormedGameId } from '@/lib/games/types';
import { serveCombatLab } from '@/lib/games/combatLab/serveCombatLab';
import type { CombatLabRead } from '@/lib/games/combatLab/combatTypes';
import { logger } from '@/lib/logger';

export const metadata: Metadata = {
  title: 'Combat lab · Poof',
  description: 'A game\'s combat tables, time to kill, arena stations and play sessions.',
};

/**
 * /sim?g=<game>&from=<room> — the game's combat lab (descope plan B3). Declared in `src/lib/shell/surfaces.ts`.
 * The first read is part of the page, so the tables are there before any script has run; the client re-reads from then on.
 * `g` must be a well-formed game id; `from` is a Floor Plan room id for the way back, dropped when malformed.
 */
const ROOM = /^[a-z0-9][a-z0-9-]{0,59}$/;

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

export default async function Sim({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : null);
  const g = one(q.g), from = one(q.from);
  const gameId = isWellFormedGameId(g) ? g : null;
  return <SimPage gameId={gameId} from={from && ROOM.test(from) ? from : null} first={gameId ? await firstRead(gameId) : null} />;
}
