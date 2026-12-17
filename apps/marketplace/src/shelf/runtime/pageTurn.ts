// Page turns (prototype main.js `pageTurn`, `inkOrigin`, `settle`): ink spreads from wherever the reader
// pressed, with a halftone fringe running ahead of it; going back, the page is drawn off the same way.
// A new turn cuts the running one short. Uses the View Transitions API; without it, or with reduced
// motion, the update simply runs (the prototype's behaviour).
import { prefersReducedMotion } from './motion';

export type TurnKind = 'ink' | 'back' | 'slide' | 'stage' | 'lift';

interface Point {
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

let turning: ViewTransition | null = null;
let lastPoint: Point | null = null;
let tracking = false;

/** Remember where the last press landed, so a turn can start from it. Call once on the client. */
export function trackPresses(): void {
  if (tracking) return;
  tracking = true;
  window.addEventListener('pointerdown', (e) => {
    lastPoint = { x: e.clientX, y: e.clientY, t: performance.now() };
  }, true);
}

function inkOrigin(origin: Element | null | undefined): { x: number; y: number } {
  const r = origin?.isConnected ? origin.getBoundingClientRect() : null;
  if (lastPoint && performance.now() - lastPoint.t < 900 && (!r || (lastPoint.x >= r.left && lastPoint.x <= r.right && lastPoint.y >= r.top && lastPoint.y <= r.bottom))) {
    return lastPoint;
  }
  if (r && r.bottom > 0 && r.top < innerHeight) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  return { x: innerWidth / 2, y: innerHeight * 0.42 };
}

/** A turn that is cut short never settles, so whatever it left behind is cleared before the next one starts. */
export function clearNames(): void {
  for (const n of document.querySelectorAll<HTMLElement>('[style*="view-transition-name"]')) n.style.removeProperty('view-transition-name');
}

function clearBursts(): void {
  for (const n of document.querySelectorAll('.poof-fx')) n.remove();
}

function settle(t: ViewTransition): void {
  if (turning !== t) return;
  turning = null;
  delete document.documentElement.dataset.vt;
  clearNames();
  clearBursts();
}

export function canTurn(): boolean {
  return typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !prefersReducedMotion();
}

/** Runs `update` inside an ink page turn of `kind`, starting from `origin` (or the last press). */
export function pageTurn(update: () => void | Promise<void>, { origin, kind = 'ink' }: { origin?: Element | null; kind?: TurnKind } = {}): ViewTransition | null {
  if (!canTurn()) {
    void update();
    return null;
  }
  turning?.skipTransition();
  const el = document.documentElement;
  const { x, y } = inkOrigin(origin);
  el.style.setProperty('--vx', `${x}px`);
  el.style.setProperty('--vy', `${y}px`);
  el.style.setProperty('--vmax', `${Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))}px`);
  el.dataset.vt = kind;
  const t = document.startViewTransition(update);
  turning = t;
  t.finished.then(
    () => settle(t),
    () => settle(t),
  );
  return t;
}

/** The POOF burst that marks a change of stage (prototype `changeStage`). */
export function stageBurst(): void {
  clearBursts();
  const fx = document.createElement('i');
  fx.className = 'poof-fx';
  fx.setAttribute('aria-hidden', 'true');
  document.body.append(fx);
}
