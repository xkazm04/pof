// @pof-std/story-player - the public surface: the player object and the component that draws it, the seams a host may hand
// it (a live moment's model turn, the live world, the late paint), where media is, the game shape it plays, and the frame a
// host may bring instead of the default one.

export { GamePlayer, warmWith, type GamePlayerProps } from "./components/GamePlayer.tsx";
export { DefaultFrame, defaultFrame } from "./components/DefaultFrame.tsx";
export type { FrameView, PlayFrame } from "./components/frame.ts";
export { Player, type PlayerOptions, type PlayerRun } from "./player.ts";
export { browserStore, testStore, type SaveStore } from "./state/store.ts";
export type { Sound } from "./state/state.ts";
export type { LiveSeam } from "./live/seam.ts";
export type { PaintSeam, WorldSeam } from "./world/seam.ts";
export type { MediaKind, MediaResolver } from "./media.ts";
export type { PlayerGame, PlayerScreen } from "./game.ts";
export { DEVICES, type Device, type Faces, type Form } from "./shell/skin.ts";
