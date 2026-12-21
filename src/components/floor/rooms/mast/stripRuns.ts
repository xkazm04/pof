/**
 * The coverage strip's tracks as runs (the prototype's `room.js` `score`): entries in pattern order, each facet one
 * track, each change of state a new run. At scale a track can change state thousands of times across a strip a few
 * hundred pixels wide, so runs are binned to at most `MAX_BINS` per track (each bin keeps its most common state) and
 * equal neighbours merged: the drawing stays the whole room, at the resolution a screen can show.
 */
import type { L1Coverage } from '@/lib/floor/types';
import type { Entry } from '../model/catalog';
import { isRowGap } from '../model/catalog';

export const MAX_BINS = 480;

export interface Run { from: number; to: number; state: L1Coverage }
export interface Track { runs: Run[]; gaps: number; unknown: number }

function runsOf(states: readonly L1Coverage[]): Run[] {
  const runs: Run[] = [];
  let from = 0;
  for (let j = 1; j <= states.length; j++) {
    if (j === states.length || states[j] !== states[from]) {
      runs.push({ from, to: j, state: states[from] });
      from = j;
    }
  }
  return runs;
}

function binned(states: readonly L1Coverage[], bins: number): Run[] {
  const n = states.length;
  const out: Run[] = [];
  for (let b = 0; b < bins; b++) {
    const from = Math.floor((b * n) / bins);
    const to = Math.floor(((b + 1) * n) / bins);
    if (to <= from) continue;
    const tally = new Map<L1Coverage, number>();
    for (let j = from; j < to; j++) tally.set(states[j], (tally.get(states[j]) ?? 0) + 1);
    let state = states[from];
    let best = 0;
    for (const [st, c] of tally) if (c > best) { best = c; state = st; }
    const last = out[out.length - 1];
    if (last && last.state === state) last.to = to;
    else out.push({ from, to, state });
  }
  return out;
}

/** One track per owner facet, over `scan` (entries in pattern order). */
export function stripTracks(scan: readonly Entry[], facets: number): Track[] {
  const tracks: Track[] = [];
  for (let i = 0; i < facets; i++) {
    const states = scan.map((d) => d.states[i]);
    let gaps = 0;
    let unknown = 0;
    for (const st of states) { if (isRowGap(st)) gaps++; if (st === 'unknown') unknown++; }
    const runs = runsOf(states);
    tracks.push({ runs: runs.length > MAX_BINS ? binned(states, MAX_BINS) : runs, gaps, unknown });
  }
  return tracks;
}
