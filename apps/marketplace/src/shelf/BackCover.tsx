/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The back cover that closes every long page (prototype main.js `backCover`).
import Link from 'next/link';
import { POOF_REPO_URL } from '@m/content/facts';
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
          <Link prefetch={false}className="as-btn" href="/" data-turn={stage === 'A' ? 'ink' : 'stage'}>
            Make a game
          </Link>
          <a className="as-btn" href="/what-poof-does/">
            What Poof does
          </a>
          <button type="button" data-act="real:0">
            In development
          </button>
          <button type="button" data-act="agent">
            Start with an agent
          </button>
        </div>
        <p className="bc-fine">
          A prototype. Every game shown is a sample with stylised gameplay art, and nothing installs. Poof has no public address yet: <code>{POOF_REPO_URL}</code>{' '}
          stands in for it.
        </p>
      </div>
    </footer>
  );
}
