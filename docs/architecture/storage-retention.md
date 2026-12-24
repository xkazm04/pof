# Storage retention: scratch markers and the workspace sweep

Runs make evidence (screenshots, mp4 masters, raw generations) into folders git ignores, and nothing used to remove
it. On 2026-12-20 the workspace (`C:/Users/kazda/kiro`) held about 190 GB of it: ten showcase lanes had saved
~3,600 full-HD frames each (84 GB), gtai night masters 26 GB, the gtai art lab 38 GB, plus old runner roots and
spikes. Cleaning by hand every day does not scale, so retention is part of how a folder is created.

## The rule

**Every folder Poof or a lane creates outside a repo's tracked tree carries `.poof-scratch.json`**, written at
creation by the script that makes it:

```json
{ "schema": 1, "owner": "gtai", "purpose": "night/day runner root (logs, billing, SCOREBOARD)",
  "ttlDays": 14, "createdAt": "2026-12-20T15:00:00.000Z", "createdBy": "games/gtai/night/night.mjs init" }
```

- `ttlDays`: the folder expires that many days after its **newest file** (not its creation). `null` = keep: reported,
  never removed. A keep folder may still hold expiring marked subfolders (e.g. `poof-showcase` keep, `run/` 14 d).
- A **`.keep` file anywhere inside** pins the whole folder. A folder holding a link/junction or a `.git` is never
  removed. A git repository root is never marked: a repo gets its own retention (gtai: `tools/storage/prune.mjs`).
- Write it with `writeMarker()` from `scripts/storage/scratch.mjs`, or claim an existing folder with
  `node scripts/storage/mark.mjs <dir> --owner <game|poof> --purpose "<text>" [--ttl-days N | --keep]`.

## The sweep

`node scripts/storage/sweep.mjs [--root <dir>] [--apply] [--strict] [--json] [--budget-gb N]` (dry run by default;
root defaults to the folder holding `pof`). Each top-level entry is **scratch** (marked), **repo** (`.git`; marked
folders up to 4 levels inside are judged too, and kept if git tracks a file there), **unclaimed** (neither:
reported, never removed), or **loose** top-level files. `--apply` removes only `stale` marked folders that pass
`safeToRemove` (real folder strictly inside the root, read in full, valid marker, no link, no `.git`, no `.keep`, and
no marked folder below it that is a keeper or has time left). A folder with a file git tracks is kept, however deep its
repo sits. Exit 1 when a stale folder could not be removed; exit 2, with nothing removed, when `config.json` is there
but unusable (the ignore list is in it). All marked
folders (keepers included: an art lab that only grows is what the budget is for) plus unclaimed above `budgetGb` (`scripts/storage/config.json`, 50 GB) prints `WARN OVER BUDGET`; `--strict` exits 1.
A full pass over the workspace takes about 4 minutes.

## Producer caps

Capture tools keep a ring buffer instead of growing forever: `capRuns()` keeps the newest N run folders under a
`shots/`, `frames/` or `captures/` parent, plus any holding a `.keep` at any depth, marked keep, or named as
`<parent>/<run>` in the cited files. It refuses any other parent, a parent that is a link, and a number to keep that is
not a whole number of at least 1; a cited file that exists and cannot be read keeps every run. The showcase kits' `tools/shot.mjs` call it after every capture
(`POOF_SHOTS_KEEP`, default 12; cited: `STATE.md`, `ASSETS.md`, `KNOWHOW.md`, `REPORT.json`).

## Who writes markers today

| Creator | Folder | ttl |
|---|---|---|
| `games/gtai/night/night.mjs init` | night/day runner root | 14 d |
| `scripts/showcase-build/run.mjs` | `poof-showcase/run[/<tag>]` | 14 d |
| `scripts/showcase-build/starters.mjs` | starter lane root | 14 d |
| `scripts/genre-intel/clone.mjs` | `--dest` (clones of public repos) | 7 d |
| `src/lib/copies` | `<db dir>/copies/` (safe copies of `pof.db`; it prunes them itself) | keeper |

A new script that creates a folder outside a repo adds itself to this table.
