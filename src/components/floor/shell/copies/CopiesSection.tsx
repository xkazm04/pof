'use client';

/** The safe copies of the database: the last good one, the list, "Copy now" and "Restore". It reads its own data. */
import type { CopyInfo, CopyReason } from '@/lib/copies/types';
import { sinceWords } from '../PageNotice';
import { useCopies } from './client';
import { RestoreControl } from './RestoreControl';
import { RestoreState } from './RestoreState';
import s from './Copies.module.css';

const WHY: Record<CopyReason, string> = {
  start: 'when Poof started',
  daily: 'daily',
  asked: 'you asked',
  'before-migration': 'before an upgrade',
  'before-restore': 'before a restore',
};

const size = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`);
const when = (c: CopyInfo) => sinceWords(Date.parse(c.at));

export function CopiesSection() {
  const copies = useCopies();
  const { status, busy } = copies;
  return (
    <section className={s.section} aria-labelledby="copies-title" data-testid="copies-section">
      <h3 id="copies-title">Copies of your decisions</h3>
      {status && (
        <>
          <p>{status.lastGood ? `Last good copy: ${when(status.lastGood)}.` : 'There is no good copy yet.'}</p>
          {status.database.state === 'damaged' && <p className={s.bad}>The database is damaged now, so no new copy can be made.</p>}
          <button type="button" className={s.button} disabled={busy} onClick={() => { void copies.copyNow(); }}>Copy now</button>
        </>
      )}
      <RestoreState copies={copies} />
      {status && status.copies.length > 0 && (
        <ul className={s.list}>
          {status.copies.map((c) => (
            <li key={c.name}>
              <span>{when(c)} <small>{WHY[c.reason]}, {size(c.bytes)}</small></span>
              {status.here && !status.pending && <RestoreControl at={c.at} busy={busy} onRestore={() => { void copies.restore(c.name); }} />}
            </li>
          ))}
        </ul>
      )}
      {status && !status.here && <p className={s.note}>A restore can be asked for only on the computer Poof runs on.</p>}
      {status && (
        <p className={s.note}>
          A copy is Poof{'\u2019'}s database only. It does not hold the files under <code>~/.pof/games/</code>, voice takes and audio,
          or anything in your games{'\u2019'} own folders. Copies are kept in <code>{status.folder}</code>, on the same drive as the database.
        </p>
      )}
    </section>
  );
}
