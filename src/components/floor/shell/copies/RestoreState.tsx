'use client';

/** A restore that waits for the next start, and what came of the last one (`damaged`: only if it failed, for a success is from before the damage). */
import type { Copies } from './client';
import s from './Copies.module.css';

export function RestoreState({ copies, damaged = false }: { copies: Copies; damaged?: boolean }) {
  const { status, problem, busy } = copies;
  return (
    <div role="status">
      {status?.pending && (
        <div className={s.waiting}>
          <p><strong>Close Poof and start it again.</strong> The restore happens then, before the database is opened.</p>
          {status.here && <button type="button" className={s.button} disabled={busy} onClick={() => { void copies.withdraw(); }}>Don{'\u2019'}t restore</button>}
        </div>
      )}
      {status?.lastResult && !(damaged && status.lastResult.ok) && <p className={status.lastResult.ok ? s.note : s.bad}>{status.lastResult.message}</p>}
      {problem && <p className={s.bad}>{problem}</p>}
    </div>
  );
}
