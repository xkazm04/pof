import { redirect } from 'next/navigation';
import Link from 'next/link';
import { seriesHref } from '@/components/series/links';
import { oneOf, type Query } from '@/lib/floor/pageBack';
import { gameNet } from '@/lib/game-net/read';

export default async function Source({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const game = oneOf(query.game);
  const node = oneOf(query.node);
  if (game && node) {
    const net = gameNet(game);
    const door = net.ok ? net.data.doors.get(net.data.aliases.get(node) ?? node) : undefined;
    if (door) redirect(door);
  }
  return <main><p>This source has no page in the Floor Plan.</p><Link href={seriesHref(id)}>Back to the series</Link></main>;
}
