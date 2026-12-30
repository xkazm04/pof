/**
 * Arrows on the board. Left and right walk the row (its name, then its quests act by act); up and down go to the nearest
 * mark above or below, on the line next to this one, wherever it wraps. A mark with its name beside it is as high as the
 * name is long and stands in the column of its act, so from there up and down stay in that act.
 */
const items = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('[data-nav]')];

function inRow(box: HTMLElement, from: HTMLElement): HTMLElement[] {
  const key = from.dataset.open ?? from.closest<HTMLElement>('[data-row]')?.dataset.row;
  return items(box).filter((el) => el.dataset.open === key || el.closest<HTMLElement>('[data-row]')?.dataset.row === key);
}

interface Spot { el: HTMLElement; x: number; top: number; bottom: number }
const spot = (el: HTMLElement): Spot => { const r = el.getBoundingClientRect(); return { el, x: r.left + r.width / 2, top: r.top, bottom: r.top + r.height }; };
/** Half of the lower one of two: more than that shared, they stand on one line. */
const half = (a: Spot, b: Spot) => Math.min(a.bottom - a.top, b.bottom - b.top) / 2;
const oneLine = (a: Spot, b: Spot) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > half(a, b);
const rowOf = (el: HTMLElement) => el.closest<HTMLElement>('[data-row]')?.dataset.row;

function vertical(box: HTMLElement, from: HTMLElement, dir: 1 | -1): HTMLElement | null {
  const a = spot(from);
  /** From this one's edge to the other's: heights differ, so middles say nothing. */
  const gap = (b: Spot) => (dir > 0 ? b.top - a.bottom : a.top - b.bottom);
  const nearest = (list: Spot[]) => list.reduce((best, b) => (gap(b) < gap(best) ? b : best));
  // A place's name goes to the next name; a mark goes to a mark.
  const kind = from.dataset.open ? '[data-open]' : '[data-q]';
  const sameAct = (b: Spot) => b.el.dataset.c === from.dataset.c, named = (el: HTMLElement) => el.dataset.q !== undefined && el.dataset.named !== undefined;
  let past = [...box.querySelectorAll<HTMLElement>(kind)].map(spot).filter((b) => gap(b) > -half(a, b));
  if (named(from)) past = past.filter(sameAct);
  if (!past.length) return null;
  let first = nearest(past);
  // Down into a row of names: the act this mark stands in, if it has a quest there.
  if (named(first.el)) {
    const row = rowOf(first.el), here = past.filter((b) => rowOf(b.el) === row && sameAct(b));
    if (here.length) { past = here; first = nearest(here); }
  }
  return past.filter((b) => b === first || oneLine(first, b)).reduce((best, b) => (Math.abs(b.x - a.x) < Math.abs(best.x - a.x) ? b : best)).el;
}

export function moveFrom(box: HTMLElement, from: HTMLElement, key: string): HTMLElement | null {
  if (key === 'ArrowUp' || key === 'ArrowDown') return vertical(box, from, key === 'ArrowDown' ? 1 : -1);
  const row = inRow(box, from), at = row.indexOf(from);
  if (key === 'Home') return row[0] ?? null;
  if (key === 'End') return row[row.length - 1] ?? null;
  return row[at + (key === 'ArrowRight' ? 1 : -1)] ?? null;
}
