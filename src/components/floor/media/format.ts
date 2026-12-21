/** Media number formats shared by the players and the Desk (Q0 D14 `NN / NN`, D18 `m:ss`, D41 two-digit padding). */

/** Two-digit index: 1 -> "01". */
export const two = (n: number): string => String(n).padStart(2, '0');

/** Seconds as m:ss; an unknown duration is an empty string, never 0:00. */
export function clock(t: number | undefined): string {
  if (t === undefined || !Number.isFinite(t) || t < 0) return '';
  return `${Math.floor(t / 60)}:${two(Math.floor(t % 60))}`;
}

/** A time within a sound: m:ss, but tenths of a second when the whole sound is under ten seconds (a 0.8 s shot is not "0:00"). */
export function soundTime(t: number | undefined, whole: number | undefined): string {
  if (t === undefined || !Number.isFinite(t) || t < 0) return '';
  return whole !== undefined && whole < 10 ? `${t.toFixed(whole < 0.1 ? 2 : 1)} s` : clock(t);
}

/** The frame a time (ms, looping) falls on, given per-frame durations. */
export function frameAt(ms: number, frameMs: readonly number[]): number {
  const total = frameMs.reduce((a, b) => a + b, 0);
  if (!frameMs.length || total <= 0) return 0;
  let t = ((ms % total) + total) % total;
  for (let i = 0; i < frameMs.length; i++) {
    if (t < frameMs[i]) return i;
    t -= frameMs[i];
  }
  return frameMs.length - 1;
}

/** The time (ms) a frame starts at. */
export function frameStart(i: number, frameMs: readonly number[]): number {
  return frameMs.slice(0, Math.max(0, i)).reduce((a, b) => a + b, 0);
}

/** Audio peaks as at most `max` bars: neighbours merge and the louder one is kept, so a short shout stays visible. */
export function fitPeaks(peaks: readonly number[], max: number): number[] {
  if (peaks.length <= max) return [...peaks];
  return Array.from({ length: max }, (_, i) => {
    const from = Math.floor((i * peaks.length) / max);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / max));
    return Math.max(...peaks.slice(from, to));
  });
}
