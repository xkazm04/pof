/**
 * Tells which of `parts` is being read while the box around `el` scrolls: the last one whose top has reached the top
 * of the box, and the last of all at the very end (a short part there never gets that high).
 */
const NEAR = 24;
export function followScroll(el: HTMLElement | null, parts: () => readonly (readonly [string, HTMLElement])[], onPart: (key: string, settled: boolean) => void): (() => void) | undefined {
  if (!el) return undefined;
  const check = (e: Event) => {
    const box = e.target;
    if (!(box instanceof HTMLElement) || !box.contains(el)) return;
    const b = box.getBoundingClientRect();
    const all = parts();
    const end = box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
    const at = end ? all[all.length - 1] : all.filter(([, x]) => x.getBoundingClientRect().top <= b.top + NEAR).pop() ?? all[0];
    if (at) onPart(at[0], e.type === 'scrollend');
  };
  // A scroll event does not bubble; it is caught on its way down to the box.
  for (const type of ['scroll', 'scrollend']) document.addEventListener(type, check, true);
  return () => { for (const type of ['scroll', 'scrollend']) document.removeEventListener(type, check, true); };
}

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
