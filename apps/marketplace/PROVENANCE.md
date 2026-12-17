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

- Route stubs only so far; the surfaces are ported by WP-SHELF, WP-CRATE and WP-INK, which add
  their own entries here.
