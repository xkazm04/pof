'use client';

import { useState, type KeyboardEvent } from 'react';
import { ACCENT_RED, STATUS_SUCCESS, STATUS_NEUTRAL, OVERLAY_WHITE,
  withOpacity, OPACITY_15, OPACITY_6, OPACITY_8, OPACITY_30, OPACITY_40, OPACITY_50,
} from '@/lib/chart-colors';
import type { DifficultyPoint } from '@/lib/seed-data/sub_bestiary/data';

interface DifficultySeriesItem {
  label: string;
  data: DifficultyPoint[];
  color: string;
}

interface DifficultyChartProps {
  series: DifficultySeriesItem[];
  accent?: string;
}

const CHART_W = 280, CHART_H = 120, PAD_L = 30, PAD_B = 20;
const PLOT_W = CHART_W - PAD_L - 10;
const PLOT_H = CHART_H - PAD_B - 10;

function toX(level: number) { return PAD_L + ((level - 1) / 49) * PLOT_W; }
function toY(value: number) { return 10 + PLOT_H * (1 - value / 100); }
const SERIES_DASH = ['none', '5 2', '1.5 2.5'];
const LEVELS = 50;
const zoneOf = (v: number) => v >= 70 ? 'DANGER' : v >= 40 ? 'SWEET SPOT' : 'TRIVIAL';
function nearestValue(pts: DifficultyPoint[], level: number): number | null {
  if (pts.length === 0) return null;
  return pts.reduce((a, b) => Math.abs(b.level - level) < Math.abs(a.level - level) ? b : a).value;
}
function polyline(pts: DifficultyPoint[]) { return pts.map(p => `${toX(p.level)},${toY(p.value)}`).join(' '); }

export function DifficultyChart({ series }: DifficultyChartProps) {
  const [hoverLevel, setHoverLevel] = useState<number | null>(null);

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setHoverLevel(l => Math.min(LEVELS, (l ?? 0) + 1)); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setHoverLevel(l => Math.max(1, (l ?? 2) - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setHoverLevel(1); }
    else if (e.key === 'End') { e.preventDefault(); setHoverLevel(LEVELS); }
    else if (e.key === 'Escape') setHoverLevel(null);
  };
  const summary = hoverLevel === null ? '' : `Level ${hoverLevel}: ` + series.map(s => {
    const v = nearestValue(s.data, hoverLevel);
    return v === null ? `${s.label} no data` : `${s.label} ${v} ${zoneOf(v)}`;
  }).join(', ');

  return (
    <div className="min-h-[120px] bg-surface-deep/30 rounded-lg p-2">
      <svg width={CHART_W} height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="w-full h-auto max-w-[280px] focus-ring"
        role="img" tabIndex={0} onKeyDown={onKeyDown}
        aria-label={`Enemy difficulty curve, levels 1 to ${LEVELS}: ${series.map(s => s.label).join(', ')}. Use arrow keys to read values.`}
        onMouseLeave={() => setHoverLevel(null)}
      >
        {/* Zones */}
        <rect x={PAD_L} y={toY(100)} width={PLOT_W} height={toY(70) - toY(100)} fill={withOpacity(ACCENT_RED, OPACITY_8)} />
        <rect x={PAD_L} y={toY(70)} width={PLOT_W} height={toY(40) - toY(70)} fill={withOpacity(STATUS_SUCCESS, OPACITY_8)} />
        <rect x={PAD_L} y={toY(40)} width={PLOT_W} height={toY(0) - toY(40)} fill={withOpacity(STATUS_NEUTRAL, OPACITY_6)} />
        {/* Zone labels */}
        <text x={PAD_L + 3} y={toY(88)} className="text-xs font-mono" fill={withOpacity(ACCENT_RED, OPACITY_50)}>DANGER</text>
        <text x={PAD_L + 3} y={toY(55)} className="text-xs font-mono" fill={withOpacity(STATUS_SUCCESS, OPACITY_50)}>SWEET SPOT</text>
        <text x={PAD_L + 3} y={toY(20)} className="text-xs font-mono" fill={withOpacity(STATUS_NEUTRAL, OPACITY_40)}>TRIVIAL</text>
        {/* Grid lines */}
        {[0, 25, 50, 75, 100].map(v => (
          <line key={v} x1={PAD_L} y1={toY(v)} x2={PAD_L + PLOT_W} y2={toY(v)} stroke={withOpacity(OVERLAY_WHITE, OPACITY_6)} strokeWidth="1" />
        ))}
        {/* X axis labels */}
        {[1, 10, 20, 30, 40, 50].map(l => (
          <text key={l} x={toX(l)} y={CHART_H - 3} textAnchor="middle" className="text-xs font-mono fill-[var(--text-muted)]">Lv{l}</text>
        ))}
        {/* Lines */}
        {series.map((s, i) => (
          <polyline key={s.label} points={polyline(s.data)} fill="none" stroke={s.color} strokeWidth="1.5" strokeDasharray={SERIES_DASH[i % SERIES_DASH.length]} />
        ))}
        {/* Hover line + floating tooltip */}
        {hoverLevel !== null && (() => {
          const hx = toX(hoverLevel);
          const archetypes = series.flatMap(s => {
            const value = nearestValue(s.data, hoverLevel);
            return value === null ? [] : [{ label: s.label, value, color: s.color }];
          });
          const getZone = (v: number) => v >= 70 ? { label: 'DANGER', color: ACCENT_RED } : v >= 40 ? { label: 'SWEET SPOT', color: STATUS_SUCCESS } : { label: 'TRIVIAL', color: STATUS_NEUTRAL };
          const tooltipW = 90;
          const flipLeft = hx + tooltipW + 6 > CHART_W - 10;
          const tx = flipLeft ? hx - tooltipW - 6 : hx + 6;
          return (
            <g>
              <line x1={hx} y1={10} x2={hx} y2={CHART_H - PAD_B} stroke={withOpacity(OVERLAY_WHITE, OPACITY_30)} strokeWidth="1" strokeDasharray="3 3" />
              {archetypes.map(a => (
                <circle key={a.label} cx={hx} cy={toY(a.value)} r={2.5} fill={a.color} />
              ))}
              <foreignObject x={tx} y={12} width={tooltipW} height={PLOT_H - 4} style={{ pointerEvents: 'none', overflow: 'visible' }}>
                <div style={{ background: 'var(--color-surface-raised)', border: '1px solid var(--color-border)', borderRadius: 6, padding: '4px 6px', fontSize: 11, lineHeight: 1.5 }}>
                  <div style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--color-text)', marginBottom: 3 }}>Lv {hoverLevel}</div>
                  {archetypes.map(a => {
                    const zone = getZone(a.value);
                    return (
                      <div key={a.label} style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 2 }}>
                        <span style={{ background: `${withOpacity(a.color, OPACITY_15)}`, color: a.color, borderRadius: 3, padding: '0 4px', fontFamily: 'monospace', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap' }}>
                          {a.label}: {a.value}
                        </span>
                        <span style={{ color: zone.color, fontSize: 11, fontFamily: 'monospace', opacity: 0.8 }}>{zone.label}</span>
                      </div>
                    );
                  })}
                </div>
              </foreignObject>
            </g>
          );
        })()}
        {/* Invisible hover rects for interaction */}
        {Array.from({ length: LEVELS }, (_, i) => i + 1).map(level => (
          <rect
            key={level}
            x={toX(level) - (PLOT_W / 49) / 2}
            y={10}
            width={PLOT_W / 49}
            height={PLOT_H}
            fill="transparent"
            onMouseEnter={() => setHoverLevel(level)}
          />
        ))}
      </svg>
      <div className="sr-only" aria-live="polite" data-testid="difficulty-live">{summary}</div>
      <div className="flex gap-3 mt-2">
        {series.map((s, i) => (
          <span key={s.label} className="flex items-center gap-1 text-xs font-mono text-text-muted">
            <svg width="12" height="2" className="flex-shrink-0" aria-hidden="true"><line x1="0" y1="1" x2="12" y2="1" stroke={s.color} strokeWidth="2" strokeDasharray={SERIES_DASH[i % SERIES_DASH.length]} /></svg>
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
