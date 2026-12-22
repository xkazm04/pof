import type { Metadata } from 'next';
import { NightPlan } from '@/components/floor-night/NightPlan';
import { isWellFormedGameId } from '@/lib/games/types';

export const metadata: Metadata = { title: 'Floor Plan at night · prototype' };

/** /floor-night?g=<game> — a throwaway L0 prototype on live data. Declared in `src/lib/shell/surfaces.ts`. */
export default async function FloorNight({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { g } = await searchParams;
  return <NightPlan gameId={typeof g === 'string' && isWellFormedGameId(g) ? g : 'rtai'} />;
}
