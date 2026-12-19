/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// Stage A, the cover (prototype main.js `split`): the one question, the two panels, and below the fold the
// three moves that follow.
import { ShelfLink } from '../runtime/ShelfLink';
import { MOVES } from '../content/copy';
import { cssVars, Duo, Headline, Starlets, Waves, type DuoPanel } from '../parts';
import { Icon } from '../icons';
import type { ShelfFramework } from '../types';

export function Cover({ frameworks, panels }: { frameworks: readonly [ShelfFramework, ShelfFramework]; panels: readonly [DuoPanel, DuoPanel] }) {
  const hrefs = [`/make/${frameworks[0].id}/`, `/make/${frameworks[1].id}/`] as const;
  return (
    <>
      <div className="first-screen">
        <div className="opening">
          <div className="title-lockup">
            <Starlets />
            <Headline lead="What will you" word="make?" />
            <Waves />
          </div>
          <p>
            You direct. Your AI agents build. <strong>Poof</strong> is a game studio that runs on your own machine, with the AI agents you already use.
          </p>
        </div>
        <div className="frame">
          <Duo panels={panels} hrefs={hrefs} />
        </div>
        <div className="folio">
          <span>
            <Icon name="star" size={15} /> Illustration
          </span>
          <strong>
            <Icon name="pointer" size={19} /> Pick a panel to open its genres
          </strong>
          <span>Both frameworks in development</span>
        </div>
      </div>
      <section className="moves" aria-labelledby="moves-h">
        <div className="chapter-title">
          <h2 id="moves-h">Three moves</h2>
          <Starlets />
        </div>
        <ol>
          {MOVES.map((m, i) => (
            <li key={m.title} data-reveal style={cssVars({ '--i': i })}>
              <span className="move-art">
                <img src={`/art/shelf/${m.img}-s.webp`} alt="" loading="lazy" />
                <b>{i + 1}</b>
              </span>
              <h3>{m.title}</h3>
              <p>{m.body}</p>
              {m.to === 'agent' ? (
                <button type="button" className="text-link" data-act="agent">
                  {m.label} <Icon name="right" size={16} />
                </button>
              ) : m.to === 'genres' ? (
                <ShelfLink className="text-link as-btn" href={hrefs[0]} data-turn="ink">
                  {m.label} <Icon name="right" size={16} />
                </ShelfLink>
              ) : (
                <a className="text-link as-btn" href="/what-poof-does/">
                  {m.label} <Icon name="right" size={16} />
                </a>
              )}
            </li>
          ))}
        </ol>
        <p className="fine-print">This page is a preview of Poof, and its games are samples. Poof itself comes from its GitHub repository, set up by your agent.</p>
      </section>
    </>
  );
}
