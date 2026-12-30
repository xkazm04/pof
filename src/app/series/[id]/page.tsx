import type { Metadata } from 'next';
import { SeriesPage } from '@/components/series/SeriesPage';
import { oneOf, type Query } from '@/lib/floor/pageBack';
import '@/components/floor/tokens/tokens.generated.css';
import '@/components/floor/tokens/fonts.css';

export const metadata: Metadata = { title: 'Series · Poof' };

export default async function Series({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Query>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return <SeriesPage key={JSON.stringify([id, query.part, query.entry])} id={id} part={oneOf(query.part)} entry={oneOf(query.entry)} />;
}
