import { describe, expect, it } from "vitest";

import { hereOf } from "@pof-std/story-engine/gamePlay";
import { choose, startPlay } from "@pof-std/story-engine/gameRun";

import { divert } from "../src/world/divert.ts";
import { DATE_GAME, LIVE_1 } from "./dateGame.ts";

// A CHECKED CHOICE IN A LIVE WORLD: a failed roll that lands on the scene written ahead has still failed.

const G = {
  ...DATE_GAME,
  flags: [{ name: "nerve", type: "int" as const, initial: 2 }],
  mechanics: { checks: { dice: "d20" as const, odds: "hidden" as const, bands: [] } },
  screens: [...DATE_GAME.screens.map((s) => (s.id === "s-1" ? { ...s, choices: [{ id: "lie", label: "Lie", to: "s-2", sets: [{ flag: "nerve", op: "add" as const, value: 1 }], check: { target: 12, fail: { to: "s-3", sets: [{ flag: "nerve", op: "add" as const, value: -1 }] } } }] } : s)), LIVE_1],
};

describe("a roll on the way to a scene written ahead", () => {
  it.each([[true, 3], [false, 1]])("writes what its outcome writes (ok: %s)", (ok, nerve) => {
    const from = startPlay(G);
    if (from === undefined) throw new Error("no start");
    const next = choose(G, from, "lie", { value: 10, ok });
    expect(hereOf(next.walk)?.flags["nerve"]).toBe(nerve);
    const to = divert(G, from, next, "l-1", "lie");
    expect(hereOf(to.walk)).toMatchObject({ screen: "l-1", flags: { nerve }, via: { roll: { ok } } });
  });
});
