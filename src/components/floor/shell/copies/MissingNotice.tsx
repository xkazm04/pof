'use client';

/** The database was not there: the newest safe copy, the way back to it, and the choice to start empty. */
import { sinceWords } from '../PageNotice';
import type { Copies } from './client';
import { RestoreControl } from './RestoreControl';
import { RestoreState } from './RestoreState';
import s from './Copies.module.css';

export function MissingNotice({ copies }: { copies: Copies }) {
  const status = copies.status;
  if (!status?.missing) return null;
  const copy = status.missing.copy;
  const open = !status.pending && status.here;
  return (
    <div className={s.section} data-testid="missing-database">
      {copy ? (
        <p>The newest safe copy is from {sinceWords(Date.parse(copy.at))}.</p>
      ) : (
        <p>No safe copy passes its check. Do not delete the folder <code>{status.folder}</code>: an agent may still recover what is in it.</p>
      )}
      <p>Poof did not delete it. It has started with a new, empty file.</p>
      {copy && open && <RestoreControl at={copy.at} busy={copies.busy} label="Restore that copy" onRestore={() => { void copies.restore(copy.name); }} />}
      {open && <button type="button" className={s.button} disabled={copies.busy} onClick={() => { void copies.startEmpty(); }}>Start empty</button>}
      {!status.here && <p>Choose on the computer Poof runs on.</p>}
      <RestoreState copies={copies} />
    </div>
  );
}
