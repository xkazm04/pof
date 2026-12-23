// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

import { choose, startPlay } from "@pof-std/story-engine/gameRun";

import type { LiveSeam } from "../src/live/seam.ts";
import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { DATE_GAME } from "./dateGame.ts";
import { at, usePage } from "./page.ts";

// A TIMED CHOICE UNDER A LIVE TALK: its time counts from the choices appearing (the format's own words), and while the talk is
// up they have not appeared.

const G = { ...DATE_GAME, screens: DATE_GAME.screens.map((s) => (s.id === "s-2" ? { ...s, timer: { seconds: 5, choiceId: "leave" } } : s)) };
const start = startPlay(G);
if (start === undefined) throw new Error("no start");
const second = choose(G, start, "in");
const page = usePage();

describe("the time of a choice", () => {
  it("waits for the talk over it to end, and is all there then", async () => {
    vi.useFakeTimers();
    try {
      const p = new Player({ game: G, store: testStore() });
      await p.start();
      p.place(second);
      p.talk(true);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(at(p)).toBe("s-2/rest");
      p.talk(false);
      await vi.advanceTimersByTimeAsync(4_900);
      expect(at(p)).toBe("s-2/rest");
      await vi.advanceTimersByTimeAsync(200);
      expect(at(p)).toBe("s-9/n");
    } finally {
      vi.useRealTimers();
    }
  });

  it("is held by the page while a talk stands there", async () => {
    const live = vi.fn<LiveSeam>(async () => await new Promise(() => undefined));
    const quick = { ...G, screens: G.screens.map((s) => (s.id === "s-2" ? { ...s, timer: { seconds: 1, choiceId: "leave" } } : s)) };
    const { mount, settle } = page();
    const p = await mount(quick, { props: { live } });
    act(() => p.retry(second));
    await new Promise((done) => setTimeout(done, 1300));
    await settle();
    expect(at(p)).toBe("s-2/rest");
  });
});
