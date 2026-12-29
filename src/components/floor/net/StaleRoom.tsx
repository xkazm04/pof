'use client';

import { useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { STALE_TITLE } from '@/lib/game-net/place';
import { Icon } from '@/components/floor/media/Icon';
import { hallDate } from '@/components/floor/hall/format';
import page from '@/components/floor/shared/Page.module.css';
import { NetDoor, netBase, useNetRead } from './GameNet';
import styles from './GameNet.module.css';

type Door = { node: string; name: string; href?: string };
interface Entry extends Door { since: string; because: (Door & { at: string; why: string })[] }
interface StaleAnswer { stale: Entry[]; more: number; notKnown: number }
const PAGE = 50;

export function StaleRoom({ gameId, onBack }: { gameId: string; onBack: () => void }) {
  const [offset, setOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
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
      if (read?.ok && read.data.stale.length === 1 && !read.data.more) setOffset(Math.max(0, offset - PAGE));
      setAttempt((n) => n + 1);
      setNotice(row.name + ' marked still true.');
    } else setNotice('Could not mark still true. ' + result.error);
    setBusy(undefined);
  }
  const go = (forward: boolean) => {
    setOffset((old) => old + (forward ? PAGE : -PAGE));
    setAttempt((n) => n + 1);
  };
  const rows = read?.ok ? read.data.stale : [];
  const again = () => setAttempt((n) => n + 1);
  return <main className={page.room}>
    <nav aria-label="What may be out of date navigation">
      <button type="button" className={page.back} onClick={onBack}><Icon name="back" size={15} />Floor Plan</button>
    </nav>
    <div className={page.page}>
      <header className={page.mast}>
        <div>
          <p className={page.eye}><i aria-hidden="true" />Changed since anybody looked</p>
          <h1>{STALE_TITLE}</h1>
          <p className={page.lead}>Something these stand on was changed after them. Look whether they still hold, and say so.</p>
        </div>
      </header>
      <p role="status" className={styles.notice}>{notice}</p>
      {!read && <p role="status" className={page.say}>Reading what may be out of date…</p>}
      {read && !read.ok && <div className={page.say}><p role="status">Could not read the list. {read.error}</p><button type="button" className={page.again} onClick={again}>Retry</button></div>}
      {read?.ok && !rows.length && <div className={page.say}>
        <p role="status"><b>{offset ? 'No entries on this page.' : 'Nothing is currently flagged.'}</b></p>
        {!offset && <p>When a record, a decision or a piece of lore changes, what stands on it appears here.</p>}
      </div>}
      {rows.length > 0 && <ol start={offset + 1} className={styles.rows}>{rows.map((row) => <li key={row.node}>
        <h2><NetDoor href={row.href} name={row.name} /></h2>
        <ul>{row.because.map((cause) => <li key={JSON.stringify(cause)}>
          <NetDoor href={cause.href} name={cause.name} /> changed on <time dateTime={cause.at}>{hallDate(cause.at, true).split(',')[0]}</time>{cause.why ? <span>{cause.why}</span> : null}
        </li>)}</ul>
        <button type="button" className={page.back} aria-label={'Still true: ' + row.name} disabled={!!busy}
          onClick={() => void stillTrue(row)}>{busy === row.node ? 'Recording…' : 'Still true'}</button>
      </li>)}</ol>}
      {read?.ok && read.data.notKnown > 0 && <p className={styles.quiet}>{read.data.notKnown === 1 ? 'One entry has' : `${read.data.notKnown} entries have`} no date of change, so Poof cannot judge them.</p>}
      {(offset > 0 || (read?.ok && read.data.more > 0)) && <nav className={styles.pages} aria-label="Review pages">
        <button type="button" className={page.back} disabled={offset === 0 || !!busy} onClick={() => go(false)}>Previous</button>
        <button type="button" className={page.back} disabled={!read?.ok || !read.data.more || !!busy} onClick={() => go(true)}>Next</button>
        {read?.ok && read.data.more > 0 && <span className={styles.quiet}>{read.data.more} more after these</span>}
      </nav>}
    </div>
  </main>;
}
