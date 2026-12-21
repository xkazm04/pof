'use client';

/**
 * The site under the building (prototype `app.js` `drawSite`): a dotted ground, the slab under every room and the
 * Hall, and the free frontier lots where the game can grow (growth lots). Drawn once per plan in world units; the
 * `<g>` transform follows the view (set by the plan's view loop, never by a React render).
 */
import { memo, type Ref } from 'react';
import p from './Plan.module.css';
import { CW, type Cell, type Lot, type Plan } from './draft';
import { worldBounds } from './geometry';

export interface SiteProps {
  plan: Plan;
  lots: readonly Lot[];
  armed: string | null;
  level: string;
  gRef: Ref<SVGGElement>;
  onLot: (lot: Lot, rect: DOMRect) => void;
}

const rect = (c: Cell, e: number, dy = 0) => ({
  x: (c.x * CW - e).toFixed(3), y: (c.y - e + dy).toFixed(3), width: (c.w * CW + 2 * e).toFixed(3), height: (c.h + 2 * e).toFixed(3), rx: (e * 1.4).toFixed(3),
});

function SiteImpl({ plan, lots, armed, level, gRef, onLot }: SiteProps) {
  const m = 0.1, wall = 0.045;
  const cells: Cell[] = [...plan.rooms, plan.hall];
  const b = worldBounds(plan);
  return (
    <svg className={p.site} data-level={level} aria-hidden="true">
      <defs>
        <filter id="floor-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.14" /></filter>
        <pattern id="floor-dots" width={CW / 4} height="0.25" patternUnits="userSpaceOnUse"><circle className={p.siteDot} cx={CW / 8} cy="0.125" r="0.012" /></pattern>
      </defs>
      <g ref={gRef}>
        <rect x={b.x0 - 40} y={b.y0 - 30} width={b.x1 - b.x0 + 80} height={b.y1 - b.y0 + 60} fill="url(#floor-dots)" />
        <g>
          <g className={p.slabShadow} filter="url(#floor-soft)">{cells.map((c, i) => <rect key={i} {...rect(c, m + 0.02, 0.09)} />)}</g>
          <g className={p.slabWall}>{cells.map((c, i) => <rect key={i} {...rect(c, m + wall)} />)}</g>
          <g className={p.slabFloor}>{cells.map((c, i) => <rect key={i} {...rect(c, m)} />)}</g>
        </g>
        <g className={p.lots}>
          {lots.filter((l) => l.edge && !l.taken).map((l) => {
            const x = l.x * CW, y = l.y, i = 0.16, id = `${l.x},${l.y}`;
            return (
              <g key={id} className={p.lot} data-armed={armed === id || undefined}
                onClick={(e) => { if (level !== 'overview') onLot(l, e.currentTarget.getBoundingClientRect()); }}>
                <title>Free lot: ask the agent for an area here</title>
                <rect x={(x + i * CW).toFixed(3)} y={(y + i).toFixed(3)} width={(CW * (1 - 2 * i)).toFixed(3)} height={(1 - 2 * i).toFixed(3)} rx="0.08" />
                <g className={p.lotPlus}>
                  <circle cx={(x + CW / 2).toFixed(3)} cy={(y + 0.5).toFixed(3)} r="0.13" />
                  <path d={`M${(x + CW / 2 - 0.06).toFixed(3)} ${y + 0.5}h0.12M${(x + CW / 2).toFixed(3)} ${y + 0.44}v0.12`} strokeWidth="0.025" strokeLinecap="round" />
                </g>
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}

export const Site = memo(SiteImpl);
