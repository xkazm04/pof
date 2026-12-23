import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach } from "vitest";

import type { Game } from "@pof-std/story-engine/game";
import type { Play } from "@pof-std/story-engine/gameRun";

import { GamePlayer, type GamePlayerProps } from "../src/components/GamePlayer.tsx";
import { standing } from "../src/game.ts";
import { Player, type PlayerOptions } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";

// <GamePlayer> ON A PAGE OF ITS OWN, for a jsdom test: mounted on a game and a place in it, with a clock the test moves.

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

export type Page = {
  readonly host: HTMLElement;
  readonly mount: (game: Game, o?: { readonly at?: Play; readonly props?: Partial<GamePlayerProps>; readonly player?: Partial<PlayerOptions> }) => Promise<Player>;
  /** The clock, moved on; nothing waits for it. */
  readonly later: (ms: number) => void;
  readonly key: (key: string) => void;
  /** Every chunk asked for is in, and every promise answered. */
  readonly settle: () => Promise<void>;
};

/** One page per test, and what jsdom lacks of a browser's: matchMedia, the Gamepad API and a log that scrolls. */
export function usePage(): () => Page {
  let host: HTMLDivElement;
  let root: Root;
  let clock = 0;
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    clock = Date.parse("2026-12-23T10:00:00.000Z");
    window.matchMedia = (query: string): MediaQueryList =>
      ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList;
    Object.defineProperty(window.navigator, "getGamepads", { value: () => [], configurable: true });
    Element.prototype.scrollTo = () => undefined;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await act(async () => await new Promise((done) => setTimeout(done, 0)));
  };
  return () => ({
    host,
    settle,
    later: (ms) => void (clock += ms),
    key: (key) => act(() => void host.querySelector('[role="application"]')?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))),
    mount: async (game, o = {}) => {
      const p = new Player({ game, store: testStore(), now: () => clock, ...o.player });
      await act(async () => root.render(createElement(GamePlayer, { player: p, device: "desktop", faces: () => "serif", media: () => undefined, ...o.props })));
      for (let i = 0; i < 20 && !p.snapshot().ready; i++) await settle();
      const at = o.at;
      if (at !== undefined) act(() => p.place(at));
      else act(() => p.takeItem("title", "new"));
      return p;
    },
  });
}

export const at = (p: Player): string => {
  const s = standing(p.snapshot().game, p.snapshot().play);
  return s === undefined ? "nowhere" : `${s.screen.id}/${s.line?.id ?? "rest"}`;
};
/** What stands in the player's default frame. */
export const frameOf = (host: HTMLElement): ShadowRoot => {
  const r = host.querySelector('[data-part="frame"]')?.shadowRoot;
  if (r === null || r === undefined) throw new Error("the default frame is not drawn");
  return r;
};
/** Everything a class or role names, through every shadow root of the page. */
export function deep(host: ParentNode, css: string): readonly HTMLElement[] {
  const inside = [...host.querySelectorAll<HTMLElement>("*")].flatMap((el) => (el.shadowRoot === null ? [] : deep(el.shadowRoot, css)));
  return [...host.querySelectorAll<HTMLElement>(css), ...inside];
}
/** What the player tells a screen reader now. */
export const heard = (host: HTMLElement): string => deep(host, "p.sr[aria-live]")[0]?.textContent ?? "";
