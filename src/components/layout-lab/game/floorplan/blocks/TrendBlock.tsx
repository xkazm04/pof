'use client';

/**
 * A measured value over time. Room: the newest value large, a sparkline with the target as a dashed line, and in words
 * whether the newest point meets the target and how many of the last twenty missed it (Poof's reading, `trendModel`;
 * the title is in the hover text, the room's name gives the context). Hall: the same with a scale, the
 * first and newest day, failed runs marked with a cross (form, not hue), and the age of the newest point; a point older
 * than the stale limit says so instead of passing for current.
 */
import { BlockTitle } from './BlockTitle';
import { useBlockEnv, type Density } from './blockContext';
import { fmtV, missWords, movedWords, readTrend, targetWords, type TrendB, type TrendRead } from './trendModel';
import { fmtDay } from '../planModel';
import { ageWords } from '../pulseModel';

function Spark({ b, r, tall }: { b: TrendB; r: TrendRead; tall?: boolean }) {
  const pts = r.line.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  const [lx, ly] = r.line[r.line.length - 1];
  return (
    <svg className="fp-spark" data-tall={tall || undefined} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {r.targetY !== null && <line x1="0" x2="100" y1={r.targetY} y2={r.targetY} className="fp-spark-target" vectorEffect="non-scaling-stroke" />}
      <polyline points={pts} className="fp-spark-line" vectorEffect="non-scaling-stroke" />
      {tall && b.points.map((p, i) => p.fail ? (
        <path key={i} d={`M${r.line[i][0] - 0.9},${r.line[i][1] - 3}l1.8,6M${r.line[i][0] + 0.9},${r.line[i][1] - 3}l-1.8,6`} className="fp-spark-fail" vectorEffect="non-scaling-stroke" />
      ) : null)}
      <circle cx={lx} cy={ly} r="1" className="fp-spark-dot" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Verdict({ b, r, rest }: { b: TrendB; r: TrendRead; rest?: boolean }) {
  const t = rest && b.target !== undefined ? `${r.meets ? 'meets' : 'misses'} ${fmtV(b.target)}` : targetWords(b, r);
  const miss = missWords(r);
  return (
    <span className="fp-trend-verdict">
      {t && <span data-meets={r.meets ? 'yes' : 'no'}><i aria-hidden="true">{r.meets ? '✓' : '✕'}</i>{t}</span>}
      {miss && <span data-meets="no" className="fp-trend-miss">{miss}</span>}
      {(!rest || b.target === undefined) && <span data-moved={r.moved}><i aria-hidden="true">{r.moved === 'flat' ? '→' : (r.moved === 'better') === (b.better === 'up') ? '↗' : '↘'}</i>{movedWords(b, r)}</span>}
    </span>
  );
}

export function TrendBlock({ b, density }: { b: TrendB; density: Density }) {
  const { asOf } = useBlockEnv();
  const r = readTrend(b, asOf);
  const age = r.ageDays === null ? '' : r.ageDays === 0 ? 'measured today' : `measured ${ageWords(r.ageDays)}${r.ageDays > 1 ? ' ago' : ''}`;
  const sentence = `${b.title ? `${b.title}: ` : ''}${fmtV(r.newest.value)} ${b.unit} on ${fmtDay(r.newest.at)}; ${[targetWords(b, r), missWords(r), movedWords(b, r), age].filter(Boolean).join('; ')}`;
  if (density === 'room') {
    return (
      <div className="fp-trend-rest" data-density="room" data-block="trend" data-stale={r.stale || undefined} role="img" aria-label={sentence} title={sentence}>
        <span className="fp-trend-now"><b>{fmtV(r.newest.value)}</b> {b.unit}</span>
        <Spark b={b} r={r} />
        <span className="fp-rest-caption fp-trend-cap">
          {r.stale ? <span className="fp-trend-stale">stale: {age}</span> : <Verdict b={b} r={r} rest />}
        </span>
      </div>
    );
  }
  return (
    <div className="fp-trend" data-density="hall" data-block="trend" data-stale={r.stale || undefined}>
      <BlockTitle title={b.title} aside={b.label} />
      <p className="fp-trend-head">
        <b>{fmtV(r.newest.value)}</b><span>{b.unit}</span>
        <span className="fp-trend-age" data-stale={r.stale || undefined}>{r.stale ? `stale: ${age}` : age}</span>
      </p>
      <Verdict b={b} r={r} />
      <div className="fp-trend-chart" role="img" aria-label={sentence}>
        <span className="fp-trend-axis" aria-hidden="true"><span>{fmtV(r.max)}</span><span>{fmtV(r.min)}</span></span>
        <Spark b={b} r={r} tall />
        <span className="fp-trend-days" aria-hidden="true"><span>{fmtDay(r.first.at)}</span>
          {b.target !== undefined && <span className="fp-trend-tkey">- - target {fmtV(b.target)} {b.unit}</span>}
          {r.fails > 0 && <span className="fp-trend-fkey">✕ {r.fails} failed {r.fails === 1 ? 'run' : 'runs'}</span>}
          <span>{fmtDay(r.newest.at)}</span></span>
      </div>
    </div>
  );
}
