// `/make/<framework>/`: the genre spread of Decision story or Web action. Server-rendered; see src/shelf.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FRAMEWORK_COPY } from '@m/content/frameworks';
import { pageMeta, shelfTitle } from '@m/content/meta';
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
  if (!f) return {};
  return pageMeta({
    title: shelfTitle(f.framework.name),
    description: `${FRAMEWORK_COPY[f.framework.id].line} Pick one of eight genres to start from.`,
    image: { src: `/art/shelf/${f.i === 0 ? 'story' : 'action'}.webp`, alt: `Key art for ${f.framework.name}` },
  });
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
