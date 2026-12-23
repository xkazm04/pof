import { describe, expect, it, vi } from "vitest";

import { err } from "@pof-std/story-engine/errors";

import { Player } from "../src/player.ts";
import { testStore, type SaveStore } from "../src/state/store.ts";
import { GAME } from "./fixtureGame.ts";

// WHAT THE PLAYER ASKED TO KEEP IS KEPT, by a store that refuses a part (src/state/keeper.ts).

const slots = (p: Player): readonly string[] => p.snapshot().saves.map((s) => s.slot).sort();

describe("a record of what was seen that cannot be written", () => {
  it("does not cost the player the save", async () => {
    const inner = testStore();
    const newer = err("invalid", "what was seen is from a newer version of the game");
    const store: SaveStore = { ...inner, putSaves: vi.fn((s, seen) => (seen === undefined ? inner.putSaves(s) : Promise.resolve(newer))), mergeProfile: () => Promise.resolve(newer) };
    const p = new Player({ game: GAME, store });
    await p.start();
    p.takeItem("title", "new");
    p.press();
    p.press();
    await p.settled();
    expect(slots(p)).toEqual(["auto-1"]);
    const kept = await inner.read(GAME.slug);
    expect(kept.ok && kept.value.saves.map((s) => s.slot)).toEqual(["auto-1"]);
    expect(p.snapshot().trouble).toContain("newer version");
  });
});
