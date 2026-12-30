# Provenance

Where everything in `apps/marketplace` came from, and every deliberate change. Sources are the
git-ignored contest folders under `.contest/` on the owner's machine (read 2026-12-17).

| Short name | Folder |
|------------|--------|
| SHELF | `.contest/work/poof-shelf` (`site/` code and art, `data/` JSON) |
| CRATE | `.contest/arena/poof-what-scroll-r2/entries/claude-claude-opus-5-5_xhigh-v1/variant-1` (winner A/1) |
| INK | `.contest/arena/poof-what-scroll-r2/entries/codex-gpt-6.3-astra_xhigh-v1/variant-1` (runner-up B/1) |
| FACTS | `.contest/staging/poof-what-scroll-r2/data/FULL-SCOPE.md`, `PIPELINES.md` |

## Data (`data/`)

- `games.json`, `platform.json`: SHELF `data/games.json`, `data/platform.json`, content unchanged
  except that **null-valued keys were dropped** (the app's convention: absent = omitted key).
  games.json: 959 nulls dropped (`price`, `plays`, `playerRating` on every game; `fanWork` on
  every game that is not a fan work). platform.json: 1 (`marketplace.name`, undecided). Written
  compact (one line).
- `genres.json`: one record per genre, in shelf order, merged from SHELF `data/GENRES.json`
  (`id`, `name`, `short`, `screen`) and SHELF `site/genres.js` `GENRES` (`img`, `hook`, `knows`,
  `ask`) and `GENRE_ICONS` (`icon`, SVG path data), plus `framework` and `group`
  (`decision`/`action`). The ids, order and names agreed in both sources (checked on import).
- `src/content/frameworks.ts`: SHELF `site/genres.js` `FRAMEWORK_COPY`, verbatim.
- `src/content/facts.ts`: FACTS, restated as typed data with a status per claim.

- 2026-12-28: the visible words of `games.json`, `genres.json` and `showcase.json` were put into US English (two titles:
  "Snowplow Saga", "Tattoo Parlor After Dark"; the tag `cosy` is now `cozy`, `flatshare` `roommates`, `funfair` `carnival`).
  The art prompts (`screen`, `scene`) are unchanged.

The data import was a one-off script (merge rule above); `test/data.test.ts` pins the result.

## Fonts (`src/fonts/`)

`anton-normal.woff2`, `space-grotesk-normal.woff2` and their OFL `LICENSE` files, copied from
SHELF `site/fonts/`. The woff2 files are byte-identical to the base64 faces inlined in all three
prototypes' `fonts.css` (checked). Loaded with `next/font/local` instead of base64 CSS.

## Tokens (`src/tokens.css`, `src/tokens.ts`)

- Section 1: SHELF `site/common.css:1-9` `:root`, verbatim except: the font stacks lead with the
  `next/font` variables; the dot-screen colour `#181713` inside `--dots` became its own token
  `--dots-ink` so `tokens.ts` can mirror it.
- Section 2: every other hex colour literal in SHELF, CRATE and INK code (fonts and art bundles
  excluded), one `--c-<hex>` variable each, so the ports can replace literals without editing the
  shared file. INK's ink `#10100f` is left out on purpose (Ink uses `--ink`, design brief).

## Art (`public/art/`, by `scripts/import-art.mjs`)

| Folder | Files | Bytes | From |
|--------|------:|------:|------|
| `shelf/covers` | 490 | 40,661,794 | SHELF `site/img/g*.webp`: `-xs` for all 240; `-s` for all 240 (for the 230 covers 920 px wide or less, the ~800 px original renamed to `-s`); full size for the 10 wider covers (`g000`-`g008`, `g040`) |
| `shelf/genres` | 48 | 10,478,044 | SHELF `site/img/gg-*` (full, `-s`, `-xs`) |
| `shelf` (key art) | 26 | 6,441,544 | SHELF `site/img`: only names and sizes the retained routes use (see the doc) |
| `shelf/gtai` | 8 | 1,274,806 | SHELF `site/img/gtai/*.webp` + `-t` thumbnails (not the jpg) |
| `crate` | 204 | 9,436,906 | CRATE `art-l.js`, `art-s.js`, `art2-l.js`, `art2-s.js`: 102 base64 webp data URIs decoded to files, bytes unchanged (header sizes checked against the bundle's) |
| `ink` | 56 | 7,875,916 | INK `art/*` except `poof.svg`, `paper.png` |
| (root) | 2 | 29,899 | `poof.svg`, `paper.png`: byte-identical in the prototypes that have them (sha256 checked); served once |
| **total** | **834** | **76,198,909** | 72.7 MiB, measured with `du -sb public/art` on 2026-12-17 |

Not imported: SHELF's 17 plates and hero of the retired long-form "What Poof does" page, the
`*.jpg` GTAI originals, CRATE `img/print-*` (52 still prints; Ink to Life is the fallback),
`art-sizes.js` (replaced by `src/data/artSizes.json`).

Target was about 45 MB. The difference is the 230 sample covers whose largest file is already
their ~800 px copy (about 26 MB): keeping `-xs` and `-s` for all 240 keeps them. Recompressing or
downsizing art is a change to the drawings and is left to `/perfect`.

## Deliberate changes (port, not redesign)

- **SHELF** (`src/shelf/**`, 2026-12-17): rebuilt as typed server components + client islands.
  - Every data string goes through React text, which closes the prototype's 13 escaping gaps.
  - The prototype's CSS is ported as global sheets that load only on shelf routes (hex → tokens, `body[data-*]` →
    `.shelf[data-*]`). Rules for the retired long-form "What Poof does" page are dropped.
  - `.burst` has its `translate` in a separate rule, because the Next CSS minifier drops `translate` beside
    `transform`.
  - `#fffef6cc` → `color-mix(in srgb, var(--white) 80%, transparent)`.
  - The stage switch is replaced by a "Preview · sample games" stamp on B/C.
  - Link prefetch was off at the port (Next 16.5's static export writes segment files under a different name than
    the router requests, so every prefetch 404'd); /perfect round 2 brought it back on intent only, with a
    post-build copy of the segment files (see docs/architecture/marketplace.md).
  - `/preview/browse/` keeps `?genre=` and `?view=` in the address, applied after first paint.
  - The "83 subjects, 547 techniques" line reads from `FACTS`.
- **CRATE** (`src/crate/**`, 2026-12-17): the five prototype scripts lifted to typed modules with unchanged
  behaviour.
  - Art is loaded from `artManifest.json` files instead of base64 bundles.
  - The copy is server-rendered JSX, word for word.
  - The device split is the first element of `<body>`, because an App Router page cannot write into `<head>`. The
    client re-checks on mount for client-side navigation.
  - The still-print fallback is not ported: boot failure or no WebGL2 → `/what-poof-does/phone/`.
  - Scene state is per page instance: the prototype's key builder was not safe to run twice.
  - CSS is scoped with `:where(.crate)`, keyframes are renamed, and the prototype's own font stacks are kept (`→`
    is missing from Anton, and the shared stack's next/font fallback shifted the rail by 2 px).
  - Shader colours come from the tokens (less than one 8-bit step of difference).
  - Six claims that have no field in FACTS keep the prototype's status (listed in `copy.ts`).
  - The prototype's own agent dialog is replaced by the shelf's `AgentDialog`.
- **INK** (`src/ink/**`, 2026-12-17): Ink to Life ported, markup as served JSX, `ink.js` as typed runtime modules.
  - The copy is verbatim except the `STATUS_LABEL` words and the numbers from `FACTS`.
  - Scenes 9 (quest) and 10 (story decision) are added for parity with the Crate. Their drawings `scroll`,
    `signpost`, `camera` and `keeper` were made with codex-draw on 2026-12-17 in Ink's house style.
  - `poseOf()` maps 16 scenes onto the prototype's 14 keyframes.
  - The `-t` files are 320 px resized copies for the chapter strip.
  - CSS is scoped to `.ink`, with animation names prefixed `ink-`; `#10100f` → `--ink`, `#19180e` → `--dots-ink`.
  - The rAF loop stops after 1.4 s idle, and the decorative CSS loops pause with it.
  - Images below the first screen load lazily, so first-screen images at 390x844 drop from 1.83 MB to 469 KB.
  - The prototype's setup dialog is replaced by the shelf's `AgentDialog`; its Setup choice no longer reaches the
    prompt.
  - "Desktop version" links to `/what-poof-does/?stay=1`.
- **/perfect round 1 on the Crate** (2026-12-17, deliberate departures from the prototype, all measured): the
  frame loop rests after 2.4 s idle and the context asks `powerPreference:'default'`; drawings stream by chapter
  (`artPlan.ts`) and decode via `createImageBitmap`; fidelity tiers from measured frame time (`fidelity.ts`,
  replacing the prototype's continuous quality scaler); one WebGL2 context instead of three; caption floors 14/13 px
  at laptop sizes; a paper halo on the development title (desktop only); the load flash removed (a balloon's
  opacity transition now waits for its visibility); Start names example agents and Pricing says "free, your own
  AI subscription or key". See `docs/architecture/marketplace.md` § The Crate's resource budget.
