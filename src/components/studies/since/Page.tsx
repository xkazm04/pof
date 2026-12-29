import { useState, type ReactNode } from 'react';
import { NetDoor } from '@/components/floor/net/GameNet';
import page from '@/components/floor/shared/Page.module.css';
import type { ChangeHow, Since } from '@/lib/studies/since/changes';
import type { StudyPageProps } from '@/lib/studies/world';
import styles from './Page.module.css';

const kinds: Record<ChangeHow, { word: string; sign: string }> = {
  added: { word: 'Added', sign: '+' },
  changed: { word: 'Changed', sign: '~' },
  decided: { word: 'Decided', sign: '✓' },
  removed: { word: 'Removed', sign: '−' },
  other: { word: 'Other', sign: '•' },
};
const firstRows = 20;

function Rows<T>({ rows, row }: { rows: T[]; row: (item: T, index: number) => ReactNode }) {
  const [all, setAll] = useState(false);
  return <>
    {rows.length > firstRows && <button className={page.again} type="button" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show first 20' : 'Show all (' + rows.length + ')'}
    </button>}
    <ul className={page.list}>{(all ? rows : rows.slice(0, firstRows)).map(row)}</ul>
  </>;
}

export default function Page({ data, query, busy, ask }: StudyPageProps) {
  const answer = data as Since;
  const since = query.get('since') ?? '7d', who = query.get('who') ?? '';
  const doors = new Map(answer.groups.flatMap(({ changes }) => changes.flatMap(({ node, href }) => node && href ? [[node, href] as const] : [])));
  const longer = ['7d', '30d', '365d', '3650d'].find((period) =>
    Date.parse(answer.to) - Number.parseInt(period) * 86_400_000 < Date.parse(answer.from));

  return <div className={page.study}>
    <div className={page.controls}>
      <label>Time period
        <select value={['1d', '7d', '30d'].includes(since) ? since : 'custom'} onChange={(event) => {
          const value = event.currentTarget.value;
          if (value !== 'custom') ask({ since: value });
        }}>
          <option value="1d">Past day</option><option value="7d">Past week</option><option value="30d">Past month</option>
          <option value="custom" disabled>Custom time</option>
        </select>
      </label>
      <form className={styles.date} onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('date');
        if (typeof value === 'string' && value) ask({ since: value });
      }}>
        <label>Since a date (UTC)
          <input key={since} name="date" type="date" max={answer.to.slice(0, 10)} defaultValue={/^\d{4}-\d{2}-\d{2}$/.test(since) ? since : ''} required />
        </label>
        <button className={page.again} type="submit">Apply date</button>
      </form>
      <label>Who
        <select value={who} onChange={(event) => ask({ who: event.currentTarget.value || null })}>
          <option value="">Everyone</option>
          {who && !answer.who.some((person) => person.who === who) && <option value={who}>{who}</option>}
          {answer.who.map((person) => <option key={person.who} value={person.who}>{person.who} ({person.count})</option>)}
        </select>
      </label>
    </div>

    {busy && <p role="status" className={page.say}>Reading changes&hellip;</p>}
    <div className={styles.results} aria-busy={busy}>
      <dl className={page.sums} aria-label="Change counts">
        {(Object.keys(kinds) as ChangeHow[]).map((how) => <div key={how}><dt>{kinds[how].word}</dt><dd>{answer.counts[how]}</dd></div>)}
      </dl>
      {!answer.groups.length && <div className={page.say}>
        <p role="status">Nothing changed since <time dateTime={answer.from}>{answer.from.slice(0, 10)} at {answer.from.slice(11, 16)} UTC</time>.</p>
        {longer && <button className={page.again} type="button" onClick={() => ask({ since: longer })}>Look further back</button>}
      </div>}
      {answer.groups.map(({ id, title, changes }) => <section key={id + ':' + title} className={page.found} aria-label={title}>
        <h2>{title} <span>{changes.length}</span></h2>
        <Rows rows={changes} row={(change, index) => <li className={styles.change} key={index}>
          <span className={page.state}><i aria-hidden="true">{kinds[change.how].sign}</i>{kinds[change.how].word}</span>
          <div><NetDoor name={change.name} href={change.href} /><p>{change.says}</p></div>
          <p>{change.who} · <time dateTime={change.at}>{change.at.slice(0, 10)}</time></p>
        </li>} />
      </section>)}
      {!!answer.touched.length && <section className={page.found} aria-label="Look at these again">
        <h2>Look at these again <span>{answer.touched.length}</span></h2>
        <Rows rows={answer.touched} row={(item) => <li className={styles.touched} key={item.node}>
          <div><NetDoor name={item.name} href={item.href} /></div>
          <div>{item.because.map(({ node, name, why }) => <p key={node}><NetDoor name={name} href={doors.get(node)} /> · {why}</p>)}</div>
        </li>} />
      </section>}
    </div>
  </div>;
}
