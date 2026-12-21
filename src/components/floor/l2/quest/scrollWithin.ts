/**
 * Brings `el` into view by moving only the box it scrolls in. `scrollIntoView` moves every scroller around it as well,
 * so under a short column the frame of the page itself slides away.
 */
export function scrollWithin(el: HTMLElement | null | undefined, block: 'start' | 'nearest', behavior: ScrollBehavior = 'auto'): void {
  let box = el?.parentElement ?? null;
  while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement;
  if (!el || !box) return;
  const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  const by = block === 'start' || a.top < b.top ? a.top - b.top : Math.max(0, a.bottom - b.bottom);
  if (by) box.scrollTo?.({ top: box.scrollTop + by, behavior });
}
