'use client';

/**
 * The composer's records: how many, from which room, the list they were taken from in words, and each record with a
 * tick the owner can take out and put back. "All" and "None" let them pick a few; "Remove" sends a thought about none.
 * One record reads as one line, with its step and the chosen part, which can be taken off. Whatever was chosen before stays visible as the other choice.
 */
import { THOUGHT_RECORDS_MAX } from '@pof-std/contracts/plain';
import { recordCount } from '@/lib/dispatch/recordOpen';
import { loreTitle } from '@/lib/floor/loreEntry';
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

/** How the composer names a part's kind when it offers to leave it out. */
const PART_NOUN: Readonly<Record<NonNullable<Handed['part']>['type'], string>> = { node: 'box', rule: 'rule', check: 'check', row: 'row', block: 'block', card: 'card' };

const remove = (gameId: string) => thoughtMemory.change(gameId, { records: null, error: null });

const named = (h: Handed) => (h.items.length !== 1 ? `the ${recordCount(h.items.length)} from ${h.roomName}`
  : h.lore ? loreTitle(h.items[0].id, h.items[0].name) : h.items[0].name);

/** What is kept beside the chosen records (or after they were removed), and the one press that swaps them. */
export function OtherChoice({ gameId, records, other, locked }: { gameId: string; records: Handed | null; other: Handed; locked: boolean }) {
  return (
    <div className={s.other} data-role="thought-other">
      <p>{`${other.items.length === 1 ? named(other) : `Your list of ${recordCount(other.items.length)} from ${other.roomName}`} is kept, and is not part of this thought.`}</p>
      <button type="button" className={t.quiet} disabled={locked} onClick={() => thoughtMemory.change(gameId, { records: other, other: records, kind: null, error: null })}>
        {`Make it about ${named(other)} instead`}
      </button>
    </div>
  );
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
  const [only] = handed.items;
  if (handed.lore) {
    return (
      <fieldset className={t.set} disabled={locked} data-role="thought-records">
        <legend className={t.label}>What it is about</legend>
        <p className={s.head}><b role="status">{loreTitle(only.id, only.name)}</b></p>
        {handed.lore.ownerDecides ? <p className={t.says}>Your answer goes to the agent, who writes it into the story documents and the lore.</p> : null}
        <div className={s.tools}><button type="button" className={t.quiet} onClick={() => remove(gameId)}>Remove</button></div>
      </fieldset>
    );
  }
  if (handed.items.length === 1) {
    return (
      <fieldset className={t.set} disabled={locked} data-role="thought-records">
        <legend className={t.label}>The record it is about</legend>
        <p className={s.head}>
          <b role="status">{`${recordCount(1)} from ${handed.roomName}: ${only.name}${handed.part ? ` \u00B7 ${handed.part.name}` : ''}`}</b>
          {handed.step ? <span>Step: {handed.step.name}</span> : null}
          {only.open.length ? <span>{only.open.join(' \u00B7 ')}</span> : null}
        </p>
        <div className={s.tools}>
          {handed.part ? (
            <button type="button" className={t.quiet} onClick={() => thoughtMemory.change(gameId, { records: { ...handed, part: undefined }, error: null })}>
              {`Leave out the ${PART_NOUN[handed.part.type]}, keep the record`}
            </button>
          ) : null}
          <button type="button" className={t.quiet} onClick={() => remove(gameId)}>Remove the record</button>
        </div>
      </fieldset>
    );
  }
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
        <button type="button" className={t.quiet} onClick={() => remove(gameId)}>Remove the records</button>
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
