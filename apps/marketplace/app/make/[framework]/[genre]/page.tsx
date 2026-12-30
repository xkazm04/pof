// `/make/<framework>/<genre>/`: the genre scene (8 genres per framework). Server-rendered; see src/shelf.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMeta, shelfTitle } from '@m/content/meta';
import { getFrameworkIds, getGenres } from '@m/data/load';
import { STARTER_COUNT } from '@m/shelf/agent/handoff';
import { shelfGenres } from '@m/shelf/data';
import { Scene } from '@m/shelf/make/Scene';
import { frameworkPair, ShelfPage } from '@m/shelf/ShelfPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return getFrameworkIds().flatMap((framework) => getGenres(framework).map((g) => ({ framework, genre: g.id })));
}

function find(frameworkId: string, genreId: string) {
  const pair = frameworkPair();
  const index = pair.findIndex((f) => f.id === frameworkId);
  if (index < 0) return null;
  const i = index as 0 | 1;
  const framework = pair[i];
  const list = shelfGenres(framework.id);
  const k = list.findIndex((g) => g.id === genreId);
  const genre = list[k];
  if (!genre) return null;
  const next = list[(k + 1) % list.length]!;
  const prev = list[(k + list.length - 1) % list.length]!;
  return { i, framework, genre, k, next, prev };
}

export async function generateMetadata({ params }: PageProps<'/make/[framework]/[genre]'>): Promise<Metadata> {
  const { framework, genre } = await params;
  const s = find(framework, genre);
  if (!s) return {};
  return pageMeta({
    title: shelfTitle(s.genre.name),
    description: `${s.genre.hook} ${s.genre.name} is one of ${STARTER_COUNT} starting points in Poof: paste one sentence into your AI coding agent and play a first version.`,
    image: { src: `/art/shelf/genres/${s.genre.img}.webp`, alt: `${s.genre.name}, stylized gameplay art` },
  });
}

export default async function MakeGenre({ params }: PageProps<'/make/[framework]/[genre]'>) {
  const { framework, genre } = await params;
  const s = find(framework, genre);
  if (!s) notFound();
  const base = `/make/${s.framework.id}/`;
  return (
    <ShelfPage
      stage="A"
      view="idea"
      agentSource={{ genre: { id: s.genre.id, title: s.genre.name }, framework: { id: s.framework.id, title: s.framework.name } }}
      prevHref={`${base}${s.prev.id}/`}
      nextHref={`${base}${s.next.id}/`}
    >
      <Scene index={s.i} framework={s.framework} genre={s.genre} position={s.k} next={s.next} />
    </ShelfPage>
  );
}
