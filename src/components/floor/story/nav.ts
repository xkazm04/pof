/**
 * Arrows on the board. Left and right walk the row (its name, then its quests act by act); up and down go to the nearest
 * mark above or below, on the line next to this one, wherever it wraps.
 */
const items = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('[data-nav]')];

function inRow(box: HTMLElement, from: HTMLElement): HTMLElement[] {
  const key = from.dataset.open ?? from.closest<HTMLElement>('[data-row]')?.dataset.row;
  return items(box).filter((el) => el.dataset.open === key || el.closest<HTMLElement>('[data-row]')?.dataset.row === key);
}

const middle = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; };

function vertical(box: HTMLElement, from: HTMLElement, dir: 1 | -1): HTMLElement | null {
  const a = middle(from);
  // A place's name goes to the next name; a mark goes to a mark.
  const kind = from.dataset.open ? '[data-open]' : '[data-q]';
  const past = [...box.querySelectorAll<HTMLElement>(kind)]
    .map((el) => ({ el, ...middle(el) }))
    .filter((b) => (b.y - a.y) * dir > Math.max(2, Math.min(a.h, b.h) / 2));
  if (!past.length) return null;
  const nearest = Math.min(...past.map((b) => (b.y - a.y) * dir));
  const line = past.filter((b) => (b.y - a.y) * dir <= nearest + Math.max(4, a.h / 2));
  return line.reduce((best, b) => (Math.abs(b.x - a.x) < Math.abs(best.x - a.x) ? b : best)).el;
}

export function moveFrom(box: HTMLElement, from: HTMLElement, key: string): HTMLElement | null {
  if (key === 'ArrowUp' || key === 'ArrowDown') return vertical(box, from, key === 'ArrowDown' ? 1 : -1);
  const row = inRow(box, from), at = row.indexOf(from);
  if (key === 'Home') return row[0] ?? null;
  if (key === 'End') return row[row.length - 1] ?? null;
  return row[at + (key === 'ArrowRight' ? 1 : -1)] ?? null;
}
