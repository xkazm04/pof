// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { FrameView } from "../src/components/frame.ts";
import { GAME } from "./fixtureGame.ts";
import { usePage } from "./page.ts";

// A HIDDEN TAB (src/story.ts `show`): the clock of a timed choice stops there, and so must the bar that draws it.

const page = usePage();
const hide = (hidden: boolean): void => {
  Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};
afterEach(() => void Reflect.deleteProperty(document, "hidden"));

describe("what moves on the glass", () => {
  it("stands still in a hidden tab, and goes on when the tab is seen", async () => {
    const seen: FrameView[] = [];
    const frame = (v: FrameView) => (seen.push(v), createElement("div", {}, v.choices.map((c) => createElement("button", { key: c.id, type: "button" }, c.label))));
    const { mount } = page();
    const p = await mount(GAME, { props: { frame } });
    expect(seen.at(-1)?.paused).toBe(false);
    hide(true);
    expect(seen.at(-1)?.paused).toBe(true);
    expect(p.snapshot().away).toBe(true);
    hide(false);
    expect(seen.at(-1)?.paused).toBe(false);
  });
});
