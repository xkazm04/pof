import { describe, expect, it } from "vitest";

import { choose, startPlay } from "@pof-std/story-engine/gameRun";

import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { DATE_GAME } from "./dateGame.ts";

// AN ENDING OF A HEART GAME IS MET AS ITS CARD COMES UP (src/date/DateLayer.tsx draws every line of it at once, and no press
// tells them one by one), however many lines it has.

const G = { ...DATE_GAME, screens: DATE_GAME.screens.map((s) => (s.id === "s-9" ? { ...s, lines: [...s.lines, { id: "n2", roleId: "mara", text: "The lamp goes out.", takes: [] }] } : s)) };

describe("an ending of two lines", () => {
  it("is met, and both its lines read, on arrival", async () => {
    const start = startPlay(G);
    if (start === undefined) throw new Error("no start");
    const p = new Player({ game: G, store: testStore() });
    await p.start();
    p.place(choose(G, choose(G, start, "in"), "leave"));
    expect(p.snapshot().profile.endings).toEqual(["s-9"]);
    expect(p.snapshot().profile.lines.filter((l) => l.startsWith("s-9/"))).toHaveLength(2);
  });

  it("is met at its last line in a game with no heart", async () => {
    const { heart: _h, ...mechanics } = G.mechanics ?? {};
    const plain = { ...G, mechanics };
    const start = startPlay(plain);
    if (start === undefined) throw new Error("no start");
    const p = new Player({ game: plain, store: testStore() });
    await p.start();
    p.place(choose(plain, choose(plain, start, "in"), "leave"));
    expect(p.snapshot().profile.endings).toEqual([]);
    p.press();
    expect(p.snapshot().profile.endings).toEqual(["s-9"]);
  });
});
