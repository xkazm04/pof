'use client';

import { useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { STALE_TITLE } from '@/lib/game-net/place';
import { NetDoor, netBase, useNetRead } from './GameNet';
import styles from './GameNet.module.css';

type Door = { node: string; name: string; href?: string };
interface Entry extends Door { since: string; because: (Door & { at: string; why: string })[] }
interface StaleAnswer { stale: Entry[]; more: number; notKnown: number }
const PAGE = 50;

export function StaleRoom({ gameId, onBack }: { gameId: string; onBack: () => void }) {
  const [pages, setPages] = useState([0]);
  const offset = pages.at(-1)!;
  const [attempt, setAttempt] = useState(0);
  const [reviewed, setReviewed] = useState(new Set<string>());
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState('');
  const base = netBase(gameId);
  const read = useNetRead<StaleAnswer>(base + '/net/stale?limit=' + PAGE + '&offset=' + offset + '&attempt=' + attempt);
  async function stillTrue(row: Entry) {
    setBusy(row.node);
    setNotice('');
    const gate = await tryApiFetch<{ token: string }>(base + '/status/gate');
    const result = gate.ok ? await tryApiFetch(base + '/status/write', {
      method: 'POST', headers: { 'Content-Type': 'application/json', [STATUS_GATE_HEADER]: gate.data.token },
      body: JSON.stringify({ op: 'looked', nodes: [row.node], by: 'owner' }),
    }) : gate;
    if (result.ok) {
      setReviewed((ids) => new Set([...ids, row.node]));
      setNotice(row.name + ' marked still true.');
    } else setNotice('Could not mark still true. ' + result.error);
    setBusy(undefined);
  }
  const go = (forward: boolean) => {
    setPages((old) => forward ? [...old, offset + PAGE - reviewed.size] : old.slice(0, -1));
    setAttempt((n) => n + 1);
    setReviewed(new Set());
  };
  return <main className={styles.room}>
    <button type="button" onClick={onBack}>Back</button>
    <h1>{STALE_TITLE}</h1>
    <p role="status">{notice}</p>
    {!read && <p role="status">Reading what may be out of date…</p>}
    {read && !read.ok && <><p role="status">Could not read the list. {read.error}</p><button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button></>}
    {read?.ok && <>
      {!read.data.stale.length && <p role="status">{offset ? 'No entries on this page.' : 'Nothing is currently flagged.'}</p>}
      {read.data.notKnown > 0 && <p>{read.data.notKnown} nodes have missing change dates.</p>}
      <ol start={offset + 1}>{read.data.stale.map((row) => <li key={row.node}>
        <h2><NetDoor href={row.href} name={row.name} /></h2>
        <ul>{row.because.map((cause) => <li key={JSON.stringify(cause)}>
          <NetDoor href={cause.href} name={cause.name} /> changed on <time dateTime={cause.at}>{cause.at.slice(0, 10)}</time>. {cause.why}
        </li>)}</ul>
        <button type="button" aria-label={'Still true: ' + row.name} disabled={!!busy || reviewed.has(row.node)}
          onClick={() => void stillTrue(row)}>{reviewed.has(row.node) ? 'Reviewed' : busy === row.node ? 'Recording…' : 'Still true'}</button>
      </li>)}</ol>
    </>}
    <nav aria-label="Review pages">
      <button type="button" disabled={pages.length < 2 || !!busy} onClick={() => go(false)}>Previous</button>
      <button type="button" disabled={!read?.ok || !read.data.more || !!busy} onClick={() => go(true)}>Next</button>
    </nav>
  </main>;
}
