import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { choose, startPlay, type Play } from "@pof-std/story-engine/gameRun";
import type { LiveRun } from "@pof-std/story-engine/gameWorld";
import { hereOf } from "@pof-std/story-engine/gamePlay";

import { Player } from "../src/player.ts";
import { pageView } from "../src/shell/pages.ts";
import { testStore, type SaveStore } from "../src/state/store.ts";
import { divert } from "../src/world/divert.ts";
import { AT, DATE_GAME as G, LIVE_1, SHA } from "./dateGame.ts";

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
    let offline = true;
    const runs = (): Promise<LiveRun> => (offline ? Promise.reject(new Error("offline")) : Promise.resolve(RUN));
    const p = new Player({ game: G, store, runs });
    await p.start();
    p.takeItem("load", "quick-1");
    await vi.advanceTimersByTimeAsync(0);
    expect([where(p), p.page, p.snapshot().told]).toEqual([undefined, "title", undefined]);
    expect(p.snapshot().trouble).toMatch(/could not be read just now/);
    offline = false;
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

describe("a save in a live scene, on the pages that list it", () => {
  const look = (p: Player, page: "title" | "load"): readonly string[] => pageView(page, { ...p.snapshot(), media: () => undefined }).items.filter((x) => x.id === "continue" || x.id === "quick-1").map((x) => x.note ?? "");
  const labels = (p: Player): readonly string[] => pageView("load", { ...p.snapshot(), media: () => undefined }).items.filter((x) => x.id === "quick-1").map((x) => x.label);

  it("goes by the live scene's own name once its run is read", async () => {
    const p = new Player({ game: G, store: await kept(), runs: () => Promise.resolve(RUN) });
    await p.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(labels(p)).toEqual(["The second hand"]);
    expect(look(p, "title")).toEqual(["The second hand"]);
    // It has no picture of its own yet: its place stands in, as it does on the glass.
    const { items } = pageView("load", { ...p.snapshot(), media: (sha) => sha });
    expect(items.find((x) => x.id === "quick-1")?.pic).toBe(SHA("e"));
  });

  it("is not named after a scene of another run that is played now", async () => {
    const OTHER: LiveRun = { ...RUN, id: "r-other1", screens: [{ ...LIVE_1, title: "A scene of another run" }] };
    const p = new Player({ game: G, store: await kept(), runs: () => Promise.resolve(RUN) });
    await p.start();
    await vi.advanceTimersByTimeAsync(0);
    p.setRun(OTHER);
    expect(labels(p)).toEqual(["The second hand"]);
  });

  it("is listed as before while its run cannot be read, and nothing is said about it", async () => {
    const p = new Player({ game: G, store: await kept(), runs: () => Promise.reject(new Error("offline")) });
    await p.start();
    await vi.advanceTimersByTimeAsync(0);
    expect([labels(p), p.snapshot().trouble]).toEqual([["First sight"], undefined]);
  });
});
