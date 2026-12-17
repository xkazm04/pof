/* Who gets the Crate and who gets Ink to Life (the design brief's device split).
   Phones (max-width 760 px) and devices without WebGL2 go to the phone page, keeping the chapter anchor.
   `?stay=1` (Ink's "Desktop version" link) keeps a narrow screen on the Crate; a missing WebGL2 still goes.

   SPLIT_SCRIPT runs inline at the top of the page's HTML, before the Crate's script or any of its art is
   requested. wantsPhone() is the same rule for code (the client re-checks on mount, because a client-side
   navigation does not run inline scripts). test/crate-split.test.ts keeps the two in step. */

export const PHONE_PATH = '/what-poof-does/phone/';
export const NARROW_QUERY = '(max-width: 760px)';

export interface SplitEnv {
  /** `matchMedia(NARROW_QUERY).matches` */
  narrow: boolean;
  /** A WebGL2 context could be created. */
  webgl2: boolean;
  /** The URL carries `?stay=1`. */
  stay: boolean;
}

/** True when this reader belongs on Ink to Life. */
export function wantsPhone(env: SplitEnv): boolean {
  return !env.webgl2 || (env.narrow && !env.stay);
}

/** The context attributes the Crate draws with. The first probe creates its context with these, so the engine can
    keep that very context instead of creating another. */
export const GL_ATTRS: WebGLContextAttributes = { antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'default' };

declare global {
  interface Window {
    /** The WebGL2 answer, asked once: the probe canvas (its context is the Crate's own), or false for "none". */
    __crateGL?: HTMLCanvasElement | false;
  }
}

/** Probes WebGL2 once. The inline script's answer is reused; without it (a client-side navigation) the probe runs
    here, and either way the probe canvas is kept for the engine (takeProbe) rather than thrown away. */
export function hasWebGL2(): boolean {
  if (window.__crateGL) return true;
  if (window.__crateGL === false) return false;
  try {
    const c = document.createElement('canvas');
    if (!c.getContext('webgl2', GL_ATTRS)) { window.__crateGL = false; return false; }
    window.__crateGL = c;
    return true;
  } catch {
    window.__crateGL = false;
    return false;
  }
}

/** The probe canvas, handed over once: its WebGL2 context becomes the Crate's own. */
export function takeProbe(): HTMLCanvasElement | null {
  const c = window.__crateGL || null;
  window.__crateGL = undefined;
  return c;
}

/** The environment of the current page. */
export function splitEnv(): SplitEnv {
  return {
    narrow: matchMedia(NARROW_QUERY).matches,
    webgl2: hasWebGL2(),
    stay: new URLSearchParams(location.search).get('stay') === '1',
  };
}

/** The inline script: plain ES5, no imports, the same rule as wantsPhone(). It asks WebGL2 once, keeps the probe
    canvas on window for the engine, and gives the context back only when it is sending the reader to Ink. */
export const SPLIT_SCRIPT =
  '(function(){try{' +
  "var s=new URLSearchParams(location.search).get('stay')==='1'," +
  `n=matchMedia('${NARROW_QUERY}').matches,g=null,c=null;` +
  `try{c=document.createElement('canvas');g=c.getContext('webgl2',${JSON.stringify(GL_ATTRS)});}catch(e){g=null}` +
  'window.__crateGL=g?c:false;' +
  `if(!g||(n&&!s)){if(g){var x=g.getExtension('WEBGL_lose_context');if(x)x.loseContext();}window.__crateGL=false;location.replace('${PHONE_PATH}'+location.hash);}` +
  '}catch(e){}})();';
