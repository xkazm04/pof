import { describe, expect, it } from "vitest";

import { CHAT_CSS } from "../src/date/chat.css.ts";
import { FRAME_CSS } from "../src/components/frame.css.ts";

// A SHEET THAT TAKES THE BROWSER'S FOCUS RING AWAY DRAWS ONE OF ITS OWN, on the thing itself or on the box it stands in.

/** The things whose ring is taken away outright, focused or not, by their selector. */
const bare = (css: string): readonly string[] => [...css.matchAll(/^([^{}\n]+) \{[^}]*outline: none/gm)].flatMap((m) => (m[1] ?? "").split(",").map((x) => x.trim())).filter((x) => !x.includes(":focus"));

describe("the thing with the focus", () => {
  it.each([["the talk", CHAT_CSS], ["the frame", FRAME_CSS]])("is marked in %s", (_name, css) => {
    for (const sel of bare(css).filter((x) => !x.includes(":hover"))) {
      const box = sel.split(" ")[0] ?? sel;
      expect(css.includes(`${box}:focus-within {`) || css.includes(`${sel}:focus {`) || css.includes(`${sel}:focus-visible {`), `${sel} has no mark`).toBe(true);
    }
  });

  it("is looked for in the talk's own field", () => expect(bare(CHAT_CSS)).toContain(".own input"));
});
