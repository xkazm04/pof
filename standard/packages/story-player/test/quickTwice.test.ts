import { describe, expect, it } from "vitest";

import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { GAME } from "./fixtureGame.ts";

// WHAT THE PLAYER ASKED TO KEEP IS KEPT, by a store that is slow (src/player.ts quickSave).

const slots = (p: Player): readonly string[] => p.snapshot().saves.map((s) => s.slot).sort();

describe("two quick saves in a row", () => {
  it("are two saves, though the first is still on its way", async () => {
    const p = new Player({ game: GAME, store: testStore() });
    await p.start();
    p.takeItem("title", "new");
    await Promise.all([p.quickSave(), p.quickSave()]);
    expect(slots(p)).toEqual(["quick-1", "quick-2"]);
  });
});
