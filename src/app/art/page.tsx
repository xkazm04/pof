import type { Metadata } from 'next';
import { ArtPage } from '@/components/art/ArtPage';
import type { Query } from '@/lib/floor/pageBack';
import { openWorkroom } from '@/lib/workroom/openWorkroom';

export const metadata: Metadata = {
  title: 'Art · Poof',
  description: 'A game\'s old picture rounds, to look at.',
};

/** /art?g=<game>&from=<floor place>. Declared in `src/lib/shell/surfaces.ts`. */
export default async function Art({ searchParams }: { searchParams: Promise<Query> }) {
  return <ArtPage {...openWorkroom('art', await searchParams)} />;
}
