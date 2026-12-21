/** Runs once the browser has nothing better to do (soon, where it cannot say). Returns the way to call it off. */
const SOON_MS = 200;

export function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(run);
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, SOON_MS);
  return () => clearTimeout(id);
}
