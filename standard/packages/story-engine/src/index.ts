// @pof-std/story-engine - the stable surface. Every module is also reachable by deep import,
// `@pof-std/story-engine/<module>` (Gravitone's style: `@pof-std/story-engine/gamePlay`); this index names the part a
// host needs to read, check and walk a game, with no name used twice. The walk (./gamePlay.ts) and the run (./gameRun.ts)
// both have `choose` and `back`; here they are `chooseOnWalk` / `backOnWalk` and `choosePlay` / `backPlay`.

export {
  DECISION_GAME_FORMAT,
  NARRATOR,
  type Choice,
  type DecisionGameFormat,
  type Ending,
  type EndingKind,
  type Flag,
  type Game,
  type GameTest,
  type Line,
  type Location,
  type Role,
  type Route,
  type Screen,
} from "./game.ts";
export { gameDocument, gameJson, gameSchema, newGame, parseGame, type GameRead } from "./game.schema.ts";
export { AppError, err, isAppError, ok, type AppErrorCode, type Result } from "./errors.ts";
export { validateGame, FINDING_KINDS, WARNING_KINDS, type Finding, type FindingKind } from "./gameValidate.ts";
export {
  back as backOnWalk,
  choose as chooseOnWalk,
  follow,
  hereOf,
  initialFlags,
  offered,
  rulesOf,
  startWalk,
  takenOn,
  type FlagState,
  type Roll,
  type Step,
  type Walk,
} from "./gamePlay.ts";
export { advance, back as backPlay, choose as choosePlay, forward, historyOf, startPlay, type Play, type RunGame } from "./gameRun.ts";
export { playTest, type WalkResult } from "./gameWalk.ts";
