"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

// A PART OF THE PLAYER BEHIND A SHADOW ROOT (spark game-engine WP-B2): its sheets reach nothing outside it and nothing outside
// reaches in, so a game's own stylesheet can say what it likes and the studio around it, or the page of a web build, stays
// as it was. The sheets go in the order given.

const WHOLE: CSSProperties = { position: "absolute", inset: 0 };

/** `part` (PoF Standard WP-S1): a name on the host, `data-part`, so the player can find a root it steers into (the default
 *  frame's). */
export function Shadow({ sheets, children, style = WHOLE, inert = false, part }: { readonly sheets: readonly string[]; readonly children: ReactNode; readonly style?: CSSProperties; readonly inert?: boolean; readonly part?: string | undefined }) {
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  return (
    <div style={style} inert={inert} data-part={part} ref={(el) => setRoot(el === null ? null : (el.shadowRoot ?? el.attachShadow({ mode: "open" })))}>
      {root !== null &&
        createPortal(
          <>
            {sheets.map((css, i) => (
              <style key={i}>{css}</style>
            ))}
            {children}
          </>,
          root,
        )}
    </div>
  );
}
