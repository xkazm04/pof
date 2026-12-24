/** What the answer holds beside the grids: files that could not be read, the other test runs and the test arena. */
import type { FloorCombat } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import { count, dateWords } from './model';
import s from './Combat.module.css';

const Facts = ({ facts }: { facts: readonly { label: string; value: string }[] }) => (
  <dl className={s.facts}>{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
);

export function Extras({ combat }: { combat: FloorCombat }) {
  const { sessions, arena, notes } = combat;
  return (
    <>
      {notes.length ? <section className={shared.sec} data-role="combat-notes"><h3>Notes</h3><ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul></section> : null}
      {sessions.length ? (
        <details className={`${shared.sources} ${shared.sec}`} data-role="combat-sessions">
          <summary>{count(sessions.length, 'other test run')}</summary>
          {sessions.map((x) => (
            <div key={x.id} className={s.block}>
              <b>{x.title}</b>
              <p className={shared.muted}>{dateWords(x.ranAt)}</p>
              <Facts facts={x.facts} />
              <p className={shared.muted}>Read from {x.file}</p>
            </div>
          ))}
        </details>
      ) : null}
      {arena.length ? (
        <details className={`${shared.sources} ${shared.sec}`} data-role="combat-arena">
          <summary>The test arena</summary>
          {arena.map((a) => <div key={a.name} className={s.block}><b>{a.name}</b><Facts facts={a.facts} /></div>)}
        </details>
      ) : null}
    </>
  );
}
