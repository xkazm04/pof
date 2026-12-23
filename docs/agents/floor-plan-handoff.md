# Floor Plan handoff: fill the rooms after onboarding

Run this once per game, when the owner presses **Move to production: hand off to the agent** in the Floor Plan's Hall
(`/layout?v=cockpit&g=<gameId>&at=hall`, shown when no decision is left in the queue; it replaced the `/decide` page's
"Move to the Floor Plan" on 2026-12-21). The press
sets the game's phase, logs a planned run "Fill the Floor Plan rooms" in the Daily run room, and leaves a request in
your Studio inbox that points here. Your job is to turn what the owner decided, what the Studio explored and what the
game folder holds into the seven rooms, so the Floor Plan opens full rather than empty.

The authority for every op and field is `poof_status_guide` (sections Rooms, Views, Production, Tech indicators, Daily
run). This page is the order to apply them in and the sources to read for a game that came through the Studio.

## 0. Start the run
- `poof_status_write { gameId, op: "logWork", id: <the planned run's id>, state: "running", note: "filling rooms" }`. Read the
  id from `poof_status_get` (work, state `planned`, title "Fill the Floor Plan rooms").

## 1. Read, do not invent
Open, in this order:
1. The answers: `poof_status_get` (every dimension's `answer`) and `pof_decide_answers` (what was picked, per round).
2. The Studio's picks with their pictures: `GET /api/games/<id>/studio/media` (`pof.studio-media/1`: `picked.thumb`
   per dimension).
3. The game folder: `pof.game.json`, the concept or design doc, the asset provenance file (for example `ASSETS.md`),
   the art folder the build ships, the state or handoff notes, the test and build output.
4. Any run report the owner already saw (for example an overnight report).

Every number comes from a file, a count or a check. A gap stays a gap: write `state: "todo"` or leave the part out and
list it in the report (step 7).

## 2. Story room: `setProduction { acts }`
- One act per act the story answers name (`story.quests`, `story.structure`); beats in play order.
- A beat that is playable in the build is `done` or `partial` (prototype); a designed-only beat is `todo`.
- Do not write beats nobody designed. If only the first battle exists, the act has that beat plus the designed
  structure beats as `todo`.

## 3. Characters room: `setProduction { characters }`
- Every character the cast answer and the build name. `image.path` is relative to the game folder (a portrait or the
  character's main painting from the build's art folder).
- Facets from the build: visual (card art, battle painting), animation (idle, attacks, hit, death: state from what the
  build plays), sound (voice: usually `todo` early).

## 4. Art and Sound rooms: `setProduction { inventory }`
- Art groups by kind (`environments`, `props`, `weapons`, `hud`, `marketing`, `effects`, `other`). Every art item
  carries an `image` from the game folder. The art-direction pick leads: put the arena or key art that embodies it
  first in the `environments` group (the room at rest shows the first picture of each kind in kind order).
- Sound groups by kind (`music`, `sfx`, `ambience`, `voice`). Synthesized or procedural audio is still inventory: name
  each cue family and its source file in `note`.

## 5. Tech room: `recordMetric`
- `stack`: engine and toolchain versions from the lockfile or the build.
- `perf`: frame time from a recorded run (p95 and median), one indicator per device measured, with the run in `note`.
- `size`: the shipped build's size from the build output.
- `quality`: test pass counts from the last test run.

## 6. Vision room and timeline
- `setView { target: "vision", room, hall }` per the guide (a `progress` toward the whole where an estimate exists,
  otherwise the key facts); the pitch key art is the hall's lead `images` block (tag `"art target"` unless it is a
  capture of the build).
- `setMeta { milestones }` from `ship.milestones` when the answer has dates; without dates leave the timeline out (the
  owner sees the milestone list in the Vision hall instead).

## 7. Finish and report
- Daily run: one `logWork` per real run that already happened (for example an overnight build: `done`, with what
  landed), and the next planned work as `planned`.
- Close your run: `logWork { id, state: "done", note: "<rooms filled; what stayed empty>" }`.
- Settle the Studio request (`pof_decide_request_done`), and tell the owner in a few lines what each room now shows and
  what is still empty and why.

## Rerun
Rerunning is safe: `setProduction` replaces only the parts given, `recordMetric` adds a point to the history, views are
replaced whole. Rerun a part when the work it reflects lands.
