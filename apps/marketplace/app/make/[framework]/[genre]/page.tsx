// STUB (WP-S0). WP-SHELF replaces this file with the genre scene.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFrameworkIds, getGenre, getGenres } from '@m/data/load';

export const dynamicParams = false;

export function generateStaticParams() {
  return getFrameworkIds().flatMap((framework) =>
    getGenres(framework).map((g) => ({ framework, genre: g.id })),
  );
}

export default async function MakeGenre({ params }: PageProps<'/make/[framework]/[genre]'>) {
  const { framework, genre } = await params;
  const g = getGenre(genre);
  if (!g || g.framework !== framework) notFound();
  return (
    <main className="house">
      <h1>{g.name}</h1>
      <p>Genre scene: placeholder until the shelf port lands.</p>
      <Link href="/">Home</Link>
    </main>
  );
}
