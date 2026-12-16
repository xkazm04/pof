import type { HudScale, HudStyle } from "@pof-std/story-engine/gameLook";

import type { MediaResolver } from "../media.ts";
import type { Faces, Form } from "../shell/skin.ts";

// A HUD STYLE AS THE DEFAULT FRAME'S STYLE (PoF Standard WP-S1; ported from Gravitone's studio `_look/hud.ts`), pure: the
// HudStyle's faces, colours, sizes and panel width as the custom properties ./frame.css.ts reads, and its shapes,
// placement and form as data attributes. The values go on the frame's inline style because they are the game's content.
//
// FORM. A landscape frame (a TV, a desktop window, a thumbnail) reads its sizes in hundredths of its height. A portrait
// frame (a phone) re-flows the HUD under the picture and reads its type off the screen's WIDTH instead: HUD_PORTRAIT_K
// hundredths of the width per scale unit. The unit rides on `--hud-unit`, so one set of size rules draws both forms.
//
// ORNAMENTS. A HUD's drawn parts ride as `url()` custom properties when the host's media resolver gives their bytes an
// address (kind `ornament`); a DRY stand-in is never drawn. A slot with no address leaves the parametric HUD as it is.
//
// Differences from the studio's file: the faces come from the player's `faces` prop (the studio used its own font table),
// the ornament addresses from the media resolver (the studio resolved them into `RoomHud.ornamentUrls` beforehand), and
// the studio-only helpers (`hudInForce`, `bareHud`) are not carried.

/** The frame's own type sizes, for a game with no HUD proposed. */
export const HUD_DEFAULT_SCALE: HudScale = { subtitle: 3.2, speaker: 2.2, choice: 2.8 };
const DEFAULT_PANEL_WIDTH = 0.7;
/** Hundredths of a portrait screen's width per scale unit. */
export const HUD_PORTRAIT_K = 1.2;

export type OrnamentUrls = { readonly corner?: string; readonly frame?: string; readonly buttonPlate?: string };

const cssUrl = (u: string): string => `url("${u.replace(/["\\\s]/g, "")}")`;

/** The addresses of a HUD's drawn ornaments the host can give; a DRY stand-in or an unresolved one is left out. */
export function ornamentUrls(h: HudStyle | undefined, media: MediaResolver): OrnamentUrls {
  const o = h?.ornaments;
  if (o === undefined) return {};
  const out: { corner?: string; frame?: string; buttonPlate?: string } = {};
  for (const slot of ["corner", "frame", "buttonPlate"] as const) {
    const orn = o[slot];
    if (orn === undefined || orn.dry === true) continue;
    const url = media(orn.blobSha, "ornament");
    if (url !== undefined) out[slot] = url;
  }
  return out;
}

export function hudVars(h: HudStyle | undefined, form: Form, faces: Faces, o: OrnamentUrls): Readonly<Record<string, string>> {
  const s = h?.scale ?? HUD_DEFAULT_SCALE;
  const vars: Record<string, string> = {
    "--hud-unit": form === "portrait" ? `${HUD_PORTRAIT_K}cqw` : "1cqh",
    "--hud-subtitle-size": String(s.subtitle),
    "--hud-speaker-size": String(s.speaker),
    "--hud-choice-size": String(s.choice),
    "--hud-panel-width": String(h?.panel.width ?? DEFAULT_PANEL_WIDTH),
  };
  if (h !== undefined)
    Object.assign(vars, {
      "--hud-display": faces(h.fonts.display),
      "--hud-text": faces(h.fonts.text),
      "--hud-subtitle": h.colors.subtitle,
      "--hud-speaker": h.colors.speaker,
      "--hud-panel": h.colors.panel,
      "--hud-choice": h.colors.choice,
      "--hud-choice-text": h.colors.choiceText,
      "--hud-accent": h.colors.accent,
    });
  if (o.corner !== undefined) vars["--hud-orn-corner"] = cssUrl(o.corner);
  if (o.frame !== undefined) vars["--hud-orn-frame"] = cssUrl(o.frame);
  if (o.buttonPlate !== undefined) vars["--hud-orn-plate"] = cssUrl(o.buttonPlate);
  return vars;
}

export type HudData = {
  readonly "data-form": Form;
  readonly "data-panel": string;
  readonly "data-at": string;
  readonly "data-choices": string;
  readonly "data-layout": string;
  readonly "data-orn-corner"?: "";
  readonly "data-orn-frame"?: "";
  readonly "data-orn-plate"?: "";
};

export function hudData(h: HudStyle | undefined, form: Form, o: OrnamentUrls): HudData {
  return {
    "data-form": form,
    "data-panel": h?.panel.shape ?? "box",
    "data-at": h?.panel.position ?? "bottom",
    "data-choices": h?.choices.shape ?? "plate",
    "data-layout": h?.choices.layout ?? "stack",
    ...(o.corner === undefined ? {} : { "data-orn-corner": "" as const }),
    ...(o.frame === undefined ? {} : { "data-orn-frame": "" as const }),
    ...(o.buttonPlate === undefined ? {} : { "data-orn-plate": "" as const }),
  };
}
