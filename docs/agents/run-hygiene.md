# Run hygiene: scratch has a home and an end

Every agent run on a game (a lane night, a spike, a council round, a sample batch) makes scratch: frame captures,
rejected generations, test builds, logs. Scratch is useful while the run works and worthless once its deliverables exist.
Castra Clausa reached about 190 GB in four days, almost all of it scratch from finished runs (15,000 full-size PNG
frames, lossless MKV captures, screenshot folders inside the game repo, five forgotten worktrees), and filled the disk
in the middle of a run. These rules prevent that.

## 1. One home per run
- A run lives in `~/.pof/games/<game-id>/runs/<run-id>/`, with two folders:
  - `scratch/` holds everything the run makes along the way.
  - `deliverables/` holds only what the owner or Poof will look at: the report, reels, strips, posters, source art
    worth keeping, and anything posted to the Decision Studio (the Hall). It also holds the **source that produced each kept result**
    (renderer, shaders, scripts, prompts) in `deliverables/src/`, without dependencies or frame output, so a chosen
    sample can be continued. Closing the 20-sample run deleted the lanes' code with their scratch, and the sample the
    owner then picked had to be rebuilt from the session log.
- **Never write scratch into the game repo**, not even to a git-ignored folder (`.work/`, `shots/`, `tmp/`). The game
  repo holds only the game (see the Decision Studio's data rule). A build the run needs lives in its worktree's `dist/`
  and disappears with the worktree.
- Lane briefs name both folders explicitly. A brief that only names an output folder gets scratch written next to it.

## 2. Lean captures by default
Put these in every lane brief:
- Film strips and contact sheets as JPEG (quality about 80) at the size they are looked at, not full-size PNG.
- Reels and evidence videos as H.264 MP4 (`-crf 23-28`, `yuv420p`, `+faststart`), at most about 1280 px wide unless the
  question needs more. No lossless MKV, Y4M or raw frame dumps kept on disk.
- Dense frame captures (for checking timing frame by frame) go to `scratch/` and are deleted as soon as the strip or
  measurement they produced exists.
- A report links to the files it shows; it does not need every frame it looked at.

## 3. The run ends by closing it
When the run's deliverables are in (or the owner stops it), the director closes it:

```sh
node scripts/runs/game-runs.mjs close <game-id> <run-id>
```

Close removes the run's git worktrees once each one has no uncommitted changes (the branches stay), deletes `scratch/`,
and lists what `deliverables/` keeps. A worktree with uncommitted changes, or one git cannot read, is kept together with
the `scratch/` it sits in or occupies, and close exits 1. Resolve the Git error or commit or discard the changes before
closing again. It refuses to touch a run whose supervisor is still running (`status.json`
without `finishedAt`). Before deleting anything you did not make, look at it.

Check a game's footprint at any time:

```sh
node scripts/runs/game-runs.mjs footprint <game-id>
```

It prints the game repo (split into git history, dependencies, ignored files) and each run (scratch vs deliverables),
and flags ignored scratch inside the repo and runs that were never closed.
