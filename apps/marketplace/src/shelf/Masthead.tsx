/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); the wordmark is an SVG */
// The masthead (prototype main.js `header`): the wordmark, Create / First collection / Browse, Showcase, What Poof
// does, In development, and the call to action. The prototype's STAGE A · B · C switch is not ported (A is
// home, B and C are preview routes); on B and C its slot carries the "Preview · sample games" mark.
// Shelf pages link with next/link; What Poof does is another surface, so it is a plain link (a full load,
// which leaves the shelf's page styles behind).
import { ShelfLink } from './runtime/ShelfLink';
import { Icon } from './icons';
import type { Stage } from './types';

const HOME: Readonly<Record<Stage, { href: string; label: string }>> = {
  A: { href: '/', label: 'Create' },
  B: { href: '/preview/featured/', label: 'First collection' },
  C: { href: '/preview/browse/', label: 'Browse' },
};

/** Which nav link is this page: the stage's first link (default) or Showcase (/showcase/). */
export type MastCurrent = 'first' | 'showcase';

export function Masthead({ stage, home, current = 'first' }: { stage: Stage; home: boolean; current?: MastCurrent }) {
  const create = stage === 'A';
  const first = HOME[stage];
  const here = current === 'first';
  const showcase = current === 'showcase';
  return (
    <>
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <header>
        <div className="mast">
          <ShelfLink className="brand as-btn" href={first.href} aria-label="Poof home" data-turn={home ? 'ink' : 'back'}>
            <img src="/art/poof.svg" alt="Poof!" />
          </ShelfLink>
          <nav aria-label="Main">
            <ShelfLink className={here ? 'selected as-btn' : 'as-btn'} href={first.href} aria-current={here ? 'page' : undefined} data-turn={home ? 'ink' : 'back'}>
              {first.label}
            </ShelfLink>
            <ShelfLink className={showcase ? 'selected as-btn' : 'as-btn'} href="/showcase/" aria-current={showcase ? 'page' : undefined} data-turn="ink">
              Showcase
            </ShelfLink>
            <a className="as-btn" href="/what-poof-does/">
              What Poof does
            </a>
            <button type="button" className="making" data-act="real:0" aria-label="A game in development">
              <span className="making-long">A game in development</span>
              <span className="making-short">In development</span>
            </button>
          </nav>
          {create ? (
            <button type="button" className="nav-cta" data-act="agent">
              Start with an agent <Icon name="right" size={20} />
            </button>
          ) : (
            <ShelfLink className="nav-cta as-btn" href="/" data-turn="stage">
              Make a game <Icon name="right" size={20} />
            </ShelfLink>
          )}
          {!create && <span className="stamp now preview-mark">Preview · sample games</span>}
        </div>
      </header>
    </>
  );
}
