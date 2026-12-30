'use client';
/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); art is pre-sized by scripts/import-art.mjs */
// Stage C, the store (prototype store.js `catalogue`, `genreWall`, `drawResults`, `storeAct`): two framework
// panels as the first filter, sixteen genres as pictures, a sticky filter bar, a grid or a list, and a reader
// beside the results that shows whichever game is under the pointer or the focus.
//
// Address: every filter but the 18+ one, and `?view=list`, is read after the first paint and kept in step
// (./address.ts, replaceState), so a filtered shelf survives a reload and can be linked.
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { FRAMEWORK_COPY } from '@m/content/frameworks';
import { genreHandoff } from '../../agent/handoff';
import { isAdult } from '../../format';
import { GenreIcon, Icon } from '../../icons';
import { Duo, Headline, type DuoPanel } from '../../parts';
import { useShelf } from '../../runtime/context';
import { replacePageAddress } from '../../runtime/layerHistory';
import { prefersReducedMotion } from '../../runtime/motion';
import type { ShelfGame } from '../../types';
import { readAddress, writeAddress } from './address';
import { anyActive, available, genreChoices, matched, onlyTag, shelfNote, tagChoices, withAdult, withFramework, withoutAdult, type FilterKey, type Filters } from './filters';
import { Reader, Results } from './Results';
import { Tools } from './Tools';

const PAGE = 24;
/** How long the filters rest before the address follows: Safari refuses more than 100 address changes in 30 s. */
const ADDRESS_MS = 300;
/** Hover delay before a card takes the reader (prototype: 70 ms). */
const HOVER_MS = 70;

function scrollToLibrary(): void {
  document.getElementById('library')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'instant' : 'smooth', block: 'start' });
}

export function Store({ panels }: { panels: readonly [DuoPanel, DuoPanel] }) {
  const shelf = useShelf();
  const { catalog, adult, open } = shelf;
  const games = useMemo(() => [...shelf.games.values()], [shelf.games]);
  const [filters, setFilters] = useState<Filters>({});
  const [shown, setShown] = useState(PAGE);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [readerId, setReaderId] = useState('');
  const [animateReader, setAnimateReader] = useState(false);
  const [stuck, setStuck] = useState(false);
  const hover = useRef(0);
  const library = useRef<HTMLElement>(null);
  const fromUrl = useRef(false);

  const list = useMemo(() => matched(games, adult, filters, catalog), [games, adult, filters, catalog]);
  const reader = list.find((g) => g.id === readerId) ?? list[0];
  const tags = useMemo(() => tagChoices(games, adult), [games, adult]);
  const openTags = useMemo(() => tagChoices(games, false).map(([t]) => t), [games]);

  const apply = useCallback((next: Filters) => {
    setFilters(next);
    setShown(PAGE);
    setAnimateReader(false);
  }, []);
  const setFilter = (k: FilterKey, v: string) => apply({ ...filters, [k]: v });

  // Events from the windows: the 18+ gate passed, or a tag picked in a game's details.
  useEffect(
    () =>
      shelf.on((e) => {
        apply(e.type === 'adult' ? withAdult(filters) : onlyTag(filters, e.tag));
        scrollToLibrary();
      }),
    [shelf, apply, filters],
  );

  // The address: read once after hydration, then kept in step.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const asked = readAddress(location.search, catalog, openTags);
      if (anyActive(asked) || asked.sort) apply(asked);
      if (new URLSearchParams(location.search).get('view') === 'list') setView('list');
      fromUrl.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, [apply, catalog, openTags]);
  useEffect(() => {
    if (!fromUrl.current) return;
    const id = window.setTimeout(() => {
      const q = new URLSearchParams(writeAddress(location.search, filters, openTags));
      if (view === 'list') q.set('view', 'list');
      else q.delete('view');
      const s = q.toString();
      const url = `${location.pathname}${s ? `?${s}` : ''}${location.hash}`;
      if (url !== `${location.pathname}${location.search}${location.hash}`) replacePageAddress(url);
    }, ADDRESS_MS);
    return () => window.clearTimeout(id);
  }, [filters, openTags, view]);

  // One genre filtered: the page's "Start with an agent" buttons hand the agent that genre's starter.
  const { setAgentSource } = shelf;
  useEffect(() => {
    setAgentSource(filters.genre ? genreHandoff(catalog, filters.genre) : undefined);
    return () => setAgentSource(undefined);
  }, [catalog, filters.genre, setAgentSource]);

  // The filter bar casts a shadow once it has stuck; the reader sits below it, however tall it is.
  useEffect(() => {
    const bar = document.getElementById('tools');
    const lib = library.current;
    if (!bar || !lib) return;
    const onScroll = () => setStuck(bar.getBoundingClientRect().top <= 0 && window.scrollY > 40);
    const measure = () => lib.style.setProperty('--tools', `${bar.offsetHeight}px`);
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => () => window.clearTimeout(hover.current), []);

  const onSelect = (e: ChangeEvent<HTMLSelectElement>) => {
    const k = e.target.dataset.filter as FilterKey;
    const v = e.target.value;
    if (k === 'audience' && v === 'adult' && !adult) {
      open('dob', '', e.target);
      return;
    }
    setFilter(k, v);
    const el = e.target;
    requestAnimationFrame(() => el.focus({ preventScroll: true }));
  };

  const gate = () => {
    if (!adult) {
      open('dob', '');
      return;
    }
    shelf.lockAdult();
    apply(withoutAdult(filters, games));
  };

  const point = (g: ShelfGame, e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || document.querySelector('dialog[open]')) return;
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    window.clearTimeout(hover.current);
    const b = e.currentTarget;
    hover.current = window.setTimeout(() => {
      if (b.isConnected && b.matches(':hover')) {
        setAnimateReader(true);
        setReaderId(g.id);
      }
    }, HOVER_MS);
  };

  const all = games.length;
  const openToAll = games.filter((g) => !isAdult(g)).length;
  const visible = available(games, adult);

  return (
    <>
      <section className="store-head">
        <div className="store-title">
          <div className="eyebrow">
            <span className="stamp now">Samples</span>Store preview · {all} sample games · Stylized gameplay art
          </div>
          <Headline lead="Pick tonight’s" word="game." />
          <p className="lead">
            Know what you are getting into before you press play: how long it runs, whether it uses an AI model and whose, what is in it, and who approved it.
          </p>
          <div className="quick">
            {(
              [
                ['short', 'Up to 15 min'],
                ['mid', '16 to 45 min'],
                ['long', 'Over 45 min'],
              ] as const
            ).map(([v, t]) => (
              <button
                key={v}
                type="button"
                aria-pressed={filters.time === v}
                onClick={() => {
                  setFilter('time', filters.time === v ? '' : v);
                  scrollToLibrary();
                }}
              >
                <Icon name="time" size={16} />
                {t}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={filters.ai === 'none'}
              onClick={() => {
                setFilter('ai', filters.ai === 'none' ? '' : 'none');
                scrollToLibrary();
              }}
            >
              <Icon name="book" size={16} />
              No live AI
            </button>
          </div>
        </div>
        <div className="frame mini-duo">
          <Duo
            panels={[
              { ...panels[0], line: FRAMEWORK_COPY['decision-story'].ribbon },
              { ...panels[1], line: FRAMEWORK_COPY['web-action'].ribbon },
            ]}
            picked={catalog.frameworks.findIndex((f) => f.id === filters.type)}
            onPick={(i) => {
              const f = catalog.frameworks[i];
              if (f) apply(withFramework(filters, f.id, catalog));
              scrollToLibrary();
            }}
          />
        </div>
      </section>
      <section className="genre-wall" aria-labelledby="wall-h">
        <div className="wall-head">
          <h2 id="wall-h">Browse by genre</h2>
          <span className="eyebrow">Sixteen genres · Stylized gameplay art</span>
        </div>
        <div className="wall">
          {catalog.frameworks.map((f, i) => (
            <div key={f.id} className={`wall-fw ${i ? 'act' : 'story'}`}>
              <h3>{f.name}</h3>
              <div className="wall-grid">
                {catalog.genres
                  .filter((k) => k.framework === f.id)
                  .map((k) => {
                    const n = visible.filter((g) => g.genre === k.id).length;
                    return (
                      <button
                        key={k.id}
                        type="button"
                        className="wall-tile"
                        aria-pressed={filters.genre === k.id}
                        onClick={() => {
                          const on = filters.genre === k.id;
                          apply({ ...filters, type: on ? filters.type : k.framework, genre: on ? '' : k.id });
                          scrollToLibrary();
                        }}
                      >
                        <span className="wall-art">
                          <img src={`/art/shelf/genres/${k.img}-xs.webp`} alt="" loading="lazy" decoding="async" />
                        </span>
                        <span className="wall-name">
                          <GenreIcon path={k.icon} size={16} />
                          {k.name}
                        </span>
                        <small>
                          {n} sample{n === 1 ? '' : 's'}
                        </small>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section id="library" ref={library}>
        <Tools
          filters={filters}
          adult={adult}
          genres={genreChoices(catalog, filters.type)}
          tags={tags}
          stuck={stuck}
          onQuery={(q) => setFilter('query', q)}
          onFramework={(type, button) => {
            apply(withFramework(filters, type, catalog));
            requestAnimationFrame(() => button.focus({ preventScroll: true }));
          }}
          onSelect={onSelect}
          onMore={() => setFilters((f) => ({ ...f, open: !f.open }))}
          onGate={gate}
        />
        <div className="index-body">
          <Results
            list={list}
            shown={shown}
            view={view}
            filters={filters}
            adult={adult}
            catalog={catalog}
            picked={reader?.id ?? ''}
            open={open}
            onSort={onSelect}
            onView={(v, button) => {
              setView(v);
              requestAnimationFrame(() => button.focus({ preventScroll: true }));
            }}
            onReset={() => {
              apply({ sort: filters.sort });
              // The pressed button goes with the filters: the results take the focus, or a keyboard would start over at the top.
              requestAnimationFrame(() => document.getElementById('results')?.focus({ preventScroll: true }));
            }}
            onMore={() => {
              const from = shown;
              setShown((s) => s + PAGE);
              requestAnimationFrame(() => document.querySelectorAll<HTMLElement>('#results .card,#results .row')[from]?.focus({ preventScroll: true }));
            }}
            onPoint={point}
            onFocusItem={(g, el) => {
              if (el.matches(':focus-visible')) {
                setAnimateReader(true);
                setReaderId(g.id);
              }
            }}
          />
          <aside className="game-reader" id="reader" aria-label="About the game in focus">
            <Reader game={reader} catalog={catalog} open={open} animate={animateReader} />
          </aside>
        </div>
        <p className="index-note">
          {shelfNote(openToAll, all - openToAll, adult)}
        </p>
      </section>
    </>
  );
}
