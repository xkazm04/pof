import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { hereOf } from "@pof-std/story-engine/gamePlay";
import type { GameSave } from "@pof-std/story-engine/gameSave";
import { parseGameSave } from "@pof-std/story-engine/gameSave.schema";
import type { LiveRun } from "@pof-std/story-engine/gameWorld";

import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { PACE } from "../src/story.ts";
import { AheadBook } from "../src/world/divert.ts";
import { AT, DATE_GAME, LIVE_1 } from "./dateGame.ts";

// BACK, FORWARD AND SKIP IN A LIVE WORLD: a step taken again lands where it landed, whatever was written since; skip goes on by
// the same word as a press.

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-23T05:00:00.000Z") }));
afterEach(() => void vi.useRealTimers());

const RUN: LiveRun = { id: "r-abc123", slug: DATE_GAME.slug, rev: AT, at: AT, screens: [LIVE_1], pictures: {}, paints: 0 };
const walked = (p: Player): readonly string[] => (p.snapshot().play?.walk ?? []).map((s) => s.screen);

async function told(game = DATE_GAME): Promise<{ readonly p: Player; readonly book: AheadBook }> {
  const p = new Player({ game, store: testStore() });
  await p.start();
  p.takeItem("title", "new");
  p.setRun(RUN);
  const book = new AheadBook();
  p.setLanding((from, next, choiceId, moves) => book.settle(p.snapshot().game, from, next, choiceId, moves));
  return { p, book };
}
const on = async (p: Player, id: string): Promise<void> => {
  for (let i = 0; i < 4; i++) p.press();
  await vi.advanceTimersByTimeAsync(PACE.choice);
  p.choose(id);
};
const written = (p: Player, book: AheadBook): void => book.put((p.snapshot().play?.walk ?? []).slice(0, 1), "l-1");

describe("a step taken again in a live world", () => {
  it("lands on the live scene it landed on, and keeps what lies past it", async () => {
    const { p, book } = await told();
    written(p, book);
    await on(p, "in");
    await on(p, "words");
    expect(walked(p)).toEqual(["s-1", "l-1", "s-2"]);
    while (walked(p).length > 1) p.back();
    p.forward();
    expect(walked(p)).toEqual(["s-1", "l-1"]);
    for (let i = 0; i < 3; i++) p.forward();
    expect(walked(p)).toEqual(["s-1", "l-1", "s-2"]);
  });

  it("lands on the written screen where the scene came too late", async () => {
    const { p, book } = await told();
    await on(p, "in");
    expect(walked(p)).toEqual(["s-1", "s-2"]);
    written(p, book);
    p.back();
    p.forward();
    expect(walked(p)).toEqual(["s-1", "s-2"]);
  });
});

describe("a story stepped back over a live scene, saved and opened again", () => {
  /** Back to the first scene from past a live one, saved, and opened by a player with a book of its own. */
  async function reopened(change: (play: GameSave["play"]) => GameSave["play"] = (x) => x, run: LiveRun | null = RUN): Promise<Player> {
    const { p, book } = await told();
    written(p, book);
    await on(p, "in");
    await on(p, "words");
    while (walked(p).length > 1) p.back();
    await p.quickSave();
    const save = p.snapshot().saves.find((s) => s.slot === "quick-1");
    if (save === undefined) throw new Error("no save");
    const door = parseGameSave(JSON.parse(JSON.stringify({ ...save, play: change(save.play) })));
    if (!door.ok) throw new Error(door.error.message);
    const store = testStore();
    await store.putSaves([door.value]);
    const again = new Player({ game: DATE_GAME, store, runs: () => Promise.resolve(run ?? undefined) });
    await again.start();
    const fresh = new AheadBook();
    again.setLanding((from, next, choiceId, moves) => fresh.settle(again.snapshot().game, from, next, choiceId, moves));
    again.takeItem("load", "quick-1");
    await vi.advanceTimersByTimeAsync(0);
    return again;
  }

  it("goes forward over the live scene to where it had come", async () => {
    const p = await reopened();
    expect(p.snapshot().told).toBeUndefined();
    p.forward();
    expect(walked(p)).toEqual(["s-1", "l-1"]);
    for (let i = 0; i < 3; i++) p.forward();
    expect(walked(p)).toEqual(["s-1", "l-1", "s-2"]);
  });

  it("goes the written way where the save does not say, as every save before this one", async () => {
    const p = await reopened(({ lands: _lands, ...play }) => play);
    p.forward();
    expect(walked(p)).toEqual(["s-1", "s-2"]);
  });

  it("goes the written way when the run is gone", async () => {
    const p = await reopened((x) => x, null);
    expect(p.snapshot().play).not.toHaveProperty("lands");
    p.forward();
    expect(walked(p)).toEqual(["s-1", "s-2"]);
  });
});

describe("skip in a live world", () => {
  it("goes on to the scene written ahead", async () => {
    const routed = { ...DATE_GAME, screens: DATE_GAME.screens.map((s) => (s.id === "s-1" ? { ...s, choices: [], next: [{ id: "r1", to: "s-2" }] } : s)) };
    const { p, book } = await told(routed);
    written(p, book);
    p.skip();
    await vi.advanceTimersByTimeAsync(PACE.skip * 3);
    expect(hereOf(p.snapshot().play?.walk ?? [])?.screen).toBe("l-1");
  });
});
