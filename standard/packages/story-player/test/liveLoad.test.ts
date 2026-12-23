import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { choose, startPlay, type Play } from "@pof-std/story-engine/gameRun";
import type { LiveRun } from "@pof-std/story-engine/gameWorld";
import { hereOf } from "@pof-std/story-engine/gamePlay";

import { Player } from "../src/player.ts";
import { testStore, type SaveStore } from "../src/state/store.ts";
import { divert } from "../src/world/divert.ts";
import { AT, DATE_GAME as G, LIVE_1 } from "./dateGame.ts";

// A SAVE THAT STANDS IN A LIVE SCENE, WHEN ITS SCENES CANNOT BE READ (src/player.ts bring): read without them it would be cut,
// and the next autosave written over it. It is left as it was, and the player is told.

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-23T05:00:00.000Z") }));
afterEach(() => void vi.useRealTimers());

const RUN: LiveRun = { id: "r-abc123", slug: G.slug, rev: AT, at: AT, screens: [LIVE_1], pictures: {}, paints: 0 };
const begin = (): Play => {
  const p = startPlay(G);
  if (p === undefined) throw new Error("no start");
  return p;
};
async function kept(): Promise<SaveStore> {
  const store = testStore();
  const p = new Player({ game: G, store });
  await p.start();
  p.setRun(RUN);
  const g = { ...G, screens: [...G.screens, LIVE_1] };
  p.place(divert(g, begin(), choose(g, begin(), "in"), "l-1", "in"));
  await p.quickSave();
  return store;
}
const where = (p: Player): string | undefined => hereOf(p.snapshot().play?.walk ?? [])?.screen;

describe("a save whose live scenes cannot be read", () => {
  it("is left as it is, and the player is told to try again", async () => {
    const store = await kept();
    const runs = vi.fn<(id: string) => Promise<LiveRun | undefined>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(RUN);
    const p = new Player({ game: G, store, runs });
    await p.start();
    p.takeItem("load", "quick-1");
    await vi.advanceTimersByTimeAsync(0);
    expect([where(p), p.page, p.snapshot().told]).toEqual([undefined, "title", undefined]);
    expect(p.snapshot().trouble).toMatch(/could not be read just now/);
    p.takeItem("load", "quick-1");
    await vi.advanceTimersByTimeAsync(0);
    expect(where(p)).toBe("l-1");
  });

  it("does not take over a story begun while it was being read", async () => {
    const store = await kept();
    let answer: (r: LiveRun) => void = () => undefined;
    const p = new Player({ game: G, store, runs: () => new Promise((done) => void (answer = done)) });
    await p.start();
    p.takeItem("load", "quick-1");
    p.newGame();
    answer(RUN);
    await vi.advanceTimersByTimeAsync(0);
    expect([where(p), p.runId]).toEqual(["s-1", undefined]);
  });
});
