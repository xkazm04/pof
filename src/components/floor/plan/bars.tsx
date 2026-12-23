/**
 * The plan's small drawings: the room bar, the honesty swatch and the demo tag. One definition each, shared by rooms, the footer and the key (Q0 D11, D29).
 */
import type { CSSProperties } from 'react';
import s from './Bars.module.css';
import type { RoomSummary } from './summary';

/** The parts of a room's bar, in one order everywhere: done, reported done, in progress, missed or to do, not looked at yet. */
export function meterParts(r: Pick<RoomSummary, 'progress'>): { k: 'done' | 'reported' | 'progress' | 'missed' | 'todo' | 'unknown'; n: number }[] {
  const p = r.progress;
  return p ? [{ k: 'done', n: p.done }, { k: 'reported', n: p.reported ?? 0 }, { k: 'progress', n: p.partial }, { k: p.missed ? 'missed' : 'todo', n: p.todo }, { k: 'unknown', n: p.unknown ?? 0 }] : [];
}

/**
 * A room's bar: solid is done, a double line is reported done, hatched is in progress, ticked rose is a missed target, empty is to do. One bar for every kind of room, so two rooms compare at a glance; pattern as well as colour.
 */
export function Meter({ r }: { r: Pick<RoomSummary, 'progress'> }) {
  const parts = meterParts(r).filter((p) => p.n > 0);
  if (!parts.length) return null;
  return <span className={s.meter} data-role="l0-room-bar">{parts.map((p) => <i key={p.k} data-k={p.k} style={{ flexGrow: p.n }} />)}</span>;
}

/** The honesty swatch: the room's drawing in miniature (also needs you / held). */
export function Swatch({ state, style, className }: { state: string; style?: CSSProperties; className?: string }) {
  return <span className={`${s.sw} ${className ?? ''}`} data-s={state} style={style} aria-hidden="true" />;
}

/** Any invented thing says so. */
export function DemoTag({ className }: { className?: string }) {
  return <span className={`${s.demoTag} ${className ?? ''}`}>Demo</span>;
}
