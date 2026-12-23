// THE DEFAULT FRAME'S LOOK (PoF Standard WP-S1; ported from Gravitone's studio `_look/hud.module.css` and
// `_player/frame.module.css`, the two sheets its PlayFrame wore). It stands in a shadow root of its own (./DefaultFrame.tsx),
// so its plain class names reach nothing outside and nothing outside reaches in. Every face and colour --hud-* below is a
// default; a HudStyle replaces them on the frame's inline style (./frameLook.ts), which also sets every size on every frame:
// a size is its scale times --hud-unit (1cqh landscape, HUD_PORTRAIT_K cqw portrait). Shapes, placement and form ride on
// data attributes. The studio's design tokens are spelled out as literals here, and the faces are a system font stack.

const SANS = `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
const EASE = "cubic-bezier(.2, .7, .2, 1)";

export const FRAME_CSS = `
*, *::before, *::after { box-sizing: border-box }
button { appearance: none; margin: 0; border: 0; font: inherit; color: inherit; background: none; cursor: pointer }
img { display: block }
@keyframes run { from { transform: none } to { transform: scaleX(0) } }
@keyframes nod { 50% { transform: translateY(.5cqh) } }
@keyframes enter { from { opacity: 0 } to { opacity: 1 } }

.frame { --hud-display: ${SANS}; --hud-text: ${SANS}; --hud-subtitle: #f4f1ea; --hud-speaker: #e0b25a; --hud-panel: rgba(16, 17, 20, .78); --hud-choice: rgba(255, 255, 255, .1); --hud-choice-text: #f4f1ea; --hud-accent: #7cc6d6; --hud-unit: 1cqh; --hud-subtitle-size: 3.2; --hud-speaker-size: 2.2; --hud-choice-size: 2.8; --hud-panel-width: .7; --hud-orn-corner: none; --hud-orn-frame: none; --hud-orn-plate: none; --letterbox: #000; --for: 10s; --face: 17cqh; position: absolute; inset: 0; width: 100%; height: 100%; container-type: size; overflow: hidden; background: var(--letterbox); line-height: normal; cursor: default; font-family: var(--hud-text) }
.frame[data-contrast=high] { --hud-panel: var(--letterbox); --hud-choice: var(--letterbox); --hud-speaker: #f4f1ea }
.pic { position: absolute; inset: 0 }
.absent { position: absolute; left: 3cqh; top: 3cqh; font: 500 11px / 1 ${MONO}; color: #b9a4ff; padding: 4px 8px; border-radius: 999px; background: rgba(16, 17, 20, .78) }

.panel { position: absolute; left: 50%; bottom: 4cqh; transform: translateX(-50%); width: calc(var(--hud-panel-width) * 100%); padding: 2cqh 3cqh; background: var(--hud-panel); border-radius: 1cqh }
.frame[data-at=top] .panel { bottom: auto; top: 4cqh }
.frame[data-at=side] .panel { left: auto; right: 3cqh; top: 6cqh; bottom: 6cqh; transform: none; display: flex; flex-direction: column; justify-content: flex-end }
.frame[data-panel=bar] .panel { left: 0; width: 100%; transform: none; bottom: 0; border-radius: 0; padding: 2.4cqh 8cqh }
.frame[data-panel=bar][data-at=top] .panel { top: 0; bottom: auto }
.frame[data-panel=bubble] .panel { border-radius: 4cqh }
.frame[data-panel=none] .panel { background: none }
.frame[data-panel=none] .text { text-shadow: 0 .2cqh .8cqh rgba(0, 0, 0, .85), 0 0 .3cqh rgba(0, 0, 0, .85) }

.words { position: relative; display: flex; flex-direction: column; gap: .8cqh; width: 100%; padding: 0; text-align: inherit; color: inherit }
.frame[data-panel=none] .words { align-items: center; text-align: center }
.speaker { font-family: var(--hud-display); font-size: calc(var(--hud-speaker-size) * var(--hud-unit)); letter-spacing: .06em; color: var(--hud-speaker) }
.text { font-family: var(--hud-text); font-size: calc(var(--hud-subtitle-size) * var(--hud-unit)); line-height: 1.35; color: var(--hud-subtitle) }

.choices { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 1.2cqh }
.frame[data-layout=row] .choices { flex-direction: row; flex-wrap: wrap }
.frame[data-layout=grid] .choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)) }
/* What is asked never leaves the frame: the panel stops at its edges, and the choices scroll inside it (large letters, long
   labels, a small window). The list keeps room around its items for the ring of the one in hand. */
.panel[data-asks] { display: flex; flex-direction: column; max-height: calc(100% - 8cqh) }
.panel[data-asks] .recall { flex: 0 1 auto; min-height: 0; max-height: 30cqh; overflow-y: auto }
.panel[data-asks] .choices { flex: 0 1 auto; min-height: 0; margin: -1cqh; padding: 1cqh; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--hud-accent) transparent }
.panel[data-asks] .choices > li { flex: none }
.choice { display: flex; align-items: baseline; gap: 1.6cqh; width: 100%; padding: 1.2cqh 2.4cqh; text-align: left; font-family: var(--hud-text); font-size: calc(var(--hud-choice-size) * var(--hud-unit)); line-height: 1.25; color: var(--hud-choice-text); background: var(--hud-choice); border-radius: .6cqh; transition: box-shadow .15s ${EASE} }
.choice:hover:not(:disabled), .choice:focus-visible { outline: none; box-shadow: 0 0 0 .4cqh var(--hud-accent) }
.choice[data-locked] { opacity: .45; cursor: not-allowed }
.frame[data-choices=pill] .choice { border-radius: 10cqh; padding-inline: 3.2cqh }
.frame[data-choices=plate] .choice { box-shadow: inset 0 0 0 .3cqh var(--hud-accent) }
.frame[data-choices=list] .choice { background: none; border-radius: 0; padding-inline: 1cqh; box-shadow: inset .5cqh 0 0 var(--hud-accent) }
.frame[data-choices=ribbon] .choice { border-radius: 0; clip-path: polygon(0 0, 100% 0, 96% 50%, 100% 100%, 0 100%, 4% 50%); padding-inline: 4.8cqh }
.key { font-family: var(--hud-display); color: var(--hud-accent) }
.frame[data-choices=plate] .key, .frame[data-choices=ribbon] .key { color: inherit }
.frame .choice:focus { outline: .5cqh solid var(--hud-accent); outline-offset: .4cqh; box-shadow: none }
.note { display: block; font-size: .8em }

.face { position: absolute; left: 3cqh; bottom: 2cqh; width: var(--face); height: var(--face); object-fit: cover; border-radius: .8cqh }
.frame[data-face] .face ~ * { min-height: calc(var(--face) - 1cqh); padding-left: calc(var(--face) + 2.4cqh) }
.more { position: absolute; right: 0; bottom: 0; width: 1.6cqh; height: 1cqh; opacity: 0; background: var(--hud-accent); clip-path: polygon(0 0, 100% 0, 50% 100%) }
.more[data-up] { opacity: 1; animation: nod 1.4s ${EASE} infinite }
.frame .timer { position: absolute; left: 0; right: 0; bottom: 0; min-height: 0; height: .8cqh; padding: 0; background: var(--hud-accent); transform-origin: left; animation: run var(--for) linear both }
.timer[data-paused] { animation-play-state: paused }
/* The line the choices answer, kept above them: smaller than a line being told, never dimmed below its text colour. */
.recall { margin: 0 0 1.2cqh; display: flex; flex-direction: column; gap: .4cqh; font-size: calc(var(--hud-subtitle-size) * var(--hud-unit) * .8); line-height: 1.3; font-family: var(--hud-text); color: var(--hud-subtitle) }

.end { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: calc(3 * var(--hud-unit)); padding: 0 8cqw 12cqh; text-align: center; background: linear-gradient(to top, var(--letterbox), transparent 70%); animation: enter .5s ${EASE} both }
.endName { font-family: var(--hud-display); font-weight: 500; font-size: calc(9 * var(--hud-unit)); line-height: 1.05; color: #f4f1ea; text-wrap: balance }
.why { margin: 0; font-size: calc(2.8 * var(--hud-unit)); line-height: 1.3; color: #f4f1ea }
.ways { display: flex; flex-wrap: wrap; justify-content: center; gap: calc(2 * var(--hud-unit)) }
.ways .choice { width: auto }

/* Portrait: a phone's re-flow. The picture fills what the panel leaves; the panel sits under it, clear of the notch (6.4cqh)
   and the home bar (4cqh); the choices stack whatever the HUD's layout, each at least 5.2cqh tall, with no number. */
.frame[data-form=portrait] { --face: 26cqw; display: flex; flex-direction: column; padding: 6.4cqh 0 4cqh }
.frame[data-form=portrait] .pic { position: relative; inset: auto; flex: 1; min-height: 0 }
.frame[data-form=portrait] .panel { position: relative; left: auto; bottom: auto; top: auto; right: auto; transform: none; flex: none; width: auto; margin: 2cqh 4cqw 0; padding: 2cqh 4cqw; border-radius: 2.4cqw; display: block }
.frame[data-form=portrait][data-panel=bar] .panel { margin: 0; border-radius: 0; padding: 2.4cqh 6cqw }
.frame[data-form=portrait][data-panel=bubble] .panel { border-radius: 6cqw }
.frame[data-form=portrait][data-panel=none] .panel { margin-top: -14cqh }
.frame[data-form=portrait] .words { text-align: left; align-items: stretch; padding-right: 0 }
.frame[data-form=portrait] .choices { display: flex; flex-direction: column; gap: 1.4cqh }
.frame[data-form=portrait] .choice { align-items: center; min-height: 5.2cqh; padding: 1.2cqh 4cqw; border-radius: 1.4cqw }
.frame[data-form=portrait] .choice:hover:not(:disabled), .frame[data-form=portrait] .choice:focus-visible { box-shadow: 0 0 0 .5cqw var(--hud-accent) }
.frame[data-form=portrait][data-choices=pill] .choice { border-radius: 999px; padding-inline: 6cqw }
.frame[data-form=portrait][data-choices=plate] .choice { box-shadow: inset 0 0 0 .6cqw var(--hud-accent) }
.frame[data-form=portrait][data-choices=list] .choice { border-radius: 0; box-shadow: inset 1cqw 0 0 var(--hud-accent) }
.frame[data-form=portrait][data-choices=ribbon] .choice { padding-inline: 8cqw }
.frame[data-form=portrait] .key { display: none }
.frame[data-form=portrait] .choice:focus { outline-width: .9cqw; outline-offset: .7cqw }
.frame[data-form=portrait] .face { left: 4cqw; bottom: auto; top: 2cqh }
.frame[data-form=portrait][data-face] .face ~ * { min-height: var(--face); padding-left: calc(var(--face) + 4cqw) }

.frame[data-form=portrait] .panel[data-asks] { display: flex; flex: 0 1 auto; min-height: 0; max-height: none }

/* Ornaments, each only when its slot is drawn and here (./frameLook.ts sets the url and the attribute). Drawn over the
   parametric HUD, never under its words: the frame is a 9-slice whose band lies inside the panel's padding, the corner
   piece straddles the panel's four corners mirrored, and the plate is a 9-slice rim inside each choice's padding. */
.frame[data-orn-frame] .panel { border-style: solid; border-width: 0; border-image-source: var(--hud-orn-frame); border-image-slice: 22%; border-image-width: 1.6cqh; border-image-repeat: stretch }
.corner { position: absolute; z-index: 1; width: 4cqh; aspect-ratio: 1; background: var(--hud-orn-corner) center / contain no-repeat; pointer-events: none }
.corner[data-c=tl] { left: -2cqh; top: -2cqh }
.corner[data-c=tr] { right: -2cqh; top: -2cqh; transform: scaleX(-1) }
.corner[data-c=bl] { left: -2cqh; bottom: -2cqh; transform: scaleY(-1) }
.corner[data-c=br] { right: -2cqh; bottom: -2cqh; transform: scale(-1) }
.frame[data-orn-plate] .choice { border-style: solid; border-width: 0; border-image-source: var(--hud-orn-plate); border-image-slice: 30%; border-image-width: 1.1cqh; border-image-repeat: stretch }

/* A finger needs 44 px, however small the page's own measure comes out. */
@media (pointer: coarse) { .frame[data-form=portrait] .choice { min-height: max(5.2cqh, 44px) } }

.frame[data-still] .more { animation: none }
@media (prefers-reduced-motion: reduce) { .choice { transition: none } .more, .end { animation: none } }
`;
