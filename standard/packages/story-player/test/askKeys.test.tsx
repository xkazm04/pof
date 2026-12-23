// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { heartFlagName } from "@pof-std/story-engine/gameHeart";
import { choose, startPlay, type Play } from "@pof-std/story-engine/gameRun";

import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { PACE } from "../src/story.ts";
import { DATE_GAME as G } from "./dateGame.ts";
import { at, frameOf, usePage } from "./page.ts";

// THE ASK, BY THE KEYBOARD: only the engine's verdict is offered (../src/date/said.ts), and a number key takes what is offered
// by the same path a click does. Mara says yes when her interest is over three; it starts at two.

const page = usePage();
const start = startPlay(G);
if (start === undefined) throw new Error("no start");
const ask = (moved: number): Play => choose(G, choose(G, start, "in"), "stay", undefined, moved === 0 ? undefined : [{ flag: heartFlagName("mara", "interest"), op: "add", value: moved }]);

describe("a number key on the ask", () => {
  it("takes the verdict that is up, and never the other answer", async () => {
    const { mount, host, key, later } = page();
    const p = await mount(G, { at: ask(0) });
    later(PACE.choice);
    expect([...frameOf(host).querySelectorAll("button[data-choice]")].map((b) => b.getAttribute("data-choice"))).toEqual(["no"]);
    key("1");
    expect(at(p)).toBe("s-3/rest");
    key("2");
    expect(at(p)).toBe("s-9/n");
  });

  it("is her yes where she says yes", async () => {
    const { mount, key, later } = page();
    const p = await mount(G, { at: ask(2) });
    later(PACE.choice);
    key("2");
    expect(at(p)).toBe("s-3/rest");
    key("1");
    expect(at(p)).toBe("s-8/y");
  });
});

describe("a player with no page", () => {
  it("answers the ask by her flags, whatever it is told to take", async () => {
    let now = 0;
    const p = new Player({ game: G, store: testStore(), now: () => now });
    await p.start();
    p.place(ask(0));
    now += PACE.choice;
    p.chooseAt(1);
    expect(at(p)).toBe("s-3/rest");
    p.choose("yes");
    expect(at(p)).toBe("s-9/n");
    p.stop();
  });
});
