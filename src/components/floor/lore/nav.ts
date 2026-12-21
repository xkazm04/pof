/**
 * Keyboard movement over the Stripboard grid (port of `lore.js` `move`): one roving tab stop. Left and right move
 * through a row's name, facets and the events it sits in (blank events are not stops: there is nothing to read in
 * them); up and down move between rows, and in the timeline to the next row that sits in the same event, so a column
 * reads as "who is here". PageUp/PageDown move ten rows, Home/End to the row ends, and the top row leads up into the
 * header strips. Reads the rendered board on a key press; never polls.
 */

export type Zone = 'n' | 'f' | 'e' | 'h';
export interface CellAt { z: Zone; i: number; row: HTMLElement | null }

export function cellOf(el: Element | null): HTMLElement | null {
  return el instanceof HTMLElement ? el.closest<HTMLElement>('[data-z]') : null;
}

export function coord(el: HTMLElement): CellAt {
  const z = (el.dataset.z ?? 'n') as Zone;
  return { z, i: z === 'n' ? 0 : Number(el.dataset.i ?? 0), row: el.closest<HTMLElement>('[data-r]') };
}

const cellsOf = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-z]')];
const inEvent = (row: HTMLElement, i: number) => row.querySelector<HTMLElement>(`[data-z="e"][data-i="${i}"]`);
const STEP: Readonly<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10 };

/** The cell a key moves to from `el`, or null when it cannot move. */
export function moveFrom(board: HTMLElement, el: HTMLElement, key: string): HTMLElement | null {
  const rows = [...board.querySelectorAll<HTMLElement>('[data-r]')];
  const strips = [...board.querySelectorAll<HTMLElement>('[data-z="h"]')];
  const { z, i, row } = coord(el);
  if (z === 'h') {
    if (key === 'ArrowLeft' || key === 'ArrowRight') return strips[Math.max(0, Math.min(strips.length - 1, i + (key === 'ArrowLeft' ? -1 : 1)))] ?? null;
    if (key === 'ArrowDown' || key === 'PageDown') { for (const r of rows) { const c = inEvent(r, i); if (c) return c; } return rows[0] ? cellsOf(rows[0])[0] ?? null : null; }
    if (key === 'Home') return strips[0] ?? null;
    if (key === 'End') return strips[strips.length - 1] ?? null;
    return null;
  }
  if (!row) return null;
  const own = cellsOf(row), at = own.indexOf(el);
  if (key === 'ArrowLeft') return own[at - 1] ?? null;
  if (key === 'ArrowRight') return own[at + 1] ?? null;
  if (key === 'Home') return own[0] ?? null;
  if (key === 'End') return own[own.length - 1] ?? null;
  const step = STEP[key];
  if (!step) return null;
  const ix = rows.indexOf(row), dir = Math.sign(step);
  if (z === 'e') {
    let last: HTMLElement | null = null;
    for (let j = ix + dir; j >= 0 && j < rows.length; j += dir) {
      const c = inEvent(rows[j], i);
      if (!c) continue;
      last = c;
      if (Math.abs(j - ix) >= Math.abs(step)) break;
    }
    return last ?? (dir < 0 ? strips[i] ?? null : null);
  }
  const j = Math.max(-1, Math.min(rows.length - 1, ix + step));
  if (j < 0) return ix === 0 ? strips[0] ?? null : cellsOf(rows[0])[0] ?? null;
  if (z === 'n') return cellsOf(rows[j])[0] ?? null;
  const fs = [...rows[j].querySelectorAll<HTMLElement>('[data-z="f"]')];
  return fs[Math.min(i, fs.length - 1)] ?? cellsOf(rows[j])[0] ?? null;
}

/** The tab stop a cell represents: `{ n: -1 }` for a header strip. */
export function tabOf(el: HTMLElement): { n: number; at: string } {
  const { z, i, row } = coord(el);
  if (z === 'h' || !row) return { n: -1, at: `h:${i}` };
  return { n: Number(row.dataset.r), at: z === 'n' ? 'n' : `${z}:${i}` };
}
