'use client';

/**
 * The Sources dialog's body: what each part of the page rests on, the files it shows, and the whole record. This is
 * the place for file paths, table names and ids; the page itself says things in plain words.
 */
import type { FloorL2, JsonValue, MediaItem, Stage } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import { Still, magnify } from './MediaView';
import { basis, cap, compact } from './media';
import { Fields, Fold, Heading, Note, StateFlag, arr, human, obj, plain, str } from './parts';
import { stepsOf } from './recordStatus';
import s from './SourcesDialog.module.css';

const kb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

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
  const rest = Object.entries(it).filter(([k, v]) => v !== undefined && !['kind', 'coverageL1', 'asWritten'].includes(k));
  return (
    <div className={s.sources}>
      {stages.length ? (
        <>
          <Heading>What each stage rests on</Heading>
          <div className={s.rows}>
            {stages.map((t) => (
              <div key={t.key}>
                <b>{t.label}</b><StateFlag state={t.state} />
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
      {stated.length ? <><Heading>Sources</Heading><ul className={s.list}>{stated.map((x) => <li key={x}>{x}</li>)}</ul></> : null}
      {files.length ? (
        <>
          <Heading>{`Files on this page \u00b7 ${files.length}`}</Heading>
          <div className={s.files}>
            {files.map((m) => (
              <div key={m.path}>
                {m.type === 'audio' ? <span className={s.thumb}>Audio</span> : <button type="button" className={s.thumb} onClick={() => magnify(ctx, m)} aria-label={`Inspect ${plain(m.label)}`}><Still ctx={ctx} m={m} frame={0} w={64} /></button>}
                <div>
                  <b>{plain(cap(compact(m.label)))}</b>
                  <small>{[basis(m), m.w ? `${m.w} \u00d7 ${m.h}` : '', m.bytes ? kb(m.bytes) : ''].filter(Boolean).join(' \u00b7 ')}</small>
                  <code>{m.from}</code>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <Heading>Whole record</Heading>
      <Note>{`${page.gameId} / ${String(it.kind)} / ${page.key}`}</Note>
      {rest.map(([k, v]) => <Fold key={k} title={human(k)}><Fields value={v as JsonValue} /></Fold>)}
    </div>
  );
}
