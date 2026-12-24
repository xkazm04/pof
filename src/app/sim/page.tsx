import { redirect } from 'next/navigation';
import { oneOf, type Query } from '@/lib/floor/pageBack';
import { isWellFormedGameId } from '@/lib/games/types';

/** An old address: the Combat lab is a place of the Floor Plan. Without a game it is the plan itself. */
export default async function SimRoute({ searchParams }: { searchParams: Promise<Query> }) {
  const game = oneOf((await searchParams).g);
  redirect(game && isWellFormedGameId(game) ? `/?${new URLSearchParams({ g: game, at: 'combat-lab' })}` : '/');
}
