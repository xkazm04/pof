// @vitest-environment jsdom
import { act } from "react";
import { describe, expect, it } from "vitest";

import { choose, startPlay } from "@pof-std/story-engine/gameRun";

import type { LiveSeam } from "../src/live/seam.ts";
import { PACE } from "../src/story.ts";
import { DATE_GAME } from "./dateGame.ts";
import { GAME } from "./fixtureGame.ts";
import { at, usePage } from "./page.ts";

// WHERE THE KEYBOARD IS WHEN A TALK IS OVER: the field that held it goes with the talk, and the choices that take its place
// must have it, or every key goes to the page around the player.

const start = startPlay(DATE_GAME);
if (start === undefined) throw new Error("no start");
const date = choose(DATE_GAME, start, "in");
// The same talk in a story without hearts is the live box (../src/live/LiveBox.tsx), not the date scene.
const PLAIN = { ...GAME, mechanics: { live: { turnsMax: 3 } }, screens: GAME.screens.map((s) => (s.id === "s-102" ? { ...s, lines: [], timer: undefined, live: { roleId: "mara", goal: "Does the pilot wait?", turnsMax: 3, facts: [] } } : s)) };
const first = startPlay(PLAIN);
if (first === undefined) throw new Error("no start");
const gate = choose(PLAIN, first, "wait");

/** The element a key pressed now goes to, through the shadow roots. */
const inHand = (): Element => {
  let now: Element = document.activeElement ?? document.body;
  while (now.shadowRoot?.activeElement != null) now = now.shadowRoot.activeElement;
  return now;
};
const press = (key: string): void => act(() => void inHand().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, composed: true, cancelable: true })));
const live: LiveSeam = async () => await new Promise(() => undefined);
const page = usePage();

describe("Escape out of a talk", () => {
  it.each([
    ["the date scene", DATE_GAME, date, "s-2/rest", "s-9/n"],
    ["the live box", PLAIN, gate, "s-102/rest", "s-902/l1"],
  ] as const)("leaves the keyboard with the choices of %s", async (_what, game, play, there, next) => {
    const { mount, settle, later } = page();
    const p = await mount(game as never, { props: { live } });
    act(() => p.retry(play));
    await settle();
    expect(inHand().tagName).toBe("INPUT");
    press("Escape");
    await settle();
    expect(at(p)).toBe(there);
    later(PACE.choice);
    press("2");
    expect(at(p)).toBe(next);
  });
});
