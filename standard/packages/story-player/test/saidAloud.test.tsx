// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

import { choose, startPlay, type Play } from "@pof-std/story-engine/gameRun";

import type { LiveSeam } from "../src/live/seam.ts";
import { DATE_GAME } from "./dateGame.ts";
import { GAME } from "./fixtureGame.ts";
import { frameOf, heard, usePage } from "./page.ts";

// WHAT A SCREEN READER IS TOLD (src/components/GamePlayer.tsx `said`): what the frame draws of the choices, and no choice that
// is not up.

const page = usePage();
const from = (g: typeof GAME, ...ways: readonly string[]): Play => {
  const p = startPlay(g);
  if (p === undefined) throw new Error("no start");
  const at = ways.reduce((q, w) => choose(g, q, w), p);
  return { ...at, line: 9 };
};

describe("the choices, said aloud", () => {
  it("say a shut one is shut and why, and the time there is", async () => {
    const g = { ...GAME, screens: GAME.screens.map((s) => (s.id === "s-102" ? { ...s, choices: s.choices.map((c) => (c.id === "slip" ? { ...c, when: { flag: "brave", op: "eq" as const, value: true }, closedNote: "You are not fast enough." } : c)) } : s)) };
    const { mount, host } = page();
    await mount(g, { at: { ...from(g, "wait"), line: 1 } });
    expect(heard(host)).toBe("Locked: Slip through, You are not fast enough. 1 Stay. Time left: 5 seconds.");
  });

  it("are not said while a talk stands where they would", async () => {
    const live = vi.fn<LiveSeam>(async () => await new Promise(() => undefined));
    const { mount, host } = page();
    const p = await mount(DATE_GAME, { props: { live } });
    act(() => p.retry(choose(DATE_GAME, startPlay(DATE_GAME) as Play, "in")));
    expect(heard(host)).toBe("");
  });

  it("say, and show, that a screen has no way on", async () => {
    const g = { ...GAME, screens: GAME.screens.map((s) => (s.id === "s-102" ? { id: s.id, title: s.title, happens: s.happens, locationId: s.locationId, roleIds: s.roleIds, lines: s.lines, choices: [] } : s)) };
    const { mount, host } = page();
    await mount(g, { at: { ...from(g, "wait"), line: 1 } });
    expect(heard(host)).toBe("There is no way on from here.");
    expect(frameOf(host).querySelector(".end")?.textContent).toContain("There is no way on from here.");
  });
});
