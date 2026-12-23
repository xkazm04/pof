// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it } from "vitest";

import { FRAME_CSS } from "../src/components/frame.css.ts";
import { PACE } from "../src/story.ts";
import { GAME } from "./fixtureGame.ts";
import { frameOf, usePage } from "./page.ts";

// MORE CHOICES THAN THE FRAME IS TALL (six long ones at the largest text; measured in Chromium at 1440x810 and 390x844): the
// panel stops at the frame's edges, the list scrolls, and the choice the keys move to is brought into it. jsdom has no
// layout, so the boxes are given here.

const page = usePage();
const box = (top: number, height: number) => (): DOMRect => ({ left: 0, top, width: 100, height, right: 100, bottom: top + height, x: 0, y: top, toJSON: () => ({}) });

describe("a list of choices taller than the frame", () => {
  it("scrolls to the choice in hand, and leaves a pressed one where it is", async () => {
    const { mount, host, later, key } = page();
    const p = await mount(GAME);
    for (let i = 0; i < 4; i++) act(() => p.press());
    later(PACE.choice);
    const frame = frameOf(host);
    const list = frame.querySelector<HTMLElement>(".choices");
    const [first, last] = [...frame.querySelectorAll<HTMLElement>(".choice")];
    if (list === null || first === undefined || last === undefined) throw new Error("no choices");
    expect(frame.querySelector(".panel")?.hasAttribute("data-asks")).toBe(true);
    const moved: number[] = [];
    list.scrollBy = ((o: ScrollToOptions) => void moved.push(o.top ?? 0)) as typeof list.scrollBy;
    list.getBoundingClientRect = box(0, 100);
    first.getBoundingClientRect = box(0, 40);
    last.getBoundingClientRect = box(160, 40);
    let byKey = true;
    last.matches = ((css: string) => css === ":focus-visible" && byKey) as typeof last.matches;
    key("ArrowDown");
    expect(moved).toEqual([130]);
    act(() => last.blur());
    byKey = false;
    act(() => last.focus());
    expect(moved).toEqual([130]);
  });

  it("is bounded by the frame in the sheet", () => {
    // The panel of a line keeps its shape: only what is asked is bounded.
    expect(FRAME_CSS).toMatch(/\.panel\[data-asks\] \{[^}]*max-height: calc\(100% - 8cqh\)/);
    expect(FRAME_CSS).toMatch(/\.panel\[data-asks\] \.choices \{[^}]*overflow-y: auto/);
  });
});
