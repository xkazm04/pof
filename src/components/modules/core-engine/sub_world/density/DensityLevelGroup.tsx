'use client';

import { Target, TrendingUp, Gauge } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { motionSafe } from '@/lib/motion';
import {
  STATUS_WARNING, STATUS_ERROR,
  ACCENT_CYAN, ACCENT_VIOLET, ACCENT_PINK,
  withOpacity, OPACITY_50, OPACITY_12, OPACITY_25, OPACITY_37, GLOW_MD,
} from '@/lib/chart-colors';
import { BlueprintPanel, SectionHeader, NeonBar } from '../../unique-tabs/_design';
import { HeatmapGrid } from '../../unique-tabs/_shared';
import {
  ENEMY_DENSITY_CONFIG, LEVEL_RANGE_BARS, PLAYER_LEVEL, MAX_LEVEL,
  STREAMING_BUDGETS,
} from '@/lib/seed-data/sub_world/data';

const ACCENT = ACCENT_CYAN;

interface DensityLevelGroupProps {
  matchingIds?: Set<string>;
  playerLevel?: number;
}

export function DensityLevelGroup({ matchingIds, playerLevel }: DensityLevelGroupProps = {}) {
  const prefersReduced = useReducedMotion();
  const hasFilter = matchingIds !== undefined && matchingIds.size > 0;
  const isInRange = (id: string) => !hasFilter || matchingIds!.has(id);
  // Derive the axis scale from the actual zone data. MAX_LEVEL was frozen at 7
  // (the original 6-zone world) while later zones reach level 50, so every bar
  // computed leftPct/widthPct against 7 and rendered clipped past the track —
  // half the rows showed blank bars and the indicator pegged at 7. Floor at
  // MAX_LEVEL so a low-level-only world keeps the original baseline.
  const axisMax = Math.max(MAX_LEVEL, ...LEVEL_RANGE_BARS.map((b) => b.max));
  // Evenly spaced tick labels (rendering 50 individual ticks would be unreadable).
  const tickCount = Math.min(axisMax, 8);
  const ticks = tickCount <= 1
    ? [1]
    : Array.from({ length: tickCount }, (_, i) => Math.round(1 + (i * (axisMax - 1)) / (tickCount - 1)));
  // Clamp the indicator to the axis; the label still reports the real value.
  const realLevel = playerLevel ?? PLAYER_LEVEL;
  const indicatorLevel = Math.max(1, Math.min(realLevel, axisMax));

  return (
    <>
      {/* Enemy Density Heatmap */}
      <BlueprintPanel color={STATUS_ERROR} className="p-3">
        <SectionHeader icon={Target} label="Enemy Density Heatmap" color={STATUS_ERROR} />
        <HeatmapGrid
          rows={ENEMY_DENSITY_CONFIG.rows}
          cols={ENEMY_DENSITY_CONFIG.cols}
          cells={ENEMY_DENSITY_CONFIG.cells}
          lowColor="#1e3a5f"
          highColor={STATUS_ERROR}
          accent={STATUS_ERROR}
        />
        <div className="flex items-center gap-4 mt-3 pt-2 border-t border-border/40 text-xs font-mono uppercase tracking-[0.15em] text-text-muted">
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-3 rounded-sm" style={{ backgroundColor: '#1e3a5f' }} /> Low
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-3 rounded-sm" style={{ backgroundColor: STATUS_ERROR }} /> High
          </span>
          <span className="ml-auto opacity-70">Values = enemy count per sector</span>
        </div>
      </BlueprintPanel>

      {/* Level Range Flow */}
      <BlueprintPanel color={ACCENT} className="p-3">
        <SectionHeader icon={TrendingUp} label="Level Range Flow" color={ACCENT} />
        <div className="relative">
          {/* Player level indicator */}
          <div
            className="absolute top-0 bottom-0 w-[2px] z-10"
            style={{
              left: `${((indicatorLevel - 0.5) / axisMax) * 100}%`,
              backgroundColor: ACCENT_PINK,
              boxShadow: `${GLOW_MD} ${withOpacity(ACCENT_PINK, OPACITY_50)}`,
              transition: 'left 200ms ease-out',
            }}
          >
            <div className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs font-mono font-bold whitespace-nowrap px-1.5 py-0.5 rounded"
              style={{ backgroundColor: `${withOpacity(ACCENT_PINK, OPACITY_12)}`, color: ACCENT_PINK, border: `1px solid ${withOpacity(ACCENT_PINK, OPACITY_25)}` }}>
              Player Lvl {realLevel}
            </div>
          </div>

          <div className="space-y-3 pt-6">
            {LEVEL_RANGE_BARS.map((bar) => {
              const leftPct = ((bar.min - 0.5) / axisMax) * 100;
              const widthPct = ((bar.max - bar.min + 1) / axisMax) * 100;
              const inRange = isInRange(bar.id);
              return (
                <div
                  key={bar.zone}
                  className="flex items-center gap-3"
                  style={{ opacity: inRange ? 1 : 0.3, transition: 'opacity 200ms ease-out' }}
                >
                  <span className="text-xs font-mono uppercase tracking-[0.15em] text-text-muted w-28 truncate text-right flex-shrink-0">{bar.zone}</span>
                  <div className="relative flex-1 h-6 bg-surface-deep rounded-md overflow-hidden border border-border/30">
                    <motion.div
                      initial={prefersReduced ? false : { width: 0 }}
                      animate={{ width: `${widthPct}%` }}
                      transition={motionSafe({ duration: 0.6 }, prefersReduced)}
                      className="absolute top-0 bottom-0 rounded-md"
                      style={{
                        left: `${leftPct}%`,
                        backgroundColor: `${withOpacity(bar.color, OPACITY_25)}`,
                        border: `1px solid ${withOpacity(bar.color, OPACITY_37)}`,
                        boxShadow: hasFilter && inRange ? `0 0 8px ${withOpacity(bar.color, OPACITY_50)}` : undefined,
                      }}
                    >
                      <span className="absolute inset-0 flex items-center justify-center text-xs font-mono font-bold" style={{ color: bar.color }}>
                        {bar.min === bar.max ? `Lv${bar.min}` : `Lv${bar.min}-${bar.max}`}
                      </span>
                    </motion.div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Level axis */}
          <div className="flex items-center gap-3 mt-2">
            <span className="w-28 flex-shrink-0" />
            <div className="flex-1 flex justify-between text-xs font-mono text-text-muted px-1">
              {ticks.map((t, i) => (
                <span key={i}>{t}</span>
              ))}
            </div>
          </div>
        </div>
      </BlueprintPanel>

      {/* World Streaming Budget */}
      <BlueprintPanel color={ACCENT_VIOLET} className="p-3">
        <SectionHeader icon={Gauge} label="World Streaming Budget" color={ACCENT_VIOLET} />
        <div className="space-y-3">
          {STREAMING_BUDGETS.map((budget) => {
            const pct = (budget.current / budget.max) * 100;
            const warnPct = budget.threshold ? (budget.threshold.warn / budget.max) * 100 : 80;
            const dangerPct = budget.threshold ? (budget.threshold.danger / budget.max) * 100 : 90;
            const barColor = pct >= dangerPct ? STATUS_ERROR : pct >= warnPct ? STATUS_WARNING : (budget.color ?? ACCENT);
            return (
              <div key={budget.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono uppercase tracking-[0.15em]">
                  <span className="font-bold text-text-muted">{budget.label}</span>
                  <span className="font-bold" style={{ color: barColor }}>
                    {budget.current}{budget.unit} <span className="text-text-muted opacity-60">/ {budget.max}{budget.unit}</span>
                  </span>
                </div>
                <div className="relative h-5 bg-surface-deep rounded-md overflow-hidden border border-border/30">
                  {budget.threshold && (
                    <>
                      <div className="absolute top-0 bottom-0 w-[1px] opacity-40" style={{ left: `${warnPct}%`, backgroundColor: STATUS_WARNING }} />
                      <div className="absolute top-0 bottom-0 w-[1px] opacity-40" style={{ left: `${dangerPct}%`, backgroundColor: STATUS_ERROR }} />
                    </>
                  )}
                  <NeonBar pct={pct} color={barColor} height={20} />
                  <span className="absolute inset-0 flex items-center justify-center text-xs font-mono font-bold text-text">
                    {Math.round(pct)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </BlueprintPanel>
    </>
  );
}
