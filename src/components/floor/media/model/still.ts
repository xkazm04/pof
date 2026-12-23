/**
 * A small picture of a 3D model, drawn in this browser for a list that has none of it: once a visit, one model at a
 * time, between other work. Nothing is saved; an agent that keeps a preview picture spares the drawing. A model that
 * cannot be opened gives no picture, and the list goes on showing its mark.
 */
import { UI_TIMEOUTS } from '@/lib/constants';
import { loadModel } from './load';
import { ModelScene } from './scene';

const WIDTH = 480, HEIGHT = 360, KEPT = 200;

/** Finished pictures by the model's address; undefined for one that cannot be drawn. */
const done = new Map<string, string | undefined>();
interface Job { path: string; urlOf: (path: string) => string; wanted: Set<(src: string | undefined) => void> }
const queue = new Map<string, Job>();
let busy = false;

/** One drawing place for all of them, given back when no model was asked for in a while. */
let place: ModelScene | undefined, leaving: ReturnType<typeof setTimeout> | undefined;
function placeOf(): ModelScene {
  clearTimeout(leaving);
  if (!place) { place = new ModelScene(document.createElement('canvas'), { roomy: false }); place.resize(WIDTH, HEIGHT); place.setShown(false); }
  return place;
}
function leave(): void { place?.dispose(); place = undefined; }

async function drawn({ path, urlOf }: Job): Promise<string | undefined> {
  try {
    const view = placeOf(), model = await loadModel(path, { urlOf, signal: new AbortController().signal, renderer: view.renderer, onProgress: () => undefined, onSide: () => undefined });
    view.show(model);
    await model.settled;
    const blob = await view.picture();
    if (!view.renderer.getContext().isContextLost()) return blob ? URL.createObjectURL(blob) : undefined;
    leave();
    return undefined;
  } catch {
    return undefined;
  } finally {
    place?.clear();
    leaving = setTimeout(leave, UI_TIMEOUTS.modelStillKept);
  }
}

const whenIdle = (go: () => void): void => { if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 500 }); else setTimeout(go, 0); };

function next(): void {
  const first = busy ? undefined : queue.entries().next().value;
  if (!first) return;
  const [url, job] = first;
  busy = true;
  whenIdle(() => {
    // Scrolled past before its turn: nobody waits for it any more.
    if (!job.wanted.size) { queue.delete(url); busy = false; next(); return; }
    void drawn(job).then((src) => {
      queue.delete(url);
      done.set(url, src);
      for (const [old, was] of done) { if (done.size <= KEPT) break; done.delete(old); if (was) URL.revokeObjectURL(was); }
      for (const tell of job.wanted) tell(src);
      busy = false;
      next();
    });
  });
}

/** Asks for the picture of the model at `path`; `tell` hears its address, or undefined. Returns the way to stop waiting. */
export function askStill(path: string, urlOf: (path: string) => string, tell: (src: string | undefined) => void): () => void {
  const url = urlOf(path);
  if (done.has(url)) { tell(done.get(url)); return () => undefined; }
  const job = queue.get(url) ?? { path, urlOf, wanted: new Set() };
  job.wanted.add(tell);
  queue.set(url, job);
  next();
  return () => { job.wanted.delete(tell); };
}
