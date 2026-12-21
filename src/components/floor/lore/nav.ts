/**
 * Keyboard movement over the Stripboard grid (port of `lore.js` `move`): one roving tab stop; arrows move within a
 * row (name, facets, events) and between rows in board order, PageUp/PageDown by ten rows, Home/End to the row ends,
 * and from the top row up into the header strips. Reads the rendered board on a key press; never polls.
 */

export type Zone = 'n' | 'f' | 'e' | 'h';
export interface CellAt { z: Zone; i: number; row: HTMLElement | null }

export function cellOf(el: Element | null): HTMLElement | null {
  const c = el instanceof HTMLElement ? el.closest<HTMLElement>('[data-z]') : null;
  return c;
}

export function coord(el: HTMLElement): CellAt {
  const z = (el.dataset.z ?? 'n') as Zone;
  return { z, i: z === 'n' ? 0 : Number(el.dataset.i ?? 0), row: el.closest<HTMLElement>('[data-r]') };
}

function target(row: HTMLElement | null, z: Zone, i: number): HTMLElement | null {
  if (!row) return null;
  const nm = row.querySelector<HTMLElement>('[data-z="n"]');
  if (z === 'n') return nm;
  const fs = [...row.querySelectorAll<HTMLElement>('[data-z="f"]')];
  if (z === 'f') return fs[Math.min(i, fs.length - 1)] ?? nm;
  return row.querySelector<HTMLElement>(`[data-z="e"][data-i="${i}"]`) ?? fs[fs.length - 1] ?? nm;
}

const STEP: Readonly<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10 };

/** The cell a key moves to from `el`, or null when it cannot move. */
export function moveFrom(board: HTMLElement, el: HTMLElement, key: string): HTMLElement | null {
  const rows = [...board.querySelectorAll<HTMLElement>('[data-r]')];
  const strips = [...board.querySelectorAll<HTMLElement>('[data-z="h"]')];
  const { z, i, row } = coord(el);
  if (z === 'h') {
    if (key === 'ArrowLeft' || key === 'ArrowRight') return strips[Math.max(0, Math.min(strips.length - 1, i + (key === 'ArrowLeft' ? -1 : 1)))] ?? null;
    if (key === 'ArrowDown') { const r0 = rows.find((r) => r.querySelector(`[data-z="e"][data-i="${i}"]`)); return target(r0 ?? null, 'e', i); }
    if (key === 'Home') return strips[0] ?? null;
    if (key === 'End') return strips[strips.length - 1] ?? null;
    return null;
  }
  if (!row) return null;
  const ix = rows.indexOf(row);
  const nf = row.querySelectorAll('[data-z="f"]').length, nt = row.querySelectorAll('[data-z="e"]').length;
  const order: [Zone, number][] = [['n', 0], ...Array.from({ length: nf }, (_, k): [Zone, number] => ['f', k]), ...Array.from({ length: nt }, (_, k): [Zone, number] => ['e', k])];
  const at = order.findIndex(([zz, ii]) => zz === z && ii === i);
  if (key === 'ArrowLeft') return at > 0 ? target(row, ...order[at - 1]) : null;
  if (key === 'ArrowRight') return at < order.length - 1 ? target(row, ...order[at + 1]) : null;
  if (key === 'Home') return target(row, 'n', 0);
  if (key === 'End') return target(row, ...order[order.length - 1]);
  const step = STEP[key];
  if (!step) return null;
  const j = Math.max(-1, Math.min(rows.length - 1, ix + step));
  if (j < 0) return z === 'e' ? strips[i] ?? null : null;
  const r2 = rows[j];
  if (z === 'e' && !r2.querySelector('[data-z="e"]')) { const fs = r2.querySelectorAll<HTMLElement>('[data-z="f"]'); return fs[fs.length - 1] ?? null; }
  return target(r2, z, i);
}

/** The tab stop a cell represents: `{ n: -1 }` for a header strip. */
export function tabOf(el: HTMLElement): { n: number; at: string } {
  const { z, i, row } = coord(el);
  if (z === 'h' || !row) return { n: -1, at: `h:${i}` };
  return { n: Number(row.dataset.r), at: z === 'n' ? 'n' : `${z}:${i}` };
}
