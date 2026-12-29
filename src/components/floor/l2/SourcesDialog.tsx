'use client';

/**
 * The Sources dialog's body: what each part of the page rests on, the files it shows, and the record (a game's own as it
 * is stored, read when the dialog opens; any other only as far as the page holds it). This is
 * the place for source details, presented in the language of the record.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { isInternalWording } from '@/lib/floor/read/internalWords';
import { tryApiFetch } from '@/lib/api-utils';
import type { FloorL2, JsonValue, MediaItem, Stage } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import { Still, magnify } from './MediaView';
import { basis, cap, compact, fileSize, stageName } from './media';
import { Fields, Fold, Heading, Note, StateFlag, arr, human, obj, plain, str } from './parts';
import { stepsOf } from './recordStatus';
import s from './SourcesDialog.module.css';
import d from './L2Page.module.css';

const isPrivate = (k: string): boolean => k.startsWith('_');
/** The private fields at any depth: the page leaves them out, so this says how many. */
function privates(v: unknown): number {
  if (!v || typeof v !== 'object') return 0;
  return Object.entries(v).reduce((n, [k, x]) => n + (!Array.isArray(v) && isPrivate(k) ? 1 : privates(x)), 0);
}

/** A stored value as it was written: keys unchanged, nothing shortened, what holds more folded. */
function Stored({ v }: { v: unknown }): ReactNode {
  if (v === null || typeof v !== 'object') return <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{String(v)}</span>;
  if (Array.isArray(v)) return <ol className={s.list}>{v.map((x, i) => <li key={i}><Stored v={x} /></li>)}</ol>;
  return (
    <>
      {Object.entries(v).filter(([k]) => !isPrivate(k)).map(([k, x]) => (x !== null && typeof x === 'object'
        ? <Fold key={k} title={k}><Stored v={x} /></Fold>
        : <p key={k}><b>{k}</b>: <Stored v={x} /></p>))}
    </>
  );
}

type Read = { state: 'loading' } | { state: 'failed'; error: string } | { state: 'read'; record: Record<string, unknown>; note?: string };

function WholeRecord({ gameId, own }: { gameId: string; own: { collection: string; id: string } }) {
  const [read, setRead] = useState<Read>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const url = `/api/games/${encodeURIComponent(gameId)}/records?collection=${encodeURIComponent(own.collection)}&id=${encodeURIComponent(own.id)}`;
  useEffect(() => {
    let live = true;
    tryApiFetch<{ record: Record<string, unknown>; note?: string }>(url).then((r) => {
      if (live) setRead(r.ok ? { state: 'read', record: r.data.record, note: r.data.note } : { state: 'failed', error: r.error });
    });
    return () => { live = false; };
  }, [url, attempt]);
  if (read.state === 'loading') return <p role="status">Reading the stored record{'\u2026'}</p>;
  if (read.state === 'failed') {
    const detail = read.error.includes(own.id) || isInternalWording(read.error) ? '' : ': ' + read.error;
    return <><p role="alert">The stored record could not be read{detail}</p><p><button type="button" className={d.action} onClick={() => { setRead({ state: 'loading' }); setAttempt((n) => n + 1); }}>Try again</button></p></>;
  }
  // The shelves and media controls already present the links and files. Keep their routing fields out of the text.
  const record = Object.fromEntries(Object.entries(read.record).filter(([k]) =>
    !['id', 'source', 'links', 'files', 'image', 'notProven', 'unreadable'].includes(k)));
  const parts = obj(record.parts as JsonValue | undefined);
  if (parts) record.parts = Object.fromEntries(Object.entries(parts).map(([key, value]) => {
    const part = obj(value);
    return [human(key), Object.fromEntries(Object.entries(part ?? {}).filter(([field]) => field !== 'proof'))];
  }));
  const hidden = privates(record);
  return (
    <div data-role="stored-record">
      {read.note ? <p role="alert">{read.note}</p> : null}
      {hidden ? <Note>{`${hidden} private ${hidden === 1 ? 'field, whose name starts with "_", is' : 'fields, whose names start with "_", are'} left out.`}</Note> : null}
      <Stored v={record} />
    </div>
  );
}

function collect(v: unknown, out: Map<string, MediaItem>): Map<string, MediaItem> {
  if (Array.isArray(v)) for (const x of v) collect(x, out);
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.path === 'string' && typeof o.from === 'string' && typeof o.type === 'string') out.set(o.path, v as MediaItem);
    else for (const x of Object.values(o)) collect(x, out);
  }
  return out;
}

export default function SourcesBody({ ctx, page }: { ctx: DeskContext; page: FloorL2 }) {
  const it = page.item as Record<string, unknown>;
  const stages = Array.isArray(it.pipeline) ? (it.pipeline as Stage[]) : [];
  const checks = stepsOf(it.steps as JsonValue | undefined).filter((x) => x.raw);
  const files = [...collect(it, new Map()).values()];
  const stated = Array.isArray(it.sources) ? it.sources.filter((x): x is string => typeof x === 'string') : [];
  const written = arr(it.asWritten as JsonValue | undefined).map(obj).filter((x) => x !== undefined);
  const own = it.own as { collection: string; id: string } | undefined;
  const rest = Object.entries(it).filter(([k, v]) => v !== undefined && !['kind', 'coverageL1', 'asWritten'].includes(k));
  return (
    <div className={s.sources}>
      {stages.length ? (
        <>
          <Heading>What each stage rests on</Heading>
          <div className={s.rows}>
            {stages.map((t) => (
              <div key={t.key}>
                <b>{stageName(t, String(it.kind))}</b><StateFlag state={t.state} />
                <p>{t.source ?? 'No source stated.'}{t.bullets?.length ? <small>{[...new Set(t.bullets.map((b) => b.source))].join(' \u00b7 ')}</small> : null}</p>
              </div>
            ))}
          </div>
        </>
      ) : null}
      {checks.length ? (
        <>
          <Heading>What each check reported, word for word</Heading>
          <div className={s.rows}>
            {checks.map((x) => <div key={x.name}><b>{x.name}</b><StateFlag state={x.state} /><p>{x.raw}</p></div>)}
          </div>
        </>
      ) : null}
      {written.length ? (
        <>
          <Heading>As written, with the game{'\u2019'}s own code names</Heading>
          <div className={s.pairs}>{written.map((x, i) => <div key={i}><b>{str(x.of)}</b><p>{str(x.text)}</p></div>)}</div>
        </>
      ) : null}
      {!own && stated.length ? <><Heading>Sources</Heading><ul className={s.list}>{stated.map((x) => <li key={x}>{x}</li>)}</ul></> : null}
      {files.length ? (
        <>
          <Heading>{`Files on this page \u00b7 ${files.length}`}</Heading>
          <div className={s.files}>
            {files.map((m) => (
              <div key={m.path}>
                {m.type === 'audio' ? <span className={s.thumb}>Audio</span> : <button type="button" className={s.thumb} onClick={() => magnify(ctx, m)} aria-label={`Inspect ${plain(m.label)}`}><Still ctx={ctx} m={m} frame={0} w={64} /></button>}
                <div>
                  <b>{plain(cap(compact(m.label)))}</b>
                  <small>{[basis(m), m.w ? `${m.w} \u00d7 ${m.h}` : '', m.bytes ? fileSize(m.bytes) : ''].filter(Boolean).join(' \u00b7 ')}</small>
                  {!own ? <code>{m.from}</code> : null}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      {own || !Array.isArray(it.history) ? <Heading>{own ? 'Whole record' : 'What this page holds'}</Heading> : null}
      {!own && !Array.isArray(it.history) ? <Note>{`${page.gameId} / ${String(it.kind)} / ${page.key}`}</Note> : null}
      {own ? <WholeRecord key={page.key} gameId={page.gameId} own={own} /> : page.item.kind === 'pipeline' && Array.isArray(it.history) ? <Note>This record was removed.</Note> : (
        <>
          <Note>This is what the page was built from, not the stored record: long texts and lists may be shortened.</Note>
          {rest.map(([k, v]) => <Fold key={k} title={human(k)}><Fields value={v as JsonValue} /></Fold>)}
        </>
      )}
    </div>
  );
}
