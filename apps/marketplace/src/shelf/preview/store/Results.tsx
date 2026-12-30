'use client';
/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// The store's results and the reader beside them (prototype store.js `resultsBar`, `card`, `row`, `readerHtml`).
import { useEffect, useRef, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { PROOFS, RUNTIME_LONG } from '../../content/copy';
import { AI_LABELS, audience, cost, gname, isAdult, kind, lengthOf, titleCase, type Catalog } from '../../format';
import { GameGenreIcon, GenreIcon, Icon } from '../../icons';
import { CoverImage, PlayButton } from '../../layers/scenes';
import type { LayerActions } from '../../layers/types';
import { cssVars, Seal } from '../../parts';
import { appear, prefersReducedMotion } from '../../runtime/motion';
import type { ShelfGame } from '../../types';
import { anyActive, SORT_CHOICES, type Filters } from './filters';
import { Select } from './Tools';

/** How long the count takes to roll to its new value (prototype: 340 ms). */
const ROLL_MS = 340;

function Count({ n }: { n: number }) {
  const el = useRef<HTMLElement>(null);
  const from = useRef<number | null>(null);
  useEffect(() => {
    const start = from.current;
    from.current = n;
    // Roll the text node React rendered (nodeValue), so React keeps owning it.
    const node = el.current?.firstChild;
    if (!node || start === null || start === n || prefersReducedMotion()) return;
    const t0 = performance.now();
    let id = 0;
    const step = () => {
      const p = Math.max(0, Math.min(1, (performance.now() - t0) / ROLL_MS));
      const e = 1 - Math.pow(1 - p, 3);
      node.nodeValue = String(Math.round(start + (n - start) * e));
      if (p < 1) id = requestAnimationFrame(step);
    };
    step();
    return () => {
      cancelAnimationFrame(id);
      node.nodeValue = String(n);
    };
  }, [n]);
  return <b ref={el}>{n}</b>;
}

export interface ResultsProps {
  readonly list: readonly ShelfGame[];
  readonly shown: number;
  readonly view: 'grid' | 'list';
  readonly filters: Filters;
  readonly adult: boolean;
  readonly catalog: Catalog;
  readonly picked: string;
  readonly open: LayerActions['open'];
  readonly onSort: (e: ChangeEvent<HTMLSelectElement>) => void;
  readonly onView: (v: 'grid' | 'list', button: HTMLElement) => void;
  readonly onReset: () => void;
  readonly onMore: () => void;
  readonly onPoint: (g: ShelfGame, e: ReactPointerEvent<HTMLElement>) => void;
  readonly onFocusItem: (g: ShelfGame, el: HTMLElement) => void;
}

export function Results({ list, shown, view, filters, adult, catalog, picked, open, onSort, onView, onReset, onMore, onPoint, onFocusItem }: ResultsProps) {
  const slice = list.slice(0, shown);
  const left = list.length - shown;
  const item = (g: ShelfGame, i: number) => {
    const genre = catalog.genres.find((k) => k.id === g.genre);
    const common = {
      type: 'button' as const,
      'data-id': g.id,
      onClick: (e: { currentTarget: HTMLElement }) => open('game', g.id, e.currentTarget),
      onPointerOver: (e: ReactPointerEvent<HTMLElement>) => onPoint(g, e),
      onFocus: (e: { currentTarget: HTMLElement }) => onFocusItem(g, e.currentTarget),
    };
    return view === 'grid' ? (
      <button key={g.id} className={`card${picked === g.id ? ' picked' : ''}`} style={cssVars({ '--i': i % 24 })} {...common}>
        <span className="card-art">
          <CoverImage game={g} sizes="(min-width:1101px) 18vw, (min-width:761px) 22vw, 30vw" lazy alt="" />
          {genre && (
            <span className={`g-chip ${g.framework === 'web-action' ? 'act' : 'story'}`}>
              <GenreIcon path={genre.icon} size={15} />
              {genre.name}
            </span>
          )}
          {isAdult(g) && <span className="b18">18+</span>}
        </span>
        <span className="card-t">
          <strong>{g.title}</strong>
          <small>
            {lengthOf(g)} · {audience(g)}
          </small>
        </span>
      </button>
    ) : (
      <button key={g.id} className={`row${picked === g.id ? ' picked' : ''}`} {...common}>
        <span className="row-art">
          <CoverImage game={g} sizes="140px" lazy alt="" />
        </span>
        <strong>
          {g.title}
          <small>{g.maker}</small>
        </strong>
        <span className="row-genre">
          <GameGenreIcon game={g} genre={genre} /> {gname(catalog, g)}
        </span>
        <span>{lengthOf(g)}</span>
        <span>{AI_LABELS[g.ai.mode]}</span>
        <span>{audience(g)}</span>
      </button>
    );
  };
  return (
    <div id="results" role="region" aria-label="Games" tabIndex={-1}>
      <div className="countbar">
        {/* The digits roll for the eye; a screen reader gets the settled sentence once. */}
        <span className="count" aria-hidden="true">
          <Count n={list.length} /> sample game{list.length === 1 ? '' : 's'}
          {adult ? '' : ' · 18+ hidden'}
        </span>
        <span className="spoken" role="status">{`${list.length} sample game${list.length === 1 ? '' : 's'}${adult ? '' : ', 18+ hidden'}`}</span>
        {anyActive(filters) && (
          <button type="button" className="reset" onClick={onReset}>
            Clear filters <Icon name="close" size={15} />
          </button>
        )}
        <Select name="sort" label="Sort by" choices={SORT_CHOICES} value={filters.sort ?? ''} onChange={onSort} />
        <div className="layout" role="group" aria-label="View">
          {(['grid', 'list'] as const).map((k) => (
            <button key={k} type="button" aria-label={`${titleCase(k)} view`} aria-pressed={view === k} onClick={(e) => onView(k, e.currentTarget)}>
              <Icon name={k} size={20} />
            </button>
          ))}
        </div>
      </div>
      {!list.length ? (
        <div className="empty">
          <img src="/art/shelf/empty-s.webp" srcSet="/art/shelf/empty-s.webp 800w, /art/shelf/empty.webp 1600w" sizes="(min-width:761px) 520px, 66vw" alt="" width={800} height={450} />
          <h3>Nothing on the shelf matches</h3>
          <p>Loosen a filter, or clear them all.</p>
          <button type="button" className="primary" onClick={onReset}>
            Show every game
          </button>
        </div>
      ) : (
        <>
          <div className={view === 'grid' ? 'cards' : 'rows'}>{slice.map(item)}</div>
          {left > 0 && (
            <div className="more-row">
              <button type="button" className="secondary" onClick={onMore}>
                Show {Math.min(24, left)} more
                <small>
                  {shown} of {list.length}
                </small>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function Reader({ game: g, catalog, open, animate }: { game: ShelfGame | undefined; catalog: Catalog; open: LayerActions['open']; animate: boolean }) {
  const body = useRef<HTMLDivElement>(null);
  const id = g?.id;
  useEffect(() => {
    if (animate) appear(body.current);
  }, [id, animate]);
  if (!g) {
    return (
      <div className="reader-empty">
        <div className="burst" aria-hidden="true">
          <span>?</span>
        </div>
        <p>Point to a game to read about it here.</p>
      </div>
    );
  }
  const d = g.rating.descriptors;
  const themes = d.themes.map((t) => t.replaceAll('-', ' ')).join(', ');
  const genre = catalog.genres.find((k) => k.id === g.genre);
  return (
    <>
      <div className="reader-art" key={`a${g.id}`}>
        <CoverImage game={g} sizes="30vw" />
        <span className="stamp">Sample · Gameplay art</span>
      </div>
      <div className="reader-body" ref={body}>
        <span className="eyebrow">By {g.maker}</span>
        <h2>{g.title}</h2>
        <div className="meta">
          <span>
            <GameGenreIcon game={g} genre={genre} /> {gname(catalog, g)}
          </span>
          <span>{kind(catalog, g)}</span>
          <span>
            <Icon name="time" size={16} /> {lengthOf(g)}
          </span>
          <span>{audience(g)}</span>
          <span>{AI_LABELS[g.ai.mode]}</span>
          <span>{cost(g)}</span>
        </div>
        <p>{g.logline}</p>
        <dl className="mini-facts">
          <div>
            <dt>Live AI</dt>
            <dd>
              {RUNTIME_LONG[g.ai.mode]}
              {g.ai.mode === 'none' ? '' : g.ai.fallback === 'authored' ? ' Also plays without a model.' : ' Needs a model to run.'}
            </dd>
          </div>
          <div>
            <dt>Content</dt>
            <dd>
              Violence: {d.violence}. Sexual content: {d.sexual}.{themes ? ` Themes: ${themes}.` : ''}
            </dd>
          </div>
        </dl>
        <div className="reader-cert">
          <Seal />
          <span>
            <b>Sample certificate</b>
            {PROOFS.map((p) => p.name).join(' · ')}: all passed
          </span>
        </div>
        <div className="actions">
          <PlayButton game={g} open={open} />
          <button type="button" className="secondary" onClick={(e) => open('game', g.id, e.currentTarget)}>
            Open <Icon name="right" />
          </button>
        </div>
      </div>
    </>
  );
}
