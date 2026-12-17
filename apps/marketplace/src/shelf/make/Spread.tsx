/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The genre spread of one framework (prototype genres.js `spread`): eight panels around a black narrator.
import Link from 'next/link';
import { FRAMEWORK_COPY } from '@m/content/frameworks';
import { pad } from '../format';
import { Icon } from '../icons';
import { cssVars } from '../parts';
import type { ShelfFramework, ShelfGenre } from '../types';
import { Narrator } from './Narrator';

const AREAS = 'abcdefgh';

export function Spread({ index, framework, other, genres }: { index: 0 | 1; framework: ShelfFramework; other: ShelfFramework; genres: readonly ShelfGenre[] }) {
  return (
    <>
      <div className="pagebar">
        <Link prefetch={false} className="backlink as-btn" href="/" data-turn="back" data-up data-return data-carry={`up-home:${index}`}>
          <Icon name="left" />
          Both frameworks
        </Link>
        <span className="eyebrow where">{framework.name} · Pick a starting point</span>
        <Link prefetch={false} className="secondary switch as-btn" href={`/make/${other.id}/`} data-turn="slide" data-replace>
          <Icon name="shuffle" />
          {other.name}
        </Link>
      </div>
      <div className={`spread tone${index}`}>
        {genres.map((g, k) => (
          <Link
            prefetch={false}
            key={g.id}
            className="genre as-btn"
            href={`/make/${framework.id}/${g.id}/`}
            style={cssVars({ gridArea: AREAS[k] ?? 'a', '--i': k })}
            data-genre={g.id}
            aria-label={`${g.name} · ${g.hook}`}
            data-turn="ink"
            data-carry="genre"
          >
            <span className="in">
              <img src={`/art/shelf/genres/${g.img}-s.webp`} alt="" />
            </span>
            <span className="comic-label">
              <b>{pad(k + 1)}</b>
              {g.name}
            </span>
          </Link>
        ))}
        <div className="narr" style={{ gridArea: 't' }}>
          <Narrator
            framework={framework.name}
            line={FRAMEWORK_COPY[framework.id].line}
            genres={genres.map((g) => ({ id: g.id, name: g.name, hook: g.hook, knows: g.knows }))}
          />
        </div>
      </div>
      <div className="folio">
        <span>
          <Icon name="star" size={15} /> Stylised gameplay art
        </span>
        <strong>Starting points to begin from, not finished games</strong>
        <a className="backlink as-btn" href="/what-poof-does/">
          What Poof does <Icon name="right" />
        </a>
      </div>
    </>
  );
}
