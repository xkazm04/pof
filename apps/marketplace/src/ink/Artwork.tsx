// The drawing: one 1000 x 800 plate of cut-out layers that the runtime moves (src/ink/runtime). Markup as in the
// prototype. Layers that are not on the first screen are served `hidden`, so their lazy images are not fetched
// until the runtime shows them (the runtime toggles `hidden` exactly as the prototype did).
import type { ReactNode } from 'react';
import { Art } from './Art';

function Cut({ id, shown = false, children }: { id: string; shown?: boolean; children: ReactNode }) {
  return (
    <div className="cut" id={id} hidden={!shown}>
      {children}
    </div>
  );
}

/** The guardian in its two castings; CSS shows the one in `data-beast`. */
function Guardians() {
  return (
    <>
      <Art name="dragon" className="dragon" />
      <Art name="firesong" className="phoenix" />
    </>
  );
}

export function Artwork() {
  return (
    <div className="artwork" role="img" aria-label="Stylised art of a robot cat carrying a giant pen.">
      <div className="plate">
        <div className="paperdots"></div>
        <svg id="burst" className="full" viewBox="0 0 1000 800">
          <defs>
            <pattern id="screen" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
              <circle r="1.85" cx="3.5" cy="3.5" />
            </pattern>
            <radialGradient id="tint">
              <stop offset=".46" stopColor="white" stopOpacity="0" />
              <stop offset=".95" stopColor="white" stopOpacity=".85" />
            </radialGradient>
            <mask id="fade">
              <circle cx="548" cy="385" r="398" fill="url(#tint)" />
            </mask>
          </defs>
          <g id="sun">
            <circle cx="548" cy="385" r="401" fill="url(#screen)" transform="translate(-12 14)" />
            <circle cx="548" cy="385" r="394" fill="var(--yellow)" />
            <circle cx="548" cy="385" r="394" fill="url(#screen)" mask="url(#fade)" opacity=".58" />
            <g id="shine"></g>
          </g>
        </svg>
        <svg id="streaks" className="full" viewBox="0 0 1000 800"></svg>
        <svg id="draft" className="full" viewBox="0 0 1000 800"></svg>
        <svg className="full" id="wires" viewBox="0 0 1000 800">
          <g id="traces" fill="none" stroke="var(--c-151510)" strokeWidth="4" strokeLinecap="round">
            <path d="M368 565Q344 528 248 458M485 559Q473 503 474 335M574 570Q585 537 732 445" pathLength={1} />
            <path d="M361 566Q319 495 258 484M481 570L461 435M565 569Q609 501 666 499" strokeWidth="1.8" />
          </g>
        </svg>
        <Cut id="cloudBack">
          <Art name="cloud" />
        </Cut>
        <Cut id="swipe" shown>
          <Art name="swipe" load="eager" />
        </Cut>
        <Cut id="record">
          <div className="vinyl">
            <div className="grooves"></div>
            <div className="record-label">
              <Guardians />
            </div>
          </div>
        </Cut>
        <Cut id="project">
          <div className="case">
            <div className="spine"></div>
            <div className="jacket">
              <div className="sky"></div>
              <Art name="castle" />
              <Guardians />
              <Art name="knight" className="rider" />
              <div className="game-title">
                Vault
                <br />
                <em>Keeper</em>
              </div>
              <b>Concept art</b>
            </div>
          </div>
        </Cut>
        <Cut id="laptop">
          <div className="machine">
            <Art name="laptop" />
            <div className="screen">
              <div className="webbar">
                <i></i>
                <i></i>
                <i></i>Vault Keeper
              </div>
              <div className="level">
                <div className="sky"></div>
                <Art name="castle" />
                <Guardians />
                <Art name="knight" className="rider" />
                <div className="lives">♥ ♥ ♥</div>
                <div className="floor"></div>
              </div>
            </div>
          </div>
        </Cut>
        <Cut id="island">
          <Art name="castle" />
        </Cut>
        <svg className="full mark" viewBox="0 0 1000 800">
          <g id="redpen" fill="none" stroke="var(--red)" strokeLinecap="round">
            <path id="orbit" pathLength={1} strokeDasharray="1" strokeWidth="6.8" d="M94 635C169 721 624 495 550 358C486 238 93 465 116 544C136 612 465 413 610 310" />
            <path id="orbit2" pathLength={1} strokeDasharray="1" strokeWidth="2.4" d="M85 622C183 725 628 489 548 364C484 237 88 471 124 535C160 610 474 402 627 293" />
          </g>
        </svg>

        <Cut id="concept" shown>
          <Art name="plan" load="eager" />
        </Cut>
        <Cut id="well" shown>
          <Art name="ink" load="eager" />
        </Cut>
        <Cut id="gamepad" shown>
          <Art name="pad" load="eager" />
        </Cut>
        <Cut id="die" shown>
          <Art name="die" load="eager" />
        </Cut>
        <Cut id="crate" shown>
          <Art name="crate" load="eager" />
          {/* eslint-disable-next-line @next/next/no-img-element -- the shared wordmark, an svg */}
          <img className="crate-logo" src="/art/poof.svg" alt="" />
        </Cut>
        <Cut id="lid" shown>
          <Art name="lid" load="eager" />
        </Cut>
        <Cut id="hub">
          <Art name="hub" />
        </Cut>
        <Cut id="book">
          <Art name="book" />
        </Cut>
        <Cut id="studio">
          <Art name="studio" />
        </Cut>
        <Cut id="guardian">
          <Guardians />
        </Cut>
        <Cut id="treasure">
          <Art name="crown" className="crown" />
          <Art name="key" className="key" />
        </Cut>
        <Cut id="phones">
          <Art name="phones" />
        </Cut>
        <svg id="arcs" className="full" viewBox="0 0 1000 800">
          <path id="trail" d="M92 590 Q260 84 445 390 Q577 -65 873 455" pathLength={1} fill="none" stroke="var(--red)" strokeWidth="9" strokeDasharray=".03 .014" />
          <path id="finish" d="M-39 -22L0 0 -39 22L-22 0Z" fill="var(--red)" />
        </svg>
        <Cut id="echo2">
          <Art name="knight" className="rider" />
        </Cut>
        <Cut id="echo1">
          <Art name="knight" className="rider" />
        </Cut>
        <Cut id="knight">
          <Art name="knight" className="rider" />
        </Cut>
        <Cut id="shield">
          <Art name="bolt" className="bolt" />
          <Art name="wings" className="wings" />
          <Art name="mech" className="mech" />
        </Cut>
        <svg id="hit" className="full" viewBox="0 0 1000 800">
          <g transform="translate(440 476) rotate(-30)">
            <g id="flames" strokeLinejoin="round">
              <path fill="var(--red)" stroke="var(--c-100f09)" strokeWidth="5" d="M9 49Q-55 2 6-50Q39-80 114-48L82-66Q156-43 185-31L162-46L294-8L239-2L274 6L139 42L163 21Q84 65 21 54L41 49Z" />
              <path fill="var(--yellow)" d="M9 38Q-36 0 9-33Q30-59 110-26L96-38L212-8L133-7L162 10L53 40L68 28Z" />
              <path fill="white" d="M10 15Q-11 0 7-14L79-14L59-8L111 1Z" />
            </g>
            <g id="bang">
              <path stroke="black" strokeWidth="5" fill="var(--yellow)" d="M0 -34L-13-137L17-68L55-105L36-35L119-52L55 7L139 89L56 61L61 137L25 78L8 138L-9 37Z" />
              <path fill="white" d="M0-101L14-24L81-45L37 4L94 56L26 30L15 101Z" />
            </g>
          </g>
        </svg>
        <Cut id="player">
          <Art name="player" />
        </Cut>
        <Cut id="artist" shown>
          <Art name="cat" className="base" load="high" />
          <canvas id="silk" width="550" height="495"></canvas>
          <svg id="blink" className="full" viewBox="0 0 1402 1122">
            <path d="M272 401L411 460L414 552L352 536ZM481 418L589 314L612 458L549 524L501 504Z" fill="black" />
            <path d="m329 464 52 42M514 459l44 -36" stroke="var(--c-faff0b)" strokeWidth="13" strokeLinecap="round" />
          </svg>
        </Cut>
        <Cut id="cloudFront">
          <Art name="cloud" />
        </Cut>
        <svg className="full" viewBox="0 0 1000 800">
          <g id="drops"></g>
          <g id="glints"></g>
          <g id="pop" fill="var(--red)">
            <path d="M0 64L-49 10L-27 4ZM8 52L3 -19L25 -17ZM-8 71L-71 59L-61 41Z" />
          </g>
        </svg>
      </div>
    </div>
  );
}
