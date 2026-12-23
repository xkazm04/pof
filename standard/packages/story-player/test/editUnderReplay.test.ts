import { describe, expect, it } from "vitest";

import { choose, startPlay } from "@pof-std/story-engine/gameRun";

import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { GAME } from "./fixtureGame.ts";

// THE STORY EDITED WHILE A SCENE IS PLAYED AGAIN (src/player.ts setGame): the player's own story, held aside, is read against
// the edited game too, and is the one that stands when the scene is over.

const start = startPlay(GAME);
if (start === undefined) throw new Error("no start");
const without = (id: string) => ({ ...GAME, updatedAt: "2026-12-23T10:00:00.000Z", screens: GAME.screens.filter((s) => s.id !== id) });
async function replaying(): Promise<Player> {
  const p = new Player({ game: GAME, store: testStore() });
  await p.start();
  p.place(choose(GAME, start as NonNullable<typeof start>, "run"));
  p.open("menu");
  p.open("gallery");
  p.takeItem("gallery", "s-101");
  expect(p.snapshot().replay).toBe(true);
  return p;
}
const walked = (p: Player): readonly string[] => (p.snapshot().play?.walk ?? []).map((s) => s.screen);

describe("an edit under a scene played again", () => {
  it("leaves the player's story at the last scene that is still there", async () => {
    const p = await replaying();
    p.setGame({ ...without("s-102"), start: "s-101" });
    p.close();
    expect(p.snapshot().replay).toBe(false);
    expect(walked(p)).toEqual(["s-101"]);
    expect(p.snapshot().play?.line).toBe(2);
  });

  it("closes the scene when it is the one that was taken out", async () => {
    const p = new Player({ game: GAME, store: testStore() });
    await p.start();
    p.place(start as NonNullable<typeof start>);
    p.open("gallery");
    p.takeItem("gallery", "s-103");
    p.setGame(without("s-103"));
    expect(p.snapshot().replay).toBe(false);
    expect([walked(p), p.page]).toEqual([["s-101"], "gallery"]);
  });
});
