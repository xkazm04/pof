import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Assign } from "@pof-std/story-engine/game";
import { heartFlagName } from "@pof-std/story-engine/gameHeart";
import { hereOf } from "@pof-std/story-engine/gamePlay";
import { reconcile } from "@pof-std/story-engine/gameReconcile";
import { back, choose, forward, startPlay, type Play } from "@pof-std/story-engine/gameRun";
import { parseGameSave } from "@pof-std/story-engine/gameSave.schema";

import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { PACE } from "../src/story.ts";
import { DATE_GAME as G } from "./dateGame.ts";

// WHAT A TALK MOVED, OVER BACK, FORWARD AND A RELOAD: her feelings are part of what the player saw, so retracing a step has
// to land on the flags it had. The saves in ./fixtures/saves.before-moves.json were written by the player of commit
// ea86216e8, before a save could say what a future talk moved: they still open, every one, with nothing told.

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-23T05:00:00.000Z") }));
afterEach(() => void vi.useRealTimers());

const interest = heartFlagName("mara", "interest");
const WARM: readonly Assign[] = [{ flag: interest, op: "add", value: 2 }];
const stood = (p: Play | undefined): readonly [string | undefined, unknown] => {
  const st = hereOf(p?.walk ?? []);
  return [st?.screen, st?.flags[interest]];
};
const talked = (): Play => {
  const p = startPlay(G);
  if (p === undefined) throw new Error("no start");
  return choose(G, choose(G, p, "in"), "stay", undefined, WARM);
};

describe("the moves of a talk, retraced", () => {
  it("come back with forward, on the step they were on", () => {
    const p = talked();
    expect(stood(p)).toEqual(["s-3", 4]);
    expect(forward(G, back(G, p)).walk).toEqual(p.walk);
  });

  it("are dropped with the future when another way is taken", () => {
    const other = choose(G, back(G, talked()), "leave");
    expect(stood(other)).toEqual(["s-9", 2]);
    expect(other).not.toHaveProperty("moves");
    expect(back(G, other)).not.toHaveProperty("moves");
  });

  it("cross a save and a reload with the future they belong to", async () => {
    const store = testStore();
    const p = new Player({ game: G, store });
    await p.start();
    p.place(talked());
    p.back();
    await p.quickSave();
    const saved = p.snapshot().saves.find((s) => s.slot === "quick-1");
    const door = parseGameSave(JSON.parse(JSON.stringify(saved)));
    expect(door.ok).toBe(true);

    const again = new Player({ game: G, store });
    await again.start();
    again.takeItem("load", "quick-1");
    again.forward();
    expect(stood(again.snapshot().play)).toEqual(["s-3", 4]);
  });

  it("ride again when the same choice is pressed instead of forward", async () => {
    const p = new Player({ game: G, store: testStore() });
    await p.start();
    p.place(talked());
    p.back();
    await vi.advanceTimersByTimeAsync(PACE.choice);
    p.choose("stay");
    expect(stood(p.snapshot().play)).toEqual(["s-3", 4]);
  });

  it("open the ways after them: a gate her warmth holds open is not told as closed", () => {
    const gated = { ...G, screens: G.screens.map((s) => (s.id === "s-3" ? { ...s, choices: s.choices.map((c) => (c.id === "yes" ? { ...c, when: { flag: interest, op: "gt" as const, value: 3 } } : c)) } : s)) };
    const p = back(gated, back(gated, choose(gated, talked(), "yes")));
    const at = G.updatedAt;
    const r = reconcile({ v: 1, slug: G.slug, rev: at, slot: "1", at, playMs: 0, screenId: "s-2", play: { walk: p.walk, future: p.future, moves: p.moves ?? {} } }, gated);
    expect(r).toMatchObject({ changes: [], play: { future: ["stay", "yes"] } });
  });
});

describe("a save made before this", () => {
  const file = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/saves.before-moves.json", import.meta.url)), "utf8")) as { readonly saves: readonly unknown[] };

  it("opens through the door as it was written, and loads with nothing told", () => {
    expect(file.saves).toHaveLength(5);
    for (const raw of file.saves) {
      const r = parseGameSave(raw);
      if (!r.ok) throw new Error(r.error.message);
      expect(r.value).toEqual(raw);
      const back = reconcile(r.value, G);
      expect(back.changes).toEqual([]);
      expect(back.play.walk).toEqual(r.value.play.walk);
      expect(back.play.future).toEqual(r.value.play.future);
    }
  });

  it("comes in as a file, and its future is still walked", async () => {
    const p = new Player({ game: G, store: testStore() });
    await p.start();
    await p.fileIn(JSON.stringify(file));
    expect(p.snapshot().trouble).toBeUndefined();
    p.takeItem("load", "quick-2");
    p.forward();
    p.forward();
    expect(stood(p.snapshot().play)[0]).toBe("s-3");
  });
});
