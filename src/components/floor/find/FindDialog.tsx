'use client';

/**
 * Find (`/` everywhere, Ctrl/Cmd+K in the Hall; the keymap registry's `find` scope drives the keys): one ranked search
 * over areas, L1 entries, L2 records, lore names and Hall matters, with a live preview. Enter opens the right layer.
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import f from './Find.module.css';
import { excerpt, norm, search, type FindDoc, type FindScope } from './findIndex';
import { useFindIndex } from './useFindIndex';
import { ArtImg, GameImg } from '../plan/pictures';
import { COVERAGE_STATE, normalizeState } from '@/lib/floor/states';
import type { ArtResolver } from '../plan/symbols';

export interface FindHandle { move: (delta: number) => void; go: () => void }
export interface FindDialogProps {
  handle: Ref<FindHandle>;
  gameId: string;
  room?: string;
  games: readonly { id: string; title: string }[];
  art: ArtResolver;
  /** A game's picture URL (the open source's media route). */
  media: (gameId: string, path: string) => string;
  onOpen: (d: FindDoc) => void;
  onClose: () => void;
}

const PAGE = 60;
const SCOPES: readonly [FindScope, string][] = [['', 'All'], ['area', 'Areas'], ['row', 'Entries'], ['info', 'Facts & decisions']];
const TRY = ['incomplete', 'missing:art', 'unknown', 'game:rtai'];

function Marked({ text, q }: { text: string; q: string }) {
  const words = norm(q).split(' ').filter((x) => x.length > 1).slice(0, 12).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.join('|')})`, 'ig'));
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i} className={f.mark}>{p}</mark> : p))}</>;
}

function Pic({ d, art, media, className }: { d: FindDoc; art: ArtResolver; media: FindDialogProps['media']; className: string }) {
  if (d.image) return <span className={className}><GameImg src={media(d.g, d.image)} alt="" /></span>;
  if (d.symbol) return <span className={className}><ArtImg art={art} symbol={d.symbol.key} variant={d.symbol.v} /></span>;
  return <span className={className} aria-hidden="true">{d.kind === 'hall' ? '\u25C6' : d.kind === 'lore' ? '\u00B6' : '\u25A1'}</span>;
}

export function FindDialog({ handle, gameId, room, games, art, media, onOpen, onClose }: FindDialogProps) {
  const dlg = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<FindScope>('');
  const [game, setGame] = useState('');
  const [index, setIndex] = useState(0);
  const [base, setBase] = useState(0);
  const { docs, loading } = useFindIndex(true, gameId, games.map((g) => g.id));
  const results = useMemo(() => {
    const hits = search(docs, q, { gameId, room, game, kind });
    if (q || kind) return hits;
    return [...hits.filter((d) => d.kind === 'area' && d.g === gameId), ...hits.filter((d) => !(d.kind === 'area' && d.g === gameId))];
  }, [docs, q, gameId, room, game, kind]);

  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open && typeof d.showModal === 'function') d.showModal();
    input.current?.focus();
    return () => { if (d?.open && typeof d.close === 'function') d.close(); };
  }, []);

  const select = (i: number, scroll: boolean) => {
    if (!results.length) return;
    const n = ((i % results.length) + results.length) % results.length;
    setIndex(n);
    if (n < base || n >= base + PAGE) setBase(Math.floor(n / PAGE) * PAGE);
    if (scroll) requestAnimationFrame(() => list.current?.querySelector(`[data-idx="${n}"]`)?.scrollIntoView?.({ block: 'nearest' }));
  };
  const reset = () => { setIndex(0); setBase(0); };
  useImperativeHandle(handle, () => ({
    move: (delta) => select(index + delta, true),
    go: () => { const d = results[index]; if (d) onOpen(d); },
  }));

  const d = results[index];
  let preview: ReactNode = null;
  if (d) {
    preview = (
      <>
        {d.symbol && <ArtImg art={art} symbol={d.symbol.key} variant={d.symbol.v} className={f.sample} />}
        {d.image && <span className={f.sampleBox}><GameImg src={media(d.g, d.image)} alt={d.name} /></span>}
        <div className={f.eyebrow}>{d.type} {'\u00B7'} {d.gameTitle}</div>
        <h2>{d.name}</h2>
        <p>{d.sub}</p>
        {d.note && <p><Marked text={d.note} q={q} /></p>}
        <small>{d.where} {'\u00B7'} {d.id}</small>
        {d.facets && d.facets.length > 0 && (
          <div className={f.states}>
            {d.facets.map((x) => { const st = COVERAGE_STATE[normalizeState(x.state)]; return <div key={x.label}>{x.label}<span className={f.state}>{st.glyph} {st.word}</span></div>; })}
          </div>
        )}
      </>
    );
  }
  const shown = results.slice(base, base + PAGE);
  return (
    <dialog ref={dlg} className={f.dialog} aria-label="Find" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === dlg.current) onClose(); }}>
      <header className={f.head}>
        <svg width="25" height="25" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 18l4 4M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0" /></svg>
        <input ref={input} type="search" role="combobox" aria-controls="floor-find-list" aria-expanded="true" aria-autocomplete="list" aria-label="Find anything"
          aria-activedescendant={d ? `floor-find-${index}` : undefined} placeholder={'Find an area, entry, fact or decision\u2026'} spellCheck={false} autoComplete="off"
          value={q} onChange={(e) => { setQ(e.target.value); reset(); }} />
        <button type="button" aria-label="Close Find" onClick={onClose}><kbd className={f.kbd}>Esc</kbd></button>
      </header>
      <div className={f.scopes}>
        {SCOPES.map(([k, l]) => <button key={k || 'all'} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); reset(); input.current?.focus(); }}>{l}</button>)}
        <select aria-label="Search scope" value={game} onChange={(e) => { setGame(e.target.value); reset(); input.current?.focus(); }}>
          <option value="">All games</option>
          {games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </div>
      <div className={f.cols}>
        <div ref={list} id="floor-find-list" className={f.list} role="listbox" aria-label="Search results">
          {shown.map((x, i) => {
            const n = base + i, ex = excerpt(x, q, x.note);
            return (
              <button key={`${x.g}:${x.kind}:${x.where}:${x.id}`} type="button" role="option" id={`floor-find-${n}`} data-idx={n} aria-selected={n === index} tabIndex={-1} className={f.hit}
                onPointerMove={() => { if (n !== index) setIndex(n); }} onClick={() => onOpen(x)}>
                <Pic d={x} art={art} media={media} className={f.thumb} />
                <span>
                  <b className={f.ellipsis}><Marked text={x.name} q={q} /></b>
                  <small className={f.ellipsis}>{x.gameTitle} {'\u00B7'} {x.kind === 'area' ? x.sub : `${x.where} \u00B7 ${x.type}`}</small>
                  {ex && <small className={f.ellipsis}><Marked text={ex} q={q} /></small>}
                </span>
              </button>
            );
          })}
          {!results.length && (
            <div className={f.none}>
              <b>{loading ? 'Reading the games\u2026' : 'No matches in this scope'}</b>
              {!loading && <button type="button" className={f.quiet} onClick={() => { setQ(''); setKind(''); setGame(''); reset(); input.current?.focus(); }}>Clear search</button>}
            </div>
          )}
          {results.length > PAGE && (
            <div className={f.nextset}>
              <button type="button" className={f.quiet} disabled={!base} onClick={() => select(base - PAGE, true)}>Previous</button>
              <button type="button" className={f.quiet} disabled={base + PAGE >= results.length} onClick={() => select(base + PAGE, true)}>More results</button>
            </div>
          )}
        </div>
        <aside className={f.preview}>
          <div>
            {preview}
            <div className={f.suggest}><b>Try a filter</b>{TRY.map((t) => <button key={t} type="button" onClick={() => { setQ(t); reset(); input.current?.focus(); }}>{t}</button>)}</div>
          </div>
          {d && <section className={f.launch}><button type="button" className={f.solid} onClick={() => onOpen(d)}>Open {d.kind === 'area' ? d.name : d.at.layer === 'hall' ? 'in the Hall' : d.at.layer === 'item' ? 'detail' : d.where}</button></section>}
        </aside>
      </div>
      <div className={f.help}>
        <span><kbd className={f.kbd}>{'\u2191'}</kbd><kbd className={f.kbd}>{'\u2193'}</kbd> Move <kbd className={f.kbd}>Enter</kbd> Open</span>
        <span role="status">{results.length ? `${(index + 1).toLocaleString('en-US')} of ${results.length.toLocaleString('en-US')}` : loading ? 'Reading\u2026' : 'No matches'}</span>
      </div>
    </dialog>
  );
}
