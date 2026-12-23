'use client';
// Stage B's first collection (prototype market.js `collection`, `setActive`, `turn`): one dominant poster
// and a strip of nine covers. Changing the game sweeps the next cover in behind a slanted edge in the game's
// own colour, in the direction of travel, while the outgoing cover stays in place until it is covered.
import { useCallback, useEffect, useRef, useState } from 'react';
import { POSTERS } from '../content/posters';
import { audience, cost, gname, kind, lengthOf, pad } from '../format';
import { GameGenreIcon, Icon } from '../icons';
import { CoverImage, PlayButton, ZoomButton } from '../layers/scenes';
import { cssVars } from '../parts';
import { useShelf } from '../runtime/context';
import { prefersReducedMotion } from '../runtime/motion';
import type { ShelfGame } from '../types';

/** How long the outgoing cover and the edge stay after a sweep (prototype: 700 ms). */
const SWEEP_MS = 700;
/** Hover delay before a strip cover takes the poster (prototype: 115 ms). */
const HOVER_MS = 115;

const posterStyle = (i: number) => {
  const p = POSTERS[i]!;
  return cssVars({ '--tone': p.tone, '--shade': p.shade, '--x': `${p.x}%`, '--y': `${p.y}%` });
};

interface Sweep {
  readonly from: number;
  readonly dir: 'next' | 'prev';
  readonly n: number;
}

export function Poster({ ids, initial = 3 }: { ids: readonly string[]; initial?: number }) {
  const shelf = useShelf();
  const games = ids.map((id) => shelf.games.get(id)).filter((g): g is ShelfGame => !!g);
  const [active, setActiveState] = useState(initial);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const activeRef = useRef(initial);
  const hover = useRef(0);
  const seq = useRef(0);
  const count = games.length;

  const setActive = useCallback(
    (i: number, way = 0) => {
      const was = activeRef.current;
      if (i === was) return;
      activeRef.current = i;
      setActiveState(i);
      if (prefersReducedMotion()) {
        setSweep(null);
        return;
      }
      const n = ++seq.current;
      setSweep({ from: was, dir: (way || (i > was ? 1 : -1)) > 0 ? 'next' : 'prev', n });
      window.setTimeout(() => setSweep((s) => (s && s.n === n ? { ...s, from: -1 } : s)), SWEEP_MS);
    },
    [],
  );
  const turn = useCallback(
    (n: number) => {
      window.clearTimeout(hover.current);
      setActive((activeRef.current + n + count) % count, n);
    },
    [count, setActive],
  );

  // The poster's text is drawn anew for each game, its buttons with it: an arrow pressed on one of them puts the focus
  // on the same button of the next game.
  const text = useRef<HTMLDivElement>(null);
  const held = useRef(-1);
  useEffect(() => {
    if (held.current >= 0) text.current?.querySelectorAll('button')[held.current]?.focus({ preventScroll: true });
    held.current = -1;
  }, [active]);

  // Arrow keys step the covers (outside inputs and windows).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const t = e.target as HTMLElement | null;
      if (/INPUT|TEXTAREA|SELECT/.test(t?.tagName ?? '') || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]')) return;
      held.current = t && text.current ? [...text.current.querySelectorAll('button')].findIndex((b) => b === t) : -1;
      turn(e.key === 'ArrowRight' ? 1 : -1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [turn]);

  useEffect(() => () => window.clearTimeout(hover.current), []);

  const g = games[active];
  const p = POSTERS[active];
  if (!g || !p) return null;
  const ghost = sweep && sweep.from >= 0 ? games[sweep.from] : undefined;
  const genre = shelf.catalog.genres.find((k) => k.id === g.genre);

  return (
    <>
      <div className="cover">
        <article className="poster" style={posterStyle(active)} data-id={g.id} {...(sweep ? { 'data-dir': sweep.dir } : {})}>
          {ghost && sweep && (
            <>
              <div className="key-field ghost" style={posterStyle(sweep.from)} aria-hidden="true">
                <CoverImage game={ghost} sizes="(min-width:761px) 100vw, 66vw" />
                <i className="flare f1" />
                <i className="flare f2" />
                <i className="flare f3" />
              </div>
              <i className="swipe" aria-hidden="true" />
            </>
          )}
          <div className="key-field" key={`k${active}`}>
            <CoverImage game={g} sizes="(min-width:761px) 100vw, 66vw" />
            <ZoomButton label="Expand gameplay art" onClick={(el) => shelf.open('zoom', g.id, el)} />
            <i className="flare f1" />
            <i className="flare f2" />
            <i className="flare f3" />
          </div>
          <div className="poster-text" key={`t${active}`} ref={text}>
            <div className="byline">
              <span>Sample game</span>By {g.maker}
            </div>
            <h1 className="game-logo" aria-label={g.title}>
              <span style={cssVars({ '--chars': Math.max(p.top.length, 6) })}>
                {p.top}
                <svg viewBox="0 0 110 90" className="motif" fill="none" stroke="currentColor" strokeWidth="3.1" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                  {p.motif}
                </svg>
              </span>
              <b>{p.bottom}</b>
            </h1>
            <div className="meta">
              <span>
                <GameGenreIcon game={g} genre={genre} /> {gname(shelf.catalog, g)}
              </span>
              <span>{kind(shelf.catalog, g)}</span>
              <span>
                <Icon name="time" size={16} /> {lengthOf(g)}
              </span>
              <span>{audience(g)}</span>
              <span>{cost(g)}</span>
            </div>
            <p>{g.logline}</p>
            <div className="actions">
              <PlayButton game={g} open={shelf.open} />
              <button type="button" className="secondary" onClick={(e) => shelf.open('game', g.id, e.currentTarget)}>
                Game details <Icon name="right" />
              </button>
            </div>
          </div>
        </article>
        <div className="turns">
          <button type="button" title="Previous game" aria-label="Previous game" onClick={() => turn(-1)}>
            <Icon name="left" size={20} />
          </button>
          <span aria-hidden="true">
            {pad(active + 1)} / {pad(count)}
          </span>
          <span className="spoken" role="status">{`${g.title}, ${active + 1} of ${count}`}</span>
          <button type="button" title="Next game" aria-label="Next game" onClick={() => turn(1)}>
            <Icon name="right" size={20} />
          </button>
        </div>
      </div>
      <div className="strip-heading">
        <h2>First collection</h2>
        <i />
        <span className="eyebrow">
          <Icon name="star" /> Nine sample games · Stylised gameplay art
        </span>
      </div>
      <div className="strip" role="group" aria-label="Select a cover">
        {games.map((m, i) => {
          const mg = shelf.catalog.genres.find((k) => k.id === m.genre);
          return (
            <button
              key={m.id}
              type="button"
              className="mini"
              data-cover={i}
              aria-label={`Show ${m.title}`}
              aria-pressed={i === active}
              onClick={(e) => {
                window.clearTimeout(hover.current);
                if (activeRef.current === i) shelf.open('game', m.id, e.currentTarget);
                else setActive(i);
              }}
              onPointerOver={(e) => {
                if (e.pointerType !== 'mouse' || document.querySelector('dialog[open]')) return;
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                window.clearTimeout(hover.current);
                const b = e.currentTarget;
                hover.current = window.setTimeout(() => {
                  if (b.isConnected && b.matches(':hover')) setActive(i);
                }, HOVER_MS);
              }}
              onFocus={(e) => {
                if (e.currentTarget.matches(':focus-visible')) setActive(i);
              }}
            >
              <span>
                <CoverImage game={m} sizes="(min-width:761px) 11vw, 34vw" lazy />
                <i>{pad(i + 1)}</i>
              </span>
              <b>{m.title}</b>
              <small className="mini-g">
                <GameGenreIcon game={m} genre={mg} size={14} />
                {gname(shelf.catalog, m)}
              </small>
            </button>
          );
        })}
      </div>
    </>
  );
}
