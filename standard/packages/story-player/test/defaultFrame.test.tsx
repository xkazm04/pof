// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DECISION_GAME_FORMAT, parseGame, type Game } from "@pof-std/story-engine";
import { GamePlayer, Player, testStore, type FrameView, type GamePlayerProps } from "@pof-std/story-player";

import { standing } from "../src/game.ts";
import { PACE } from "../src/story.ts";

// THE PLAYER WITH NO FRAME HANDED (PoF Standard WP-S1): <GamePlayer> mounted in a DOM on the night-clerk fixture with no
// `frame` prop draws the story in its own default frame (src/components/DefaultFrame.tsx): the first line is there, a
// choice is pressed, and the story goes on. A host frame, handed, is drawn instead, as before.

// A path, not a URL: under jsdom `URL` is the DOM's, which node:fs does not take.
const raw: unknown = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../story-engine/fixtures/night-clerk/game.json"), "utf8"));
const read = parseGame(raw);
if (!read.ok) throw new Error(read.error.message);
const GAME: Game = read.value;

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

let host: HTMLDivElement;
let root: Root;
let clock = Date.parse("2026-12-16T10:00:00.000Z");

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no matchMedia; the player asks it whether motion is wanted (src/components/useLife.ts).
  window.matchMedia = (query: string): MediaQueryList =>
    ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList;
  // jsdom has no Gamepad API either; the player follows pads from its mount (src/input/pad.ts followPads).
  Object.defineProperty(window.navigator, "getGamepads", { value: () => [], configurable: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const at = (p: Player): string => {
  const s = standing(p.snapshot().game, p.snapshot().play);
  return s === undefined ? "nowhere" : `${s.screen.id}/${s.line?.id ?? "rest"}`;
};
const text = (s: string, line: string): string => GAME.screens.find((x) => x.id === s)?.lines.find((l) => l.id === line)?.text ?? "";
const frameRoot = (): ShadowRoot => {
  const r = host.querySelector('[data-part="frame"]')?.shadowRoot;
  if (r === null || r === undefined) throw new Error("the default frame is not drawn");
  return r;
};
async function mount(props: Partial<GamePlayerProps> = {}): Promise<Player> {
  const p = new Player({ game: GAME, store: testStore(), now: () => clock });
  await act(async () => root.render(createElement(GamePlayer, { player: p, device: "desktop", faces: () => "serif", media: () => undefined, ...props })));
  for (let i = 0; i < 20 && !p.snapshot().ready; i++) await act(async () => await Promise.resolve());
  expect(p.snapshot().ready).toBe(true);
  act(() => p.takeItem("title", "new"));
  return p;
}
/** Press through the screen's lines until its choices are up, and let them stand long enough to be meant. */
function toChoices(p: Player): void {
  for (let i = 0; i < 20 && !at(p).endsWith("/rest"); i++) act(() => p.press());
  clock += PACE.choice;
}

describe("the default frame", () => {
  it("reads the fixture as a version-1 game", () => {
    expect(read.upgradedFrom).toBe("unversioned");
    expect(GAME.format).toBe(DECISION_GAME_FORMAT);
  });

  it("draws the first line, takes a choice pressed in it, and goes on to the next screen", async () => {
    const p = await mount();
    expect(at(p)).toBe("s-1/l1");
    const first = frameRoot();
    expect(first.textContent).toContain(text("s-1", "l1"));
    expect(first.querySelector("style")?.textContent).toContain(".frame");

    toChoices(p);
    expect(at(p)).toBe("s-1/rest");
    const button = frameRoot().querySelector<HTMLButtonElement>('button[data-choice="wait"]');
    expect(button?.textContent).toContain("Wait at the desk");
    act(() => button?.click());

    // On the next screen at its first line, and that line still coming up: the press on the choice was not also heard
    // as a press on the story (src/components/GamePlayer.tsx onStoryClick).
    expect(at(p)).toBe("s-2/l1");
    expect(p.snapshot().full).toBe(false);
    expect(frameRoot().textContent).toContain(text("s-2", "l1"));
    expect(frameRoot().querySelector("button[data-choice]")).toBeNull();
  });

  it("is steered by the keys like a host frame: Enter on the choices takes the first", async () => {
    const p = await mount();
    toChoices(p);
    const box = host.querySelector<HTMLElement>('[role="application"]');
    act(() => box?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    act(() => box?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(at(p)).toBe("s-2/l1");
  });
});

describe("a host frame", () => {
  it("is drawn instead of the default one, and its choice is taken as before", async () => {
    const seen: FrameView[] = [];
    const frame = (v: FrameView) => {
      seen.push(v);
      return createElement(
        "div",
        { "data-host-frame": "" },
        v.text ?? "",
        v.choices.map((c) => createElement("button", { key: c.id, type: "button", "data-choice": c.id, onClick: () => v.choose(c.id) }, c.label)),
      );
    };
    const p = await mount({ frame });
    expect(host.querySelector('[data-part="frame"]')).toBeNull();
    expect(host.querySelector("[data-host-frame]")?.textContent).toContain(text("s-1", "l1"));
    toChoices(p);
    act(() => host.querySelector<HTMLButtonElement>('[data-host-frame] button[data-choice="wait"]')?.click());
    expect(at(p)).toBe("s-2/l1");
    expect(seen.length).toBeGreaterThan(0);
  });
});
