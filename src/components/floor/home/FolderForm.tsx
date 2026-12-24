'use client';

/**
 * The one field where the owner names a game's folder. Without `moving` it adds a game; with it, it says where a known
 * game is now. A folder of a game Poof already reads from elsewhere is never taken silently: the page says what would
 * happen and the owner confirms it.
 */
import { useId, useState, type FormEvent } from 'react';
import { invalidateFloor } from '../data/floorSource';
import { useGamesListStore } from '@/stores/gamesListStore';
import type { MoveGameOutcome } from '@/lib/games/gameSummary';
import s from './HomeNotice.module.css';

export interface FolderFormProps {
  /** The game whose folder is being named; absent = add a game. */
  moving?: string;
  /** The game is now in the list and can be opened. */
  onDone: (gameId: string) => void;
}

export function FolderForm({ moving, onDone }: FolderFormProps) {
  const register = useGamesListStore((st) => st.register);
  const move = useGamesListStore((st) => st.move);
  const [root, setRoot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<MoveGameOutcome | null>(null);
  const field = useId(), said = useId(), heading = useId();

  const done = (id: string) => { invalidateFloor(id); setAsk(null); setRoot(''); onDone(id); };
  const answer = (o: MoveGameOutcome) => { if (o.moved || o.same) done(o.id); else setAsk(o); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !root.trim()) return;
    setBusy(true); setError(null); setAsk(null);
    if (moving) {
      const r = await move({ id: moving, root: root.trim() });
      if (r.ok) answer(r.data); else setError(r.error);
    } else {
      const r = await register(root.trim());
      if (r.ok) done(r.data.id);
      else {
        // Refused: it may be a game Poof knows from another folder, which only this page may move.
        const other = await move({ root: root.trim() });
        if (other.ok && !other.data.same) answer(other.data); else setError(r.error);
      }
    }
    setBusy(false);
  };
  const confirm = async () => {
    if (!ask || busy) return;
    setBusy(true); setError(null);
    const r = await move({ id: ask.id, root: ask.to, confirm: true });
    setBusy(false);
    if (r.ok) answer(r.data); else { setAsk(null); setError(r.error); }
  };

  return (
    <section aria-labelledby={heading}>
      <h2 id={heading}>{moving ? 'Moved the game?' : 'Or add a folder that is ready'}</h2>
      <form onSubmit={(e) => { void submit(e); }}>
        <label htmlFor={field}>{moving ? 'Folder where the game is now' : <>Folder of a game that has a <code>pof.game.json</code></>}</label>
        <div className={s.row}>
          <input id={field} className={s.field} value={root} spellCheck={false} autoComplete="off" placeholder="C:\games\my-game" aria-invalid={!!error || undefined} aria-describedby={error ? said : undefined}
            onChange={(e) => { setRoot(e.target.value); setError(null); setAsk(null); }} />
          <button type="submit" className={s.quiet} disabled={busy || !root.trim()}>{busy && !ask ? 'Looking\u2026' : moving ? 'Use this folder' : 'Add game'}</button>
        </div>
        {error && <p id={said} role="alert" className={s.error}>{moving ? 'The folder was not changed' : 'The game was not added'}: {error}</p>}
      </form>
      {ask && (
        <div role="group" aria-label="Confirm the new folder" className={s.ask}>
          <p role="status">{ask.says}</p>
          <div className={s.row}>
            <button type="button" className={s.solid} disabled={busy} onClick={() => { void confirm(); }}>Read it from this folder</button>
            <button type="button" className={s.quiet} disabled={busy} onClick={() => setAsk(null)}>Keep things as they are</button>
          </div>
        </div>
      )}
    </section>
  );
}
