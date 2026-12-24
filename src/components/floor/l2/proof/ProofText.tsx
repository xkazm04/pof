'use client';

/**
 * One named file as text, read from `floor/proof`: whose folder it is in, its size and date, then the text, so the
 * browser's own find works in it. A long file shows its beginning and its end and says how much is left out. Plain
 * text only: nothing in the file is drawn as a page.
 */
import { useEffect, useState } from 'react';
import { proofMeta, type ProofTextMeta } from '@/lib/floor/doorProof';
import { dayWords } from '@/lib/floor/read/derive';
import { fileSize } from '../media';
import { indentJson } from './pretty';
import s from './proof.module.css';

export const proofUrl = (gameId: string, path: string): string => `/api/games/${encodeURIComponent(gameId)}/floor/proof?path=${encodeURIComponent(path)}`;

type Read = { meta: ProofTextMeta; text: string } | { error: string };
const FAILED = 'The file could not be read. Is Poof still running?';

async function load(url: string): Promise<Read> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => null);
      const said = body && typeof body === 'object' && 'error' in body ? String(body.error) : FAILED;
      return { error: said };
    }
    const meta = proofMeta(res.headers.get('X-Poof-File'));
    return meta ? { meta, text: await res.text() } : { error: FAILED };
  } catch {
    return { error: FAILED };
  }
}

export function ProofText({ gameId, path }: { gameId: string; path: string }) {
  const [got, setGot] = useState<{ path: string; read: Read } | null>(null);
  useEffect(() => {
    let live = true;
    load(proofUrl(gameId, path)).then((read) => { if (live) setGot({ path, read }); });
    return () => { live = false; };
  }, [gameId, path]);
  const read = got?.path === path ? got.read : null;
  if (!read) return <p className={s.cannot} role="status">Reading the file.</p>;
  if ('error' in read) return <p className={s.cannot} role="alert">{read.error}</p>;
  const { meta, text } = read, { cut } = meta;
  const shown = !cut && /\.json$/i.test(meta.name) ? indentJson(text) : text;
  const left = cut ? fileSize(cut.omitted) : '';
  return (
    <div className={s.reader}>
      <p className={s.about}>
        <code>{path}</code>
        <span>{[meta.home === 'game' ? 'In the game\u2019s folder' : 'Kept by Poof', fileSize(meta.size), `changed on ${dayWords(meta.modified)}`].join(' \u00B7 ')}</span>
      </p>
      {meta.changed ? <p className={s.warn} role="note">{meta.changed}</p> : null}
      {cut ? <p className={s.warn} role="note">This file is long. Its beginning and its end are shown; {left} in the middle is left out.</p> : null}
      {/* It takes the focus, so the keyboard scrolls it at once. */}
      <div className={s.text} tabIndex={0} role="region" aria-label={`The text of ${meta.name}`} ref={(el) => el?.focus({ preventScroll: true })}>
        {meta.size === 0 ? <p className={s.cannot}>The file is empty.</p> : null}
        <pre>{cut ? text.slice(0, cut.at) : shown}</pre>
        {cut ? <><p className={s.gap}>{`\u2026 ${left} left out of the middle \u2026`}</p><pre>{text.slice(cut.at)}</pre></> : null}
      </div>
    </div>
  );
}
