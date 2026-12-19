'use client';

import { useState } from 'react';
import type { ProbabilityEntry } from '@/types/unique-tab-improvements';
import { ACCENT } from '@/lib/seed-data/sub_inventory/data';
import { STATUS_SUBDUED,
  withOpacity, OPACITY_12, OPACITY_25, OPACITY_37,
} from '@/lib/chart-colors';

/* ── Arc path helper (module-scope to avoid recreation per render) ────── */

function describeArc(
  cxA: number, cyA: number, rInner: number, rOuter: number,
  startAngle: number, endAngle: number,
): string {
  const cos1 = Math.cos(startAngle);
  const sin1 = Math.sin(startAngle);
  const cos2 = Math.cos(endAngle);
  const sin2 = Math.sin(endAngle);
  const large = endAngle - startAngle > Math.PI ? 1 : 0;
  const x1o = cxA + rOuter * cos1;
  const y1o = cyA + rOuter * sin1;
  const x2o = cxA + rOuter * cos2;
  const y2o = cyA + rOuter * sin2;
  const x1i = cxA + rInner * cos1;
  const y1i = cyA + rInner * sin1;
  const x2i = cxA + rInner * cos2;
  const y2i = cyA + rInner * sin2;
  return `M${x1o},${y1o} A${rOuter},${rOuter} 0 ${large} 1 ${x2o},${y2o} L${x2i},${y2i} A${rInner},${rInner} 0 ${large} 0 ${x1i},${y1i} Z`;
}

/* ── Affix Sunburst SVG Component ──────────────────────────────────────── */

export function AffixSunburst({ tree, size }: { tree: ProbabilityEntry; size: number }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const cx = size / 2;
  const cy = size / 2;
  const innerR = 30;
  const ring1Inner = 40;
  const ring1Outer = 80;
  const ring2Inner = 85;
  const ring2Outer = 120;

  const arcs: { d: string; fill: string; label: string; midAngle: number; midR: number; ring: 1 | 2 }[] = [];

  if (tree.children) {
    // Normalize each sibling group to sum to 1 before mapping to angles, so an
    // authoring mistake (probabilities summing to >1 or <1) can't make arcs
    // overlap/overshoot a full circle — they always partition their allotted sweep.
    const childSum = tree.children.reduce((s, c) => s + (c.probability || 0), 0) || 1;
    let cumAngle = -Math.PI / 2;
    for (const child of tree.children) {
      const angle = (child.probability / childSum) * 2 * Math.PI;
      const midAngle = cumAngle + angle / 2;
      const midR = (ring1Inner + ring1Outer) / 2;
      arcs.push({
        d: describeArc(cx, cy, ring1Inner, ring1Outer, cumAngle, cumAngle + angle),
        fill: child.color ?? STATUS_SUBDUED,
        // Print the share the arc actually draws (normalised), not the raw authored probability.
        label: `${child.label} (${((child.probability / childSum) * 100).toFixed(0)}%)`,
        midAngle, midR, ring: 1,
      });
      if (child.children && child.children.length > 0) {
        const gcSum = child.children.reduce((s, g) => s + (g.probability || 0), 0) || 1;
        let childCum = cumAngle;
        for (const grandchild of child.children) {
          const childAngle = (grandchild.probability / gcSum) * angle;
          const gcMidAngle = childCum + childAngle / 2;
          const gcMidR = (ring2Inner + ring2Outer) / 2;
          arcs.push({
            d: describeArc(cx, cy, ring2Inner, ring2Outer, childCum, childCum + childAngle),
            fill: grandchild.color ?? child.color ?? STATUS_SUBDUED,
            // Ring-2 arcs partition their parent's sweep, so this is P(grandchild | parent), said as such.
            label: `${grandchild.label} (${((grandchild.probability / gcSum) * 100).toFixed(0)}% of ${child.label})`,
            midAngle: gcMidAngle, midR: gcMidR, ring: 2,
          });
          childCum += childAngle;
        }
      }
      cumAngle += angle;
    }
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
      <circle cx={cx} cy={cy} r={innerR} fill={`${withOpacity(tree.color ?? ACCENT, OPACITY_12)}`} stroke={tree.color ?? ACCENT} strokeWidth="1.5" />
      <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central"
        className="text-sm font-bold font-mono" fill={tree.color ?? ACCENT} style={{ fontSize: 12 }}>
        {tree.label}
      </text>
      {arcs.map((arc, i) => {
        const isHovered = hovered === i;
        return (
          <g key={i}
            tabIndex={0}
            role="img"
            aria-label={arc.label}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(i)}
            onBlur={() => setHovered(null)}
            className="cursor-default focus-visible:outline-none"
          >
            <path d={arc.d}
              fill={withOpacity(arc.fill, isHovered ? OPACITY_37 : OPACITY_25)}
              stroke={arc.fill}
              strokeWidth={isHovered ? 2 : 1}
              style={{ transition: 'fill 0.15s, stroke-width 0.15s', filter: isHovered ? `drop-shadow(0 0 4px ${arc.fill})` : 'none' }}
            />
          </g>
        );
      })}
      {/* Hover tooltip */}
      {hovered != null && arcs[hovered] && (() => {
        const arc = arcs[hovered];
        const tx = cx + arc.midR * Math.cos(arc.midAngle);
        const ty = cy + arc.midR * Math.sin(arc.midAngle);
        // Clamp the tooltip rect inside the SVG's viewBox so edge arcs don't spill
        // outside the component and get clipped by ancestor containers.
        const rectW = 100;
        const rectH = 22;
        const rectX = Math.min(Math.max(tx - rectW / 2, 2), size - rectW - 2);
        const rectY = Math.min(Math.max(ty - 18, 2), size - rectH - 2);
        return (
          <g className="pointer-events-none">
            <rect x={rectX} y={rectY} width={rectW} height={rectH} rx={4}
              fill="var(--surface-deep)" stroke={arc.fill} strokeWidth={1}
              style={{ filter: `drop-shadow(0 0 6px ${withOpacity(arc.fill, OPACITY_25)})` }} />
            <text x={rectX + rectW / 2} y={rectY + rectH / 2} textAnchor="middle" dominantBaseline="central"
              className="text-xs font-mono font-bold" fill={arc.fill}>
              {arc.label}
            </text>
          </g>
        );
      })()}
      {/* arcs interleave child, grandchildren, next child - label by ring, not by index */}
      {arcs.filter(arc => arc.ring === 1).map((arc, i) => {
        const lx = cx + (arc.midR + 5) * Math.cos(arc.midAngle);
        const ly = cy + (arc.midR + 5) * Math.sin(arc.midAngle);
        return (
          <text key={`label-${i}`} x={lx} y={ly} textAnchor="middle" dominantBaseline="central"
            className="text-xs font-mono fill-[var(--text-muted)] pointer-events-none">
            {arc.label.split('(')[0].trim()}
          </text>
        );
      })}
    </svg>
  );
}
