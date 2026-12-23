/** One reading's earlier values as a small line, with the target as a dashed line, and the same in words beside it. */
import type { Trend } from './trend';
import s from './trend.module.css';

const W = 100, H = 24, PAD = 3;

export function TrendLine({ trend }: { trend: Trend }) {
  const x = (v: number) => PAD + v * (W - 2 * PAD);
  const y = (v: number) => PAD + v * (H - 2 * PAD);
  const last = trend.points[trend.points.length - 1];
  return (
    <span className={s.trend} data-role="l1-trend">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false">
        {trend.targetY === undefined ? null : <line className={s.target} x1={0} x2={W} y1={y(trend.targetY)} y2={y(trend.targetY)} />}
        <polyline className={s.path} points={trend.points.map((p) => `${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ')} />
        <circle className={s.dot} cx={x(last.x)} cy={y(last.y)} r={2.5} />
      </svg>
      <span>{trend.words}</span>
    </span>
  );
}
