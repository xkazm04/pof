/**
 * A plain table of a `Grid` (`simModel`), captioned, scrolling sideways when it is wider than the page. A cell the row
 * does not carry prints `missing` (a dash by default), never a zero. The scrolling box is a focusable region named by the
 * caption, so the keyboard can scroll it.
 */
import { useId } from 'react';
import type { Grid } from './simModel';
import s from './Sim.module.css';

export function SimGrid({ grid, caption, testId, missing = '—' }: { grid: Grid; caption: string; testId: string; missing?: string }) {
  const captionId = useId();
  return (
    <div className={s.gridWrap} data-testid={testId} role="region" aria-labelledby={captionId} tabIndex={0}>
      <table className={s.grid}>
        <caption id={captionId}>{caption}</caption>
        <thead>
          <tr>{grid.columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {grid.rows.map((r) => (
            <tr key={r.key}>
              {grid.columns.map((c) => {
                const v = r.values[c.key];
                return <td key={c.key} data-missing={v === undefined || undefined}>{v === undefined ? missing : String(v)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
