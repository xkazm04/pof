'use client';

/**
 * The Floor Plan's drawing vocabulary: the state marks (form AND colour: dashed = open, ring-and-dot = asked now,
 * pencil hatch = proposed, ink tick = confirmed, washed disc + seal = proven, padlock = locked, red hatch = blocked,
 * hatched diamond = needs attention, struck = not needed), the keynote tag that numbers a problem, and the mark as a
 * control. Ported from the tested renderer's `kit.mjs`; every colour is a `--fp-*` token (floorplan.css), so the
 * marks follow the lab theme (Blueprint light, Studio dark).
 */
import type { CSSProperties } from 'react';
import { markName, type MarkKind, type Mover, type PlanDecision } from './model';

const S = (fill: string, stroke: string, width?: number): CSSProperties => ({ fill, stroke, strokeWidth: width });
const SHEET = 'var(--fp-sheet)';
const NONE = 'none';

function body(kind: MarkKind) {
  switch (kind) {
    case 'open':
      return <circle cx="10" cy="10" r="6.5" style={{ ...S(SHEET, 'var(--fp-con)', 1.1), strokeDasharray: '2.4 2.2' }} />;
    case 'proposed':
      return <><circle cx="10" cy="10" r="6.8" style={S(SHEET, 'var(--lab-muted)', 1.4)} />
        <path d="M6 11.6l5.6-5.6M8 14.2l6.2-6.2M11.6 14.6l3-3" style={S(NONE, 'var(--lab-muted)', 1.1)} /></>;
    case 'confirmed':
      return <><circle cx="10" cy="10" r="7" style={S(SHEET, 'var(--lab-ink)', 2.2)} />
        <path d="M6.8 10.2l2.2 2.2 4.2-4.7" style={S(NONE, 'var(--lab-ink)', 1.9)} /></>;
    case 'evidenced':
      return <><circle cx="10" cy="10" r="8.6" style={S(NONE, 'var(--lab-ok)', 1)} />
        <circle cx="10" cy="10" r="6.2" style={S('var(--lab-ok)', NONE)} />
        <path d="M7 10.2l2.1 2.1 4-4.5" style={S(NONE, SHEET, 1.9)} /></>;
    case 'locked':
      return <><path d="M6.4 9V7a3.6 3.6 0 0 1 7.2 0v2" style={S(NONE, 'var(--lab-ink-deep)', 2)} />
        <rect x="4" y="9" width="12" height="8.4" style={S('var(--lab-ink-deep)', NONE)} />
        <path d="M10 12v2.6" style={S(NONE, SHEET, 1.6)} /></>;
    case 'blocked':
      return <><rect x="2.8" y="2.8" width="14.4" height="14.4" style={S(SHEET, 'var(--lab-bad)', 1.6)} />
        <path d="M2.8 8.6l5.8-5.8M2.8 14.4L14.4 2.8M5.6 17.2L17.2 5.6M11.4 17.2l5.8-5.8" style={S(NONE, 'var(--lab-bad)', 0.9)} /></>;
    case 'attention':
      return <><path d="M10 1.6L18.4 10L10 18.4L1.6 10Z" style={S(SHEET, 'var(--lab-warn)', 1.8)} />
        <path d="M5.8 10.4l4.6-4.6M7.6 12.8l5.2-5.2M10 14.6l4.2-4.2" style={S(NONE, 'var(--lab-warn)', 1.2)} /></>;
    case 'asked':
      return <><circle cx="10" cy="10" r="7.2" style={S(SHEET, 'var(--lab-ink)', 2)} />
        <circle cx="10" cy="10" r="2.9" style={S('var(--lab-ink)', NONE)} /></>;
    case 'na':
      return <><circle cx="10" cy="10" r="6.5" style={{ ...S(NONE, 'var(--fp-con)', 1.1), strokeDasharray: '.6 2.8' }} />
        <path d="M4.6 10h10.8" style={S(NONE, 'var(--fp-con)', 1.1)} /></>;
  }
}

/** A state mark, decorative (its words are always beside it or in its control's name). */
export function MarkGlyph({ kind, size = 24 }: { kind: MarkKind; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 20 20" fill="none" strokeLinecap="round"
      strokeLinejoin="round" data-mark={kind} style={{ flexShrink: 0, display: 'block' }}>
      {body(kind)}
    </svg>
  );
}

/** The pencil: the agent's hand. */
export function PencilGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 34 34" fill="none" strokeLinejoin="round"
      style={{ flexShrink: 0, display: 'block', stroke: 'var(--lab-ink-deep)', strokeWidth: 2 }}>
      <path d="M5 23L22 6L28 12L11 29Z" style={{ fill: 'var(--lab-ink)' }} />
      <path d="M2 32L5 23L11 29Z" style={{ fill: SHEET }} />
      <path d="M22 6L24.6 3.4Q26.6 1.4 28.6 3.4L30.6 5.4Q32.6 7.4 30.6 9.4L28 12Z" style={{ fill: SHEET }} />
    </svg>
  );
}

/**
 * A keynote tag: the problem's rank in a lozenge edged in its severity colour, with who has the move (a head for you,
 * the pencil for the agent, an initial for a named person).
 */
export function Keynote({ n, severity, mover, size = 18 }: { n: number | string; severity: 'blocked' | 'attention'; mover?: Mover; size?: number }) {
  const w = mover ? 34 : 18;
  const edge = severity === 'blocked' ? 'var(--lab-bad)' : 'var(--lab-warn)';
  const who = !mover ? null
    : mover.kind === 'you' ? <><circle cx="25" cy="6.3" r="2.5" style={{ fill: 'var(--lab-ink-deep)' }} />
      <path d="M20.4 14.6c0-3 2-4.7 4.6-4.7s4.6 1.7 4.6 4.7Z" style={{ fill: 'var(--lab-ink-deep)' }} /></>
      : mover.kind === 'agent' ? <g transform="translate(19.3 2.9) scale(.36)" style={{ stroke: 'var(--lab-ink-deep)', strokeWidth: 2.6 }}>
        <path d="M5 23L22 6L28 12L11 29Z" style={{ fill: 'var(--lab-ink)' }} />
        <path d="M2 32L5 23L11 29Z" style={{ fill: SHEET }} /></g>
        : <text x="25" y="13" textAnchor="middle" className="fp-keynote-text">{mover.who.charAt(0).toUpperCase()}</text>;
  return (
    <svg aria-hidden="true" width={(w * size) / 18} height={size} viewBox={`0 0 ${w} 18`} fill="none" style={{ flexShrink: 0, display: 'block' }}>
      <path d={`M5 1H${w - 5}L${w - 1} 9L${w - 5} 17H5L1 9Z`} style={{ fill: SHEET, stroke: edge, strokeWidth: 1.4 }} />
      <text x={mover ? 10 : 9} y="13" textAnchor="middle" className="fp-keynote-text">{n}</text>
      {mover && <path d="M17 3v12" style={{ stroke: edge, strokeWidth: 1 }} />}
      {who}
    </svg>
  );
}

/**
 * One decision on the plan, as a button named "<decision label> · <state>" (the tested find-by-hover friction: a mark
 * must be reachable and named without hovering). Opens the decision sheet.
 */
export function DecisionMark({ d, onOpen, pending = false, size = 24 }: {
  d: PlanDecision; onOpen: (id: string) => void; pending?: boolean; size?: number;
}) {
  const name = markName(d) + (pending ? ' · waiting for Claude Code' : '');
  return (
    <button type="button" className="fp-mark focus-ring" aria-label={name} title={name} data-state={d.mark}
      data-dimension={d.id} onClick={() => onOpen(d.id)}>
      <MarkGlyph kind={d.mark} size={size} />
      {pending && <span aria-hidden="true" className="fp-mark-pending" />}
    </button>
  );
}
