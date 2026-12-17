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

/** Probes WebGL2 once and releases the probe context straight away. */
export function hasWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** The environment of the current page. */
export function splitEnv(): SplitEnv {
  return {
    narrow: matchMedia(NARROW_QUERY).matches,
    webgl2: hasWebGL2(),
    stay: new URLSearchParams(location.search).get('stay') === '1',
  };
}

/** The inline script: plain ES5, no imports, the same rule as wantsPhone(). */
export const SPLIT_SCRIPT =
  '(function(){try{' +
  "var s=new URLSearchParams(location.search).get('stay')==='1'," +
  `n=matchMedia('${NARROW_QUERY}').matches,g=null;` +
  "try{g=document.createElement('canvas').getContext('webgl2');if(g){var x=g.getExtension('WEBGL_lose_context');if(x)x.loseContext();}}catch(e){g=null}" +
  `if(!g||(n&&!s))location.replace('${PHONE_PATH}'+location.hash);` +
  '}catch(e){}})();';
