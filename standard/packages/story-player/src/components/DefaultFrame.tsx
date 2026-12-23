"use client";

import type { HudStyle } from "@pof-std/story-engine/gameLook";
import type { CSSProperties } from "react";

import type { MediaResolver } from "../media.ts";
import type { Faces } from "../shell/skin.ts";
import { centre } from "../input/nav.ts";
import { FRAME_SAY, SAY } from "../words.ts";
import { FRAME_CSS } from "./frame.css.ts";
import type { FrameView, PlayFrame } from "./frame.ts";
import { HUD_DEFAULT_SCALE, hudData, hudVars, ornamentUrls } from "./frameLook.ts";
import { Shadow } from "./Shadow.tsx";

// THE STORY IN THE GAME'S HUD, WHEN THE HOST BRINGS NO FRAME (PoF Standard WP-S1; ported from Gravitone's studio
// `_player/PlayFrame.tsx`): what the player hands over (./frame.ts), drawn in the HUD the game picked - its faces, colours,
// sizes, shapes and ornaments (./frameLook.ts) - over the moving stage in the picture's place, with the speaker's portrait, a
// timed choice's bar, why a choice is shut, and the ending. It stands in a shadow root of its own (./frame.css.ts).
//
// The line stands in the panel as text and not as a button: a press anywhere on the frame moves the story on (the player
// hears it), and the tools name it for who cannot press a picture.

const SHEETS = [FRAME_CSS];
const CORNERS = ["tl", "tr", "bl", "br"] as const;
/** The Shadow part the player steers into (../components/GamePlayer.tsx `pressable`). */
export const FRAME_PART = "frame";

/** The default frame for a player that draws with `faces` and resolves ornaments through `media`. */
export const defaultFrame =
  <H extends HudStyle>(faces: Faces, media: MediaResolver): PlayFrame<H> =>
  (v) => <DefaultFrame v={v} faces={faces} media={media} />;

export function DefaultFrame({ v, faces, media, absent = FRAME_SAY.absent }: { readonly v: FrameView; readonly faces: Faces; readonly media: MediaResolver; readonly absent?: string }) {
  const panel = !v.bare && v.ending === undefined && (v.text !== undefined || v.choices.length > 0);
  const orn = ornamentUrls(v.hud, media);
  const vars = hudVars(v.hud, v.form, faces, orn);
  // A HUD comes at the player's size and contrast already; the frame's own type, for a game with none, is sized here.
  const plain: Readonly<Record<string, string>> =
    v.hud === undefined
      ? {
          ...vars,
          "--hud-subtitle-size": String(HUD_DEFAULT_SCALE.subtitle * v.asked.textSize),
          "--hud-speaker-size": String(HUD_DEFAULT_SCALE.speaker * v.asked.textSize),
          "--hud-choice-size": String(HUD_DEFAULT_SCALE.choice * v.asked.textSize),
        }
      : vars;
  return (
    <Shadow sheets={SHEETS} part={FRAME_PART}>
      <div
        className="frame"
        style={plain as CSSProperties}
        data-contrast={v.hud === undefined ? v.asked.contrast : undefined}
        {...hudData(v.hud, v.form, orn)}
        data-device={v.device}
        data-still={v.still ? "" : undefined}
        data-face={panel && v.portrait !== undefined ? "" : undefined}
      >
        <div className="pic">
          {v.stage}
          {!v.pictured && <span className="absent">{absent}</span>}
        </div>
        {panel && (
          <div className="panel" data-asks={v.text === undefined ? "" : undefined}>
            {orn.corner !== undefined && CORNERS.map((c) => <i key={c} className="corner" data-c={c} aria-hidden="true" />)}
            {v.portrait !== undefined && <img className="face" src={v.portrait} alt="" />}
            {v.text !== undefined ? (
              <div className="words">
                {v.speaker !== undefined && <span className="speaker">{v.speaker}</span>}
                <span className="text">{v.line}</span>
                <i className="more" data-up={v.full ? "" : undefined} aria-hidden="true" />
              </div>
            ) : (
              <>
                {v.recall !== undefined && (
                  <p className="recall">
                    {v.recall.speaker !== undefined && <span className="speaker">{v.recall.speaker}</span>}
                    <span>{v.recall.text}</span>
                  </p>
                )}
                <ol className="choices" onFocus={(e) => (e.target.matches(":focus-visible") ? centre(e.currentTarget, e.target, true) : undefined)}>
                  {v.choices.map((c) => (
                    <li key={c.id}>
                      <button type="button" className="choice" data-choice={c.id} data-locked={c.locked === true ? "" : undefined} disabled={c.locked === true} onClick={() => v.choose(c.id)}>
                        {c.key !== undefined && (v.device === "desktop" || v.keyed) && <span className="key">{c.key}</span>}
                        <span>
                          {c.label}
                          {c.note !== undefined && <span className="note">{c.note}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {v.timed !== undefined && (
              <i className="timer" role="timer" aria-label={`${SAY.timed}: ${v.timed} s`} style={{ "--for": `${v.timed}s` } as CSSProperties} data-paused={v.paused ? "" : undefined} />
            )}
          </div>
        )}
        {!v.bare && (v.ending !== undefined || v.stranded) && (
          <div className="end">
            <b className="endName">{v.ending?.name ?? v.title}</b>
            {v.ending === undefined && <p className="why">{SAY.noWayOn}</p>}
            <div className="ways">
              <button type="button" className="choice" onClick={v.again}>
                {SAY.again}
              </button>
              <button type="button" className="choice" onClick={v.toTitle}>
                {SAY.titlePage}
              </button>
            </div>
          </div>
        )}
      </div>
    </Shadow>
  );
}
