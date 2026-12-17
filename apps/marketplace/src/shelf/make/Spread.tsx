/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The genre spread of one framework (prototype genres.js `spread`): eight panels around a black narrator.
import Link from 'next/link';
import { FRAMEWORK_COPY } from '@m/content/frameworks';
import { artSizes } from '@m/data/load';
import { pad } from '../format';
import { Icon } from '../icons';
import { cssVars } from '../parts';
import type { ShelfFramework, ShelfGenre } from '../types';
import { Narrator } from './Narrator';

const AREAS = 'abcdefgh';

// Tile width as a share of the viewport on a wide screen, per grid area (the 12-column spread: three tile widths),
// times the art's 1.14 zoom. A phone shows two columns (about half the width, 1.08 zoom). The 420 px copy serves the
// narrow tiles and phones; the 800 px copy the wide ones and high-density screens.
const WIDE_VW: Readonly<Record<string, number>> = { a: 35, b: 26, c: 44, d: 26, e: 35, f: 44, g: 26, h: 35 };
// The first row or two are in the first screen on a phone; the rest start below it and load as the reader nears them.
const EAGER_TILES = 4;

function tileArt(img: string, area: string) {
  const sizes = artSizes.genres[img];
  if (!sizes?.xs || !sizes.s) throw new Error(`no genre art ${img}`);
  const url = (suffix: string) => `${artSizes.base.genres}${img}${suffix}.webp`;
  return {
    src: url('-s'),
    srcSet: `${url('-xs')} ${sizes.xs.w}w, ${url('-s')} ${sizes.s.w}w`,
    sizes: `(min-width:761px) ${WIDE_VW[area] ?? 44}vw, 50vw`,
    width: sizes.s.w,
    height: sizes.s.h,
  };
}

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
              <img {...tileArt(g.img, AREAS[k] ?? 'a')} alt="" loading={k < EAGER_TILES ? 'eager' : 'lazy'} decoding="async" />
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
