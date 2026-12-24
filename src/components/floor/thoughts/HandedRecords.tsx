'use client';

/**
 * The composer's records: how many, from which room, the list they were taken from in words, and each record with a
 * tick the owner can take out and put back. "All" and "None" let them pick a few; "Remove" sends a thought about none.
 */
import { THOUGHT_RECORDS_MAX } from '@pof-std/contracts';
import { recordCount } from '@/lib/dispatch/recordOpen';
import s from './Handed.module.css';
import t from './Thoughts.module.css';
import { chosenOf, thoughtMemory, type Handed } from './thoughtMemory';

/** Why these records can not be sent as they are; null when they can. */
export function handedProblem(h: Handed): string | null {
  const n = chosenOf(h).length;
  if (n === 0) return 'No record is chosen. Tick at least one, or remove the records.';
  if (n <= THOUGHT_RECORDS_MAX) return null;
  return `One thought takes at most ${THOUGHT_RECORDS_MAX} records and ${n} are chosen. Take ${n - THOUGHT_RECORDS_MAX} out, or close this and narrow the room with its search or filters.`;
}

export function HandedRecords({ gameId, handed, locked }: { gameId: string; handed: Handed; locked: boolean }) {
  const chosen = chosenOf(handed).length;
  const set = (out: ReadonlySet<string>) => thoughtMemory.change(gameId, { records: { ...handed, out }, error: null });
  const flip = (id: string) => {
    const out = new Set(handed.out);
    if (!out.delete(id)) out.add(id);
    set(out);
  };
  const problem = handedProblem(handed);
  return (
    <fieldset className={t.set} disabled={locked} data-role="thought-records">
      <legend className={t.label}>Records to hand over</legend>
      <p className={s.head}>
        <b role="status">{`${recordCount(chosen)} from ${handed.roomName}${chosen < handed.items.length ? ` (of ${handed.items.length})` : ''}`}</b>
        {handed.filter ? <span>Listed as: {handed.filter}</span> : null}
      </p>
      <div className={s.tools}>
        <button type="button" className={t.quiet} disabled={handed.out.size === 0} onClick={() => set(new Set())}>All</button>
        <button type="button" className={t.quiet} disabled={chosen === 0} onClick={() => set(new Set(handed.items.map((i) => i.id)))}>None</button>
        <button type="button" className={t.quiet} onClick={() => thoughtMemory.change(gameId, { records: null, error: null })}>Remove the records</button>
      </div>
      <ul className={s.pick}>
        {handed.items.map((i) => (
          <li key={i.id}>
            <label>
              <input type="checkbox" checked={!handed.out.has(i.id)} onChange={() => flip(i.id)} />
              <span>{i.name}{i.open.length ? <small>{i.open.join(' \u00B7 ')}</small> : null}</span>
            </label>
          </li>
        ))}
      </ul>
      {problem && <p className={t.problem} role="alert">{problem}</p>}
    </fieldset>
  );
}
