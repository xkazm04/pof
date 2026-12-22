/**
 * Horizontal bars of seconds, one per row, the fastest marked. The scale is the longest bar on show; every bar prints its
 * value, so the length is never the only carrier of the number.
 */
import type { Bar } from './simModel';
import s from './Sim.module.css';

export function SimBars({ bars, label, testId }: { bars: Bar[]; label: string; testId: string }) {
  const max = Math.max(...bars.map((b) => b.seconds), 0) || 1;
  return (
    <ol className={s.bars} aria-label={label} data-testid={testId}>
      {bars.map((b, i) => (
        <li key={`${i}:${b.label}`} className={s.bar} data-best={b.best || undefined}>
          <span className={s.barLabel}>{b.label}</span>
          <span className={s.barTrack} aria-hidden="true"><i style={{ width: `${Math.max(2, (b.seconds / max) * 100)}%` }} /></span>
          <span className={s.barValue}>{b.seconds.toFixed(2)} s{b.best ? <b className={s.best}> fastest</b> : null}</span>
        </li>
      ))}
    </ol>
  );
}
