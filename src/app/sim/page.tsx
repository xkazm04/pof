import { SimPage } from '@/components/sim/SimPage';
import { isWellFormedGameId } from '@/lib/games/types';

/**
 * /sim?g=<game>&from=<room> — the game's combat lab (descope plan B3). Declared in `src/lib/shell/surfaces.ts`.
 * `g` must be a well-formed game id; `from` is a Floor Plan room id for the way back, dropped when malformed.
 */
const ROOM = /^[a-z0-9][a-z0-9-]{0,59}$/;

export default async function Sim({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : null);
  const g = one(q.g), from = one(q.from);
  return <SimPage gameId={isWellFormedGameId(g) ? g : null} from={from && ROOM.test(from) ? from : null} />;
}
