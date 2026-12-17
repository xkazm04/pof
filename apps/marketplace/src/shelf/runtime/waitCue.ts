// The quiet cue for a page turn that has not committed yet: a small status pill at the bottom of the screen.
// It is built by hand (like the press puff in ./motion) so it needs no stylesheet, and uses the shelf's tokens
// only. With reduced motion it simply appears and disappears; otherwise it fades in and its dot breathes.
import { prefersReducedMotion } from './motion';

/** How long a turn may take before the cue shows (a prefetched page commits well inside this). */
export const WAIT_CUE_MS = 300;

let cue: HTMLElement | null = null;

export function showWaitCue(): void {
  if (cue?.isConnected) return;
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.className = 'turn-wait';
  el.style.cssText =
    'position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;' +
    'display:flex;align-items:center;gap:.6em;padding:.55em 1em;background:var(--white);color:var(--ink);' +
    'border:2px solid var(--ink);box-shadow:3px 4px var(--ink);font:700 14px/1.2 var(--body);letter-spacing:-.01em;' +
    'pointer-events:none;white-space:nowrap';
  const dot = document.createElement('i');
  dot.setAttribute('aria-hidden', 'true');
  dot.style.cssText = 'width:.7em;height:.7em;border-radius:50%;background:var(--red);border:2px solid var(--ink);flex:none';
  const text = document.createElement('span');
  text.textContent = 'Opening the next page…';
  el.append(dot, text);
  document.body.append(el);
  cue = el;
  if (!prefersReducedMotion() && el.animate) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    dot.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 900, iterations: Infinity, easing: 'ease-in-out' });
  }
}

export function hideWaitCue(): void {
  cue?.remove();
  cue = null;
}
