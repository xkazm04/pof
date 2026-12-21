'use client';

/**
 * The Hall in the centre of the plan: exactly two figures, pending decisions and working agents. A game with no decision
 * snapshot says so ("no snapshot", never 0); invented agents show only when Demo is on, and say "Demo". Sizes come from
 * the measured words, like every room.
 */
import { memo, useMemo, type CSSProperties, type ReactNode } from 'react';
import p from './Plan.module.css';
import { DemoTag } from './bars';
import { ArtImg } from './pictures';
import { Lines } from './roomPlan';
import { approxMeasure, firstFit, type Measure } from './text';
import type { ArtResolver } from './symbols';
import type { Cell } from './draft';
import type { FloorL0 } from '@/lib/floor/types';

export type HallFig = 'decisions' | 'agents';

export interface HallCellProps {
  cell: Cell;
  hall: FloorL0['hall'];
  asOf: string;
  demo: boolean;
  /** The cell on screen, px, and the measuring tape. */
  W?: number;
  H?: number;
  measure?: Measure;
  art: ArtResolver;
  focusFig: HallFig | null;
  ping: boolean;
  onOpen: (fig: HallFig) => void;
  onFocusFig: (fig: HallFig) => void;
}

function readAt(asOf: string): string[] {
  const d = new Date(asOf);
  if (Number.isNaN(d.getTime())) return [asOf];
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return [`read ${day}, ${time}`, `read ${time}`, time];
}

const PAD = 11, GAP = 8, EYE = 14;
interface Fit { num: number; label: { px: number; lines: string[] }; small: string }
/** One figure: the number as large as its glass allows, its word, then the small line when a line is left. */
function fitFigure(n: string, words: readonly string[], small: readonly string[], W: number, h: number, m: Measure, tag: number): Fit {
  const inner = W - 2 * PAD - 26;
  for (const num of [150, 120, 96, 76, 60, 48, 40, 34, 28]) {
    const nw = n ? m(n, { fam: 'display', px: num, w: 400, ls: 0.01 }) : num;
    if (num > h * 0.62 + 12 || num > h - 14 || nw > inner * 0.44) continue;
    const max = inner - nw - 12;
    // The whole phrase on two lines before a shorter one on one.
    for (const word of words) for (const px of h > 200 ? [28, 24, 20, 17] : h > 120 ? [20, 18, 16, 14] : h > 76 ? [15, 14, 13] : [14, 13]) for (const lines of [1, 2]) {
      const l = firstFit([word], { fam: 'ui', px, w: 650 }, max - (lines === 1 ? tag : 0), lines, m);
      if (!l || l.length * px * 1.2 > h - 8) continue;
      const s = l.length * px * 1.2 + 18 <= h - 6 ? firstFit(small, { fam: 'ui', px: 12, w: 400 }, max, 1, m) : null;
      if (l.length === 2 && num > 34 && !s && h < 60) continue;
      return { num, label: { px, lines: l }, small: s?.[0] ?? '' };
    }
  }
  return { num: 28, label: { px: 12, lines: firstFit(words, { fam: 'ui', px: 12, w: 650 }, inner - 40, 3, m) ?? [words[words.length - 1]] }, small: '' };
}

function HallCellImpl({ cell, hall, asOf, demo, W = 280, H = 220, measure = approxMeasure, art, focusFig, ping, onOpen, onFocusFig }: HallCellProps) {
  const pd = hall.pendingDecisions, wa = hall.workingAgents;
  const agents = demo && wa.demo ? wa.demo.agents : null;
  const n = agents ? agents.length : wa.value;
  const known = pd.state === 'measured';
  const fit = useMemo(() => {
    const h = (H - 2 * PAD - EYE - 2 * GAP) / 2, eye = { fam: 'label', px: 12, w: 700, ls: 0.12, caps: true } as const;
    const settled = pd.state === 'measured' && pd.of !== undefined ? pd.of - pd.value : undefined;
    return {
      read: readAt(asOf).find((t) => measure('The hall', eye) + measure(t, { fam: 'ui', px: 12, w: 600 }) + 18 <= W - 2 * PAD) ?? '',
      decisions: pd.state === 'measured'
        ? fitFigure(String(pd.value), [pd.value === 1 ? 'pending decision' : 'pending decisions'], pd.of !== undefined ? [`of ${pd.of} \u00B7 ${settled} settled`, `of ${pd.of}`] : [], W, h, measure, 0)
        : fitFigure('', ['No decision snapshot', 'No snapshot'], ['missing, not zero'], W, h, measure, 0),
      agents: fitFigure(String(n), [n === 1 ? 'agent working' : 'agents working'], agents ? ['invented, not live'] : wa.value === 0 ? ['all idle at snapshot', 'all idle'] : ['measured at snapshot'], W, h, measure, agents ? 58 : 0),
    };
  }, [W, H, measure, pd, asOf, n, agents, wa.value]);
  const style = { '--x': cell.x, '--y': cell.y, '--w': cell.w, '--h': cell.h } as CSSProperties;
  const figure = (id: HallFig, f: Fit, mark: ReactNode, aria: string, extra?: ReactNode) => (
    <button type="button" className={p.hfig} data-role="l0-hall-figure" tabIndex={focusFig === id ? 0 : -1} data-fig={id} aria-label={aria} onClick={() => onOpen(id)} onFocus={() => onFocusFig(id)}>
      {mark}
      <span className={p.hl}><b style={{ fontSize: f.label.px }}><Lines t={f.label.lines} />{extra}</b>{f.small && <small>{f.small}</small>}</span>
    </button>
  );
  return (
    <div className={p.hall} style={style} data-ping={ping || undefined}>
      <div className={p.hCard} data-role="l0-hall-cell" onClick={(e) => { if (!(e.target as Element).closest('button')) onOpen('decisions'); }}>
        <span className={p.hArt}><ArtImg art={art} symbol="hall" /></span>
        <div className={p.hEye}><span>The hall</span>{fit.read && <span className={p.hRead}>{fit.read}</span>}</div>
        {figure('decisions', fit.decisions,
          known ? <span className={p.hn} style={{ fontSize: fit.decisions.num }}>{pd.value}</span> : <span className={p.missing} aria-hidden="true" style={{ width: fit.decisions.num, height: fit.decisions.num }}>?</span>,
          known ? `The hall: ${pd.value} pending decisions${pd.of !== undefined ? ` of ${pd.of}` : ''}. Opens the hall.` : 'The hall: no decision snapshot for this game. Missing, not zero. Opens the hall.')}
        {figure('agents', fit.agents, <span className={p.hn} style={{ fontSize: fit.agents.num }}>{n}</span>,
          agents ? `${n} demo agents working, invented, not live. Opens the agents.` : `${wa.value} agents working, measured at snapshot. Opens the agents.`, agents && <> <DemoTag /></>)}
      </div>
    </div>
  );
}

export const HallCell = memo(HallCellImpl);
