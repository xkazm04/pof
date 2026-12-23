// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { emptyProfile } from "@pof-std/story-engine/gameSave";

import { FlowPage } from "../src/shell/flow/FlowPage.tsx";
import { GAME } from "./fixtureGame.ts";

// THE ROUTES MAP IN A FRAME THAT TURNS (src/shell/flow/FlowPage.tsx): wide it reads across, tall it reads down, measured again
// whenever the frame changes.

afterEach(() => void vi.unstubAllGlobals());

describe("the map in a frame that is turned", () => {
  it("is laid out again", () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    let turned: () => void = () => undefined;
    vi.stubGlobal("ResizeObserver", class {
      constructor(fn: () => void) {
        turned = fn;
      }
      observe(): void {}
      disconnect(): void {}
    });
    Element.prototype.scrollBy = () => undefined;
    let size: readonly [number, number] = [800, 400];
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => ({ left: 0, top: 0, width: size[0], height: size[1], right: size[0], bottom: size[1], x: 0, y: 0, toJSON: () => ({}) }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const none = (): void => undefined;
    act(() => root.render(createElement(FlowPage, { game: GAME, profile: emptyProfile(GAME.slug), marks: false, playFrom: false, onPlayFrom: none, onClose: none })));
    const width = (): number => Number(host.querySelector("svg.edges")?.getAttribute("viewBox")?.split(" ")[2]);
    expect(width()).toBe(36);
    size = [400, 800];
    act(() => turned());
    expect(width()).toBe(14);
    act(() => root.unmount());
    host.remove();
    rect.mockRestore();
  });
});
