/**
 * The plan's small drawings: the room bar, the step marks, the honesty swatch and the demo tag. One definition each, shared by rooms, the footer and the key (Q0 D11, D29).
 */
import type { CSSProperties } from 'react';
import s from './Bars.module.css';
import { stepLook, tally, type RoomSummary, type StepRung } from './summary';

export const HATCH_RED = 'floor-hatch-red';
export const HATCH_BLUE = 'floor-hatch-blue';

/** The hatch patterns every bar refers to; rendered once per Floor Plan root. */
export function BarDefs() {
  return (
    <svg className={s.defs} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={HATCH_RED} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect className={s.hbRed} width="4" height="4" /><rect className={s.hbRed2} width="1.4" height="4" />
        </pattern>
        <pattern id={HATCH_BLUE} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect className={s.hbAcc} width="4" height="4" /><rect className={s.hbAcc2} width="2" height="4" />
        </pattern>
      </defs>
    </svg>
  );
}

/** The parts of a room's bar, in one order everywhere: done, in progress, turned down, not checked yet, to do. */
export function meterParts(r: Pick<RoomSummary, 'steps' | 'progress'>): { k: 'done' | 'progress' | 'blocked' | 'todo' | 'unknown'; n: number }[] {
  if (r.steps?.length) {
    const t = tally(r.steps);
    return [{ k: 'done', n: t.proven }, { k: 'progress', n: t.progress }, { k: 'blocked', n: t.blocked }, { k: 'todo', n: t.waiting + t.todo }];
  }
  const p = r.progress;
  return p ? [{ k: 'done', n: p.done }, { k: 'progress', n: p.partial }, { k: p.missed ? 'blocked' : 'todo', n: p.todo }, { k: 'unknown', n: p.unknown ?? 0 }] : [];
}

/**
 * A room's bar: solid is done (or proven), hatched is in progress, ticked rose is work a check turned down (or a missed
 * target), empty is to do. One bar for every kind of room, so two rooms compare at a glance; pattern as well as colour.
 */
export function Meter({ r }: { r: Pick<RoomSummary, 'steps' | 'progress'> }) {
  const parts = meterParts(r).filter((p) => p.n > 0);
  if (!parts.length) return null;
  return <span className={s.meter} data-role="l0-room-bar">{parts.map((p) => <i key={p.k} data-k={p.k} style={{ flexGrow: p.n }} />)}</span>;
}

/** One mark per production step, in pipeline order, each with its own drawing: tick proven, cross turned down, dashed not checked yet. */
export function Pips({ steps, width, height }: { steps: readonly Pick<StepRung, 'level' | 'state'>[]; width: number; height: number }) {
  const n = steps.length;
  if (!n) return null;
  const gp = 3, w = Math.min((width - gp * (n - 1)) / n, height * 2.2), h = height, c = h / 2, q = Math.min(3.2, h * 0.2, w * 0.24);
  return (
    <svg className={s.pips} width={width} height={h} viewBox={`0 0 ${width} ${h}`} aria-hidden="true">
      {steps.map((st, i) => {
        const x = i * (w + gp), cx = x + w / 2, k = stepLook(st);
        return (
          <g key={i} data-k={k}>
            <rect x={(x + 0.6).toFixed(2)} y="0.6" width={(w - 1.2).toFixed(2)} height={h - 1.2} rx={Math.min(3.5, h * 0.24)} />
            {k === 'proven' && <path d={`M${cx - q} ${c}l${q * 0.75} ${q * 0.8}l${q * 1.25} ${-q * 1.6}`} />}
            {k === 'blocked' && <path d={`M${cx - q * 0.8} ${c - q * 0.8}l${q * 1.6} ${q * 1.6}m0 ${-q * 1.6}l${-q * 1.6} ${q * 1.6}`} />}
          </g>
        );
      })}
    </svg>
  );
}

export const KEY_STEPS: Pick<StepRung, 'level' | 'state'>[] = [
  { level: 'R2', state: 'reached' }, { level: 'R4', state: 'reached' }, { level: 'R2', state: 'blocked' },
  { level: 'R1', state: 'waiting' }, { level: 'R3', state: 'reached' }, { level: 'R5', state: 'reached' },
];

/** The honesty swatch: the room's drawing in miniature (also blocked / needs you / held). */
export function Swatch({ state, style, className }: { state: string; style?: CSSProperties; className?: string }) {
  return <span className={`${s.sw} ${className ?? ''}`} data-s={state} style={style} aria-hidden="true" />;
}

/** Any invented thing says so. */
export function DemoTag({ className }: { className?: string }) {
  return <span className={`${s.demoTag} ${className ?? ''}`}>Demo</span>;
}
