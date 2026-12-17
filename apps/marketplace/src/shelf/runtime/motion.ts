// Small motion helpers shared by the shelf islands and the agent dialog (prototype main.js / core.js).

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A puff of ink where a primary press landed (prototype `puff`). `className` styles it (`puff`). */
export function puff(x: number, y: number, size: number, className: string): void {
  if (prefersReducedMotion() || !document.body.animate) return;
  const n = document.createElement('i');
  n.className = className;
  n.setAttribute('aria-hidden', 'true');
  n.style.cssText = `left:${x}px;top:${y}px;width:${size}px`;
  document.body.append(n);
  n.animate(
    [
      { transform: 'translate(-50%,-50%) scale(.2) rotate(-30deg)', opacity: 1 },
      { transform: 'translate(-50%,-50%) scale(1) rotate(8deg)', opacity: 1, offset: 0.55 },
      { transform: 'translate(-50%,-50%) scale(1.25) rotate(14deg)', opacity: 0 },
    ],
    { duration: 430, easing: 'cubic-bezier(.15,.83,.3,1)' },
  ).finished.then(
    () => n.remove(),
    () => n.remove(),
  );
}

/** The short fade-up the prototype gives a region whose content was swapped (`appear`). */
export function appear(node: Element | null | undefined): void {
  if (!node || prefersReducedMotion()) return;
  node.animate([{ opacity: 0.15, transform: 'translateY(9px)' }, { opacity: 1, transform: 'none' }], {
    duration: 380,
    easing: 'cubic-bezier(.15,.7,.25,1)',
  });
}

/** The layer body's entry slide (prototype `paintLayer`): from the right, or from the left when revisiting. */
export function slideIn(node: Element | null | undefined, revisit: boolean): void {
  if (!node || prefersReducedMotion()) return;
  node.animate([{ opacity: 0, transform: `translateX(${revisit ? '-' : ''}18px)` }, { opacity: 1, transform: 'none' }], {
    duration: 270,
    easing: 'ease-out',
  });
}
