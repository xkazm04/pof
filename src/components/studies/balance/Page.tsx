import { useMemo, useState, type ReactNode } from 'react';
import { NetDoor } from '@/components/floor/net/GameNet';
import page from '@/components/floor/shared/Page.module.css';
import { stepsOf, type Break, type NumberField, type NumberRow, type Numbers, type WorthOf } from '@/lib/studies/balance/numbers';
import type { BalanceAnswer } from '@/lib/studies/balance/study';
import type { StudyPageProps } from '@/lib/studies/world';
import css from '@/components/studies/balance/Page.module.css';

const PAGE_SIZE = 25;
const comparisons = { gain: null, cost: null, along: null, path: null };

function fraction(value: number, min: number, max: number) {
  if (max === min) return 0.5;
  if (Number.isFinite(max - min)) return (value - min) / (max - min);
  return (value / 2 - min / 2) / (max / 2 - min / 2);
}

function Table({ label, children }: { label: string; children: ReactNode }) {
  return <div className={css.scroll} tabIndex={0} role="region" aria-label={label}>
    <table aria-label={label}>{children}</table>
  </div>;
}

function Paged<T>({ items, label, children }: { items: T[]; label: string; children: (visible: T[]) => ReactNode }) {
  const [position, setPosition] = useState({ items, offset: 0 });
  const offset = position.items === items ? position.offset : 0;
  const setOffset = (next: number) => setPosition({ items, offset: next });
  const end = Math.min(offset + PAGE_SIZE, items.length);
  return <>
    {children(items.slice(offset, end))}
    {items.length > PAGE_SIZE && <div className={page.facts} role="group" aria-label={label + ' pages'}>
      <button type="button" className={page.again} aria-disabled={offset === 0}
        onClick={() => offset > 0 && setOffset(offset - PAGE_SIZE)}>Previous</button>
      <span role="status">{offset + 1}–{end} of {items.length}</span>
      <button type="button" className={page.again} aria-disabled={end === items.length}
        onClick={() => end < items.length && setOffset(end)}>Next</button>
    </div>}
  </>;
}

function Fields({ fields, doors }: { fields: NumberField[]; doors: Map<string, string | undefined> }) {
  return <Table label="Numeric fields">
    <thead><tr>{['Field', 'Count', 'Smallest', 'Median', 'Largest', 'Standouts'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{fields.map((field) => <tr key={field.path}>
      <th scope="row">{field.label}</th>
      <td>{field.count}{field.missing.length > 0 && <small>{field.missing.length} missing</small>}</td>
      <td>{String(field.min)}</td><td>{String(field.median)}</td><td>{String(field.max)}</td>
      <td>{field.standouts.length ? <details>
        <summary>{field.standouts.length} standout{field.standouts.length === 1 ? '' : 's'}</summary>
        <Paged items={field.standouts} label={field.label + ' standout'}>
          {(items) => <>
            <div className={css.range}>{items.map(({ node, name, value, says }) =>
              <div key={node} className={css.mark} style={{ left: (5 + 90 * fraction(value, field.min, field.max)) + '%' }}>
                <NetDoor href={doors.get(node)} name={name + '. ' + says} />
              </div>)}</div>
            <ol>{items.map(({ node, name, says }) => <li key={node}><NetDoor href={doors.get(node)} name={name} />. {says}</li>)}</ol>
          </>}
        </Paged>
      </details> : 'None'}</td>
    </tr>)}</tbody>
  </Table>;
}

function WorthList({ worth, doors }: { worth: WorthOf; doors: Map<string, string | undefined> }) {
  return <>
    {worth.list.length ? <Paged items={worth.list} label="Worth">{(items) => <Table label="Worth">
      <thead><tr>{['Record', 'Gain', 'Cost', 'Gain / cost', 'Beaten by'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{items.map((row) => <tr key={row.node}>
        <th scope="row"><NetDoor href={doors.get(row.node)} name={row.name} /></th>
        <td>{String(row.gain)}</td><td>{String(row.cost)}</td><td>{String(row.worth)}</td>
        <td>{row.beatenBy ? <NetDoor href={doors.get(row.beatenBy.node)} name={row.beatenBy.name} /> : '—'}</td>
      </tr>)}</tbody>
    </Table>}</Paged> : <p role="status" className={page.say}>No records can be compared for worth.</p>}
    {worth.left.length > 0 && <details>
      <summary>Left out of the comparison ({worth.left.length})</summary>
      <Paged items={worth.left} label="Excluded records">{(items) => <ul className={page.list}>
        {items.map(({ name, node, why }) => <li key={node}><NetDoor href={doors.get(node)} name={name} /><p>{why}</p></li>)}
      </ul>}</Paged>
    </details>}
  </>;
}

function Trend({ numbers, along, path, breaks }: { numbers: Numbers; along: string; path: string; breaks: Break[] }) {
  const steps = stepsOf(numbers, along, path);
  if (!steps.length) return <p role="status" className={page.say}>No records have both values.</p>;
  const min = Math.min(...steps.map(({ value }) => value)), max = Math.max(...steps.map(({ value }) => value));
  const points = steps.map(({ at, value }) => ({
    at, x: 8 + 284 * fraction(at, steps[0].at, steps[steps.length - 1].at), y: 92 - 84 * fraction(value, min, max),
  }));
  const byAt = new Map(points.map(({ at, x, y }) => [String(at), { x, y }]));
  return <>
    <svg viewBox="0 0 300 100" className={css.trend} role="img" aria-label={path + ' along ' + along}>
      <polyline points={points.map(({ x, y }) => x + ',' + y).join(' ')} />
      {points.length === 1 && <circle cx={points[0].x} cy={points[0].y} r={3} />}
      {breaks.map(({ from, to }) => {
        const a = byAt.get(from)!, b = byAt.get(to)!;
        return <line key={from} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
      })}
    </svg>
    <p className={page.facts}>{along}: {String(steps[0].at)} to {String(steps[steps.length - 1].at)}. {path}: {String(min)} to {String(max)}.</p>
    {breaks.length ? <Paged items={breaks} label="Breaks">{(items) => <ul className={css.breaks}>
      {items.map(({ from, says }) => <li key={from}>{says}</li>)}
    </ul>}</Paged> : <p>No breaks in this trend.</p>}
  </>;
}

function cellValue(row: NumberRow, sort: { column: 'name' | 'category' | 'value'; path?: string }) {
  if (sort.column !== 'value') return row[sort.column];
  return sort.path !== undefined && Object.hasOwn(row.values, sort.path) ? row.values[sort.path] : undefined;
}

function Records({ numbers }: { numbers: Numbers }) {
  const [sort, setSort] = useState<{ path?: string; column: 'name' | 'category' | 'value'; descending: boolean }>({ column: 'name', descending: false });
  const sorted = useMemo(() => [...numbers.rows].sort((a, b) => {
    const direction = sort.descending ? -1 : 1;
    const av = cellValue(a, sort), bv = cellValue(b, sort);
    if (av === undefined) return bv === undefined ? 0 : 1;
    if (bv === undefined) return -1;
    return direction * (typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv)));
  }), [numbers, sort]);
  const header = (label: string, column: typeof sort.column, path?: string) => {
    const active = sort.column === column && sort.path === path;
    return <th key={path} scope="col" aria-sort={active ? sort.descending ? 'descending' : 'ascending' : undefined}>
      <button className={page.again} type="button" onClick={() => setSort({ column, path, descending: active && !sort.descending })}>
        {label}{active && <span aria-hidden="true">{sort.descending ? ' ↓' : ' ↑'}</span>}
      </button>
    </th>;
  };
  return <Paged items={sorted} label="Records">{(items) => <Table label="Records">
    <thead><tr>{header('Name', 'name')}{header('Category', 'category')}{numbers.fields.map((field) => header(field.label, 'value', field.path))}</tr></thead>
    <tbody>{items.map((row: NumberRow) => <tr key={row.node}>
      <th scope="row"><NetDoor href={row.href} name={row.name} /></th><td>{row.category ?? '—'}</td>
      {numbers.fields.map(({ path }) => <td key={path}>{Object.hasOwn(row.values, path) ? String(row.values[path]) : '—'}</td>)}
    </tr>)}</tbody>
  </Table>}</Paged>;
}

function Comparison({ title, first, second, fields, query, ask, busy }: {
  title: string; first: [string, string]; second: [string, string]; fields: NumberField[];
} & Pick<StudyPageProps, 'query' | 'ask' | 'busy'>) {
  const queryA = query.get(first[0]) ?? '', queryB = query.get(second[0]) ?? '';
  const [draft, setDraft] = useState({ queryA, queryB, a: queryA, b: queryB });
  if (draft.queryA !== queryA || draft.queryB !== queryB) {
    setDraft({ queryA, queryB, a: queryA, b: queryB });
  }
  const { a, b } = draft;
  const choice = ([, label]: [string, string], value: string, change: (next: string) => void) =>
    <label>{label}<select value={value} onChange={(event) => change(event.target.value)}>
      <option value="">Choose a field</option>
      {fields.map((field) => <option key={field.path} value={field.path}>{field.label}</option>)}
    </select></label>;
  return <form aria-label={title} onSubmit={(event) => {
    event.preventDefault();
    if (a && b && !busy) ask({ [first[0]]: a, [second[0]]: b });
  }}>
    <fieldset className={page.controls} disabled={busy}>
      {choice(first, a, (next) => setDraft({ ...draft, a: next }))}
      {choice(second, b, (next) => setDraft({ ...draft, b: next }))}
      <button type="submit" className={page.again} disabled={!a || !b}>Compare</button>
    </fieldset>
  </form>;
}

export default function Page({ data, query, busy, ask }: StudyPageProps) {
  const { collections, categories = [], numbers, worth, breaks, along, path } = data as BalanceAnswer;
  const doors = useMemo(() => new Map(numbers?.rows.map(({ node, href }) => [node, href])), [numbers]);
  if (!numbers) return <p role="status" className={page.say}>No numeric fields in any collection. Give at least two records in a collection a number at the same path in their <code>data</code>.</p>;
  const category = query.get('category') ?? '';
  const selection = JSON.stringify([numbers.collection, category]);
  return <div className={page.study} aria-busy={busy}>
    {busy && <p role="status" className={page.say}>Updating balance…</p>}
    <fieldset className={page.controls} disabled={busy} aria-label="Records to compare">
      <label>Collection<select value={numbers.collection} onChange={(event) => ask({ collection: event.target.value, category: null, ...comparisons })}>
        {collections.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Category<select value={category} onChange={(event) => ask({ category: event.target.value || null, ...comparisons })}>
        <option value="">All categories</option>
        {category && !categories.includes(category) && <option>{category}</option>}
        {categories.map((name) => <option key={name}>{name}</option>)}
      </select></label>
    </fieldset>
    {numbers.fields.length ? <>
      <section className={page.found}><h2>Numeric fields</h2><Fields key={selection} fields={numbers.fields} doors={doors} /></section>
      <section className={page.found}><h2>What it is worth</h2>
        <Comparison key={selection} title="What it is worth" first={['gain', 'Gain']} second={['cost', 'Cost']} fields={numbers.fields} {...{ query, ask, busy }} />
        {worth && <WorthList key={JSON.stringify([selection, query.get('gain'), query.get('cost')])} worth={worth} doors={doors} />}
      </section>
      <section className={page.found}><h2>Along</h2>
        <Comparison key={selection} title="Along" first={['along', 'Along']} second={['path', 'Value']} fields={numbers.fields} {...{ query, ask, busy }} />
        {breaks && along !== undefined && path !== undefined && <Trend key={JSON.stringify([selection, along, path])} {...{ numbers, along, path, breaks }} />}
      </section>
    </> : <p role="status" className={page.say}>No numeric field is shared by two records in this selection.</p>}
    <section className={page.found}><h2>Records <span>{numbers.rows.length}</span></h2>
      {numbers.rows.length ? <Records key={selection} numbers={numbers} /> : <p className={page.say}>No readable records in this selection.</p>}
    </section>
  </div>;
}
