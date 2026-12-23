/* eslint-disable @next/next/no-img-element -- the shared wordmark (an svg) in the home button */
// Ink to Life, the phone "What Poof does" (also served to desktops without WebGL2). A port of the contest
// runner-up B/1: the markup is served HTML, the behaviour is the client runtime in ./runtime (mounted by
// InkRuntime). The page root `.ink` stands in for the prototype's <body> (all of ink.css is scoped to it).
import Link from 'next/link';
import { AgentPlain } from '@m/shelf/agent/AgentPlain';
import './ink.css';
import { Thumb } from './Art';
import { Artwork } from './Artwork';
import { Copy } from './Copy';
import { Desk } from './Desk';
import { InkRuntime } from './InkRuntime';
import { CHAPTERS } from './scenes';

function Defs() {
  return (
    <svg width="0" height="0" className="defs" aria-hidden="true">
      <defs>
        <filter id="inkOnly" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0 0 0 0 .025 0 0 0 0 .025 0 0 0 0 .022 -1.02 0 0 1.01 0" />
        </filter>
        <symbol id="external" viewBox="0 0 26 26">
          <path d="M5 21 21 5M6 5H21V20" fill="none" stroke="currentColor" strokeWidth="2.8" />
        </symbol>
        <symbol id="arrow" viewBox="0 0 32 32">
          <path d="M4 16H27M16 5l11 11-11 11" fill="none" stroke="currentColor" strokeWidth="3.2" />
        </symbol>
        <symbol id="close" viewBox="0 0 32 32">
          <path d="M5 5 27 27M27 5 5 27" fill="none" stroke="currentColor" strokeWidth="4" />
        </symbol>
        <symbol id="spark" viewBox="0 0 80 96">
          <path d="M41 2Q40 43 78 46Q43 48 39 94Q36 51 3 49Q37 43 41 2Z" fill="currentColor" stroke="var(--line, currentColor)" strokeWidth="4" />
        </symbol>
        <symbol id="redo" viewBox="0 0 32 32">
          <path d="M5 16a11 11 0 1 1 3.5 8M4 5v11h11" fill="none" stroke="currentColor" strokeWidth="3" />
        </symbol>
      </defs>
    </svg>
  );
}

function Header() {
  return (
    <header>
      <button className="home" aria-label="Poof, return to the start">
        <img src="/art/poof.svg" alt="Poof!" width={248} height={104} />
      </button>
      <h1>What Poof does</h1>
      <div className="actions">
        {/* no viewport prefetch: it would pull the home page and its artwork over mobile data on every visit */}
        <Link prefetch={false} className="shelf-link" href="/">
          Poof home
        </Link>
        <button id="sound" aria-label="Sound" aria-pressed="false" title="Turn sound on">
          <span className="wave" aria-hidden="true">
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
          </span>
          <span id="sound-text">Sound off</span>
        </button>
        <a className="action agent-link" href="#agent">
          <span>Ask your agent</span>
          <svg aria-hidden="true">
            <use href="#external" />
          </svg>
        </a>
      </div>
    </header>
  );
}

function Footer() {
  const thumbs = [
    <Thumb key="cat" name="cat" />,
    <Thumb key="castle" name="castle" />,
    <>
      <Thumb name="dragon" className="dragon" />
      <Thumb name="firesong" className="phoenix" lazy />
    </>,
    <Thumb key="knight" name="knight" />,
    <>
      <Thumb name="laptop" />
      <div className="tiny-game">
        <Thumb name="dragon" className="dragon" />
        <Thumb name="firesong" className="phoenix" lazy />
      </div>
    </>,
    <Thumb key="player" name="player" />,
  ];
  return (
    <footer>
      <nav aria-label="Story chapters">
        <button className="circle" id="prev" aria-label="Previous scene" disabled>
          <svg aria-hidden="true">
            <use href="#arrow" />
          </svg>
        </button>
        <div className="frames">
          {CHAPTERS.map((ch, i) => (
            <button
              key={ch.name}
              className="thumb"
              aria-label={`Chapter ${i + 1} of 6, ${ch.name}`}
              aria-current={i === 0 ? 'step' : undefined}
              data-goto={ch.start}
              data-label={ch.name}
            >
              {thumbs[i]}
              <span>0{i + 1}</span>
            </button>
          ))}
          <div id="track">
            <div></div>
          </div>
        </div>
        <button className="circle" id="next" aria-label="Next scene">
          <svg aria-hidden="true">
            <use href="#arrow" />
          </svg>
        </button>
      </nav>
      <button id="guide">
        <svg viewBox="0 0 24 34" aria-hidden="true">
          <rect x="2" y="2" width="20" height="30" rx="10" stroke="currentColor" strokeWidth="2.3" fill="none" />
          <rect id="wheel" x="10.5" y="7" width="3" height="8" rx="1.5" fill="currentColor" />
        </svg>
        <svg id="gesture" aria-hidden="true" viewBox="0 0 24 24">
          <path d="m4 12 8-8 8 8M4 21l8-8 8 8" stroke="currentColor" fill="none" strokeWidth="2.6" />
        </svg>
        <span>Scroll to unpack</span>
      </button>
      <button id="inspect" aria-label="Explore the stylised illustration and details">
        <span>Stylised art</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 9V2h7M15 2h7v7M22 15v7h-7M9 22H2v-7" fill="none" stroke="currentColor" strokeWidth="2.5" />
        </svg>
      </button>
    </footer>
  );
}

function Details() {
  return (
    <dialog id="details" aria-labelledby="detail-title">
      <button className="circle x" aria-label="Return to the story">
        <svg aria-hidden="true">
          <use href="#close" />
        </svg>
      </button>
      <div className="lightbox">
        <div className="print">
          <div id="enlargement"></div>
          <div className="magnification">
            <button aria-label="Zoom out" disabled>
              −
            </button>
            <button aria-label="Zoom in">+</button>
          </div>
        </div>
        <div className="details-copy">
          <div id="detail-meta"></div>
          <h2 id="detail-title"></h2>
          <dl id="detail-data"></dl>
          <button className="action back">
            <svg aria-hidden="true">
              <use href="#arrow" />
            </svg>
            <span>Back to story</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function InkPage({ frameworks }: { frameworks: readonly string[] }) {
  return (
    <div className="ink">
      <Defs />
      <div className="viewport" data-frame="0" data-beast="dragon" data-relic="crown" data-tool="bolt" data-move="vault" data-audio="bells" data-mode="full">
        <Header />
        <main>
          <Artwork />
          <div id="look" aria-hidden="true"></div>
          <Copy />
          <Desk />
        </main>
        <Footer />
      </div>
      <noscript>
        <p className="caption">Stylised art</p>
      </noscript>
      <AgentPlain />
      <Details />
      <InkRuntime frameworks={frameworks} />
    </div>
  );
}
