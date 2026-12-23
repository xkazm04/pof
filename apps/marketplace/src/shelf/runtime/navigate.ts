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

/**
 * The shelf pages behind this one in the browser's history, this one last: only what this visit stepped through and
 * can be sure of. A browser Back that lands one page down keeps the rest; any other jump starts it afresh.
 */
let trail: string[] = [];
/** The browser moved in history (Back, Forward) and its page has not committed yet. */
let popped = false;
let listening = false;

interface Turn {
  readonly path: string;
  readonly replace: boolean;
  readonly back: boolean;
  /** Resolves the wait: the page is in ('landed'), it is slow ('late') or a newer turn took over ('dropped'). */
  readonly settle: (outcome: 'landed' | 'late' | 'dropped') => void;
  late: boolean;
}
let pending: Turn | null = null;
/** How long a turn waits for the next page before it lets the browser finish anyway. */
const COMMIT_WAIT_MS = 3000;

const norm = (p: string) => (p.endsWith('/') ? p : `${p}/`);

/** The page behind this one, when known. */
const behind = (): string | undefined => trail.at(-2);

function watchHistory(): void {
  if (listening) return;
  listening = true;
  // A window's own entry (./layerHistory) pops with the same address: not a page change.
  window.addEventListener('popstate', () => {
    if (norm(window.location.pathname) !== trail.at(-1)) popped = true;
  });
}

/** Called by the page runtime when a route has committed (layout effect on its pathname). */
export function routeCommitted(path: string): void {
  watchHistory();
  const p = norm(path);
  const turn = pending;
  if (trail.at(-1) !== p) {
    if (popped) trail = behind() === p ? trail.slice(0, -1) : [p];
    else if (turn?.path === p && turn.replace) trail = [...trail.slice(0, -1), p];
    else trail = [...trail, p];
  }
  const left = popped && !!turn && turn.path !== p;
  popped = false;
  if (!turn) return;
  if (turn.path === p) {
    pending = null;
    if (turn.late) arrive(turn.back);
    else turn.settle('landed');
  } else if (left) {
    // The visitor went elsewhere with the browser's own buttons instead of waiting.
    pending = null;
    hideWaitCue();
    turn.settle('dropped');
  }
}

/**
 * Waits for `path` to commit, at most COMMIT_WAIT_MS. `slow` fires if it has not committed within WAIT_CUE_MS. A turn
 * that times out stays pending: the cue keeps showing and `routeCommitted` finishes the turn when the page is in.
 */
function waitFor(path: string, { replace, back, slow }: { replace: boolean; back: boolean; slow: () => void }): Promise<'landed' | 'late' | 'dropped'> {
  pending?.settle('dropped');
  return new Promise((resolve) => {
    let slowTimer = 0;
    let capTimer = 0;
    const turn: Turn = {
      path: norm(path),
      replace,
      back,
      late: false,
      settle: (outcome) => {
        window.clearTimeout(slowTimer);
        window.clearTimeout(capTimer);
        resolve(outcome);
      },
    };
    pending = turn;
    slowTimer = window.setTimeout(() => {
      if (pending === turn) slow();
    }, WAIT_CUE_MS);
    capTimer = window.setTimeout(() => {
      if (pending !== turn) return;
      turn.late = true;
      turn.settle('late');
    }, COMMIT_WAIT_MS);
  });
}

/** The next page is in: the cue goes, the page starts at its top (not on the way back) and takes the focus. */
function arrive(back: boolean): void {
  hideWaitCue();
  if (!back) window.scrollTo(0, 0);
  focusMain();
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
  const back = up && behind() === target;
  clearNames();
  const from = carry?.from as HTMLElement | null | undefined;
  if (from) from.style.viewTransitionName = 'ink';
  // A turn that has not committed after WAIT_CUE_MS stops holding the frozen old page: the transition is
  // skipped so the live page and a small waiting cue show, and the page lands (without the ink) when it arrives.
  const turn: ViewTransition | null = pageTurn(
    async () => {
      if (from) from.style.removeProperty('view-transition-name');
      const wait = waitFor(target, {
        replace,
        back,
        slow: () => {
          turn?.skipTransition();
          showWaitCue();
        },
      });
      if (back) window.history.back();
      else if (replace) router.replace(href);
      else router.push(href);
      if ((await wait) !== 'landed') return;
      arrive(back);
      const landed = carry?.to() as HTMLElement | null | undefined;
      if (landed) landed.style.viewTransitionName = 'ink';
      if (kind === 'stage') stageBurst();
    },
    { origin, kind },
  );
}
