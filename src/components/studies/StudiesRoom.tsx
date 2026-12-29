'use client';

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { STUDIES, STUDIES_TITLE, studyOf, studyRoom, type StudyId } from '@/lib/studies/list';
import type { StudyPageProps } from '@/lib/studies/world';
import { Icon } from '@/components/floor/media/Icon';
import page from '@/components/floor/shared/Page.module.css';
import { PlaceLink } from '@/components/floor/shared/PlaceLink';

const PAGES: Readonly<Record<StudyId, ComponentType<StudyPageProps>>> = {
  book: lazy(() => import('./book/Page')), 'loose-ends': lazy(() => import('./loose-ends/Page')),
  balance: lazy(() => import('./balance/Page')), since: lazy(() => import('./since/Page')),
};
const written = (data: unknown) => !(data && typeof data === 'object' && 'notWritten' in data);

/** The list of the studies, or the one the room names. The frame reads and says how that stands; a study's page draws its answer. */
export function StudiesRoom({ gameId, room, onBack }: { gameId: string; room: string; onBack: () => void }) {
  const id = studyOf(room);
  return <main className={page.room}>
    <nav aria-label="Studies navigation">
      {id ? <PlaceLink className={page.back} at={{ layer: 'room', room: 'studies' }}><Icon name="back" size={15} />Studies</PlaceLink>
        : <button type="button" className={page.back} onClick={onBack}><Icon name="back" size={15} />Floor Plan</button>}
    </nav>
    <div className={page.page}>{id ? <One key={gameId + id} gameId={gameId} id={id} /> : <All />}</div>
  </main>;
}

function Mast({ title, lead }: { title: string; lead: string }) {
  return <header className={page.mast}><div>
    <p className={page.eye}><i aria-hidden="true" />Read from the whole design</p><h1>{title}</h1><p className={page.lead}>{lead}</p>
  </div></header>;
}

function All() {
  return <><Mast title={STUDIES_TITLE} lead="Each reads everything that was written about this game and says one thing about it. None changes anything." />
    <ul className={`${page.list} ${page.doors}`}>{STUDIES.map((s) => <li key={s.id} data-door>
      <div><PlaceLink className={page.door} at={{ layer: 'room', room: studyRoom(s.id) }}>{s.title}</PlaceLink><p>{s.lead}</p></div><Icon name="right" size={15} />
    </li>)}</ul></>;
}

function One({ gameId, id }: { gameId: string; id: StudyId }) {
  const [query, setQuery] = useState(() => new URLSearchParams()), [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<{ data?: unknown; error?: string; of?: string }>({});
  const of = `${attempt}?${query}`, last = useRef(of);
  useEffect(() => {
    last.current = of;
    void tryApiFetch<unknown>(`/api/games/${encodeURIComponent(gameId)}/study/${id}?${of.slice(of.indexOf('?') + 1)}`).then((r) => {
      if (last.current === of) setRead((was) => (r.ok ? { data: r.data, of } : { ...was, error: r.error, of }));
    });
    return () => { last.current = ''; };
  }, [gameId, id, of]);
  const ask = useCallback((next: Record<string, string | null>) => setQuery((was) => {
    const q = new URLSearchParams(was);
    for (const [k, v] of Object.entries(next)) if (v === null) q.delete(k); else q.set(k, v);
    return q;
  }), []);
  const { title, lead } = STUDIES.find((s) => s.id === id)!, Page = PAGES[id], busy = read.of !== of;
  const drawn = useMemo(() => read.data !== undefined && written(read.data) && <Suspense fallback={<p role="status" className={page.say}>Opening the page&hellip;</p>}>
    <Page gameId={gameId} data={read.data} query={query} busy={busy} ask={ask} /></Suspense>, [Page, gameId, read.data, query, busy, ask]);
  return <><Mast title={title} lead={lead} />
    {read.error && <div className={page.say}><p role="status">Could not read this study. {read.error}</p><button type="button" className={page.again} onClick={() => setAttempt((n) => n + 1)}>Retry</button></div>}
    {!read.error && read.data === undefined && <p role="status" className={page.say}>Reading the design&hellip;</p>}
    {read.data !== undefined && !written(read.data) && <p role="status" className={page.say}>This study is not written yet.</p>}
    {drawn}</>;
}
