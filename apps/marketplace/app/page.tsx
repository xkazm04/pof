// `/`: stage A, the cover (the shelf's creator launch). Server-rendered; see src/shelf.
import type { Metadata } from 'next';
import { pageMeta, shelfTitle } from '@m/content/meta';
import { BackCover } from '@m/shelf/BackCover';
import { Cover } from '@m/shelf/cover/Cover';
import { RealGames } from '@m/shelf/cover/RealGames';
import { Arrival } from '@m/shelf/runtime/Arrival';
import { duoPanels, frameworkPair, ShelfPage } from '@m/shelf/ShelfPage';

export const metadata: Metadata = pageMeta({
  title: shelfTitle('Make a game'),
  description:
    'You direct. Your AI agents build. Poof is a game studio that runs on your own machine. Start with one sentence for your AI coding agent.',
  image: { src: '/art/shelf/action.webp', alt: 'A drawn action scene, the cover of Poof' },
});

export default function Home() {
  return (
    <ShelfPage stage="A" view="home" before={<Arrival />}>
      <Cover frameworks={frameworkPair()} panels={duoPanels(['Choices that change the story', 'Role-playing, shooters, tactics, mechs'])} />
      <RealGames />
      <BackCover stage="A" />
    </ShelfPage>
  );
}
