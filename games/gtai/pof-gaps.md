# GTAI: Uprising - PoF gaps found by the game

When the game needs something PoF cannot do, that is a row here (`/gta` §3): when it was found, what the game
needed and PoF lacked, its severity, and its state (`open`, `building`, `built`, `fixed`, `worked around`, with the
commit). Change a row's state when it moves; never delete a row.

The rows below were carried over on 2026-12-14 from the retired `STATE.md` (the ones not yet built, fixed or worked
around; the closed ones stay in `history/STATE-2026-11-12.md`). Their states are as written on 2026-11-12 and have
not been re-checked since: confirm one before you rely on it.

| Found | Gap | Severity | State |
|---|---|---|---|
| 2026-11-01 | The PoF engine bridge (static verify, L3/L4 drain, packaging, audio preflight) is UE-only. Godot or Unity would need an engine adapter | high if the engine is not UE | open: sized after the spike |
| 2026-11-01 | Packaging disk check, L3/L4 drain and audio preflight read PoF's own UE root for every game, not the game's | medium | open |
| 2026-11-01 | `?v=game` arrival without `c=` lands on Catalogs | low | open |
| 2026-11-01 | The e2e walker has not been run over gtai-scoped pipelines | medium | open |
| 2026-11-01 | No PoF pipeline page shows engine-spike state. It lives in the spike workspace, outside PoF | medium | open: candidate for Phase 2 |
| 2026-11-02 | The game caps heat at 5 while the quest contract allows 6 (Krump's army); there is no madness meter (runtime stub returns `lucid`); the memo box shows an "F: HANG UP" tab on quest subtitles | medium | open (game-side) |
| 2026-11-02 | Council seats run with full permissions in the shared checkout (cwd = the run folder) | medium | open: run seats in a throwaway worktree, as tiger does |
| 2026-11-02 | The voice bibles' reference lines are model-written; the seats copied them almost verbatim | medium | open: owner picks the anchor lines |
| 2026-11-03 | PoF's ElevenLabs provider calls only `/v1/sound-generation`: no text-to-speech, no voice catalogue, no music kind; the SFX craft pack exceeds the provider's 450-character limit (audio lane POF-GAP 1-3) | high (tts), medium (music, prompt length) | tts: building (lane `pof-voice`); music and prompt length: open |
| 2026-11-08 | A night launch is a manual step: `launch.cmd` is written at prep, and nothing checks that it ran. n9 sat idle from 21:00 to 00:55 (about 4 h lost) | medium | open: the prep step could schedule the launch itself, or `night.mjs status` could flag a root that is past its launch time with no `run.log` |
| 2026-11-08 | Night reel gate `--quit-after 16000` no longer covers the director reel under tilt70 / combo: 17-18 of 19 rows, varying run to run, also alone; 40000 gives 19/19 | medium | open: raise the limit in the common brief (verdict m-2) |
| 2026-11-08 | The night runner has no reserve for its freeze and report sessions: when every billing path ran out at 09:08 they could not run | medium | open: hold back budget for the freeze, or warn when the last path is draining |
| 2026-11-09 | A running night cannot change its schedule: `night.mjs` holds the times in memory, and killing `launch.cmd` does not stop the detached supervisor. The n10 restart left two runners on the same lanes for about 40 s | medium | open: re-read the times from a file each cycle, or add `night.mjs stop` that writes the supervisor's PID and kills it |
| 2026-11-09 | The night runner keeps starting sessions for a lane whose journal says QUEUE EMPTY: about 76 sessions and $24 notional of n10's $148 did no build work (from 02:34-04:42, per lane) | medium | open: pause a lane on QUEUE EMPTY until something it waits on changes, keeping only the freeze and report sessions |
| 2026-11-09 | A dead asset loop is invisible to the lanes that need it: it stopped at 17:55 on 2026-11-08 and `world`'s art requests waited 5-9 hours with no producer | medium | open: `night.mjs status` or preflight should flag a sibling loop whose log has gone quiet |
