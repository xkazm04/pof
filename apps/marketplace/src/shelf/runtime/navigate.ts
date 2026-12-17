// Moving between the shelf's pages with the prototype's page turns (main.js `visit`, `returnPage`,
// `carrier`). The pages are real routes now, so a turn wraps a client-side router navigation and waits
// for the new page to commit before the browser takes the "after" picture. The art that travels between
// two pages (a cover panel into the collage, a collage panel into the scene, and home again) is named
// `ink` on both sides.
import { clearNames, pageTurn, stageBurst, type TurnKind } from './pageTurn';
import { hideWaitCue, showWaitCue, WAIT_CUE_MS } from './waitCue';

export interface Router {
  push(href: string, options?: { scroll?: boolean }): void;
  replace(href: string, options?: { scroll?: boolean }): void;
}

/** What travels: the element leaving, and how to find where it lands once the next page is in. */
export interface Carry {
  readonly from: Element | null;
  readonly to: () => Element | null;
}

let pending: { path: string; resolve: () => void } | null = null;
let previousPath: string | null = null;
let currentPath: string | null = null;
/** How long a turn waits for the next page before it lets the browser finish anyway. */
const COMMIT_WAIT_MS = 3000;

const norm = (p: string) => (p.endsWith('/') ? p : `${p}/`);

/** Called by the page runtime when a route has committed (layout effect on its pathname). */
export function routeCommitted(path: string): void {
  const p = norm(path);
  if (currentPath !== p) {
    previousPath = currentPath;
    currentPath = p;
  }
  if (pending && pending.path === p) {
    pending.resolve();
    pending = null;
  }
}

/** Resolves when `path` has committed, or after COMMIT_WAIT_MS. `slow` fires if it has not committed within WAIT_CUE_MS. */
function waitFor(path: string, slow: () => void): Promise<void> {
  pending?.resolve();
  return new Promise<void>((resolve) => {
    let slowTimer = 0;
    const done = () => {
      window.clearTimeout(slowTimer);
      resolve();
    };
    const entry = { path: norm(path), resolve: done };
    pending = entry;
    slowTimer = window.setTimeout(() => {
      if (pending === entry) slow();
    }, WAIT_CUE_MS);
    window.setTimeout(() => {
      if (pending === entry) {
        pending = null;
        done();
      }
    }, COMMIT_WAIT_MS);
  });
}

function focusMain(): void {
  document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
}

export interface GoOptions {
  readonly kind?: TurnKind;
  readonly replace?: boolean;
  readonly origin?: Element | null;
  readonly carry?: Carry | null;
  /** Go back in history instead, when the page behind this one is `href` (the prototype's depth rule). */
  readonly up?: boolean;
}

/** Navigates to `href` inside a page turn. */
export function go(router: Router, href: string, { kind = 'ink', replace = false, origin, carry, up = false }: GoOptions = {}): void {
  const target = norm(new URL(href, location.href).pathname);
  const back = up && previousPath === target;
  clearNames();
  const from = carry?.from as HTMLElement | null | undefined;
  if (from) from.style.viewTransitionName = 'ink';
  // A turn that has not committed after WAIT_CUE_MS stops holding the frozen old page: the transition is
  // skipped so the live page and a small waiting cue show, and the page lands (without the ink) when it arrives.
  const turn: ViewTransition | null = pageTurn(
    async () => {
      if (from) from.style.removeProperty('view-transition-name');
      const committed = waitFor(target, () => {
        turn?.skipTransition();
        showWaitCue();
      });
      if (back) window.history.back();
      else if (replace) router.replace(href);
      else router.push(href);
      await committed;
      if (!pending) hideWaitCue();
      if (!back) window.scrollTo(0, 0);
      focusMain();
      const landed = carry?.to() as HTMLElement | null | undefined;
      if (landed) landed.style.viewTransitionName = 'ink';
      if (kind === 'stage') stageBurst();
    },
    { origin, kind },
  );
}
