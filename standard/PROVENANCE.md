# Provenance of the Standard's copied code

## WP-S1: the story engine and its player (2026-12-16)

**Source.** Gravitone, `C:\Users\kazda\kiro\gravitone-gcloud`, branch `main`, commit `93e3ec1e`
("chore(registry-map): add 5 video-assembly conform verdicts"). Read only: nothing there was edited, installed or run.

**Target.** `standard/packages/story-engine` (`@pof-std/story-engine`) and `standard/packages/story-player`
(`@pof-std/story-player`), both `"pofStd": { "browser": true }`.

### File map

| Source (Gravitone) | New path (PoF) | What |
|---|---|---|
| `packages/domain/src/game*.ts` (59 files) | `standard/packages/story-engine/src/` (same names) | the engine |
| `packages/domain/src/door.ts`, `errors.ts`, `voiceCast.ts` | `standard/packages/story-engine/src/` | the only non-`game*` neighbours the 59 import |
| `packages/domain/test/game*.test.ts` (31 files) | `standard/packages/story-engine/test/` | the engine's tests |
| `packages/domain/test/fixtures/game.clean.ts`, `game.date.ts` | `standard/packages/story-engine/test/fixtures/` | the helpers those tests import |
| `tests/fixtures/games/night-clerk/game.json` | `standard/packages/story-engine/fixtures/night-clerk/game.json` | the fixture game, byte for byte |
| `packages/player/src/**` (72 files) | `standard/packages/story-player/src/**` (same tree) | the player |
| `packages/player/test/**` (17 files: 14 tests, 3 helpers) | `standard/packages/story-player/test/**` | its tests, `store.test.ts` written anew (below) |
| `app/(studio)/games/[slug]/_player/PlayFrame.tsx` | `standard/packages/story-player/src/components/DefaultFrame.tsx` | ported, not copied (below) |
| `app/(studio)/games/[slug]/_look/hud.ts` | `standard/packages/story-player/src/components/frameLook.ts` | ported, not copied |
| `app/(studio)/games/[slug]/_look/hud.module.css` + `_player/frame.module.css` | `standard/packages/story-player/src/components/frame.css.ts` | ported into one string stylesheet |

The 59 engine files: `game.schema game gameAsIf gameBank.schema gameBank gameCut gameDelta gameDiff gameExplore gameExpr
gameFirst gameHeart gameJoins gameLook.schema gameLook gameLookActs gameLookPropose gameMechanics.schema gameMechanics
gameOwned gamePen gamePlay gamePortrait gamePromise gamePromiseSearch gameReach gameReachShare gameRead gameReadings
gameReconcile gameRevert gameRevision gameRoom gameRun gameSave.schema gameSave gameSearch gameSecretTokens gameShell.css
gameShell.guide gameShell.tokens gameShell gameStaging gameText gameValidate.flags gameValidate.graph gameValidate.heart
gameValidate.mechanics gameValidate.secrets gameValidate.staging gameValidate.text gameValidate gameValidate.ways gameWalk
gameWays gameWhenPick gameWords gameWorld.schema gameWorld` (each `.ts`).

**The import graph, followed.** The 59 `game*` files import, outside themselves, only `zod`, `zod/mini`, `zod/v4/core`,
`./door.ts`, `./errors.ts`, `./voiceCast.ts` and `./productionGraph.ts` (type `Drift`, in `game.ts`). `door.ts` imports
`zod`, `zod/v4/core` and `./errors.ts`; `errors.ts` imports nothing; `voiceCast.ts` imports `zod`. So the closure is the 59
plus `door.ts`, `errors.ts`, `voiceCast.ts`.

**Left behind on purpose.** `productionGraph.ts` (its one type is redefined, below), `knowhow.ts`,
`knowhow.game.schema.ts` (the only other user of `gameSchema`), everything from `@gt/catalog`, the domain's other
~100 modules (audio, jobs, releases, library, ...), the domain test helper `_records.ts` (no `game*` test imports it), the
player's `tsconfig.tsbuildinfo`, and the studio's `_player/parts.tsx` (it is the studio's service hatch - `Lines`,
`FlagPanel`, `PathStrip` - built on `@gt/ui`'s `Plate`, `Field`, `Select` and a CSS module; `PlayFrame.tsx` does not
import it, so it is no part of drawing a play).

### Deliberate changes

1. **Import rewrites** (one throwaway node script outside the repo, 191 rewrites in 65 files of both packages): `@gt/domain/<m>` ->
   `@pof-std/story-engine/<m>`; bare `@gt/domain` and `@gt/player` in prose -> `@pof-std/story-engine` /
   `@pof-std/story-player`. One comment by hand: `story-player/src/media.ts` named `@gt/ui` and Gravitone's boundary
   gate; it now says "no studio UI kit" and points at `standard/test/boundaries.test.ts`. No `@gt/` string is left in code:
   `grep -rn "@gt/" standard/packages` finds nothing (this file names them, as history).
2. **`Drift`** (`story-engine/src/game.ts`): `game.ts` imported the type from `./productionGraph.ts`. It is now defined
   in `game.ts` itself, the same shape (`identity` / `room` / `wardrobe`: `"holds" | "drifts"`, `reason`, `by`), and
   exported from there. The schema's `drift` object (`game.schema.ts`) was already local and is unchanged.
3. **The format key** (not in Gravitone):
   - `game.ts`: `DECISION_GAME_FORMAT = "pof.decision-game/1"`, type `DecisionGameFormat`, and `Game.format?` (optional
     in memory, so a game built in code - every test fixture - still types).
   - `game.schema.ts`: `gameSchema` gains `format: z.literal(DECISION_GAME_FORMAT).optional()`. `parseGame` now returns
     `GameRead = Result<Game> & { upgradedFrom?: "unversioned" }`: a document with no `format` key is accepted, its value
     carries `format: "pof.decision-game/1"`, and the result carries `upgradedFrom: "unversioned"` beside `ok`/`value`
     (the smallest shape that leaves every `r.ok` / `r.value` caller as it was). A document naming `format` with any
     other value (including `undefined` set in code) is refused before the schema runs, `invalid`, with the message
     `game: format: <value> is not a format this engine reads; it reads "pof.decision-game/1" (...)`.
   - Writers: `gameDocument(g)` (the game with `format` first), `gameJson(g)` (its file text) and `newGame(slug, title,
     at)` (an empty game) always emit the key. Gravitone's domain had no whole-game writer (its store in `lib/games`
     wrote the files), so these three are new.
   - Tests: `story-engine/test/gameFormat.test.ts` (new) holds the three cases (named v1, absent -> upgraded, other ->
     refused), the writers, and the night-clerk fixture read and walked to an ending with `startWalk` / `offered` /
     `choose` / `follow` from `gamePlay.ts`.
4. **The engine's index** (`story-engine/src/index.ts`, new): the format, `parseGame` and the writers, the main types,
   `validateGame`, the walk (`gamePlay.ts`) and the run (`gameRun.ts`). Both of those export `choose` and `back`; the index
   names them `chooseOnWalk` / `backOnWalk` and `choosePlay` / `backPlay`. Deep imports
   (`@pof-std/story-engine/<module>`) reach every module as before.
5. **The default frame** (`story-player`):
   - `GamePlayerProps.frame` is optional. Absent, `GamePlayer` draws `defaultFrame(faces, media)`
     (`src/components/DefaultFrame.tsx`); a host frame is called exactly as before.
   - `DefaultFrame.tsx` is the studio's `PlayFrame.tsx` in the player's conventions: plain class names in a shadow root
     of its own (`Shadow`), one string stylesheet (`frame.css.ts`), no CSS modules, no `@gt/ui`, no studio imports. The
     studio's design tokens are spelled as literals, the faces default to a system font stack, and a HUD's own faces come
     from the player's `faces` prop. HUD ornaments are resolved through the player's `media(blobSha, "ornament")` (the
     studio resolved them beforehand into `RoomHud.ornamentUrls`); a DRY stand-in is never drawn. The "no picture" chip's
     word is `FRAME_SAY.absent` in `src/words.ts` (the studio passed its own `absent` string; the prop is kept).
   - `frameLook.ts` is `_look/hud.ts`'s `hudVars` / `hudData` / `HUD_DEFAULT_SCALE` / `HUD_PORTRAIT_K`; `hudInForce` and
     `bareHud` (studio look-picking and door helpers) are not carried.
   - `Shadow.tsx` takes an optional `part`, set as `data-part` on its host.
   - `GamePlayer.tsx`, two steering fixes the default frame needs and a host frame does not notice:
     `pressable()` looks for buttons inside the `data-part="frame"` shadow root when there is one (else in the story
     layer, as before), so the first choice takes the focus and the arrows move among choices; and `onStoryClick` reads
     the pressed element off `e.nativeEvent.composedPath()[0]`, because React hears a click inside a shadow root twice -
     the second time with the host as `e.target` - and took the second as a press on the story (measured: with the old
     check, choosing a choice also completed the next screen's first line). For a frame in the light DOM
     `composedPath()[0]` is `e.target`.
   - `src/index.ts` (new): `GamePlayer`, `GamePlayerProps`, `warmWith`, `DefaultFrame`, `defaultFrame`, `FrameView`,
     `PlayFrame`, `Player`, `PlayerOptions`, `PlayerRun`, `browserStore`, `testStore`, `SaveStore`, `Sound`, `LiveSeam`,
     `WorldSeam`, `PaintSeam`, `MediaResolver`, `MediaKind`, `PlayerGame`, `PlayerScreen`, `DEVICES`, `Device`, `Faces`,
     `Form`.
   - `story-player/test/defaultFrame.test.tsx` (new, jsdom): `<GamePlayer>` on night-clerk with no `frame` - the first
     line is in the DOM, a choice is clicked, the story stands on the next screen's first line, still coming up; Enter
     takes the focused first choice; and a host frame is drawn instead of the default and takes its choice.
6. **Comments** naming the frame's new optionality (`components/frame.ts`) and the `@gt/` prose above.
7. **Per-package tsconfigs** keep Gravitone's strictness floor (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
   `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`) on top of the Standard's base, which has none
   of them. The copied code passes both.

8. **Since the copy** (2026-12-23, scope `standard-story-engine` in the git log): fixes made here and not in Gravitone,
   for whoever ports the next version over them. `Play.moves` and the save's optional `play.moves`; both replies of a
   checked choice in `gameFirst.ts`; the live world's `AheadBook`; one path for a click, a key and the clock on the ask;
   a hidden tab and a live talk hold what draws and counts the time; the default frame's scrolling choices; what is said
   aloud of the choices.

### Tests changed, dropped or skipped

| Test | What | Why |
|---|---|---|
| `story-engine/test/gameMechanics.test.ts` "reads a game with every new key back exactly" | input is now `{ ...MECHANICAL, format: DECISION_GAME_FORMAT }`, expected `{ ok: true, value: <the same> }` | the door now writes `format` into every value and marks an unversioned read; the exact round trip is kept, of a versioned document. The unversioned case is held in `gameFormat.test.ts`. |
| `story-engine/test/gameValidate.secrets.test.ts` | fixture path `../../../tests/fixtures/games/night-clerk/game.json` -> `../fixtures/night-clerk/game.json` | the fixture moved with the package |
| `story-player/test/store.test.ts` (6 tests) | **written anew** (8 tests, 2026-12-23) | the original imports `fake-indexeddb` (an in-memory IndexedDB), which the PoF root `node_modules` lacks; nothing was installed. The new one tests `src/state/store.ts` `browserStore` over `test/memoryIdb.ts`, a stand-in with only what that store uses. The original also covers `src/state/slots.ts` over IndexedDB; `packages/player/test/store.test.ts` can still take its place once `fake-indexeddb` is a dev dependency. |

No test was skipped (`it.skip`) and no assertion was loosened.
