'use client';

interface MeterBarProps {
  /** Current value, in the same unit as `max`. */
  value: number;
  /** Maximum value; the fill percent is `value / max`. Defaults to 100. */
  max?: number;
  /** Fill color: a chart-colors token or a CSS variable. Never a raw hex. */
  color: string;
  /** Accessible name for the progressbar (typically the visible row label). */
  ariaLabel: string;
  /** What a screen reader says, e.g. "3 of 12". Defaults to "<rounded percent>%". */
  valueText?: string;
}

/**
 * The shared progress meter: a rounded track and a fill that grows in from zero (the `.meter-fill-grow` class of
 * globals.css, so reduced motion is handled there), with the `progressbar` role. Compose a label around it.
 * A value outside 0 to `max` is drawn at the end of the track.
 */
export function MeterBar({ value, max = 100, color, ariaLabel, valueText }: MeterBarProps) {
  const pct = max > 0 && Number.isFinite(value) ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const rounded = Math.round(pct);
  return (
    <div
      role="progressbar"
      aria-valuenow={rounded}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel}
      aria-valuetext={valueText || `${rounded}%`}
      className="relative bg-border rounded-full overflow-hidden"
      style={{ height: 6 }}
    >
      <div className="h-full rounded-full meter-fill-grow" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  );
}
