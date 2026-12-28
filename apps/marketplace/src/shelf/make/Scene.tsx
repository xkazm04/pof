/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The genre scene (prototype genres.js `ideaPage`): key art with your direction in a balloon, and an
// illustrated first session beside it.
import { ShelfLink } from '../runtime/ShelfLink';
import { FACTS } from '@m/content/facts';
import { FRAMEWORK_COPY } from '@m/content/frameworks';
import { getShowcase } from '@m/data/showcase';
import { SCENE_ROWS, type MarkRow } from '../content/copy';
import { genreArtSet } from '../data';
import { Icon } from '../icons';
import { cssVars, StatusMark, Waves } from '../parts';
import type { ShelfFramework, ShelfGenre } from '../types';
import { SweepDemo, WalkDemo } from './demos';

function Rows({ rows, className }: { rows: readonly MarkRow[]; className: string }) {
  return (
    <ul className={className}>
      {rows.map(([s, t]) => (
        <li key={t}>
          <StatusMark status={s} />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

export function Scene({ index, framework, genre: g, position, next }: { index: 0 | 1; framework: ShelfFramework; genre: ShelfGenre; position: number; next: ShelfGenre }) {
  const story = index === 0;
  const copy = FRAMEWORK_COPY[framework.id];
  const rows = SCENE_ROWS[story ? 'story' : 'action'];
  const spread = `/make/${framework.id}/`;
  /** Finished games of this genre, made with Poof (eight of the sixteen genres have one or two). */
  const finished = getShowcase().games.filter((s) => s.starterGenre === g.id);
  return (
    <>
      <div className="pagebar">
        <ShelfLink className="backlink as-btn" href={spread} data-turn="back" data-up data-replace data-return data-carry={`up-spread:${g.id}`}>
          <Icon name="left" />
          All {framework.name.toLowerCase()} genres
        </ShelfLink>
        <span className="eyebrow where">
          {framework.name} / {g.name}
        </span>
        <ShelfLink className="backlink as-btn" href={`${spread}${next.id}/`} data-turn="slide" data-replace>
          Next: {next.name} <Icon name="right" />
        </ShelfLink>
      </div>
      <div className={`scene tone${index}`}>
        <div className="hero-col">
          <figure className="genre-hero">
            <img src={`/art/shelf/genres/${g.img}.webp`} alt={`${g.name} · Stylized gameplay art`} srcSet={genreArtSet(g.img)} sizes="(min-width:761px) 56vw, 66vw" />
            <span className="stamp">Starting point · Stylized gameplay art</span>
            <blockquote className="balloon">
              <b>You, directing</b>“{g.ask}”
            </blockquote>
            <figcaption>
              <h1 className="display">{g.name}</h1>
              <span className="ripline">{g.hook}</span>
            </figcaption>
          </figure>
          <div className="scene-cta">
            <button type="button" className="primary" data-act="agent">
              Take “{g.name}” to your agent <Icon name="external" />
            </button>
            <span className="fine">An illustration of a first session. Nothing is installed from this page.</span>
            {finished.map((s, i) => (
              <ShelfLink key={s.id} className="text-link as-btn" href={`/showcase/?game=${s.id}`} data-turn="ink">
                {i ? 'And another' : 'See a real one'}: {s.title} <Icon name="right" size={16} />
              </ShelfLink>
            ))}
          </div>
        </div>
        <div className="kit">
          <h2>
            What Poof brings to it <Waves />
          </h2>
          <ol className="session">
            <li style={cssVars({ '--i': 0 })}>
              <b className="beat-n">1</b>
              <div>
                <strong>First the agent reads</strong>
                <div className="chips">
                  {g.knows.map((t) => (
                    <span key={t} className="chip">
                      {t}
                    </span>
                  ))}
                </div>
                <small>
                  From the craft library: {FACTS.craftSubjects} subjects, {FACTS.craftTechniques} techniques <StatusMark status="today" />
                </small>
              </div>
            </li>
            <li style={cssVars({ '--i': 1 })}>
              <b className="beat-n">2</b>
              <div>
                <strong>Then it makes</strong>
                <Rows rows={rows.makes} className="makes" />
              </div>
            </li>
            <li style={cssVars({ '--i': 2 })}>
              <b className="beat-n">3</b>
              <div>
                <strong>Then it checks</strong> <span className="demo-name">{copy.proof}</span>
                {story ? <WalkDemo /> : <SweepDemo seed={position + 7} />}
                <small>
                  {copy.proofLine} <StatusMark status="today" />
                </small>
              </div>
            </li>
          </ol>
          <Rows rows={rows.ships} className="ships" />
        </div>
      </div>
    </>
  );
}
