// `/showcase/`: "Made with Poof", ten real games to start a beginner dreaming (after prototype "A. The shelf"). The
// first screen is server-rendered; the header and the grid are one client island (src/shelf/showcase). Which games
// can be played is read at build time from public/play/<id>/ (git-ignored, copied by scripts/import-showcase.mjs).
import type { Metadata } from 'next';
import { getShowcase } from '@m/data/showcase';
import { Headline } from '@m/shelf/parts';
import { ShelfPage } from '@m/shelf/ShelfPage';
import { playableIds } from '@m/shelf/showcase/playable';
import { Showcase } from '@m/shelf/showcase/Showcase';

export const metadata: Metadata = {
  title: { absolute: 'Poof! — Made with Poof' },
  description: 'Ten playable games, each made by one AI agent from one approved picture. Play one here, then make your own with Poof.',
};

export default function ShowcasePage() {
  const s = getShowcase();
  const playable = playableIds(s.games.map((g) => g.id));
  const hours = Math.round(s.games.reduce((sum, g) => sum + g.hours, 0) / s.games.length);
  return (
    <ShelfPage stage="A" view="home" mastCurrent="showcase">
      <div className="sc-intro">
        <Headline lead="Make your" word="dream game" />
        <p>
          Each of these ten games was made by one AI agent from one approved picture, in about {hours} hours. Pick one, play it right here, then
          start your own.
        </p>
      </div>
      <Showcase games={s.games} featured={s.featured} agent={s.agent} engine={s.engine} split={s.split} playable={playable} />
    </ShelfPage>
  );
}
