# GTAI: Uprising - campaign state (retired 2026-12-14)

This hand-kept file was last written on 2026-11-12. Its full text, with the decisions, next steps, PoF gaps and the
session log of 2026-11-01..12, is kept as history in [`history/STATE-2026-11-12.md`](history/STATE-2026-11-12.md).

Where the game stands is no longer kept by hand. It is read from the files the game's tools write:

- **PoF Cockpit** (`/?g=gtai`): main, the last night and its open calls, the decisions waiting, the art images not yet
  judged; each figure counted from its file (`GET /api/games/gtai/where`).
- **The game repo** (`kiro/gtai`): `node tools/where/where.mjs` writes a git-ignored `WHERE.md` (main and origin, CI
  on main, the last night and its open calls, the last `VERDICT.md`, the worktrees in flight, the launch flags).
- **Night verdicts:** the owner answers the page's calls in PoF's Night room (`verdicts.json` beside the page's
  `lanes.json`); `node tools/night/night.mjs verdict --night=<n>` turns them into the day's
  `docs/night/<date>/VERDICT.md` in the game repo.
- **Decisions:** the game repo's `docs/decisions.md`; the owner's open asks in `../gtai-masters/decisions` (PoF's
  Decisions room).
- **Session records and PoF gaps:** `/gta` writes one record per session in [`sessions/`](sessions/README.md) (the
  plan first, then what was done) and keeps the gaps PoF showed in [`pof-gaps.md`](pof-gaps.md).
