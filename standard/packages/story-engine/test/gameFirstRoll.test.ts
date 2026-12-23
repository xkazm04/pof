import { describe, expect, it } from "vitest";

import type { Choice, Game } from "../src/game.ts";
import { edgesOf, firstChanges } from "../src/gameFirst.ts";
import { CLEAN, screen } from "./fixtures/game.clean.ts";

// A CHOICE THAT ROLLS HAS TWO REPLIES, and a change to the failed one is a change a player hears (src/gameFirst.ts).

const lie = (fail: string): Choice => ({ id: "lie", label: "Lie", to: "s-2", check: { target: 12, fail: { to: fail } } });
const line = (text: string) => [{ id: "l1", roleId: "ada", text, takes: [] }];
const end = { kind: "good" as const, name: "End" };
const { start: _s, ...rest } = CLEAN;
const game = (fail: string, caught = "You are caught."): Game => ({
  ...rest,
  start: "s-1",
  flags: [],
  mechanics: { checks: { dice: "d20", odds: "hidden", bands: [] } },
  screens: [
    screen("s-1", [lie(fail)], { lines: line("Well?") }),
    screen("s-2", [], { lines: line("They believe you."), ending: end }),
    screen("s-3", [], { lines: line(caught), ending: end }),
    screen("s-4", [], { lines: line("They laugh."), ending: end }),
  ],
});

describe("the first change past a roll", () => {
  it("reads the failed reply where the success is the same", () => {
    expect(firstChanges(game("s-3"), game("s-4"))).toMatchObject([{ choiceId: "lie", same: false, failed: true, before: { at: "s-3/l1", text: "You are caught." }, after: { at: "s-4/l1", text: "They laugh." } }]);
  });
  it("follows the failed way into a screen that was rewritten", () => {
    const after = game("s-3", "Hands where I can see them.");
    expect(edgesOf(game("s-3"), after)).toEqual([{ screenId: "s-1", choiceId: "lie" }]);
    expect(firstChanges(game("s-3"), after)).toMatchObject([{ failed: true, after: { text: "Hands where I can see them." } }]);
  });
  it("says the same where neither changed, and names no roll", () => {
    const [c] = firstChanges(game("s-3"), { ...game("s-3"), screens: game("s-3").screens.map((s) => (s.id === "s-1" ? { ...s, choices: [{ ...lie("s-3"), label: "Lie to them" }] } : s)) });
    expect(c).toMatchObject({ same: true });
    expect(c).not.toHaveProperty("failed");
  });
});
