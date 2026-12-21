/**
 * The plan's small drawings (prototype `app.js` `skyline`, `segbar`, `rail`; the hatch patterns of `drawSite`):
 * the step ladder, the done / in progress / to do bar, the honesty swatch and the demo tag. One definition each,
 * shared by rooms, the footer and the key (Q0 D11, D29).
 */
import type { CSSProperties } from 'react';
import s from './Bars.module.css';
import type { Progress, RoomSummary, StepRung } from './summary';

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

/** A room's rail: the step ladder when it has steps, else the bar; nothing for an unmeasured room. */
export function roomRail(r: RoomSummary) {
  if (r.state !== 'measured' && r.state !== 'partial') return null;
  if (r.steps?.length) return <Skyline steps={r.steps} />;
  if (r.progress) return <SegBar p={r.progress} />;
  return null;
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
