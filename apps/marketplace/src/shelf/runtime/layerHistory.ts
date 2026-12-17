// Browser Back closes an open window (game details, certificate, agent dialog, ...) before it leaves the
// page. Opening a window pushes one same-URL history entry; Back pops it and the window closes. Closing
// from the page (button, Escape, backdrop) goes back over that entry first, so the history never keeps a
// dead window entry. Next's patched pushState copies its own router state into the entry, so the router
// treats the pop as a no-op restore of the same URL.

interface Entry {
  readonly id: number;
  readonly close: () => void;
}

const stack: Entry[] = [];
let seq = 0;
let installed = false;

function onPop(): void {
  const top = stack.pop();
  top?.close();
}

/** Registers an open window. `close` runs when its entry is popped (browser Back, or `closeEntry`). */
export function openEntry(close: () => void): number {
  if (!installed) {
    installed = true;
    window.addEventListener('popstate', onPop);
  }
  const id = ++seq;
  stack.push({ id, close });
  window.history.pushState({ poofLayer: id }, '');
  return id;
}

/** Closes window `id`: through history.back() when its entry is the current one, else directly. */
export function closeEntry(id: number): void {
  const i = stack.findIndex((e) => e.id === id);
  if (i === -1) return;
  const state: unknown = window.history.state;
  const current = typeof state === 'object' && state !== null && (state as { poofLayer?: unknown }).poofLayer === id;
  if (i === stack.length - 1 && current) {
    window.history.back();
    return;
  }
  const [entry] = stack.splice(i, 1);
  entry?.close();
}
