// `/showcase/`: "Made with Poof", ten real games to start a beginner dreaming (after prototype "A. The shelf"). The
// first screen is server-rendered; the header and the grid are one client island (src/shelf/showcase). Which games
// can be played is read at build time from public/play/<id>/ (git-ignored, copied by scripts/import-showcase.mjs).
import type { Metadata } from 'next';
import { pageMeta, shelfTitle } from '@m/content/meta';
import { getShowcase } from '@m/data/showcase';
import { Headline } from '@m/shelf/parts';
import { genreHandoff } from '@m/shelf/agent/handoff';
import { catalog, ShelfPage } from '@m/shelf/ShelfPage';
import { playableIds } from '@m/shelf/showcase/playable';
import { showcaseWords } from '@m/shelf/showcase/words';
import { showcaseMedia } from '@m/shelf/showcase/media';
import { Showcase } from '@m/shelf/showcase/Showcase';

export const metadata: Metadata = pageMeta({
  title: shelfTitle('Ten games made with Poof'),
  description: 'Ten real browser games, each made by one AI agent from one approved picture. See them being played, then make your own with Poof.',
  image: { src: showcaseMedia.frame(getShowcase().featured), alt: 'A game made with Poof, being played' },
});

export default function ShowcasePage() {
  const s = getShowcase();
  const playable = playableIds(s.games.map((g) => g.id));
  const hours = Math.round(s.games.reduce((sum, g) => sum + g.hours, 0) / s.games.length);
  // What "Make your own game" hands the agent for each game: its starter genre, inspired by the game itself.
  const shelf = catalog();
  const handoffs = Object.fromEntries(s.games.map((g) => [g.id, genreHandoff(shelf, g.starterGenre, g.title)] as const));
  return (
    <ShelfPage stage="A" view="home" mastCurrent="showcase">
      <div className="sc-intro">
        <Headline lead="Make your" word="dream game" />
        <p>
          Each of these ten games was made by one AI agent from one approved picture, in about {hours} hours. {showcaseWords(playable.length > 0).invite}
        </p>
      </div>
      <Showcase
        games={s.games}
        featured={s.featured}
        agent={s.agent}
        engine={s.engine}
        split={s.split}
        playable={playable}
        handoffs={handoffs}
      />
    </ShelfPage>
  );
}
