/**
 * The probe's host page: puts `frame.html` (with this page's query) in an iframe sandboxed with exactly
 * `GAME_FRAME_SANDBOX`, as a real Poof game runs, and keeps the frame's one result on `window.__trial`.
 * A message counts only when it comes from the frame's window with the opaque origin `'null'`. With
 * `probe=env` the frame posts one environment result instead, kept on `window.__trial.env`.
 */
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
// Type-only: importing frame.ts or env.ts for real would run the probe in this page.
import type { TrialEnvResult } from './env.ts';
import type { TrialFrameResult } from './frame.ts';

const RESULT_KIND: TrialFrameResult['kind'] = 'pof.trial-probe-result';
const ENV_KIND: TrialEnvResult['kind'] = 'pof.trial-env-result';

export interface TrialHostState {
  result?: TrialFrameResult;
  /** The environment probes' one result (`probe=env`). */
  env?: TrialEnvResult;
  /** Messages refused: wrong source, wrong origin or not a result. */
  ignored: number;
  /** The WebGL renderer this browser reports to an ordinary page; absent when it reports none. */
  webglRenderer?: string;
}

declare global {
  interface Window {
    __trial?: TrialHostState;
  }
}

function webglRenderer(): string | undefined {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
    if (!gl) return undefined;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r: unknown = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return typeof r === 'string' && r !== '' ? r : undefined;
  } catch {
    return undefined;
  }
}

const state: TrialHostState = { ignored: 0 };
const renderer = webglRenderer();
if (renderer !== undefined) state.webglRenderer = renderer;
window.__trial = state;

const iframe = document.createElement('iframe');
iframe.setAttribute('sandbox', GAME_FRAME_SANDBOX);
iframe.width = '256';
iframe.height = '256';

window.addEventListener('message', (e: MessageEvent) => {
  const data = e.data as { kind?: unknown } | null;
  const fromFrame = e.source !== null && e.source === iframe.contentWindow && e.origin === 'null';
  if (fromFrame && data?.kind === RESULT_KIND && !state.result && !state.env) state.result = data as TrialFrameResult;
  else if (fromFrame && data?.kind === ENV_KIND && !state.result && !state.env) state.env = data as TrialEnvResult;
  else state.ignored++;
});

iframe.src = `./frame.html${location.search}`;
document.body.appendChild(iframe);
