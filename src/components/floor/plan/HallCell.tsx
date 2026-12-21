'use client';

/**
 * The Hall in the centre of the plan (prototype `app.js` `makeHall` / `renderHallFigs`): exactly two figures,
 * pending decisions and working agents. A game with no decision snapshot says so ("no snapshot", never 0); invented
 * agents show only when Demo is on, and say "Demo".
 */
import { memo, type CSSProperties } from 'react';
import p from './Plan.module.css';
import { DemoTag } from './bars';
import { ArtImg } from './pictures';
import type { ArtResolver } from './symbols';
import type { Cell } from './draft';
import type { FloorL0 } from '@/lib/floor/types';

export type HallFig = 'decisions' | 'agents';

export interface HallCellProps {
  cell: Cell;
  hall: FloorL0['hall'];
  asOf: string;
  demo: boolean;
  tier: 0 | 1 | 2 | 3;
  narrow: boolean;
  art: ArtResolver;
  focusFig: HallFig | null;
  ping: boolean;
  onOpen: (fig: HallFig) => void;
  onFocusFig: (fig: HallFig) => void;
}

function readAt(asOf: string): string {
  const d = new Date(asOf);
  if (Number.isNaN(d.getTime())) return asOf;
  return `read ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

function HallCellImpl({ cell, hall, asOf, demo, tier, narrow, art, focusFig, ping, onOpen, onFocusFig }: HallCellProps) {
  const pd = hall.pendingDecisions, wa = hall.workingAgents;
  const demoAgents = demo && wa.demo ? wa.demo.agents : null;
  const n = demoAgents ? demoAgents.length : wa.value;
  const seats = Math.max(4, demoAgents?.length ?? 0);
  const style = { '--x': cell.x, '--y': cell.y, '--w': cell.w, '--h': cell.h } as CSSProperties;
  const settled = pd.state === 'measured' && pd.of !== undefined ? pd.of - pd.value : undefined;
  return (
    <div className={p.hall} style={style} data-t={tier} data-narrow={narrow || undefined} data-ping={ping || undefined}>
      <div className={p.hCard} data-role="l0-hall-cell" onClick={(e) => { if (!(e.target as Element).closest('button')) onOpen('decisions'); }}>
        <span className={p.hArt}><ArtImg art={art} symbol="hall" /></span>
        <div className={p.hEye}><span>The hall</span><span className={p.hLive}><i /><span>{readAt(asOf)}</span></span></div>
        <button type="button" className={p.hfig} data-role="l0-hall-figure" tabIndex={focusFig === 'decisions' ? 0 : -1} data-fig="decisions"
          aria-label={pd.state === 'measured' ? `${pd.value} pending decisions${pd.of !== undefined ? ` of ${pd.of}` : ''}. Open.` : 'Pending decisions: no decision snapshot for this game. Missing, not zero. Open.'}
          onClick={() => onOpen('decisions')} onFocus={() => onFocusFig('decisions')}>
          {pd.state === 'measured' ? (
            <>
              <span className={p.hn}>{pd.value}</span>
              <span className={p.hl}><b>pending decisions</b>{pd.of !== undefined && <small>of {pd.of} {'\u00B7'} {settled} settled</small>}</span>
            </>
          ) : (
            <>
              <span className={p.missing} aria-hidden="true">?</span>
              <span className={p.hl}><b><span className={p.lg}>No decision snapshot</span><span className={p.sh}>No snapshot</span></b><small>missing, not zero</small></span>
            </>
          )}
        </button>
        <button type="button" className={p.hfig} data-role="l0-hall-figure" tabIndex={focusFig === 'agents' ? 0 : -1} data-fig="agents"
          aria-label={demoAgents ? `${n} demo agents working, invented, not live. Open.` : `${wa.value} agents working, measured at snapshot. Open.`}
          onClick={() => onOpen('agents')} onFocus={() => onFocusFig('agents')}>
          <span className={p.hn}>{n}</span>
          <span className={p.hl}>
            <b>{n === 1 ? 'agent working' : 'agents working'}{demoAgents && <> <DemoTag /></>}</b>
            <small>{demoAgents ? 'invented, not live' : wa.value === 0 ? 'all idle at snapshot' : 'measured at snapshot'}</small>
            <span className={p.seats} aria-hidden="true">{Array.from({ length: seats }, (_, i) => <i key={i} data-on={(demoAgents && i < demoAgents.length) || undefined} />)}</span>
          </span>
        </button>
      </div>
    </div>
  );
}

export const HallCell = memo(HallCellImpl);
