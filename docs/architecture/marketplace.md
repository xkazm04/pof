# The Poof marketplace front (`apps/marketplace/`)

Poof's public marketplace front. It shows what Poof does, hands a creator ONE sentence to paste into
their AI coding agent (which sets Poof up from the public repository and opens their game), and previews a marketplace
with 240 **sample** games. It is a separate Next.js 16 app inside this repo, exported as static
HTML (`output: 'export'`), with no server and no API.

It is ported from contest-winning static prototypes (see [Provenance](#provenance)). The port
reproduces the winners; improvements belong to a later `/perfect` pass.

## Why a separate app

- **The owner's words**: the marketplace "will be separate from platform's UI". It shares nothing
  with the studio app in `src/`: no components, no stores, no `@/` imports. A boundary test
  enforces it.
- **Public, static, cheap to host.** Every route is pre-rendered to `out/<route>/index.html`, so
  the first screen is served markup (the prototypes built it client-side from strings). Client
  code is only for the Crate's WebGL, filters and dialogs. Hosting is not decided; the repo
  manifest still says `does_not: a hosted service`.
- **Same toolchain, no new dependency.** It resolves `next`, `react`, `react-dom`, `vitest`,
  `eslint` and `tsc` (TypeScript 7, `@typescript/native`) from the repo-root `node_modules`, like `standard/`. It has no lockfile
  and no `node_modules` of its own.

`apps/` is the home for separate front-ends. The root `tsconfig.json` excludes `apps`, the root
`eslint.config.mjs` ignores `apps/**`; each app carries its own gates.

## Layout

```
apps/marketplace/
  package.json          poof-marketplace (private, ESM). dev (next dev -p 3002), build, typecheck, lint, test, check, import-art, import-showcase
  next.config.ts        output 'export', trailingSlash, images.unoptimized, turbopack.root = repo root
  instrumentation.ts    an empty shield (see "Build notes")
  tsconfig.json         strict; alias @m/* -> ./src/*
  eslint.config.mjs     next core-web-vitals + typescript; no console, no any, no hex colours (errors)
  vitest.config.ts      @m alias; environment node; caches in the root node_modules
  AGENTS.md             written by `next dev` (Next's "this is not the Next.js you know" block)
  README.md, PROVENANCE.md
  app/                  routes (layout, globals.css, not-found, error + global-error, one page.tsx per route)
  src/
    tokens.css          the ONLY file with hex colours; tokens.ts mirrors it for canvas/WebGL
    fonts.ts, fonts/    Anton + Space Grotesk via next/font/local (OFL, licences beside the files)
    content/facts.ts    FACTS: what Poof does, with a status per claim
    content/frameworks.ts  FRAMEWORK_COPY (the shelf's per-framework lines)
    data/types.ts, data/load.ts, data/artSizes.json
    crate/artManifest.json  (generated; the rest of src/crate is WP-CRATE's)
    shelf/ crate/ ink/  one folder per ported surface
  data/                 games.json, platform.json, genres.json, showcase.json
  scripts/import-art.mjs, scripts/import-showcase.mjs
  public/art/           trimmed art (committed; art/showcase/ is the showcase media)
  public/play/          the showcase's playable builds (GIT-IGNORED, copied by import-showcase)
  test/                 boundaries, data, tokens (+ the surfaces' own tests)
```

## Routes

| Route | Surface | Owner package |
|-------|---------|---------------|
| `/` | Stage A, the cover (home): the two frameworks, three moves, and a band leading to the ten real games | SHELF |
| `/make/[framework]/` | The genre spread of `decision-story` or `web-action` | SHELF |
| `/make/[framework]/[genre]/` | The genre scene (8 genres per framework, 16 pages), with links to the showcase games of its genre | SHELF |
| `/preview/featured/` | Stage B, the first collection, marked "Preview · sample games" | SHELF |
| `/preview/browse/` | Stage C, the store and genre wall, marked "Preview · sample games" | SHELF |
| `/showcase/` | "Made with Poof": ten real, playable games (see [The showcase](#the-showcase-showcase)) | SHELF |
| `/what-poof-does/` | The Crate (desktop "What Poof does", WebGL2) | CRATE |
| `/what-poof-does/phone/` | Ink to Life (phones and devices without WebGL2) | INK |

The prototype's visible `STAGE A · B · C` switch is not ported (A is home, B and C are preview
routes). The dynamic routes use `generateStaticParams` from the data and `dynamicParams = false`.
The agent hand-off dialog (`#agent` in the prototype) is a component (`src/shelf/agent/AgentDialog.tsx`,
`openAgent()`), the one CTA target of the shelf, the Crate and Ink (see [The agent hand-off](#the-agent-hand-off)).
The shelf's long-form "What Poof does" page is retired.

Every page names itself through `pageMeta()` (`src/content/meta.ts`): title, a description of its own, and the text a shared link
shows (Open Graph and Twitter). Link previews need absolute picture addresses and hosting is undecided, so a preview picture is
added only when the build is given the site's address (`POOF_SITE_URL=https://...`), which also sets `metadataBase`.
`test/page-meta.test.ts` reads the metadata of all 24 pages.

## The agent hand-off

Owner decision 2026-12-19: the public repository is the address, and the hand-off is one sentence, not files.

- **The sentence**: `src/shelf/agent/handoff.ts` (pure, no data import, no DOM) `startSentence(ctx: HandoffContext)`,
  `HandoffContext = { genre?: { id, title }, framework?: { id, title }, inspiration?: { title } }`. Four shapes; an absent
  value drops its clause, never an empty slot:
  - genre: `Set up Poof from https://github.com/xkazm04/pof by following START.md, then start my {genre} game with the {framework} starter.`
    (+ `, inspired by {inspiration}` before the full stop);
  - framework only: `... then help me pick one of its {framework} starters.`;
  - nothing: `... then help me pick one of its 16 game starters.` (`STARTER_COUNT`, equal to the 16 marketplace genres).
  Genre titles are `data/genres.json` `name`; framework titles `data/platform.json` `name` ("Decision story", "Web action").
  `genreHandoff(catalog, genreId, inspiration?)` resolves a genre id to that context with the genre's own framework (server
  data or the shelf's client catalog); `frameworkHandoff(framework)` for a spread. The repository address is
  `POOF_REPO_URL` in `src/content/facts.ts`, never a literal in a page.
- **The dialog** (`AgentDialog.tsx`, own CSS module): title "Start with an agent"; one plain line (paste this into your AI
  coding agent, such as Claude Code or OpenAI Codex; it sets up Poof and opens your game, ready to play); the label of what the
  sentence carries (`handoffLabel`: `Like {game} · {genre} · {framework}`); the sentence in a read-only box (`user-select:
  all`) with a primary Copy button (Clipboard API, falling back to a hidden textarea + `execCommand`; "Copied" state and a
  `role="status"` line); on a touch device with the Web Share API a first button "Send it to my computer" shares the sentence (no agent
  runs on a phone), and Copy steps back to second; a secondary block "Using Claude Code? Add Poof as a plugin" with `PLUGIN_COMMANDS`
  (`/plugin marketplace add xkazm04/pof`, `/plugin install poof@poof`) and its own copy button; a disclosure "What your agent
  will do" listing `AGENT_STEPS` (START.md's steps in plain words). No file downloads. Modal `<dialog>`, focus on Back,
  Escape / backdrop / browser Back close it (`layerHistory`), focus returns to the opener.
- **What each entry point carries** (`openAgent({ source?: HandoffContext, expanded? })`): a genre scene its genre +
  framework, a framework spread its framework (both through `ShelfPage agentSource`, used by every `data-act="agent"`
  button on that page, the masthead's included); `/showcase/` the game on show (its `starterGenre`, inspired by its title;
  both buttons call `openAgent` directly, `data-agent="showcase"`); the store (`/preview/browse/`) the one filtered genre
  (incl. `?genre=`), through `useShelf().setAgentSource()`, which narrows the page's `data-act="agent"` buttons while
  set; the Crate, Ink, the home masthead and the back cover nothing (the general sentence).
- **Tests**: `test/agent-handoff.test.ts` (the four shapes exactly, the showcase mapping, the dialog in jsdom: sentence,
  both copy buttons, clipboard content, the disclosure, no download).

## Data and facts

- `data/games.json` `{ note, stageB, games }`: 240 synthetic samples (`g000`-`g039` hand-written,
  `g040`-`g239` generated filler) and the nine stage B ids. `data/platform.json`: studio,
  marketplace, stages, frameworks, certification, AI at runtime, adult policy, the real game in
  development (GTAI: Uprising, concept art only). Both are the shelf prototype's data, copied with
  null-valued keys dropped.
- The store's address (`src/shelf/preview/store/address.ts`) carries every filter, the search and the order (`?genre=racing&time=short`), so a
  filtered shelf survives a reload and can be sent. Address updates made while a details window is open carry back to
  the Browse page when it closes. Values are checked on the way in; the 18+ choice and tags only adult games have are
  neither written nor read, because that choice goes through the date-of-birth check.
- `data/genres.json` `Genre[]`: one record per genre, merged from the prototype's `GENRES.json`
  (`id`, `name`, `short`, `screen`) and `genres.js` (`img`, `hook`, `knows`, `ask`, and `icon`
  from `GENRE_ICONS`, an SVG path on the 24-unit grid), plus `framework` and `group`.
- **Absent values are omitted keys, never `null`** (`fanWork` exists only on fan works; the
  marketplace `name` is absent because it is not decided; prices, play counts and ratings do not
  exist).
- `src/data/load.ts` (build time, server components): `getGames()`, `getGame(id)`, `getStageB()`,
  `getGenres(framework?)`, `getGenre(id)`, `getPlatform()`, `getFrameworkIds()`,
  `getRealGameArt()`, `getCoverArt(id)` (src, srcset, size) and `artSizes`.
- `src/content/facts.ts` `FACTS`: the numbers and statuses behind every "What Poof does" claim, from
  the contest's `FULL-SCOPE.md` and `PIPELINES.md`. `Status` is
  `'today' | 'building' | 'planned' | 'designing'`; `STATUS_LABEL` gives the Crate's words (Today,
  In development, Planned, Being designed). Craft library 95 subjects / 647 techniques, 65 status
  decisions in 8 areas (`test/facts.test.ts` compares both with the Standard's decision set), 27 Steam milestones (none done), image and audio providers as
  `{ name, status }`, the legacy pipelines (incl. the quest and story-decision stages), tests by
  status, what a visitor can do today (`onboarding.newGame`: a new game from one of the 16 starters), pricing (free, today; never claim hosting, cloud saves or a paid tier). `POOF_REPO_URL` is the public
  repository, `https://github.com/xkazm04/pof` (owner decision 2026-12-19; it was the literal placeholder before);
  `POOF_REPO_SHORT` drops the scheme for the Crate's drawn shipping label (`src/crate/paperInk.ts`).

## The showcase (`/showcase/`)

"Made with Poof": ten real browser games (three.js), each built by one AI agent (GPT 6.3 Astra) from one approved
concept picture in about 12 hours (about 3 on the first evening, about 9 overnight). The page tells a beginner they can
make their own dream game; it does not sell the ten. Built on prototype "A. The shelf" of
`poof-showcase/showcase-site/index.html` (owner's folder, outside the repo), with a grid instead of the scrolling shelf.

- **Data**: `data/showcase.json` (tracked): `featured`, `agent`, `engine`, `split` and per game `id`, `title`, `genre`,
  `logline` (the prototype's G array), `hours` (agent time), `commits`, `fps` (measured at 1080p) and `controls` (each game's
  `REPORT.json`). These are the only numbers the page shows. Each game also carries `starterGenre`, the marketplace genre
  (`data/genres.json` id) whose starter "Make your own game" hands the agent (`test/agent-handoff.test.ts` checks every one
  exists). Loader: `src/data/showcase.ts` `getShowcase()`.
- **Page**: `app/showcase/page.tsx` (server) renders `ShelfPage stage="A"` with `mastCurrent="showcase"`: the masthead (`src/shelf/Masthead.tsx`)
  carries a Showcase link on every shelf page (Create / First collection / Browse, Showcase, What Poof does, In development)
  and marks it current here. At 420 px and below the last link reads "In development" (its accessible name stays "A game in
  development") so the four links keep a gap down to 360 px. The page also renders the client island
  `src/shelf/showcase/Showcase.tsx` (styles `src/shelf/styles/showcase.css`, all `sc-*`). The header shows one game: looping clip
  with a Pause/Play clip button, the approved concept picture pinned on it, title, genre, cover, "made by one AI agent ... in about N
  hours, from one approved picture", the three facts, Play and "Make your own game" (the agent dialog, carrying the game on show: its `starterGenre`, inspired
  by its title; so does the page's closing "Start with an agent"). A grid
  card (button, `aria-pressed`; Enter/Space) moves the header to its game (and the address to `?game=<id>`, which opens the page on it), scrolls it into view and focuses its title; hovering or
  focusing a card plays its clip (not under reduced motion).
- **Play**: an iframe in the header (`/play/<id>/index.html`), focused on start and on load, with a bar holding Full screen and
  Exit game; Escape outside the iframe exits (inside it the keys are the game's). One game runs at a time: picking another card or
  Exit unmounts the iframe. Each game sets `window.__game.ready` in its frame (the headless check waits on it).
- **Absent builds**: `src/shelf/showcase/playable.ts` `playableIds()` reads `public/play/<id>/index.html` at build time (per request
  under `next dev`). A game without its build shows no Play: the clip and a note that it cannot be played here yet, and the page's other
  sentences (`src/shelf/showcase/words.ts`) invite the visitor to play only when at least one build is offered. On
  phones (max-width 760 px) Play is hidden by CSS and a note asks for a computer (the games need keyboard and mouse).
- **Motion**: no clip autoplays from markup; the client starts the header clip only without `prefers-reduced-motion`, and the
  visitor's Pause/Play clip choice wins (WCAG 2.2.2).
- **Media**: `npm run import-showcase` (`scripts/import-showcase.mjs [--from <poof-showcase>] [--no-play]`, default source the
  repo's sibling `../poof-showcase`) writes `public/art/showcase/` with sharp: covers 800 w + 400 w webp (2:3), gameplay frames
  1280 w (clip posters), concept pictures 640 w, clips copied as is; idempotent, prunes, and fails over a 25 MB budget. Measured
  2026-12-18: 50 files, 20.2 MiB (clips 15.2 MiB). It also copies each `games/<id>/dist` into `public/play/<id>/` (17 to 177 MB
  each, about 700 MB in all), which `apps/marketplace/.gitignore` keeps out of git.
- **Not hosted (owner decision 2026-12-19)**: the playable builds are not exposed while the site and Poof are early; storage for
  marketplace games will be designed later. `playEnabled()` in `playable.ts` turns Play off in a production build unless
  `SHOWCASE_PLAY=1` (under `next dev` Play stays on for local review), and `npm run build` ends with `scripts/strip-play.mjs`,
  which deletes `play/` from the export (`$POOF_MARKET_DIST_DIR`, else `out/`; the export copies `public/`) unless `SHOWCASE_PLAY=1`,
  and fails when there is no export to clean. A normal build therefore shows each game's
  clip and the no-build note, and ships no game files.
- **Tests**: `test/showcase.test.tsx` (facts equal the brief's table, no nulls, every media file exists, the media budget,
  `public/play/` ignored, `playableIds`, `playEnabled` and the build's strip step, the masthead's Showcase link, and the island
  rendered with and without builds).

## Tokens and fonts

- `src/tokens.css` section 1 is the shelf's `:root` (paper `#f8f6ec`, white, ink `#0c0c0b`, red
  `#ff3c18`, yellow `#ecff09`, muted, the font stacks, edge, rule, bar, small, gap, ease, dots).
  Section 2 names every other colour literal of the three prototypes by value (`--c-111732`), so
  a port can drop its hex without editing this shared file; they are illustration inks to be
  folded into roles by `/perfect`. Ink's `#10100f` is deliberately absent (Ink uses `--ink`).
- `src/tokens.ts` exports `COLORS` (by role), `INKS` (by value) and `rgba01()` for WebGL;
  `test/tokens.test.ts` keeps it equal to the CSS, both ways.
- `src/fonts.ts` loads the two OFL woff2 files (byte-identical to the faces the prototypes inlined
  as base64) with `next/font/local`, `display: 'block'`, and keeps the family names `Anton` and
  `Space` so canvas code (`ctx.font = '... Space'`, `document.fonts.load('40px Anton')`) works
  unchanged. `--font-anton` / `--font-space` are set on `<html>`; `--title` and `--body` lead with
  them.

## Art pipeline and sizes

**Storage: Git LFS (owner decision 2026-12-17).** The owner accepted the 76 MB of art and chose LFS for
`apps/marketplace/public/art/**` on the owner's GitHub account. The art was first committed as ordinary objects
in unpushed commits, so the move is a one-time history rewrite of `origin/master..master`:
`bash apps/marketplace/scripts/lfs-migrate.sh` (dry run) then `--apply` right before the owner pushes, with no
other session committing in the checkout. It installs the LFS hooks locally, adds the `.gitattributes` rule and
verifies that no ordinary art blob is left in the unpushed history. Until it runs, the art is ordinary git.

`node scripts/import-art.mjs` (from `apps/marketplace`, or `npm run import-art`) reads the
git-ignored contest folders and writes `public/art/**`, `src/data/artSizes.json` and
`src/crate/artManifest.json`. It is idempotent and prunes files it no longer produces from
`art/shelf` and `art/crate` (never from `art/ink`, where the Ink port may add drawings).

| Served path | What | Rule |
|-------------|------|------|
| `/art/shelf/covers/<id>-xs.webp`, `<id>-s.webp` | all 240 covers | 230 covers are ~800 px originals with only an `-xs` copy: the original is served as `-s` |
| `/art/shelf/covers/<id>.webp` | full size, 10 covers | only covers wider than 920 px: stage B `g000`-`g008` and `g040` (the shelf's `srcset` and zoom request the full size) |
| `/art/shelf/genres/gg-<id>[-s\|-xs].webp` | 16 genre drawings | all three sizes (scene hero, spread, genre wall) |
| `/art/shelf/<name>[-s\|-m].webp` | key art of the retained routes | cover duo `story`/`action` (full, `-m`, `-s`); three moves `more`/`handoff`/`loop` (`-s`); earn band `cert`/`challenge`/`judge` (`-s`); certificate `cert`; `backcover`, `gate`, `win`, `shelf`, `empty` (full, `-s`); agent dialog `agent`; `pop.svg`, `brush.svg`. The retired page's 17 plates are not imported |
| `/art/shelf/gtai/<ref>[-t].webp` | GTAI concept art | webp + thumbnail (jpg originals unused) |
| `/art/crate/<key>-l.webp`, `-s.webp` | 102 Crate drawings | decoded from the four base64-in-JS bundles; `artManifest.json` maps key -> `{ set, l, s, lw, lh, sw, sh }` (set 1 = `POOF_ART`, loaded first; set 2 = `POOF_ART2`). The 52 still prints are not imported (Ink is the fallback) |
| `/art/ink/*` | Ink to Life's 56 drawings | as is |
| `/art/poof.svg`, `/art/paper.png` | wordmark, paper texture | byte-identical in all prototypes; served once |

Measured 2026-12-17 (`du -sb`, bytes on disk): covers 40.66 MB (490 files), genres 10.48 MB (48),
shelf key art 6.44 MB (26), GTAI 1.27 MB (8), Crate 9.44 MB (204), Ink 7.88 MB (56), shared
0.03 MB (2): **76.2 MB (72.7 MiB), 834 files**. The design target was about 45 MB; the gap is the
230 covers whose "full" file is already the 800 px size (26 MB): the trim rule cannot drop them
without dropping the cover's only copy above 420 px. Shrinking them (re-encoding or a smaller
`-s`) is an art change and is left to `/perfect`.

No art is base64 in code: the boundary test fails on any `data:image/...;base64,` or
`data:font/...;base64,` in `app`, `src`, `data`, `public` or `scripts`.

## Gates

| Command | Does |
|---------|------|
| `npm --prefix apps/marketplace run typecheck` | `next typegen` (route types, `PageProps<'/route'>`) then TypeScript 7 `tsc --noEmit` |
| `... run lint` | the app's eslint config (errors: console, `any`, hex literals, inline font size under 12 px) |
| `... run test` | vitest: `boundaries` (no `@/`, no repo `src/`, nothing outside the app except `standard/packages/*`; no base64 art), `data` (240 games, 16 genres, every genre / stage B / art reference exists), `tokens` |
| `... run check` | typecheck + lint + test; the root `npm run check:marketplace` runs it and `npm run validate` chains it after `check:standard` |
| `... run build` | static export to `apps/marketplace/out/` (not in `validate`: it takes the art copy) |
| `... run dev` | `next dev -p 3002` (3000 is Vibeman, 3001 the studio) |

### Build notes

- `turbopack.root` is the repo root (absolute, no trailing separator), or Turbopack cannot see
  the root `node_modules`.
- With that root, Turbopack 16.5 finds the **studio's** `src/instrumentation.ts` and fails on its
  `@/` imports. `apps/marketplace/instrumentation.ts` (an empty `register()`) wins that lookup.
  Delete it only after `next build` stays green without it. `next build --webpack` was never
  needed (it also works).
- A Next `npm --prefix` run executes in `apps/marketplace`, and npm puts every ancestor
  `node_modules/.bin` on `PATH`, so the scripts find the root's binaries.
- A plain static server does not serve `out/404.html` for unknown paths unless configured; the
  `not-found` page is exported as `out/404.html` and `out/404/index.html`.
- `POOF_MARKET_DIST_DIR=<dir>` gives a build or dev server its own directory (with `output: 'export'`
  it replaces `out/`), so parallel builders do not collide. `.build-*/` is git-ignored and lint-ignored.
  `next dev` with a custom directory appends `<dir>/types` entries to `tsconfig.json`: revert that
  file after such a run.
- Prefetch (round 2 of /perfect, 2026-12-17): Next 16.5's static export writes segment files as
  `__next.a/b/__PAGE__.txt` while the client router requests `__next.a.b.__PAGE__.txt`.
  `npm run build` runs `scripts/flatten-segments.mjs` after `next build`, which copies each nested
  segment file to the dotted name (idempotent, honours `POOF_MARKET_DIST_DIR`); a crawl shows 0 404s.
  Shelf links prefetch **on intent only**: every shelf link is `src/shelf/runtime/ShelfLink.tsx`
  (`next/link` with `prefetch={false}` plus `router.prefetch` on pointer-enter, focus or touch-start),
  and a test forbids `next/link` elsewhere in the shelf. Viewport prefetch was tried and dropped: it
  pulled the linked pages' artwork on every load (home 1118 -> 1793 KB first-screen images at 1366).
  A turn that has not committed after 300 ms shows a quiet "Opening the next page…" cue
  (`runtime/waitCue.ts`). After the 3 s `COMMIT_WAIT_MS` cap the turn stops waiting but the cue stays, and focus and scroll do not
  move, until the page commits or the visitor leaves with the browser's buttons. An Up link (`data-up`) uses `history.back()` only
  when `navigate.ts` knows the page it names is the entry behind (its `trail`); otherwise it navigates. Measured at 400 kbps / 400 ms RTT:
  ~1.1 s turn without prefetch, ~130 ms after a hover. A click while the prefetch is still in flight
  can be slower (1.6 s measured once): check on a real slow phone.
- Looping demo drawings in the shelf (the story walk) pause while off-screen: `runtime/restingLoops.ts`
  marks each `.demo` `data-seen` through an IntersectionObserver (mounted in `ShelfRuntime`) and
  `genres.css` pauses its animations under `data-seen="0"`; the walker moves by transform, not `cx`/`cy`.
- Reading floors across the whole app: body at least 14 px, labels, chips, stamps and status marks at
  least 13 px (shelf `--small` clamps at 13 px; `test/shelf-css-floors.test.ts`, `test/ink-type-floors.test.ts`).
  At 369 px and below the masthead nav tightens letter spacing and drops its decorative dot to keep a gap
  (a 320 px screen on `/preview/featured/` still touches).
- The site is in US English without em dashes, the 240 sample games, the genres and the showcase included
  (`test/us-english.test.ts` reads every page's source and every data field a visitor can see). A sample set in Britain keeps its
  places (a tram, a moor, a narrowboat) in American spelling. The art prompts in the data (`screen`, `scene`) are never shown and
  stay as they were sent.
- First-timer words are shared across the three surfaces: agents named "your AI coding agent (such as
  Claude Code or OpenAI Codex)", pricing "free, on your computer, your own AI subscription or key", no
  "open-source" claim in the present tense, no repository address as a literal in a page (it reaches the page
  only through the hand-off sentence), no "not published / nothing installs" copy any more; guarded by `test/shelf-copy-words.test.ts`, `test/ink-copy-words.test.ts`
  and `test/crate-copy-words.test.ts`.

## How the surface packages fit

WP-S0 owns every shared file (configs, layout, tokens, fonts, facts, data, loaders, art, tests,
this doc). The three surface packages then work in parallel on disjoint paths and replace the
route stubs:

- **SHELF** (`app/page.tsx`, `app/make/**`, `app/preview/**`, `src/shelf/**`): the shelf rebuilt as
  typed components from `load.ts`; every user text through React (fixing the prototype's 13
  unescaped interpolations); `AgentDialog` + `openAgent()`.
- **CRATE** (`app/what-poof-does/page.tsx`, `src/crate/**`): the WebGL2 engine lifted into typed
  modules; art from `artManifest.json` as image textures; copy as served JSX; the device split
  (phones under 760 px and no-WebGL2 devices go to `/what-poof-does/phone/`).
- **INK** (`app/what-poof-does/phone/page.tsx`, `src/ink/**`, `public/art/ink/**` additions): Ink
  to Life with parity to the Crate's six chapters and facts, lazy images, an idle-stopping loop.

The three meet in one place: `@m/shelf/agent/AgentDialog` (mounted once per page, no props) and
`openAgent({ source?: HandoffContext, expanded? })` from `@m/shelf/agent/openAgent`, which dispatches the window
event `poof:open-agent` (`expanded` opens "What your agent will do"). Every "Take Poof to your agent" CTA opens it. The device split runs in
both directions: the Crate sends phones (max-width 760 px) and devices without WebGL2 to
`/what-poof-does/phone/` before any art loads, keeping the link's fragment. Numbered Boss links open Ink's
Boss scene, and the Ship link opens Web. Ink's "Desktop version" link carries `?stay=1`,
which keeps a narrow screen on the Crate (a missing WebGL2 still redirects). Measured 2026-12-17:
Crate first load 7.68 MB at 1920/1366 (prototype 9.48 MB), 16.7 ms median frame; Ink first-screen
images 469 KB at 390x844 (prototype 1.83 MB); shelf image bytes equal to the prototype per route.

### The Crate's resource budget (/perfect round 1, 2026-12-17)

- **Rest when idle** (`story.ts` `loop()`, `REST_AFTER` = 2.4 s): once every glide has landed and nobody has
  scrolled, pointed or pressed a key for 2.4 s, the ambient motion holds its phase and the frame loop stops;
  any input, resize, pick or visibility change wakes it and the ambient clock continues without a jump. The
  WebGL2 context asks `powerPreference: 'default'`. Measured: 0 frames in a 5 s idle window (was 302).
- **Art by chapter** (`artPlan.ts`): each of the 102 drawings is listed under the chapter that first shows it
  (a test checks the table against `pose()`); chapter 1 loads at boot, the next chapter streams ahead of the
  reader, a keyboard jump fetches its own; decoding goes through `createImageBitmap`; a frame whose drawing has
  not arrived is held rather than drawn with a hole. The small art set is used only when the picture's long side
  is at most `SMALL_ART_MAX_PX` (900) device pixels: at 1366x768 the small set's hatching is visibly soft.
  `?art=l|s` forces a set. Measured: 5.12 MB before the first scroll at 1920 and 1366 (was 7.68 MB).
- **Fidelity tiers** (`fidelity.ts`): one ordinal tier 0/1/2 and one budget table (render scale and pixel cap,
  plan pixels-per-unit, background shader detail, ambient motion, warm-up frames). The tier comes only from
  measured frame time: it drops after a short window with median over 22 ms and climbs back after a long run at
  the screen rate (twice as long after a failed climb); frames right after a texture upload do not count.
  `?tier=0|1|2` pins a tier. The inline device-split probe creates the one WebGL2 context the engine then
  reuses (was three contexts).
- **Reading floors**: bullets and body at least 14 px and labels, status marks and the rail at least 13 px at
  1280x800 and 1366x768 (`test/crate-copy-floors.test.ts`). The "A hard choice" title carries a paper halo over
  the rope, only where the title sits over the picture (not on tall/phone layouts).
- **Words for a first-time reader**: the Start chapter names example agents (Claude Code, OpenAI Codex) and the
  Pricing chapter says plainly that Poof is free and runs on the reader's own AI subscription or key; the
  decision techniques are never named and "modules" stays the owner's word (`test/crate-copy-words.test.ts`).
- Owed to a real device: GPU memory of the tier-0 plan texture, battery and thermals, the governor's choice on
  a weak laptop, chapter streaming on mobile data, DPR 2+ screens.

## Provenance

- Shelf: `.contest/work/poof-shelf`, the fused and polished shelf built from the
  `poof-shelf-landing`, `poof-shelf-landing-r2` and `poof-shelf-landing-r3` contest rounds (its
  `site/NOTES.md` records the fusion and the owner's polish passes of 2026-12-17).
- "What Poof does": contest `poof-what-scroll-r2`, winner A/1 **The Crate**
  (`entries/claude-claude-opus-5-5_xhigh-v1/variant-1`), kept runner-up B/1 **Ink to Life**
  (`entries/codex-gpt-6.3-astra_xhigh-v1/variant-1`); facts from its `staging/.../data/FULL-SCOPE.md`
  and `PIPELINES.md`.
- `.contest/` is git-ignored: the sources live only on the owner's machine. `apps/marketplace/PROVENANCE.md`
  records what was copied, what was changed and why.
