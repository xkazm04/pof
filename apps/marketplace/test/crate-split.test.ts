// The Crate's device split (src/crate/deviceSplit.ts): the inline script that opens the page and the TS rule the
// client re-checks with must agree on every case, and the script must keep the chapter anchor.
import { describe, expect, it } from 'vitest';
import { GL_ATTRS, NARROW_QUERY, PHONE_PATH, SPLIT_SCRIPT, wantsPhone, type SplitEnv } from '@m/crate/deviceSplit';

let lastWindow: { __crateGL?: unknown } = {};

/** Runs SPLIT_SCRIPT against a fake page; returns where it sent the reader, or null. */
function runScript(env: SplitEnv, search: string, hash: string): string | null {
  let went: string | null = null;
  const location = { search, hash, replace: (u: string) => { went = u; } };
  const matchMedia = (q: string) => ({ matches: q === NARROW_QUERY ? env.narrow : false });
  const document = {
    createElement: () => ({ getContext: (k: string) => (k === 'webgl2' && env.webgl2 ? { getExtension: () => ({ loseContext() {} }) } : null) }),
  };
  const window: { __crateGL?: unknown } = {};
  new Function('location', 'matchMedia', 'document', 'URLSearchParams', 'window', SPLIT_SCRIPT)(location, matchMedia, document, URLSearchParams, window);
  lastWindow = window;
  return went;
}

describe('device split', () => {
  const cases: SplitEnv[] = [];
  for (const narrow of [false, true]) for (const webgl2 of [false, true]) for (const stay of [false, true]) cases.push({ narrow, webgl2, stay });

  it.each(cases)('script and wantsPhone agree: %o', (env) => {
    const went = runScript(env, env.stay ? '?stay=1' : '', '#c3');
    expect(went !== null).toBe(wantsPhone(env));
    if (went !== null) expect(went).toBe(`${PHONE_PATH}#c3`);
  });

  it('keeps a wide WebGL2 desktop on the Crate', () => {
    expect(wantsPhone({ narrow: false, webgl2: true, stay: false })).toBe(false);
  });
  it('sends a phone to Ink, unless it asked to stay', () => {
    expect(wantsPhone({ narrow: true, webgl2: true, stay: false })).toBe(true);
    expect(wantsPhone({ narrow: true, webgl2: true, stay: true })).toBe(false);
  });
  it('sends a desktop without WebGL2 to Ink even with ?stay=1', () => {
    expect(wantsPhone({ narrow: false, webgl2: false, stay: true })).toBe(true);
    expect(runScript({ narrow: false, webgl2: false, stay: true }, '?stay=1', '')).toBe(PHONE_PATH);
  });
  it('reads only stay=1 as staying', () => {
    expect(runScript({ narrow: true, webgl2: true, stay: false }, '?stay=0', '')).toBe(PHONE_PATH);
  });

  it('asks WebGL2 once and keeps the probe for the engine, unless it is sending the reader away', () => {
    expect(runScript({ narrow: false, webgl2: true, stay: false }, '', '')).toBeNull();
    expect(lastWindow.__crateGL).toBeTruthy();
    expect(runScript({ narrow: true, webgl2: true, stay: false }, '', '')).toBe(PHONE_PATH);
    expect(lastWindow.__crateGL).toBe(false);
    expect(runScript({ narrow: false, webgl2: false, stay: false }, '', '')).toBe(PHONE_PATH);
    expect(lastWindow.__crateGL).toBe(false);
  });

  it('creates the probe context with the attributes the engine draws with', () => {
    let got: unknown = null;
    const document = { createElement: () => ({ getContext: (_k: string, a: unknown) => { got = a; return { getExtension: () => null }; } }) };
    new Function('location', 'matchMedia', 'document', 'URLSearchParams', 'window', SPLIT_SCRIPT)({ search: '', hash: '', replace() {} }, () => ({ matches: false }), document, URLSearchParams, {});
    expect(got).toEqual(GL_ATTRS);
  });
});
