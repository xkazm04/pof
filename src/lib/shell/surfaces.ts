/**
 * The app's pages, in one place: what each is called and what a crash on it may truthfully say.
 *
 * `src/app/error.tsx` is the only error boundary of a whole page, so it serves every page. It once told a person whose
 * 3D view had crashed that the catalog had, and promised that nothing was lost. So a page declares its own words here,
 * and `stateClaim` may be null: when nothing can be promised about unsaved work, nothing is said.
 */

export interface SurfaceCrashCopy {
  /** Heading: names the page the person is on. */
  headline: string;
  /** What broke, in plain words. */
  body: string;
  /** What can honestly be said about their work here, or `null` for "nothing can". */
  stateClaim: string | null;
}

export interface ShellSurface {
  /** Route path as mounted under `src/app` (`/` is the root shell). */
  route: string;
  /** Short name, used in the log. */
  name: string;
  crash: SurfaceCrashCopy;
}

const BODY = 'Something went wrong while drawing the page. Nothing you recorded was changed.';

export const SHELL_SURFACES: readonly ShellSurface[] = [
  {
    route: '/',
    name: 'Floor Plan',
    crash: { headline: 'The Floor Plan could not be shown', body: BODY, stateClaim: 'A thought or an answer you had not sent is kept in this tab.' },
  },
  {
    route: '/voice',
    name: 'Voice',
    crash: { headline: 'The voice page could not be shown', body: BODY, stateClaim: 'Text you had typed and not sent is kept in this tab.' },
  },
  {
    route: '/art',
    name: 'Art',
    crash: { headline: 'The art page could not be shown', body: BODY, stateClaim: 'This page only reads the old rounds: nothing was written or deleted.' },
  },
  {
    route: '/series',
    name: 'Series',
    crash: { headline: 'The series could not be shown', body: 'Something went wrong while drawing the series.', stateClaim: null },
  },
];

/**
 * Fallback for a path no surface claims (a mistyped URL, or a route added without
 * being declared here). It guesses NOTHING about what was on screen — inventing a
 * subject is the exact failure this module exists to remove.
 */
export const UNKNOWN_SURFACE: ShellSurface = {
  route: '',
  name: 'This page',
  crash: { headline: 'This page could not be shown', body: 'Something went wrong while drawing it.', stateClaim: null },
};

/**
 * Which page a pathname is on. The longest declared route wins, so a page below `/story` is `/story` and never `/`.
 * A path no page claims gets {@link UNKNOWN_SURFACE}, never another page's words.
 */
export function resolveSurface(pathname: string | null | undefined): ShellSurface {
  if (!pathname) return UNKNOWN_SURFACE;
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  let best: ShellSurface | null = null;
  for (const s of SHELL_SURFACES) {
    const hit = s.route === '/' ? path === '/' : path === s.route || path.startsWith(`${s.route}/`);
    if (hit && (!best || s.route.length > best.route.length)) best = s;
  }
  return best ?? UNKNOWN_SURFACE;
}
