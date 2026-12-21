'use client';

/**
 * The site under the building: the dotted ground, the slab under every room and the Hall, and the free lots along its
 * walls where the game can grow. It is part of the drawn building (placed in world units, moved by the same transform),
 * so a gesture never repaints it. Shadows are flat shapes, not a blur filter: a blur this size costs a frame.
 */
import { memo, type CSSProperties } from 'react';
import p from './Plan.module.css';
import { CW, type Cell, type Lot, type Plan } from './draft';
import { SLAB } from './geometry';

export interface SiteProps {
  plan: Plan;
  lots: readonly Lot[];
  armed: string | null;
  quiet: boolean;
  /** The "+" is open: every free lot shows. Otherwise only the one under the pointer does. */
  show: boolean;
  onLot: (lot: Lot, rect: DOMRect) => void;
}

const rect = (c: Cell, e: number, dy = 0) => ({
  x: (c.x * CW - e).toFixed(3), y: (c.y - e + dy).toFixed(3), width: (c.w * CW + 2 * e).toFixed(3), height: (c.h + 2 * e).toFixed(3), rx: (e * 1.4).toFixed(3),
});
const MARGIN = 2;

function SiteImpl({ plan, lots, armed, quiet, show, onLot }: SiteProps) {
  const cells: Cell[] = [...plan.rooms, plan.hall], b = plan.bounds();
  const x = b.x0 - MARGIN, y = b.y0 - MARGIN, w = b.x1 - b.x0 + 2 * MARGIN, h = b.y1 - b.y0 + 2 * MARGIN;
  const floor = SLAB - 0.045;
  return (
    <>
      <div className={p.dots} aria-hidden="true" style={{ '--x': b.x0 - 12, '--y': b.y0 - 12, '--w': b.x1 - b.x0 + 24, '--h': b.y1 - b.y0 + 24 } as CSSProperties} />
      <svg className={p.site} data-quiet={quiet || undefined} aria-hidden="true" viewBox={`${x * CW} ${y} ${w * CW} ${h}`} preserveAspectRatio="none" style={{ '--x': x, '--y': y, '--w': w, '--h': h } as CSSProperties}>
        <g className={p.lots} data-show={show || undefined}>
          {lots.map((l) => {
            const id = `${l.x},${l.y}`, X = l.x * CW, i = 0.17, cx = X + CW / 2, cy = l.y + 0.5;
            return (
              <g key={id} className={p.lot} data-lot={id} data-armed={armed === id || undefined} onClick={(e) => { if (!quiet) onLot(l, e.currentTarget.getBoundingClientRect()); }}>
                <title>Free lot: ask the agent for an area here</title>
                <rect x={(X + i * CW).toFixed(3)} y={(l.y + i).toFixed(3)} width={(CW * (1 - 2 * i)).toFixed(3)} height={(1 - 2 * i).toFixed(3)} rx="0.08" />
                <path className={p.lotPlus} d={`M${(cx - 0.07).toFixed(3)} ${cy}h0.14M${cx.toFixed(3)} ${(cy - 0.07).toFixed(3)}v0.14`} strokeLinecap="round" />
              </g>
            );
          })}
        </g>
        <g className={p.slabShadow}>{cells.map((c, i) => <rect key={i} {...rect(c, SLAB + 0.03, 0.1)} />)}</g>
        <g className={p.slabShadow}>{cells.map((c, i) => <rect key={i} {...rect(c, SLAB, 0.05)} />)}</g>
        <g className={p.slabWall}>{cells.map((c, i) => <rect key={i} {...rect(c, SLAB)} />)}</g>
        <g className={p.slabFloor}>{cells.map((c, i) => <rect key={i} {...rect(c, floor)} />)}</g>
      </svg>
    </>
  );
}

export const Site = memo(SiteImpl);
