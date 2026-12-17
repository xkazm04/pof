// Looping illustrations that cost nothing while nobody sees them. The shelf's looping demos (the genre
// scene's story-walk and balance-sweep drawings) animate SVG geometry, which the browser repaints on the
// main thread every frame, even when the drawing has scrolled away. This marks each one `data-seen="0"` while
// it is off-screen; `genres.css` pauses its animations under that mark. Nothing runs until a drawing changes
// side, and with no IntersectionObserver the drawings simply keep playing.

/** The drawings that loop (kept in step with the `[data-seen="0"]` rule in `styles/genres.css`). */
export const RESTING_LOOP_SELECTOR = '.demo';

interface Watched { readonly target: Element; readonly isIntersecting: boolean }
interface Watcher { observe(el: Element): void; disconnect(): void }
type MakeWatcher = (onChange: (entries: readonly Watched[]) => void) => Watcher;

const browserWatcher: MakeWatcher | null =
  typeof IntersectionObserver === 'undefined'
    ? null
    : (onChange) => new IntersectionObserver((entries) => onChange(entries), { rootMargin: '80px' });

/** Start watching every looping drawing under `root`; the returned function stops it and clears the marks. */
export function watchRestingLoops(root: ParentNode = document, make: MakeWatcher | null = browserWatcher): () => void {
  if (!make) return () => {};
  const targets = [...root.querySelectorAll(RESTING_LOOP_SELECTOR)];
  if (targets.length === 0) return () => {};
  const watcher = make((entries) => {
    for (const e of entries) (e.target as HTMLElement).dataset.seen = e.isIntersecting ? '1' : '0';
  });
  for (const t of targets) watcher.observe(t);
  return () => {
    watcher.disconnect();
    for (const t of targets) delete (t as HTMLElement).dataset.seen;
  };
}
