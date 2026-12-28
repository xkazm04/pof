---
vault: ["C:/Users/kazda/Documents/Obsidian/pof"]
vault_subdir: Contest
arena: .contest/arena
participants: ""
judges: ""
variants: 3
timeout_min: 60
---

# contest overlay - pof

Poof is a Next.js 16 / React 19 / TypeScript / Tailwind 4 app that shows a person the state of their games and takes their
decisions. A contest here is almost always about a **dense surface** that person reads and decides on for hours, not a marketing page.

## Engines

All three CLI families are installed and on PATH on this machine:

- `claude` -> `/c/users/kazda/.local/bin/claude`
- `codex` -> `/c/nvm4w/nodejs/codex`
- `grok` -> `/c/Users/kazda/.grok/bin/grok`
- `muse` (Muse Code) -> `%LOCALAPPDATA%/Programs/muse/muse.cmd`; headless takes `--model`, not `-m`
- `agy` (Gemini via Antigravity) -> `%LOCALAPPDATA%/agy/bin/agy`; `agy models` lists slugs
  (`gemini-4-argon-high`)

**The instrument does not read this overlay's `vault:`.** Pass `--vault C:/Users/kazda/Documents/Obsidian/pof`
on `init`, or the vault silently falls back to `<repo>/.contest`. This has happened twice (2026-10-04 and
2026-11-01), so it is promoted from the spark log to here.

**After every `collect`, grep the blinded copies for `[redacted]` and diff each hit against the seat's original.**
Collect always redacts the bare word "codex", and in this repo it is also product content and a data identifier: the
staged node id `codex` (Codex / lore) and the owner's provider list. Restore those uses in `judging/entries/` by copying
the original file, and never re-run `collect` afterwards without repeating this step. Promoted from the improvement log
after it bit twice: 2026-12-17 (blanked copy) and 2026-12-19 floorplan-l0-map (B/1 crashed with "redacted is not
defined" until restored).

So a clean cross-family panel IS available (Codex + Grok judging Claude-built variants satisfies
"no judge shares a family with every participant, and two judges never share one family with each
other"). The owner may still choose `--review owner` and skip the panel; when they do, say in the
report that no code-reading judge saw the field, because the defects a screenshot hides then go
uncaught unless the staged data carries seeded ones.

## Data

The real material is what Poof answers about a game (`GET /api/games/<id>/floor/...`), stored in SQLite at `~/.pof/pof.db` (WAL),
and the files in that game's folder.
Stage by hand per contest and say how. Rules that have already cost something:

- **Read-only SQLite for staging**: `sqlite3 "file:$HOME/.pof/pof.db?mode=ro"`. The DB is shared
  across checkouts and other sessions write to it.
- **A `file://` page cannot `fetch()`.** Always emit data twice: `<name>.json` (pretty, for reading)
  and `<name>.js` (minified, assigning a `window.<GLOBAL>`) so a static page loads it with a plain
  `<script>` tag.
- **Minify the `.js` copy.** A 2 MB page once produced a false `broken` verdict when a headless
  browser and two judge seats loaded it at once.
- **Stage a synthetic fixture at the real target scale whenever the real data is smaller than the
  claim.** PoF's authored content is routinely 10-100x smaller than the scale a surface must
  survive, so a prototype judged only on real data is never judged on scale.
- **Seed deliberate defects into a synthetic fixture and keep the answer key out of the
  workspace instructions** (ship it, but tell participants not to read it). Whether a person using
  the design would *find* a defect is the thing worth measuring.
- **Honesty rules belong in `data/SCHEMA.md`**, one line per claim: which figures are transcribed
  rather than read from source, which are provisional, which coverage is partial, and what
  "unmeasured" must look like versus zero.

## Taste

Judge these harder here than a generic rubric would:

- **Density with legibility.** PoF surfaces carry a lot at once. A design that is clear only because
  it shows little has not solved the problem. Equally, a wall of text is a failure however dense.
- **Honest states.** Unmeasured must not render as zero; stale must not render as fresh; deferred
  must not render as passed. This is the repo's deepest convention: it
  keeps "we have not checked" apart from "it is fine".
- **Colourblind-safe status.** Status is never hue-only; it carries a glyph or a pattern too
  (WCAG 1.4.1). `StatusTag` and the marks of the Floor Plan do it with a shape.
- **Performance measured, not asserted.** A claim about frames or load time must come with the
  number and how it was taken. "Should be fast" scores as unmeasured.
- **Keyboard operability is not a bonus.** Real zoom/fit buttons, a deliberate focus order, and a
  screen-reader model of the *content*, not the geometry.
- **Reduced motion.** A design whose meaning depends on animation has excluded people.
- **A game wears its own theme** on the Floor Plan (`src/lib/floor/read/theme.ts`); a design must hold in a dark one and a light one.

## Skill improvement log

- 2026-10-04 (storymap): first contest in this repo. The brief deliberately named **axes a design may
  differ on** instead of example designs, after the skill's own lesson that listing example bets made
  eight of nine variants build exactly those.
- 2026-12-14 (pof-games-overview): staged data by **loading the app's own TS modules** instead of re-typing
  them: Node 24 strips types natively, and a small `module.register` hook maps `@/` to `src/`, adds `.ts`, and
  serves `.json` as a module. A stub for `pipeline-registry` captured all 35 pipelines (359 steps), and
  `campaignMapOf(loadLedger(root))` reproduced `GET /api/games/gtai/story` with no dev server. The scripts are
  kept in the arena under `.contest/arena/pof-games-overview/staging-tools/`. Collect redacted the catalog id `codex` inside the seats' JS; restore
  the originals after a signature scan.
- 2026-12-17 (poof-what-scroll / shelf polish): a phone audit that compares `scrollWidth` with `innerWidth` under `is_mobile` misses Chrome's zoom-out: horizontal overflow makes the browser zoom out and `innerWidth` grows with it, so also assert `innerWidth == viewport width`; a grid column that holds a horizontal scroller needs `minmax(0,1fr)` (restored 2026-12-19 after the LFS migrate overwrote the working copy).
- 2026-12-17 poof-what-scroll-r2: collect redacted the bare vendor word "Codex" 19 times where it was PRODUCT CONTENT (the owner's provider list, "ask your agent" copy), blanking a fact the owner asked for. When the brief itself names a vendor as material, diff each [redacted] against the source after collect and restore content uses in the blind copies (safe when every seat uses the word).
- 2026-12-17 poof-what-scroll-r2: `router` returns early for a refinement round (`if (root.parent) return`), so a refine child has only the UNBLINDED gallery; the host promised the owner a router path that did not exist. Hand-write a blinded router.html for refine rounds (links to judging/entries only) until the instrument does.
- 2026-12-19 floorplan-l0-map: the "codex" redaction struck again, this time in code (a data id), crashing a blinded copy; promoted to a rule above the Engines note. Also: a scripted game-switch probe must click by data attribute or press the advertised number keys; matching buttons by game title hit the wrong element in two of six variants and reported a false "switch ok".
