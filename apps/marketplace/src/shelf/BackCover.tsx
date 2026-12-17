/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The back cover that closes every long page (prototype main.js `backCover`).
import { ShelfLink } from './runtime/ShelfLink';
import { shelfArtSet } from './data';
import type { Stage } from './types';

export function BackCover({ stage }: { stage: Stage }) {
  return (
    <footer className="back-cover">
      <img src="/art/shelf/backcover.webp" srcSet={shelfArtSet('backcover')} sizes="(min-width:761px) 54vw, 66vw" alt="" loading="lazy" />
      <div className="bc-copy">
        <img className="bc-mark" src="/art/poof.svg" alt="Poof!" />
        <p className="bc-line">Make the game you would want to play.</p>
        <div className="bc-links">
          <ShelfLink className="as-btn" href="/" data-turn={stage === 'A' ? 'ink' : 'stage'}>
            Make a game
          </ShelfLink>
          <a className="as-btn" href="/what-poof-does/">
            What Poof does
          </a>
          <button type="button" data-act="real:0">
            See a game in development
          </button>
          <button type="button" data-act="agent">
            Start with an agent
          </button>
        </div>
        <p className="bc-fine">
          A preview. Every game shown is a sample with stylised gameplay art, and nothing installs. Poof has no public download address yet, so
          the instructions you can save from this page carry a placeholder where that address will go.
        </p>
      </div>
    </footer>
  );
}
