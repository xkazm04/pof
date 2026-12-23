# Running Unreal headless, and proving what you built

How an agent launches the editor without hands, runs automation tests, and decides whether a thing works. Learned on
UE 5.7 and 5.8 with the PoF sample game (2026). Traps of a single API are on [pitfalls.md](pitfalls.md).

## Launching

- **Full command:** `UnrealEditor-Cmd.exe <project.uproject> <args> -unattended -nopause -nosplash -NoLiveCoding -abslog=<unique file>`.
  Give every run its own `-abslog`: two runs in one project otherwise share and overwrite one log.
- **`Quit` in `-ExecCmds` does not close a headless 5.8 editor.** It idles. Poll the log for your own marker, then kill the process.
  A `-game` run that requests its own exit does close. Put a time limit on every launch (180 s was enough for one test).
- **Kill only the PID you started:** `taskkill /PID <pid> /T /F`. Never by image name: `/IM UnrealEditor.exe` also kills the
  owner's open editor and every other session's.
- **Python goes in a file:** `-ExecCmds=py exec(open('<path>').read())`. Inline Python breaks on double quotes and on a second
  `py`, because the whole line is one Python string.
- **Search the log for `LogPython: <marker>`**, not for the marker alone. The log also echoes your command line, which contains it.
- **Plugins for one run:** `-EnablePlugins=A,B,C` turns them on without editing the `.uproject`.
- **`-nullrhi` renders nothing.** Use it for logic. For a picture use `-RenderOffScreen`; for a GPU job inside a
  `-run=pythonscript` commandlet add `-AllowCommandletRendering`.
- **Git Bash rewrites `/Game/Maps/X`** into a Windows path. Set `MSYS_NO_PATHCONV=1` and give the project as `C:/...`.

## Automation tests

- **Many tests, one boot.** `-ExecCmds="Automation RunTests A+B+C;Quit" -nullrhi -ReportOutputPath=<dir> -abslog=<file>`. Starting
  the editor is the slow part, so never start it once per test.
- **Read the result per test** from `<dir>/index.json` (`state`, `errors`). Without that file, read the log: `Result={Success}`,
  `Result={Failure}`, or the marker your own script prints. The exit code is not a verdict: a headless editor can exit non-zero
  on a harmless shutdown error after every test passed.
- **`RunTests` matches substrings.** A name that matches nothing runs nothing and reports no failure. Count what ran. Two names that
  contain your filter are ambiguous: use the full name, or you credit another test's result to yours.
- **"Nothing matched" is not "the editor crashed".** Say which one happened: a crash or a hang after the test list was printed is a
  failure of the run, not a missing test.
- **A placed functional test registers by map and actor label** (`Project.Functional Tests.<map>.<label>`), and only when a saved map
  holds an enabled one. A test class that nobody placed compiles, never runs, and never shows red.
- **Tests in one PIE world share it.** By the time a later test runs, the map's enemies may be dead. Spawn your own fixtures and
  clean them up.

## What counts as proof

Five levels. Each one is needed, and none of them stands in for the next.

| Level | Question | How |
|---|---|---|
| T0 exists | Are the files and assets there? | the asset registry, the disk |
| T1 is well formed | Does it compile, load, and have the right parts? | build log, class and property checks |
| T2 is wired | Is it granted, bound, placed, referenced by something that runs? | reference checks, a grant list, the map |
| T3 behaves | Does the effect happen in a running game? | sample the world while inputs are driven |
| T4 looks right | Does a rendered frame show it? | someone who can see reads the picture |

- **The T-pose lesson.** A character had a compiled Animation Blueprint, the right skeleton and green tests, and stood in a T-pose on
  screen. T0 to T2 were all true. Only a frame showed it.
- **Measure the effect, not the call.** For a dash measure displacement; for a jump the highest `z` above the start (net displacement is
  zero when the body lands again); for a hit the health attribute; for an ability the montage or the resource it spends. Fail loudly
  when an ability tag resolves to nothing, because that reads like "the ability did nothing".
- **Calibrate a check on a known good and a known bad case** before you believe it. A check that has never failed has not been tested.
- **Simulated input is not the player's input.** Injected boolean keys did not fire Enhanced Input headless, and event verbs skip the
  binding. They prove the ability, not the key.
- **Take the picture on a lit map.** A dark test map gives a black frame. Use the game viewport's image; scene-capture chase cameras came
  out black or edge-on. Sampling and the frame must show the same moment: pick the sample where the montage plays.
- **A copied number is not a bound number.** Two C++ rule libraries mirrored authored data so that runtime and test would share one truth.
  One had drifted (flee at 0.20 instead of 0.25, one attack range instead of a 175 and 250 cm pair) and stayed green, because the test asserted
  the same stale constants. Compare the code with the authored data, by name.
- **Offline defaults can fake a green suite.** When a module falls back to the same values it should have loaded, a value check passes
  whether the load worked or not. Assert that the data came from the live source first.
- **Player-facing milliseconds run on real time.** A wind-up, a hold to skip or a cutscene timecode must not use the simulation step when
  that step is clamped: on a slow machine a clamped step stretched an 800 ms hold to almost twice its length.

## Several sessions on one Unreal project

`.uasset` and `.umap` files are binary and cannot be merged. What works:

- One git worktree and one branch per session. Each worktree then has its own content, its own editor lock and its own binaries.
- Each session owns its own content folder and its own test map, and opens no other session's assets.
- Shared C++ (the base character, the attribute set, `Build.cs`) is touched as little as possible: add a component, a subclass or data.
  Add the shared hooks once, before the sessions start.
- One session owns the shared level and puts the parts together.
- Unreal builds take turns on one machine (UnrealBuildTool holds a lock), and four editors at once need a lot of memory.

More detail on frame capture: [the record of the capture work](../../concepts/UE/l4-autonomous-visual-capture.md).
