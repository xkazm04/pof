// The close reading ("Stylised art"): a native dialog with the current scene's drawing, enlarged, pannable and
// zoomable, beside its notes. As in the prototype; notes are written with textContent (no markup from strings).
// It takes one history entry while it is open (the shelf's layerHistory), so a phone's Back closes it and stays here.
import { closeEntry, openEntry } from '@m/shelf/runtime/layerHistory';

export interface DetailsDom {
  dialog: HTMLDialogElement;
  big: HTMLElement;
  title: HTMLElement;
  meta: HTMLElement;
  data: HTMLElement;
  zoomOut: HTMLButtonElement;
  zoomIn: HTMLButtonElement;
  back: HTMLElement;
  close: HTMLElement;
}

export function createDetails(d: DetailsDom, signal: AbortSignal) {
  let magnification = 1;
  let x = 0;
  let y = 0;
  let drag: { x: number; y: number; a: number; b: number } | null = null;
  let entry: number | null = null;
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) =>
    el.addEventListener(type, fn, { signal });

  function zoom(level: number, dx = x, dy = y) {
    magnification = Math.min(3, Math.max(1, level));
    const maxX = ((magnification - 1) * d.big.clientWidth) / 2;
    const maxY = ((magnification - 1) * d.big.clientHeight) / 2;
    x = Math.min(maxX, Math.max(-maxX, dx));
    y = Math.min(maxY, Math.max(-maxY, dy));
    d.big.style.scale = String(magnification);
    d.big.style.translate = x + 'px ' + y + 'px';
    d.zoomOut.disabled = magnification === 1;
    d.zoomIn.disabled = magnification === 3;
    d.big.classList.toggle('panning', magnification > 1);
  }

  const shut = () => {
    entry = null;
    if (d.dialog.open) d.dialog.close();
  };
  /** Closes from the page: over the history entry, so Back never meets a dead one. */
  const leave = () => {
    if (entry !== null) closeEntry(entry);
    else shut();
  };
  on(d.close, 'click', leave);
  on(d.back, 'click', leave);
  // Escape closes the dialog by itself; the history entry goes with it.
  on(d.dialog, 'close', () => {
    if (entry !== null) closeEntry(entry);
  });
  on(d.dialog, 'click', (e) => {
    if (e.target !== d.dialog) return;
    const rect = d.dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) leave();
  });
  on(d.zoomOut, 'click', () => zoom(magnification - 1));
  on(d.zoomIn, 'click', () => zoom(magnification + 1));
  on(d.big, 'pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, a: x, b: y };
    d.big.setPointerCapture(e.pointerId);
  });
  on(d.big, 'pointermove', (e) => {
    if (drag && magnification > 1) zoom(magnification, drag.a + e.clientX - drag.x, drag.b + e.clientY - drag.y);
  });
  on(d.big, 'pointercancel', () => {
    drag = null;
  });
  on(d.big, 'pointerup', (e) => {
    if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) zoom(magnification === 1 ? 2 : 1, 0, 0);
    drag = null;
  });
  on(d.dialog, 'keydown', (e) => {
    if (magnification === 1 || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    zoom(magnification, x + (e.key === 'ArrowLeft' ? 60 : e.key === 'ArrowRight' ? -60 : 0), y + (e.key === 'ArrowUp' ? 60 : e.key === 'ArrowDown' ? -60 : 0));
  });

  return {
    /** Fills the dialog for one scene and opens it. `picture` is the drawing to enlarge (cloned). */
    open(title: string, meta: Element | null, entries: readonly (readonly [string, string])[], picture: Element | null) {
      d.title.textContent = title;
      const m = meta?.cloneNode(true) as Element | undefined;
      m?.querySelector('button')?.remove();
      d.meta.replaceChildren(...(m ? [m] : []));
      d.data.replaceChildren(
        ...entries.flatMap(([key, value]) => {
          const dt = document.createElement('dt');
          dt.textContent = key;
          const dd = document.createElement('dd');
          dd.textContent = value;
          return [dt, dd];
        }),
      );
      const pic = picture?.cloneNode(true) as HTMLElement | undefined;
      if (pic) {
        pic.removeAttribute('class');
        pic.removeAttribute('style');
        pic.querySelector('img')?.removeAttribute('loading');
      }
      d.big.replaceChildren(...(pic ? [pic] : []));
      d.dialog.showModal();
      entry ??= openEntry(shut);
      d.dialog.scrollTop = 0;
      zoom(1);
    },
  };
}
