import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseGameSave } from "@pof-std/story-engine/gameSave.schema";

import { standing } from "../src/game.ts";
import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { Waits } from "../src/state/waits.ts";
import { PACE } from "../src/story.ts";
import { GAME } from "./fixtureGame.ts";

// A CLOCK SET BACK WHILE THE STORY IS TOLD (a device that syncs, a player who changes it): nothing is shut, nothing is made
// longer, and no save says less than no time at all, which the save's door refuses.

const HOUR = 3_600_000;
let clock = 0;
beforeEach(() => {
  vi.useFakeTimers();
  clock = Date.parse("2026-12-23T10:00:00.000Z");
});
afterEach(() => void vi.useRealTimers());

describe("a clock set back an hour", () => {
  it("writes a save that opens again", async () => {
    const p = new Player({ game: GAME, store: testStore(), now: () => clock });
    await p.start();
    p.takeItem("title", "new");
    clock += 1000;
    clock -= HOUR;
    await p.quickSave();
    const saved = p.snapshot().saves.find((s) => s.slot === "quick-1");
    expect(saved?.playMs).toBeGreaterThanOrEqual(0);
    expect(parseGameSave(saved).ok).toBe(true);
  });

  it("does not shut the choices until it has caught up", async () => {
    const p = new Player({ game: GAME, store: testStore(), now: () => clock });
    await p.start();
    p.takeItem("title", "new");
    for (let i = 0; i < 4; i++) p.press();
    clock -= HOUR;
    p.choose("wait");
    expect(standing(GAME, p.snapshot().play)?.screen.id).toBe("s-102");
  });

  it("does not give a wait an hour more", () => {
    const w = new Waits(() => clock);
    const fn = vi.fn();
    w.run(true);
    w.after("timer", 5000, fn);
    clock -= HOUR;
    w.run(false);
    w.run(true);
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
