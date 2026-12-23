/**
 * The number that names a generated file: the time in ms, moved on by one when that ms is already
 * taken. Two requests in the same ms used to share one output path, and the second overwrote the
 * first. Kept on globalThis so every server bundle of this module counts on.
 */
const g = globalThis as unknown as { pofLastOutputStamp?: number };

export function outputStamp(): number {
  g.pofLastOutputStamp = Math.max(Date.now(), (g.pofLastOutputStamp ?? 0) + 1);
  return g.pofLastOutputStamp;
}
