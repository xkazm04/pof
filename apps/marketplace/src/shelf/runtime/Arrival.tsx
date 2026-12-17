'use client';
/* eslint-disable @next/next/no-img-element -- static export (images.unoptimized); the wordmark is an SVG */
// Arrival (prototype main.js `arrive` + the veil in index.html): the first visit of a browser session
// opens on ink, the POOF! wordmark flies to its place in the masthead and the ink clears in a closing
// circle while the cover arrives in sequence. Once per session, only on the cover; any key or press ends
// it; reduced motion never shows it; a CSS safety hides the veil after 2.6 s.
//
// The veil is server-rendered so it is the first paint. A tiny inline script, run while the page parses
// and before first paint, decides: on a repeat visit (or reduced motion) it hides the veil with a <style>
// in <head>; on the first visit it adds the `.arriving` delays to <head> the same way (the prototype set a
// class on <body>, which server-rendered markup cannot do before paint without a hydration mismatch) and
// flags the visit for this component. React 19 leaves unknown <head> nodes alone during hydration.
import { useEffect, useRef, useState } from 'react';

const SEEN_KEY = 'poof-arrived';
const FLAG = '__poofArrive';
/** Duration of the wordmark's flight, and when the veil is removed (prototype: 1240 / 1290 ms). */
const FLIGHT_MS = 1240;
const DONE_MS = 1290;

// The prototype's `.arriving` rules (motion.css), at the same specificity (`:root` stands in for `.arriving`).
const ARRIVING_CSS =
  ':root .opening{animation-delay:.72s;animation-fill-mode:backwards}' +
  ':root .key{animation-delay:.5s;animation-fill-mode:backwards}' +
  ':root .ribbon{animation-delay:.84s}:root .p1 .ribbon{animation-delay:.92s}' +
  ':root .burst{animation-delay:1.02s}' +
  ':root .brand{visibility:hidden;animation:poof-brand-safety .01s 2.6s forwards}' +
  '@keyframes poof-brand-safety{to{visibility:visible}}';

const BOOT = `(function(){try{var d=document,s=d.createElement('style');s.id='poof-arrival-style';var seen=sessionStorage.getItem('${SEEN_KEY}')==='1';sessionStorage.setItem('${SEEN_KEY}','1');if(seen||matchMedia('(prefers-reduced-motion: reduce)').matches){s.textContent='#arrival{display:none!important}'}else{s.textContent=${JSON.stringify(ARRIVING_CSS)};window.${FLAG}=true}d.head.appendChild(s)}catch(e){}})();`;

declare global {
  interface Window {
    __poofArrive?: boolean;
  }
}

/** Set after the first client render of any shelf page: later client navigations to the cover skip the veil. */
let hydrated = false;
/** The first visit's arrival is due and has not finished. */
let pending = false;

function dropArrivalStyle(): void {
  document.getElementById('poof-arrival-style')?.remove();
}

export function Arrival() {
  const [gone, setGone] = useState(() => hydrated);
  const veil = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLImageElement>(null);

  useEffect(() => {
    hydrated = true;
    // Read the boot script's flag once per page load (an effect may run twice in development).
    if (window[FLAG] === true) {
      window[FLAG] = false;
      pending = true;
    }
    const play = pending;
    const el = veil.current;
    let timer = 0;
    const finish = () => {
      pending = false;
      window.clearTimeout(timer);
      removeEventListener('keydown', finish, true);
      removeEventListener('pointerdown', finish, true);
      dropArrivalStyle();
      setGone(true);
    };
    // Not this visit: the boot script already hid the veil (and it never returns: `hydrated` is set).
    if (!play) return;
    if (!el || !el.animate) {
      timer = window.setTimeout(finish, 0);
      return () => window.clearTimeout(timer);
    }
    addEventListener('keydown', finish, true);
    addEventListener('pointerdown', finish, true);
    const m = mark.current;
    const home = document.querySelector('.brand img')?.getBoundingClientRect();
    const width = m?.offsetWidth ?? 0;
    el.classList.add('clearing');
    if (m && home && width) {
      // The wordmark flies from the middle of the page to its place in the masthead.
      const shape = m.naturalWidth / m.naturalHeight || 2.4;
      const drawn = Math.min(home.width, home.height * shape);
      const dx = home.left + home.width / 2 - innerWidth / 2;
      const dy = home.top + home.height / 2 - innerHeight / 2;
      m.animate(
        [
          { transform: 'rotate(-4deg)', offset: 0 },
          { transform: 'rotate(-4deg)', offset: 0.44 },
          { transform: `translate(${dx}px,${dy}px) scale(${drawn / width}) rotate(-2deg)`, offset: 1 },
        ],
        { duration: FLIGHT_MS, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' },
      );
    }
    timer = window.setTimeout(finish, DONE_MS);
    return () => {
      window.clearTimeout(timer);
      removeEventListener('keydown', finish, true);
      removeEventListener('pointerdown', finish, true);
    };
  }, []);

  if (gone) return null;
  return (
    <>
      <div id="arrival" ref={veil} aria-hidden="true">
        <img className="arrival-mark" ref={mark} src="/art/poof.svg" alt="" />
      </div>
      {/* Static boot code, no data: decides the veil before first paint (see above). */}
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
    </>
  );
}
