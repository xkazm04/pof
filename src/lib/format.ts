/**
 * Shared human-readable formatters for byte sizes and durations.
 *
 * These consolidate the byte/duration helpers that were copy-pasted across the
 * packaging surfaces (size budgets, build history, build comparison, size-trend
 * chart) and the GDD synthesizer. Keep this the single source of truth so a
 * rounding/unit change lands everywhere at once.
 */

/**
 * Format a millisecond duration as `500ms`, `1.5s`, `2m 5s`, or `1h 1m`.
 *
 * Sub-second → `ms`, sub-minute → one-decimal seconds, sub-hour → minutes+seconds,
 * an hour or more → hours+minutes. The single source of truth for every duration
 * string in the app — build/eval timings (seconds-to-minutes) and long-running
 * "time invested" totals (minutes-to-hours) both render through here so the same
 * elapsed time looks identical in every panel.
 */
export function formatDuration(ms: number): string {
  if (Math.round(ms) < 1000) return `${Math.round(ms)}ms`;
  if (ms < 59_950) return `${(ms / 1000).toFixed(1)}s`;
  // Round to the displayed unit BEFORE splitting, so a remainder never prints as
  // 60 of the unit below (119 600 ms is 2m 0s, not 1m 60s).
  const totalSecs = Math.round(ms / 1000);
  if (totalSecs < 3600) {
    return `${Math.floor(totalSecs / 60)}m ${totalSecs % 60}s`;
  }
  const totalMins = Math.round(ms / 60_000);
  return `${Math.floor(totalMins / 60)}h ${totalMins % 60}m`;
}
