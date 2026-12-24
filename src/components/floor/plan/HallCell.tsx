'use client';

/**
 * The Hall in the centre of the plan. It answers "what needs me" first: how many things wait for the owner and the first
 * one by name (clicking it opens exactly that entry), then the pending decisions and the working agents, one line each.
 * A game with no decision snapshot says so ("no snapshot", never 0); invented agents show only when Demo is on, and say
 * "Demo". Sizes come from the measured words (`hallFit.ts`), like every room.
 */
import { memo, useMemo, type CSSProperties, type FocusEvent } from 'react';
import p from './Plan.module.css';
import { DemoTag } from './bars';
import { ArtImg } from './pictures';
import { Lines } from './roomPlan';
import { hallSpec, waitingWords, type HallFig } from './hallFit';
import { approxMeasure, type Measure } from './text';
import type { ArtResolver } from './symbols';
import type { Problem } from './blockers';
import type { Cell } from './draft';
import type { HallWaiting } from './types';
import { useHallRead } from '../shell/needsYou';
import type { FloorL0 } from '@/lib/floor/types';
import { Noted } from '@/components/ui/Noted';

export type { HallFig } from './hallFit';

const NONE: readonly Problem[] = [];

export interface HallCellProps {
  cell: Cell;
  hall: FloorL0['hall'];
  asOf: string;
  demo: boolean;
  /** The game, for where its count stands and when it was checked. */
  gameId?: string;
  /** The Hall's queue for the owner; absent until it is read. */
  waiting?: HallWaiting;
  /** The recorded problems only the owner can move, and how many problems no room holds an agent has. */
  asks?: readonly Problem[];
  held?: number;
  /** The cell on screen, px, and the measuring tape. */
  W?: number;
  H?: number;
  measure?: Measure;
  art: ArtResolver;
  focusFig: HallFig | null;
  ping: boolean;
  onOpen: (fig: HallFig) => void;
  /** Opens one entry of the Hall; without it the Hall itself opens. */
  onOpenItem?: (item: NonNullable<HallWaiting['top']>) => void;
  /** `visible`: the focus came from the keyboard. */
  onFocusFig: (fig: HallFig, visible: boolean) => void;
}

function HallCellImpl({ cell, hall, asOf, demo, gameId = '', waiting, asks = NONE, held = 0, W = 280, H = 220, measure = approxMeasure, art, focusFig, ping, onOpen, onOpenItem, onFocusFig }: HallCellProps) {
  const { state, checked } = useHallRead(gameId), read = waiting ? undefined : state;
  const pd = hall.pendingDecisions, wa = hall.workingAgents, words = waitingWords(waiting, asks, read), { item } = words;
  const spec = useMemo(() => hallSpec({ W, H, hall, asOf, demo, waiting, asks, held, m: measure, read, checked }), [W, H, hall, asOf, demo, waiting, asks, held, measure, read, checked]);
  const unknown = read === 'unread' ? 'The hall: it could not be read, so what waits for you is not known. Opens the hall.' : `The hall: what waits for you is ${read === 'reading' ? 'being counted' : 'not counted yet'}. Opens the hall.`;
  const { top } = spec, invented = demo && !!wa.demo;
  const style = { '--x': cell.x, '--y': cell.y, '--w': cell.w, '--h': cell.h } as CSSProperties;
  const aria = {
    waiting: words.n === null ? unknown : `The hall: ${words.n} ${words.label[0]}. ${words.first ? `${words.n ? 'First: ' : ''}${words.first}. ` : ''}${item && onOpenItem ? 'Opens it' : 'Opens the hall'}.`,
    decisions: pd.state === 'measured' ? `The hall: ${pd.value} pending ${pd.value === 1 ? 'decision' : 'decisions'}${pd.of !== undefined ? ` of ${pd.of}` : ''}. Opens the hall.` : 'The hall: no decision snapshot for this game. Missing, not zero. Opens the hall.',
    agents: invented ? `${wa.demo?.agents.length ?? 0} demo ${wa.demo?.agents.length === 1 ? 'agent' : 'agents'} working, invented, not live. Opens the agents.` : `${wa.value} ${wa.value === 1 ? 'agent' : 'agents'} working, measured at snapshot. Opens the agents.`,
  };
  const button = (id: HallFig) => ({ type: 'button' as const, 'data-role': 'l0-hall-figure', 'data-fig': id, tabIndex: focusFig === id ? 0 : -1, 'aria-label': aria[id], onFocus: (e: FocusEvent<HTMLElement>) => onFocusFig(id, e.currentTarget.matches(':focus-visible')) });
  return (
    <div className={p.hall} style={style} data-ping={ping || undefined}>
      <div className={p.hCard} data-tight={spec.tight || undefined} data-tiny={spec.tiny || undefined} data-role="l0-hall-cell" onClick={(e) => { if (!(e.target as Element).closest('button')) onOpen('decisions'); }}>
        <span className={p.hArt}><ArtImg art={art} symbol="hall" /></span>
        <div className={p.hEye}><span>The hall</span>{spec.aside && <Noted note={spec.asideNote}><span className={p.hRead}>{spec.aside}</span></Noted>}</div>
        <button {...button('waiting')} className={p.hTop} data-some={words.n ? true : undefined} onClick={() => (item && onOpenItem ? onOpenItem(item) : onOpen('waiting'))}>
          {top.num ? <span className={p.hn} style={{ fontSize: top.numPx }}>{top.num}</span> : <span className={p.missing} aria-hidden="true">?</span>}
          <span className={p.hl}>
            <b style={{ fontSize: top.px }}><Lines t={top.label} /></b>
            {top.first.length > 0 && <small style={{ fontSize: top.firstPx, lineHeight: `${top.firstPx + (spec.tight ? 3 : 4)}px` }}><Lines t={top.first} /></small>}
          </span>
        </button>
        <div className={p.hRows}>
          {spec.rows.map((x) => (
            <button key={x.id} {...button(x.id)} className={p.hRow} style={{ height: spec.rowH, fontSize: spec.rowPx }} onClick={() => onOpen(x.id)}>
              <span className={p.hNum} style={{ width: spec.tight ? undefined : spec.numW, fontSize: spec.rowPx + 5 }}>{x.num}</span><b>{x.label}</b>{x.demo && <DemoTag />}{x.small && <small>{x.small}</small>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export const HallCell = memo(HallCellImpl);
