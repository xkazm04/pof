/**
 * The Desk with no record to show: a link to a record the game no longer has, or a read that failed. It says which,
 * offers the closest names, the list and the way back.
 */
import type { Directory, DirEntry } from './directory';
import { KIND_LABEL } from './labels';
import { LinksRow } from './parts';
import s from './MissingRecord.module.css';
import d from './L2Page.module.css';

const wordsOf = (key: string) => key.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
const score = (e: DirEntry, words: readonly string[]) => {
  const hay = `${e.key} ${e.name}`.toLowerCase();
  return words.reduce((a, w) => a + (hay.includes(w) ? 2 : hay.includes(w.slice(0, 3)) ? 1 : 0), 0);
};

/** Records of the kind that share words or a beginning with the asked key; the first of the kind when none does. */
export function nearest(dir: Directory | null, kind: string, key: string, n = 4): DirEntry[] {
  const words = wordsOf(key);
  const seen = new Set<string>();
  const pool = (dir?.entries ?? []).filter((e) => e.kind === kind && !seen.has(e.key) && !!seen.add(e.key));
  return pool.map((e, i) => ({ e, i, v: score(e, words) })).sort((a, b) => b.v - a.v || a.i - b.i).slice(0, n).map((x) => x.e);
}

export default function MissingRecord({ dir, kind, itemKey, backTitle, error, onBack, onBrowse, onRetry, onOpen }: {
  dir: Directory | null; kind: string; itemKey: string; backTitle: string; error?: string; onBack: () => void; onBrowse: () => void; onRetry: () => void; onOpen: (kind: string, key: string) => void;
}) {
  const near = error ? [] : nearest(dir, kind, itemKey);
  const label = (KIND_LABEL[kind] ?? 'record').toLowerCase();
  return (
    <div className={s.missing} role="status">
      <div className={s.card}>
        <h2>{error ? 'This record could not be read' : `No ${label} at this address`}</h2>
        <p>{error ? 'The game\u2019s data did not answer. Nothing was changed.' : `The game has no ${label} called \u201C${itemKey}\u201D. It may have been renamed or removed since the link was made.`}</p>
        {error ? <p className={s.why}>{error}</p> : null}
        <div className={d.btnLine}>
          {error ? <button type="button" className={d.action} onClick={onRetry}>Try again</button> : null}
          <button type="button" className={d.action} onClick={onBack}>Back to {backTitle}</button>
          <button type="button" className={d.action} onClick={onBrowse}>Browse records</button>
        </div>
        {near.length ? <><h3 className={d.sub}>{score(near[0], wordsOf(itemKey)) ? 'Closest records' : 'Records of this kind'}</h3><LinksRow links={near.map((entry) => ({ entry, desc: dir?.rooms[entry.room] ?? '' }))} onOpen={onOpen} /></> : null}
      </div>
    </div>
  );
}
