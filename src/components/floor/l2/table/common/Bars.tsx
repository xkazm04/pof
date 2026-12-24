/** Small charts of the rules pages: labelled horizontal bars on one scale, and a row of choices. Values are always printed. */
import type { CSSProperties, ReactNode } from 'react';
import s from './Rules.module.css';

export interface BarRow {
  key: string; name: ReactNode; sub?: string; value: number; shown: ReactNode; note?: string;
  on?: boolean; off?: boolean; onClick?: () => void;
  /** What the figures do not say: shown under the bar, so touch and keyboard have it too. */
  said?: string;
  /** The row's name in the address; a row that opens something then keeps its link on the name. */
  part?: string;
}

/** `max` sets the scale (default: the largest value); `mark` draws a dashed reference at a value. */
export function Bars({ rows, max, mark, nameWidth, valueWidth, label }: { rows: readonly BarRow[]; max?: number; mark?: number; nameWidth?: string; valueWidth?: string; label: string }) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 0);
  const w = (v: number) => `${top > 0 ? Math.max(0, Math.min(100, (v / top) * 100)) : 0}%`;
  const vars = { ...(nameWidth ? { '--name': nameWidth } : {}), ...(valueWidth ? { '--val': valueWidth } : {}) } as CSSProperties;
  return (
    <ul className={s.bars} style={vars} aria-label={label}>
      {rows.map((r) => {
        const linked = r.part && r.onClick;
        const inner = (
          <>
            <span>{linked ? <button type="button" className={s.inline} onClick={r.onClick}>{r.name}</button> : r.name}{r.sub ? <small>{r.sub}</small> : null}</span>
            <span className={s.track}>{r.value > 0 ? <span className={s.fill} style={{ width: w(r.value) }} /> : null}{mark !== undefined ? <i className={s.mark} style={{ left: w(mark) }} /> : null}</span>
            <span className={s.value}>{r.shown}{r.note ? <small>{r.note}</small> : null}</span>
            {r.said ? <span className={s.said}>{r.said}</span> : null}
          </>
        );
        const data = { 'data-on': r.on || undefined, 'data-off': r.off || undefined };
        return <li key={r.key} data-part={r.part}>{r.onClick && !r.part ? <button type="button" className={`${s.bar} ${s.barLink}`} onClick={r.onClick} {...data}>{inner}</button> : <div className={s.bar} {...data}>{inner}</div>}</li>;
      })}
    </ul>
  );
}

export function Choices<T extends string>({ label, options, value, onPick }: { label: string; options: readonly { id: T; name: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className={s.choices} role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onPick(o.id)}>{o.name}</button>)}
    </div>
  );
}

/** 1310 -> "1,310"; keeps up to `d` decimals. */
export const fmt = (n: number, d = 2): string => n.toLocaleString('en-US', { maximumFractionDigits: d });
/** 1 -> "1 kill", 1.5 -> "1.5 kills": singular only when the printed figure is 1. */
export const some = (n: number, word: string, d = 2): string => `${fmt(n, d)} ${fmt(n, d) === '1' ? word : `${word}s`}`;
/** 1 -> "1st". */
export function ordinal(n: number): string {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
