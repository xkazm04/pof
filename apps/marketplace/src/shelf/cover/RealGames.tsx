/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); media is pre-sized by scripts/import-showcase.mjs */
// The home page's proof, between the three moves and the back cover: the ten real games of /showcase/, named as
// real, with a picture of the one the showcase opens on. Server component.
import { getShowcase } from '@m/data/showcase';
import { Icon } from '../icons';
import { ShelfLink } from '../runtime/ShelfLink';
import { FRAME_SIZE, showcaseMedia } from '../showcase/media';

export function RealGames() {
  const s = getShowcase();
  const hours = Math.round(s.games.reduce((sum, g) => sum + g.hours, 0) / s.games.length);
  const shown = s.games.find((g) => g.id === s.featured);
  return (
    <section className="shelf-band" data-reveal aria-labelledby="real-h">
      <img src={showcaseMedia.frame(s.featured)} width={FRAME_SIZE.w} height={FRAME_SIZE.h} alt={shown ? `${shown.title}, a game made with Poof` : ''} loading="lazy" />
      <div>
        <span className="stamp">Made with Poof</span>
        <h2 id="real-h">Ten real games, one agent each</h2>
        <p>Each one grew from a single approved picture in about {hours} hours of an AI agent’s work. Watch them being played and see what went into them.</p>
        <ShelfLink className="primary as-btn" href="/showcase/" data-turn="ink">
          See the ten games <Icon name="right" />
        </ShelfLink>
      </div>
    </section>
  );
}
