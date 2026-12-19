'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { Network } from 'lucide-react';
import { motionSafe } from '@/lib/motion';
import { ACCENT_PINK, OVERLAY_WHITE,
  withOpacity, OPACITY_50, OPACITY_25, OPACITY_12, OPACITY_20, GLOW_SM,
} from '@/lib/chart-colors';
import { BlueprintPanel, SectionHeader } from '../../unique-tabs/_design';
import { FLOW_NODES, FLOW_EDGES, FLOW_GROUP_COLORS } from '@/lib/seed-data/sub_ui/data';

const ACCENT = ACCENT_PINK;

/** Ring geometry: centred in the viewBox, radius leaving room for the largest node (28) plus its focus ring (+5). */
const VIEW = 340;
const CENTER = VIEW / 2;
const RADIUS = 130;
/** A transition drawn in both directions: each direction is shifted this far to its own side of the chord. */
const PAIR_OFFSET = 5;

interface FlowGraphProps {
  highlightedFlowNode: string | null;
  onToggleNode: (id: string) => void;
}

export function FlowGraph({ highlightedFlowNode, onToggleNode }: FlowGraphProps) {
  // Edges loop strokeDashoffset + opacity. Neither is a positional key, so the
  // root MotionConfig keeps them marching for a motion-sensitive user.
  const prefersReduced = useReducedMotion();
  return (
    <BlueprintPanel color={ACCENT} className="p-3">
      <SectionHeader label="Interactive Screen Flow Graph" color={ACCENT} icon={Network} />
      <div className="flex justify-center min-h-[200px] bg-surface-deep/30 rounded-lg p-2">
        <svg width={VIEW} height={VIEW} viewBox={`0 0 ${VIEW} ${VIEW}`} className="overflow-visible">
          <style>{`g.flow-node:focus { outline: none; } g.flow-node:focus-visible .focus-ring { opacity: 0.6; }`}</style>
          {FLOW_EDGES.map((edge, i) => {
            const si = FLOW_NODES.findIndex((n) => n.id === edge.source);
            const ti = FLOW_NODES.findIndex((n) => n.id === edge.target);
            if (si < 0 || ti < 0) return null;
            const count = FLOW_NODES.length;
            const angleS = (2 * Math.PI * si) / count - Math.PI / 2;
            const angleT = (2 * Math.PI * ti) / count - Math.PI / 2;
            // A reverse edge shares this chord: shift along the direction-relative normal, so the pair lands on opposite sides.
            const hasReverse = FLOW_EDGES.some((o) => o.source === edge.target && o.target === edge.source);
            const dx = Math.cos(angleT) - Math.cos(angleS);
            const dy = Math.sin(angleT) - Math.sin(angleS);
            const dist = Math.hypot(dx, dy) || 1;
            const ox = hasReverse ? (-dy / dist) * PAIR_OFFSET : 0;
            const oy = hasReverse ? (dx / dist) * PAIR_OFFSET : 0;
            const sx = CENTER + RADIUS * Math.cos(angleS) + ox;
            const sy = CENTER + RADIUS * Math.sin(angleS) + oy;
            const tx = CENTER + RADIUS * Math.cos(angleT) + ox;
            const ty = CENTER + RADIUS * Math.sin(angleT) + oy;
            const mx = (sx + tx) / 2;
            const my = (sy + ty) / 2;
            const isHighlighted = highlightedFlowNode === edge.source || highlightedFlowNode === edge.target;
            return (
              <g key={`edge-${i}`}>
                <line x1={sx} y1={sy} x2={tx} y2={ty}
                  stroke={isHighlighted ? ACCENT : withOpacity(OVERLAY_WHITE, OPACITY_12)}
                  strokeWidth={isHighlighted ? 2 : 1.5}
                  strokeDasharray={edge.style === 'dashed' ? '6 4' : undefined}
                  style={{ transition: 'stroke 0.2s, stroke-width 0.2s' }} />
                <motion.line
                  x1={sx} y1={sy} x2={tx} y2={ty}
                  stroke={isHighlighted ? ACCENT : withOpacity(OVERLAY_WHITE, OPACITY_20)}
                  strokeWidth={isHighlighted ? 1.5 : 1}
                  strokeDasharray="6 10" strokeLinecap="round"
                  initial={{ strokeDashoffset: 0, opacity: 0 }}
                  animate={{
                    strokeDashoffset: edge.style === 'dashed' ? 32 : -32,
                    opacity: isHighlighted ? [0.4, 0.8, 0.4] : [0.15, 0.35, 0.15],
                  }}
                  transition={motionSafe({
                    strokeDashoffset: { duration: 1.8, ease: 'linear', repeat: Infinity },
                    opacity: { duration: 1.8, ease: 'easeInOut', repeat: Infinity },
                  } as const, prefersReduced)}
                  style={isHighlighted ? { filter: `drop-shadow(0 0 3px ${withOpacity(ACCENT, OPACITY_50)})` } : undefined}
                />
                {edge.label && edge.style !== 'dashed' && (
                  <text x={mx} y={my - 6} textAnchor="middle"
                    className="text-xs font-mono"
                    fill={isHighlighted ? ACCENT : 'var(--text-muted)'}
                    style={{ transition: 'fill 0.2s' }}>{edge.label}</text>
                )}
              </g>
            );
          })}
          {FLOW_NODES.map((node, i) => {
            const count = FLOW_NODES.length;
            const angle = (2 * Math.PI * i) / count - Math.PI / 2;
            const x = CENTER + RADIUS * Math.cos(angle);
            const y = CENTER + RADIUS * Math.sin(angle);
            const nodeColor = node.color ?? ACCENT;
            const isHighlighted = highlightedFlowNode === node.id;
            return (
              <g key={node.id}
                onClick={() => onToggleNode(node.id)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleNode(node.id); } }}
                tabIndex={0} role="button" aria-pressed={isHighlighted}
                aria-label={`Select ${node.label} node (${node.group})`}
                className="flow-node cursor-pointer">
                <circle className="focus-ring" cx={x} cy={y} r={(isHighlighted ? 28 : 24) + 5}
                  fill="none" stroke={nodeColor} strokeWidth="2" strokeDasharray="4 3" opacity={0}
                  style={{ transition: 'opacity 0.15s' }} />
                <circle cx={x} cy={y} r={isHighlighted ? 28 : 24}
                  fill={`${nodeColor}${isHighlighted ? '40' : '20'}`}
                  stroke={nodeColor} strokeWidth={isHighlighted ? 3 : 2}
                  style={{ filter: isHighlighted ? `drop-shadow(0 0 10px ${nodeColor})` : `drop-shadow(${GLOW_SM} ${withOpacity(nodeColor, OPACITY_25)})`, transition: 'all 0.2s' }} />
                <text x={x} y={y} textAnchor="middle" dominantBaseline="central"
                  className="text-xs font-mono font-bold pointer-events-none" fill={nodeColor}>{node.label}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap gap-3 mt-3 justify-center">
        {Object.entries(FLOW_GROUP_COLORS).map(([group, color]) => (
          <span key={group} className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-[0.15em] font-bold" style={{ color }}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color, boxShadow: `${GLOW_SM} ${color}` }} />
            {group}
          </span>
        ))}
      </div>
    </BlueprintPanel>
  );
}
