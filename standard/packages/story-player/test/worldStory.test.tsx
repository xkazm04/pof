// @vitest-environment jsdom
import { act } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { choose, startPlay, type Play } from "@pof-std/story-engine/gameRun";
import type { LiveRun } from "@pof-std/story-engine/gameWorld";

import { aheadKey } from "../src/world/divert.ts";
import type { WorldSeam } from "../src/world/seam.ts";
import { AT, DATE_GAME as G, LIVE_1 } from "./dateGame.ts";
import { usePage } from "./page.ts";

// WHAT IS WRITTEN AHEAD BELONGS TO ONE STORY (src/world/World.tsx): a new game is asked about from its first step again, and
// an answer that comes after the story it was for was left does not bring that story's run back.

// The player loads this part when a game asks for it; loaded here first, so a busy machine is not taken for a silent seam.
beforeAll(async () => void (await import("../src/world/World.tsx")));

const page = usePage();
const run = (id: string): LiveRun => ({ id, slug: G.slug, rev: AT, at: AT, screens: [LIVE_1], pictures: {}, paints: 0 });
type Answer = Awaited<ReturnType<WorldSeam>>;

describe("the live world over two stories", () => {
  it("asks for a scene again when a new game begins", async () => {
    const world = vi.fn<WorldSeam>(async () => ({ run: run("r-first1"), next: LIVE_1 }));
    const { mount, settle } = page();
    const p = await mount(G, { props: { world } });
    await settle();
    expect(world).toHaveBeenCalledTimes(1);
    act(() => p.press());
    await settle();
    expect(world).toHaveBeenCalledTimes(1);
    act(() => p.newGame());
    await settle();
    expect(world).toHaveBeenCalledTimes(2);
    expect(world.mock.calls[1]?.[0]).not.toHaveProperty("runId");
  });

  it("lets go of an answer for a story that was left", async () => {
    const late: ((a: Answer) => void)[] = [];
    const world = vi.fn<WorldSeam>(async () => await new Promise<Answer>((done) => void late.push(done)));
    const { mount, settle } = page();
    const p = await mount(G, { props: { world } });
    await settle();
    act(() => p.newGame());
    await settle();
    late[0]?.({ run: run("r-first1"), next: LIVE_1 });
    await settle();
    expect(p.runId).toBeUndefined();
    late[1]?.({ run: run("r-second"), next: LIVE_1 });
    await settle();
    expect(p.runId).toBe("r-second");
  });

  it("is written for the way that was taken, not for the screen alone", () => {
    const g = { ...G, screens: G.screens.map((s) => (s.id === "s-2" ? { ...s, choices: [...s.choices, { id: "linger", label: "Linger", to: "s-3" }] } : s)) };
    const p = startPlay(g);
    if (p === undefined) throw new Error("no start");
    const by = (id: string): Play => choose(g, choose(g, p, "in"), id);
    expect(aheadKey(by("stay").walk)).not.toBe(aheadKey(by("linger").walk));
    expect(aheadKey(by("stay").walk)).toBe(aheadKey(by("stay").walk));
  });
});
