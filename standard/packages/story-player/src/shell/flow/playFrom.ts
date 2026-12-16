import type { FlagState } from "@pof-std/story-engine/gameExpr";
import { reachTo } from "@pof-std/story-engine/gameReach";
import { arrive, type Play } from "@pof-std/story-engine/gameRun";

import { screenOf, type PlayerGame } from "../../game.ts";

// PLAY FROM HERE (spark game-mechanics WP-3), pure: a play that stands on a seen screen with flags a player could hold there,
// from @pof-std/story-engine/gameReach. The walk is that one step and no more: the road the search found runs through screens this
// player may never have seen, and a history page would name them.

/** The flags of the fewest steps to `screenId`; absent where no play-through reaches it, or the search gave up. */
export function playFromFlags(g: PlayerGame, screenId: string): FlagState | undefined {
  return reachTo(g, screenId)?.flags ?? undefined;
}

/** A play standing on `screenId` with reachable flags; absent for a screen the game lacks or no play reaches. */
export function playFrom(g: PlayerGame, screenId: string): Play | undefined {
  if (screenOf(g, screenId) === undefined) return undefined;
  const flags = playFromFlags(g, screenId);
  return flags === undefined ? undefined : arrive([{ screen: screenId, flags }]);
}
