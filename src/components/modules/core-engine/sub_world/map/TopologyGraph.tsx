'use client';

import { memo, useState } from 'react';
import { Network } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { STATUS_WARNING, ACCENT_CYAN,
  withOpacity, OPACITY_37, OPACITY_15, OPACITY_25, OPACITY_50,
} from '@/lib/chart-colors';
import { ANIMATION_PRESETS, motionSafe } from '@/lib/motion';
import { BlueprintPanel, SectionHeader } from '../../unique-tabs/_design';
import {
  TOPOLOGY_NODES, TOPOLOGY_EDGES, EDGE_STYLE_MAP, TOPO_LEVEL_RANGES,
} from '@/lib/seed-data/sub_world/data';

const ACCENT = ACCENT_CYAN;

/* ViewBox computed from the actual node coordinates so no node (or its hover
   ring / glow) is ever clipped, whatever the layout data contains. Static
   data → computed once at module load. */
const VIEW_PADDING = 24;
const VIEW_BOX = (() => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of TOPOLOGY_NODES) {
    if (n.x === undefined || n.y === undefined) continue;
    const r = (n.size ?? 22) / 2 + 4; // +4 = hover-ring overshoot
    minX = Math.min(minX, n.x - r);
    maxX = Math.max(maxX, n.x + r);
    minY = Math.min(minY, n.y - r);
    maxY = Math.max(maxY, n.y + r);
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 460, h: 300 };
  return {
    x: minX - VIEW_PADDING,
    y: minY - VIEW_PADDING,
    w: (maxX - minX) + VIEW_PADDING * 2,
    h: (maxY - minY) + VIEW_PADDING * 2,
  };
})();

interface TopologyGraphProps {
  matchingIds?: Set<string>;
}

function TopologyGraphImpl({ matchingIds }: TopologyGraphProps = {}) {
  const [hoveredTopoNode, setHoveredTopoNode] = useState<string | null>(null);
  /* Tracked apart from hover so the focus ring only appears for keyboard focus,
     while both hover and focus reveal the same detail bubble. */
  const [focusedTopoNode, setFocusedTopoNode] = useState<string | null>(null);
  const prefersReduced = useReducedMotion();
  const hasFilter = matchingIds !== undefined && matchingIds.size > 0;
  const isInRange = (id: string) => !hasFilter || matchingIds!.has(id);

  return (
    <BlueprintPanel color={ACCENT} className="p-3">
      <SectionHeader icon={Network} label="Zone Topology Graph" color={ACCENT} />
      <div className="flex justify-center min-h-[200px] bg-surface-deep/30 rounded-lg p-2">
        <svg
          viewBox={`${VIEW_BOX.x} ${VIEW_BOX.y} ${VIEW_BOX.w} ${VIEW_BOX.h}`}
          className="w-full max-w-[640px] h-auto overflow-visible"
          role="group"
          aria-label="Zone topology graph — each zone node is focusable"
        >
          {/* Edges */}
          <g aria-hidden="true">
          {TOPOLOGY_EDGES.map((edge) => {
            const src = TOPOLOGY_NODES.find(n => n.id === edge.from);
            const tgt = TOPOLOGY_NODES.find(n => n.id === edge.to);
            if (!src || !tgt) return null;
            const style = EDGE_STYLE_MAP[edge.type];
            const edgeInRange = isInRange(edge.from) && isInRange(edge.to);
            return (
              <g key={`${edge.from}-${edge.to}`} style={{ transition: 'opacity 200ms ease-out' }} opacity={edgeInRange ? 1 : 0.2}>
                <line
                  x1={src.x!} y1={src.y!} x2={tgt.x!} y2={tgt.y!}
                  stroke={edge.criticalPath ? STATUS_WARNING : style.color}
                  strokeWidth={edge.criticalPath ? 3 : 1.5}
                  strokeDasharray={style.dash}
                  opacity={0.7}
                  style={edge.criticalPath ? { filter: `drop-shadow(0 0 4px ${withOpacity(STATUS_WARNING, OPACITY_37)})` } : undefined}
                />
                {edge.locked && (
                  <text
                    x={(src.x! + tgt.x!) / 2}
                    y={(src.y! + tgt.y!) / 2 - 8}
                    textAnchor="middle"
                    className="text-xs fill-red-400"
                  >
                    &#x1F512;
                  </text>
                )}
              </g>
            );
          })}
          </g>
          {/* Nodes — focusable so the detail bubble is reachable without a mouse. */}
          {TOPOLOGY_NODES.map((node) => {
            const sz = node.size ?? 22;
            const isHovered = hoveredTopoNode === node.id;
            const inRange = isInRange(node.id);
            const baseGlowAlpha = hasFilter && inRange ? OPACITY_50 : OPACITY_25;
            return (
              <g
                key={node.id}
                tabIndex={0}
                role="button"
                aria-label={`${node.label}, ${node.group} zone, level ${TOPO_LEVEL_RANGES[node.id] ?? 'unknown'}${inRange ? '' : ', outside the current level filter'}`}
                onMouseEnter={() => setHoveredTopoNode(node.id)}
                onMouseLeave={() => setHoveredTopoNode(null)}
                onFocus={() => { setFocusedTopoNode(node.id); setHoveredTopoNode(node.id); }}
                onBlur={() => {
                  setFocusedTopoNode((prev) => (prev === node.id ? null : prev));
                  setHoveredTopoNode((prev) => (prev === node.id ? null : prev));
                }}
                onKeyDown={(e) => { if (e.key === 'Escape') setHoveredTopoNode(null); }}
                className="cursor-pointer focus:outline-none"
                opacity={inRange ? 1 : 0.3}
                style={{ transition: 'opacity 200ms ease-out' }}
              >
                {isHovered && (
                  <circle
                    cx={node.x!} cy={node.y!} r={sz / 2 + 4}
                    fill="none" stroke={node.color} strokeWidth="1" opacity={0.4}
                  />
                )}
                {/* Keyboard focus ring — drawn, since box-shadow can't reach SVG. */}
                {focusedTopoNode === node.id && (
                  <circle
                    cx={node.x!} cy={node.y!} r={sz / 2 + 7}
                    fill="none"
                    stroke="var(--focus-accent, #60a5fa)"
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    className="pointer-events-none"
                  />
                )}
                <circle
                  cx={node.x!} cy={node.y!} r={sz / 2}
                  fill={`${withOpacity(node.color ?? '', OPACITY_15)}`} stroke={node.color} strokeWidth="2"
                  style={{ filter: `drop-shadow(0 0 ${hasFilter && inRange ? '8px' : '6px'} ${withOpacity(node.color ?? '', baseGlowAlpha)})` }}
                />
                <text x={node.x!} y={node.y!} textAnchor="middle" dominantBaseline="central"
                  className="text-xs font-mono font-bold select-none pointer-events-none"
                  fill={node.color}>
                  {node.label.split(' ').map(w => w[0]).join('')}
                </text>
              </g>
            );
          })}
          {/* Hover tooltips */}
          {TOPOLOGY_NODES.map((node) => {
            if (hoveredTopoNode !== node.id) return null;
            const tooltipW = 150;
            const tooltipH = 68;
            const rawX = node.x! - tooltipW / 2;
            const rawY = node.y! - (node.size ?? 22) / 2 - tooltipH - 8;
            const tx = Math.max(VIEW_BOX.x + 4, Math.min(rawX, VIEW_BOX.x + VIEW_BOX.w - tooltipW - 4));
            const ty = rawY < VIEW_BOX.y + 4 ? node.y! + (node.size ?? 22) / 2 + 8 : rawY;
            return (
              <foreignObject key={`tip-${node.id}`} x={tx} y={ty} width={tooltipW} height={tooltipH}
                className="pointer-events-none overflow-visible">
                <motion.div
                  initial={prefersReduced ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={motionSafe(ANIMATION_PRESETS.spring, prefersReduced)}
                  className="rounded-lg border border-border/60 shadow-lg"
                  style={{ background: 'var(--surface-deep, #0f172a)', borderTop: `2px solid ${node.color}` }}>
                  <div className="px-2.5 py-2 space-y-1">
                    <div className="text-xs font-bold text-text truncate" style={{ color: node.color }}>
                      {node.label}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono text-text-muted">
                      <span className="px-1.5 py-0.5 rounded border border-border/40 bg-surface/50 uppercase tracking-wider">
                        {node.group}
                      </span>
                      <span className="px-1.5 py-0.5 rounded border border-border/40 bg-surface/50" style={{ color: node.color }}>
                        Lv {TOPO_LEVEL_RANGES[node.id] ?? '?'}
                      </span>
                    </div>
                  </div>
                </motion.div>
              </foreignObject>
            );
          })}
        </svg>
      </div>
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 mt-3 pt-2 border-t border-border/40">
        {Object.entries(EDGE_STYLE_MAP).map(([type, s]) => (
          <span key={type} className="text-xs font-mono uppercase tracking-wider text-text-muted flex items-center gap-1.5">
            <svg width="24" height="4" aria-hidden="true"><line x1="0" y1="2" x2="24" y2="2" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash === '0' ? 'none' : s.dash} /></svg>
            {s.label}
          </span>
        ))}
        <span className="text-xs font-mono uppercase tracking-wider text-text-muted flex items-center gap-1.5">
          <svg width="24" height="4" aria-hidden="true"><line x1="0" y1="2" x2="24" y2="2" stroke={STATUS_WARNING} strokeWidth="3" /></svg>
          Critical Path
        </span>
      </div>
    </BlueprintPanel>
  );
}

/* Memo boundary: its only prop, `matchingIds`, is now referentially stable
   across same-band slider ticks (see index.tsx), so the topology SVG only
   re-renders when the matching set's membership actually changes. */
export const TopologyGraph = memo(TopologyGraphImpl);
