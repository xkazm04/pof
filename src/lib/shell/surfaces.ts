/**
 * The app's pages, in one place: what each is called, what a crash on it may truthfully say, and whether the
 * "no such page" screen offers it.
 *
 * `src/app/error.tsx` is the only error boundary, so it serves every page. It once told a person whose 3D view had
 * crashed that the catalog had, and promised that nothing was lost. So a page declares its own words here, and
 * `stateClaim` may be null: when nothing can be promised about unsaved work, nothing is said.
 *
 * A page that needs a game is `navigable: false` with its reason: the Floor Plan opens it with `?g=`.
 */

export interface SurfaceCrashCopy {
  /** Heading — names the surface the user is actually on. */
  headline: string;
  /** What threw, in that surface's own vocabulary. */
  body: string;
  /** What can honestly be said about state here, or `null` for "nothing can". */
  stateClaim: string | null;
}

export interface ShellSurface {
  /** Route path as mounted under `src/app` (`/` is the root shell). */
  route: string;
  /** Short name, used in crash headings and links. */
  name: string;
  /** One line describing what the page is for. */
  detail: string;
  /** True for the start page, the one every other page leads back to. */
  isHome: boolean;
  /** Opens without a game, so the "no such page" screen may offer it. */
  navigable: boolean;
  /** REQUIRED when `navigable` is false: why this page is not offered. */
  unlistedReason?: string;
  crash: SurfaceCrashCopy;
}

export const SHELL_SURFACES: readonly ShellSurface[] = [
  {
    route: '/',
    name: 'Floor Plan',
    detail: 'what a game is made of, what is done and what waits for you',
    isHome: true,
    navigable: false,
    unlistedReason: 'every other page leads back to it',
    crash: {
      headline: 'The Floor Plan crashed',
      body: 'Something on the plan, in a room, on a record or in the Hall threw while rendering.',
      stateClaim: 'Answers and requests you had already sent are saved; a text that was not sent may be gone.',
    },
  },
  {
    route: '/3d',
    name: '3D Studio',
    detail: 'preview, rotate and inspect generated 3D assets',
    isHome: false,
    navigable: true,
    crash: {
      headline: 'The 3D Studio crashed',
      body:
        'Something in the studio threw while rendering — the asset gallery, the viewport, or the inspector. A WebGL or model-loading failure surfaces here too.',
      stateClaim: 'Nothing was written or deleted: the studio only reads the generated assets already on disk.',
    },
  },
  {
    route: '/experiment',
    name: 'UE Experiment Lab',
    detail: 'run a concept on the connected UE 5.8 project and see the output',
    isHome: false,
    navigable: true,
    crash: {
      headline: 'The UE Experiment Lab crashed',
      body:
        'Something in the experiment lab threw while rendering — the run form, a result panel, or the run history.',
      stateClaim:
        'A run already dispatched keeps going on the server; this crash only ended the page watching it. Finished runs are recorded in Run history.',
    },
  },
  {
    route: '/sim',
    name: 'Combat lab',
    detail: "a game's own combat tables, time to kill (measured and designed) and arena telemetry",
    isHome: false,
    navigable: false,
    unlistedReason: "it belongs to one game: the Floor Plan's Enemies and Abilities rooms open it with ?g=",
    crash: {
      headline: 'The combat lab crashed',
      body:
        'Something in the combat lab threw while rendering: a time-to-kill chart, a game table, or the arena sessions they are read from.',
      stateClaim: "Nothing was written or deleted: the combat lab only reads the game's tables and telemetry files.",
    },
  },
  {
    route: '/voice',
    name: 'Voice',
    detail: "a game's takes to approve and its parts to cast",
    isHome: false,
    navigable: false,
    unlistedReason: "it belongs to one game: the Floor Plan's rooms and the Hall open it with ?g=",
    crash: {
      headline: 'The voice page crashed',
      body: 'Something in the voice page threw while rendering: the lines, a take, the voices or the casting.',
      stateClaim: 'Verdicts you had already sent are saved.',
    },
  },
  {
    route: '/art',
    name: 'Art',
    detail: "a game's art rounds waiting for a verdict",
    isHome: false,
    navigable: false,
    unlistedReason: "it belongs to one game: the Floor Plan's rooms open it with ?g=",
    crash: {
      headline: 'The art page crashed',
      body: 'Something in the art page threw while rendering: a round, a picture or its verdict.',
      stateClaim: 'Verdicts you had already sent are saved.',
    },
  },
  {
    route: '/story',
    name: 'Story Map',
    detail: 'imported story graphs - decisions, events and their impact - drawn as an orrery',
    isHome: false,
    navigable: true,
    crash: {
      headline: 'The story map crashed',
      body:
        'Something in the story map threw while rendering - the orrery wheel, the inspector, or the line detail.',
      stateClaim: 'Nothing was written or deleted: the story map only reads graphs already imported.',
    },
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
  detail: 'an undeclared route',
  isHome: false,
  navigable: false,
  unlistedReason: 'not a declared surface',
  crash: {
    headline: 'This page crashed',
    body:
      'Something threw while rendering. Poof could not match this address to one of its pages, so it will not guess what was on screen or what it was doing.',
    stateClaim: null,
  },
};

/** The pages that open without a game. */
export const NAVIGABLE_SURFACES: readonly ShellSurface[] = SHELL_SURFACES.filter((s) => s.navigable);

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

/** The one way back to the start page: the same words and the same accessible name on every other page. */
export const HOME_RETURN = {
  href: '/',
  label: '← Back to Poof',
  ariaLabel: 'Back to Poof',
} as const;
