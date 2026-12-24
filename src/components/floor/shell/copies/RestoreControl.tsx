'use client';

/** Restore, in two presses: the first says what changes. */
import { useState } from 'react';
import { sinceWords } from '../PageNotice';
import s from './Copies.module.css';

export function RestoreControl({ at, busy, label = 'Restore', onRestore }: { at: string; busy: boolean; label?: string; onRestore: () => void }) {
  const [asked, setAsked] = useState(false);
  const when = sinceWords(Date.parse(at));
  if (!asked) return <button type="button" className={s.button} disabled={busy} onClick={() => setAsked(true)}>{label}</button>;
  return (
    <div className={s.confirm} role="group" aria-label="Confirm the restore">
      <p>
        The next time Poof starts, it goes back to the copy from {when}. What you saved after that will not be in it.
        The files you have now are set aside, not deleted.
      </p>
      <button type="button" className={s.danger} disabled={busy} onClick={() => { setAsked(false); onRestore(); }}>Restore the copy from {when}</button>
      <button type="button" className={s.button} onClick={() => setAsked(false)}>Keep what I have</button>
    </div>
  );
}
