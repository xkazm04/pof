'use client';

/**
 * Whether the open game's live line (`./live`) is broken, and the way to open it again now. The failed reads are kept
 * by the session cache (`./floorCache`); `../shell/useTrouble` puts the two together.
 */
interface Line { brokeAt?: number; reopen?: () => void; listeners: Set<() => void> }
const lines = new Map<string, Line>();

function lineOf(gameId: string): Line {
  let l = lines.get(gameId);
  if (!l) lines.set(gameId, (l = { listeners: new Set() }));
  return l;
}
const tell = (l: Line) => { for (const cb of [...l.listeners]) cb(); };

/** The line broke (the first time it did is kept), or works again. */
export function lineBroke(gameId: string, at = Date.now()): void {
  const l = lineOf(gameId);
  if (l.brokeAt === undefined) { l.brokeAt = at; tell(l); }
}
export function lineBack(gameId: string): void {
  const l = lineOf(gameId);
  if (l.brokeAt !== undefined) { l.brokeAt = undefined; tell(l); }
}
export const brokeAt = (gameId: string): number | undefined => lines.get(gameId)?.brokeAt;

/** The owner of the line says how to open it again; returns the way to withdraw that. */
export function offerReopen(gameId: string, reopen: () => void): () => void {
  const l = lineOf(gameId);
  l.reopen = reopen;
  return () => { if (l.reopen === reopen) l.reopen = undefined; };
}
export const reopenLine = (gameId: string): void => { lines.get(gameId)?.reopen?.(); };

export function subscribeLine(gameId: string, cb: () => void): () => void {
  const { listeners } = lineOf(gameId);
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
