'use client';

/**
 * Find: `/` (or Ctrl/Cmd+K, the way in from the Hall) opens one search over every room, record, lore name and Hall
 * matter of every game. Results are grouped by room with the closest group first; Enter opens the record itself when it
 * has a page. Before a word is typed it shows where you were, what waits for you and every room. Keys come from the
 * keymap registry's `find` scope; the search is `engine.ts`, its language `query.ts`, the loading `loader.ts`.
 */
import { useCallback, useDeferredValue, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import f from './Find.module.css';
import type { FindDoc } from './docs';
import { completions, findAll, homeSections, itemKey, sectionsOf, tips, type FindItem, type FindScope, type FindSection } from './groups';
import { parseQuery } from './query';
import { recentDocs, useRecent } from './recent';
import { useFindIndex } from './useFindIndex';
import { FindRow, markPattern, type MediaUrl } from './FindRow';
import { FindPreview } from './FindPreview';
import { useFloorAt } from '../shell/route';
import { useFocusBack } from '../shell/focusBack';
import { sinceWords } from '../shell/PageNotice';
import { ArtImg } from '../plan/pictures';
import type { ArtResolver } from '../plan/symbols';
import { STALE_ROOM, STALE_TITLE } from '@/lib/game-net/place';
import { PlaceLink } from '@/components/floor/shared/PlaceLink';
import { encodeAt } from '@/lib/floor/url';

export interface FindHandle { move: (delta: number) => void; go: () => void }
export interface FindDialogProps {
  handle: Ref<FindHandle>;
  gameId: string;
  /** The open room's name: its records rank first and load first. */
  room?: string;
  games: readonly { id: string; title: string }[];
  art: ArtResolver;
  /** A game's picture URL (the open source's media route). */
  media: MediaUrl;
  onOpen: (d: FindDoc) => void;
  onClose: () => void;
}

const SCOPES: readonly [FindScope, string][] = [['', 'Everything'], ['area', 'Rooms'], ['row', 'Records'], ['lore', 'Lore'], ['hall', 'The Hall'], ['canon', 'Canon']];
const NONE: ReadonlySet<string> = new Set();
const count = (n: number) => n.toLocaleString('en-US');

/** The chosen line wherever it moved to (the nearest, when it is listed twice); gone, the line now in its place. */
function selectedLine(items: readonly FindItem[], picked: { key: string; at: number } | null): number {
  if (!picked) return 0;
  let best = -1;
  items.forEach((it, i) => { if (itemKey(it) === picked.key && (best < 0 || Math.abs(i - picked.at) < Math.abs(best - picked.at))) best = i; });
  return best >= 0 ? best : Math.max(0, Math.min(picked.at, items.length - 1));
}

export function FindDialog({ handle, gameId, room, games, art, media, onOpen, onClose }: FindDialogProps) {
  const dlg = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const went = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<FindScope>('');
  const [onlyHere, setOnlyHere] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(NONE);
  /** The line the person chose, by name and place; none until they move: then the best match is the selection. */
  const [picked, setPicked] = useState<{ key: string; at: number } | null>(null);
  const [wait, setWait] = useState(false);
  const at = useFloorAt();
  const roomId = at.layer === 'room' || at.layer === 'item' ? at.room : undefined;
  const here = encodeAt(at) ?? '';
  const { indexes, own, version, reading, failed, waiting, checking, old } = useFindIndex(gameId, games.map((g) => g.id), roomId);
  const saved = useRecent((s) => s.list);
  const recent = useMemo(() => recentDocs(saved, gameId, here), [saved, gameId, here]);

  // The typed letter paints first; the results follow in a render the next key may interrupt.
  const late = useDeferredValue(q);
  const asked = late.trim() !== '' || scope !== '';
  const found = useMemo(() => {
    void version; // the index grows in place: a new version is new content
    return asked ? findAll(indexes, late, { gameId, room }, { scope, onlyHere }) : null;
  }, [asked, indexes, version, late, gameId, room, scope, onlyHere]);
  const sections = useMemo<FindSection[]>(() => {
    if (!found) return homeSections(own, recent, scope, waiting);
    const more = completions(late, indexes, gameId);
    return [...(more.length ? [{ key: 'filters', label: 'Narrow to', items: more }] : []), ...sectionsOf(found, open)];
  }, [found, own, recent, scope, waiting, late, indexes, gameId, open]);
  // Tips look through every record, so they are worked out as the index doubles and once more when it is whole.
  const grown = reading ? Math.ceil(Math.log2((own?.docs.length ?? 0) + 1)) : -1;
  const hints = useMemo(() => { void grown; return asked ? [] : tips(own, room, games); }, [asked, own, grown, room, games]);
  const items = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  const words = useMemo(() => [...parseQuery(late).words, ...(found?.read.map((r) => r.to) ?? [])], [late, found]);
  const mark = useMemo(() => markPattern(words), [words]);
  const n = selectedLine(items, picked);
  const cur: FindItem | undefined = items[n];

  const shownRoom = cur?.is === 'hit' && cur.doc.kind === 'area' ? cur.doc : null;
  const inside = useMemo(() => { void version; return shownRoom ? indexes.find((x) => x.gameId === shownRoom.g)?.inside(shownRoom.id, 8) ?? [] : []; }, [shownRoom, indexes, version]);

  const focusBack = useFocusBack();
  useEffect(() => {
    const d = dlg.current, back = focusBack();
    if (d && !d.open && typeof d.showModal === 'function') d.showModal();
    input.current?.focus();
    // Closed without opening anything: back to where the owner was. A result that opened takes the focus itself.
    return () => { if (d?.open && typeof d.close === 'function') d.close(); if (!went.current) back(); };
  }, [focusBack]);

  const reset = () => { setPicked(null); setWait(false); setOpen(NONE); list.current?.scrollTo?.({ top: 0 }); };
  const ask = (text: string) => { setQ(text); reset(); input.current?.focus(); };
  const openDoc = useCallback((d: FindDoc) => { went.current = true; useRecent.getState().add(d); onOpen(d); }, [onOpen]);
  const run = useCallback((it: FindItem) => {
    if (it.is === 'hit') openDoc(it.doc);
    else if (it.is === 'more') setOpen((o) => new Set(o).add(it.group));
    else { setQ(it.query); setPicked(null); setOpen(NONE); }
    if (it.is !== 'hit') input.current?.focus();
  }, [openDoc]);
  const point = useCallback((it: FindItem, at: number) => { setPicked({ key: itemKey(it), at }); setWait(false); }, []);

  // Enter on a first match waits for the open game's rooms: a better match may still be on its way.
  const early = picked === null && (late !== q || (asked && !!reading?.rooms));
  const settle = useEffectEvent(() => { setWait(false); if (cur) run(cur); });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the pending Enter runs when the rooms finish loading, which no event handler sees
  useEffect(() => { if (wait && !early) settle(); }, [wait, early]);
  useImperativeHandle(handle, () => ({
    move: (delta) => {
      if (!items.length) return;
      // One step wraps; a page stops at the ends, so holding PageDown never jumps back to the top.
      const to = Math.abs(delta) === 1 ? (n + delta + items.length) % items.length : Math.max(0, Math.min(items.length - 1, n + delta));
      setPicked({ key: itemKey(items[to]), at: to });
      setWait(false);
      requestAnimationFrame(() => {
        if (to === 0) list.current?.scrollTo?.({ top: 0 });
        else list.current?.querySelector(`[data-idx="${to}"]`)?.scrollIntoView?.({ block: 'nearest' });
      });
    },
    go: () => { if (early) setWait(true); else if (cur) run(cur); },
  }));

  const starts = sections.map((_, i) => sections.slice(0, i).reduce((t, x) => t + x.items.length, 0));
  const manyGames = !onlyHere && games.length > 1;
  const busy = reading?.rooms ? `Reading ${reading.rooms.read} of ${reading.rooms.of} rooms` : reading ? `Reading ${reading.games} more ${reading.games === 1 ? 'game' : 'games'}` : '';
  const answer = found ? (found.total ? `${count(found.total)} ${found.total === 1 ? 'match' : 'matches'} in ${count(found.rooms)} ${found.rooms === 1 ? 'group' : 'groups'}` : busy ? '' : 'No matches') : `${count(indexes.reduce((t, x) => t + x.docs.length, 0))} places to go`;
  const lost = old ? `${old.title ?? `${old.parts} ${old.parts === 1 ? 'part' : 'parts'}`} could not be refreshed, shown from ${sinceWords(old.since)}` : '';
  // Parts with nothing to show of them; a whole game that was not opened is said by `lost`.
  const unread = failed - (old ? old.parts || 1 : 0);
  const missing = unread > 0 ? `${unread} ${unread === 1 ? 'part' : 'parts'} could not be read` : '';
  const status = [wait ? 'Opens the best match when every room is read' : answer, busy, checking.size ? 'Checking what waits for you\u2026' : '', !busy ? lost : '', !busy ? missing : ''];
  return (
    <dialog ref={dlg} className={f.dialog} aria-label="Find anything" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dlg.current) onClose(); }}>
      <header className={f.head}>
        <svg width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5.5 5.5" /></svg>
        <input ref={input} type="text" role="combobox" aria-controls="floor-find-list" aria-expanded="true" aria-autocomplete="list" aria-label="Find anything" enterKeyHint="go"
          aria-activedescendant={cur ? `floor-find-${n}` : undefined} placeholder="Find a room, record, character or decision" spellCheck={false} autoComplete="off"
          value={q} onChange={(e) => { setQ(e.target.value); reset(); }} />
        {q && <button type="button" className={f.clear} onClick={() => ask('')}>Clear</button>}
        <button type="button" className={f.close} aria-label="Close Find" onClick={onClose}><kbd className={f.kbd}>Esc</kbd></button>
      </header>
      <div className={f.scopes}>
        <div role="group" aria-label="What to find">
          {SCOPES.map(([k, l]) => {
            const c = found && q.trim() ? (k ? found.perKind[k] : Object.values(found.perKind).reduce((sum, count) => sum + count, 0)) : undefined;
            return <button key={k || 'all'} type="button" aria-pressed={scope === k} data-none={c === 0 || undefined} onClick={() => { setScope(k); reset(); input.current?.focus(); }}>{l}{c !== undefined && <span>{count(c)}</span>}</button>;
          })}
        </div>
        {games.length > 1 && (
          <div role="group" aria-label="Which games" className={f.where}>
            {([[false, 'All games'], [true, 'This game']] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={onlyHere === v} onClick={() => { setOnlyHere(v); reset(); input.current?.focus(); }}>{l}</button>)}
          </div>
        )}
      </div>
      <div className={f.cols} data-bare={!items.length || undefined}>
        <div className={f.results}>
          {found && found.read.length > 0 && <p className={f.read}>Nothing spelled {found.read.map((r) => `\u201C${r.from}\u201D`).join(', ')}. Showing {found.read.map((r, i) => <span key={r.from}>{i ? ', ' : ''}<b>{r.to}</b></span>)}.</p>}
          <div ref={list} id="floor-find-list" className={f.list} role="listbox" aria-label="Results">
            {sections.map((s, si) => (
              <div key={s.key} role="group" aria-labelledby={s.label ? `floor-find-g${si}` : undefined} aria-label={s.label ? undefined : 'More'} className={f.group}>
                {s.label && (
                  <div id={`floor-find-g${si}`} role="presentation" className={f.gh}>
                    {s.symbol && <ArtImg art={art} symbol={s.symbol} className={f.gs} />}<b>{s.label}</b>
                    {found && manyGames && s.items[0]?.is === 'hit' && s.items[0].doc.kind !== 'area' && <span>{s.items[0].doc.gameTitle}</span>}
                    {s.aside && <em>{s.aside}</em>}
                  </div>
                )}
                {s.items.map((it, i) => (
                  <FindRow key={itemKey(it)} item={it} n={starts[si] + i} selected={starts[si] + i === n}
                    mark={mark} words={words} place={s.key === 'recent' ? 'room' : found && manyGames && s.key === 'rooms' ? 'game' : ''} art={art} media={media} onPoint={point} onRun={run} />
                ))}
              </div>
            ))}
          </div>
          {!items.length && (
            <div className={f.none}>
              <b>{busy ? `${busy}\u2026` : 'Nothing matches'}</b>
              {!busy && <p>{scope || onlyHere ? 'Try everything, in all games.' : 'Try fewer words, or part of a name.'}</p>}
              {!busy && <button type="button" className={f.quiet} onClick={() => { setScope(''); setOnlyHere(false); if (!scope && !onlyHere) setQ(''); reset(); input.current?.focus(); }}>{scope || onlyHere ? 'Search everything' : 'Clear the search'}</button>}
            </div>
          )}
        </div>
        {items.length > 0 && <aside className={f.preview} aria-label="Selected result">
          {cur?.is === 'hit' ? <FindPreview doc={cur.doc} checking={cur.doc.kind === 'hall' && checking.has(cur.doc.g)} inside={inside} art={art} media={media} mark={mark} onOpen={openDoc} />
            : <p className={f.hold}>{cur?.is === 'filter' ? `Press Enter to narrow the search to ${cur.label}.` : cur?.is === 'more' ? 'Press Enter to see them all.' : ''}</p>}
        </aside>}
      </div>
      {hints.length > 0 && (
        <div className={f.tips} role="group" aria-label="Ways to narrow a search">
          <b>Narrow it</b>
          {hints.map((t) => <button key={t.query} type="button" onClick={() => ask(`${t.query} `)}><code>{t.query}</code><span>{t.means}</span></button>)}
        </div>
      )}
      <footer className={f.help}>
        <PlaceLink at={{ layer: 'room', room: STALE_ROOM }} onClick={onClose}>{STALE_TITLE}</PlaceLink>
        <span className={f.hint}><kbd className={f.kbd}>{'\u2191'}</kbd><kbd className={f.kbd}>{'\u2193'}</kbd> move</span><span className={f.hint}><kbd className={f.kbd}>Enter</kbd> open</span><span className={f.hint}><kbd className={f.kbd}>Esc</kbd> close</span>
        <span role="status" className={f.status}>{status.filter(Boolean).join(' \u00B7 ')}</span>
      </footer>
    </dialog>
  );
}
