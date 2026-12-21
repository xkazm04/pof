/**
 * The plan's small drawings: the room bar, the step marks, the honesty swatch and the demo tag, and the key's samples
 * (`SegBar`, `Skyline`). One definition each, shared by rooms, the footer and the key (Q0 D11, D29).
 */
import type { CSSProperties } from 'react';
import s from './Bars.module.css';
import { stepLook, tally, type Progress, type RoomSummary, type StepRung } from './summary';

export const HATCH_RED = 'floor-hatch-red';
export const HATCH_BLUE = 'floor-hatch-blue';
const LADDER_H: Readonly<Record<string, number>> = { R0: 0.12, R1: 0.3, R2: 0.48, R3: 0.66, R4: 0.84, R5: 1 };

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

/** One column per production step, as tall as its rung; the dashed line is R4 (proven). */
export function Skyline({ steps }: { steps: readonly Pick<StepRung, 'level' | 'state'>[] }) {
  const n = steps.length;
  if (!n) return null;
  const H = 10, gp = n > 14 ? 0.8 : 1.4, bw = (100 - 4 - gp * (n - 1)) / n;
  const ly = (H - H * LADDER_H.R4).toFixed(2);
  return (
    <svg viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={`${n} production steps by rung`}>
      <line className={s.r4} x1="0" x2="100" y1={ly} y2={ly} strokeWidth="1" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" opacity=".7" />
      {steps.map((st, i) => {
        const h = Math.max(1, H * (LADDER_H[st.level] ?? 0.12));
        const a = { x: (2 + i * (bw + gp)).toFixed(2), y: (H - h).toFixed(2), width: bw.toFixed(2), height: h.toFixed(2) };
        if (st.state === 'waiting') return <rect key={i} className={s.wait} {...a} strokeWidth="1" strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />;
        if (st.state === 'blocked') return <rect key={i} {...a} fill={`url(#${HATCH_RED})`} />;
        return <rect key={i} className={st.level === 'R4' || st.level === 'R5' ? s.ok : s.on} {...a} />;
      })}
    </svg>
  );
}

/** Solid done, hatched in progress, empty to do (hatched red when the "to do" part is a miss). */
export function SegBar({ p }: { p: Progress }) {
  const t = p.done + p.partial + p.todo;
  if (!t) return null;
  const W = 94;
  let x = 3;
  const parts: { k: string; fill?: string; cls?: string; w: number; x: number }[] = [];
  for (const [k, n, look] of [['done', p.done, { cls: s.done }], ['partial', p.partial, { fill: `url(#${HATCH_BLUE})` }], ['todo', p.todo, p.missed ? { fill: `url(#${HATCH_RED})` } : null]] as const) {
    if (!n) continue;
    const w = (W * n) / t;
    if (look) parts.push({ k, w, x, ...look });
    x += w;
  }
  const label = `${p.done} ${p.words[0]}${p.partial ? `, ${p.partial} ${p.words[1]}` : ''}${p.todo ? `, ${p.todo} ${p.words[2]}` : ''}`;
  return (
    <svg viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label={label}>
      <rect className={s.track} x="3" y="3" width="94" height="4.4" rx="1" />
      {parts.map((q) => <rect key={q.k} className={q.cls} fill={q.fill} x={q.x.toFixed(2)} y="3" width={q.w.toFixed(2)} height="4.4" />)}
      <rect className={s.edge} x="3" y="3" width="94" height="4.4" rx="1" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** The parts of a room's bar, in one order everywhere: done, in progress, turned down, not checked yet, to do. */
export function meterParts(r: Pick<RoomSummary, 'steps' | 'progress'>): { k: 'done' | 'progress' | 'blocked' | 'todo'; n: number }[] {
  if (r.steps?.length) {
    const t = tally(r.steps);
    return [{ k: 'done', n: t.proven }, { k: 'progress', n: t.progress }, { k: 'blocked', n: t.blocked }, { k: 'todo', n: t.waiting + t.todo }];
  }
  const p = r.progress;
  return p ? [{ k: 'done', n: p.done }, { k: 'progress', n: p.partial }, { k: p.missed ? 'blocked' : 'todo', n: p.todo }] : [];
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

export const KEY_BAR: Progress = { done: 3, partial: 2, todo: 2, words: ['done', 'in progress', 'to do'] };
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
