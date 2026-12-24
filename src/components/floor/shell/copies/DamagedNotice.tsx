'use client';

/** The start screen when SQLite says the database is damaged: what that means, the newest good copy, and the way back. */
import { sinceWords } from '../PageNotice';
import type { Copies } from './client';
import { RestoreControl } from './RestoreControl';
import { RestoreState } from './RestoreState';
import s from './Copies.module.css';

export function DamagedNotice({ copies }: { copies: Copies }) {
  const status = copies.status;
  if (!status) return null;
  const good = status.lastGood;
  const written = status.database.lastWritten;
  return (
    <div className={s.damaged} data-testid="damaged-database">
      <p>Poof{'\u2019'}s database, which holds your decisions and answers, is damaged.</p>
      {good ? (
        <p>
          The newest good copy is from {sinceWords(Date.parse(good.at))}. Anything saved after that would be lost
          {written ? ` (the database was last written ${sinceWords(Date.parse(written))})` : ''}. The damaged files are kept.
        </p>
      ) : (
        <p>There is no good copy to restore. Do not delete <code>pof.db</code>: an agent may still recover what is in it.</p>
      )}
      {good && !status.pending && status.here && (
        <RestoreControl at={good.at} busy={copies.busy} label="Restore that copy" onRestore={() => { void copies.restore(good.name); }} />
      )}
      {good && !status.here && <p>Restore it on the computer Poof runs on.</p>}
      <RestoreState copies={copies} damaged />
    </div>
  );
}
