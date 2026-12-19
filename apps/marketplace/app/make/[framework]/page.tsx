// `/make/<framework>/`: the genre spread of Decision story or Web action. Server-rendered; see src/shelf.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFrameworkIds } from '@m/data/load';
import { frameworkHandoff } from '@m/shelf/agent/handoff';
import { shelfGenres } from '@m/shelf/data';
import { Spread } from '@m/shelf/make/Spread';
import { frameworkPair, ShelfPage } from '@m/shelf/ShelfPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return getFrameworkIds().map((framework) => ({ framework }));
}

function find(id: string) {
  const pair = frameworkPair();
  const index = pair.findIndex((f) => f.id === id);
  if (index < 0) return null;
  const i = index as 0 | 1;
  return { i, framework: pair[i], other: pair[i === 0 ? 1 : 0] };
}

export async function generateMetadata({ params }: PageProps<'/make/[framework]'>): Promise<Metadata> {
  const { framework } = await params;
  const f = find(framework);
  return { title: { absolute: `Poof! — ${f?.framework.name ?? 'Make a game'}` } };
}

export default async function MakeFramework({ params }: PageProps<'/make/[framework]'>) {
  const { framework } = await params;
  const f = find(framework);
  if (!f) notFound();
  return (
    <ShelfPage stage="A" view="spread" agentSource={frameworkHandoff(f.framework)}>
      <Spread index={f.i} framework={f.framework} other={f.other} genres={shelfGenres(f.framework.id)} />
    </ShelfPage>
  );
}
