import s from './story.module.css';

const SHOWN = 4;

/** What one check found, a row each: the first few, the rest behind "and N more". */
export function Findings({ rows = [] }: { rows?: readonly string[] }) {
  if (!rows.length) return null;
  const list = (part: readonly string[]) => <ul className={s.bullets}>{part.map((row, i) => <li key={i}>{row}</li>)}</ul>;
  const rest = rows.slice(SHOWN);
  return <>{list(rows.slice(0, SHOWN))}{rest.length ? <details className={s.more}><summary>{`and ${rest.length} more`}</summary>{list(rest)}</details> : null}</>;
}
