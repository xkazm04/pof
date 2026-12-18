/**
 * The probe's host page: puts `frame.html` (with this page's query) in an iframe sandboxed with exactly
 * `GAME_FRAME_SANDBOX`, as a real Poof game runs, and keeps the frame's one result on `window.__trial`.
 * A message counts only when it comes from the frame's window with the opaque origin `'null'`.
 */
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
// Type-only: importing frame.ts for real would run the probe in this page.
import type { TrialFrameResult } from './frame.ts';

const RESULT_KIND: TrialFrameResult['kind'] = 'pof.trial-probe-result';

export interface TrialHostState {
  result?: TrialFrameResult;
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
  const data = e.data as Partial<TrialFrameResult> | null;
  if (e.source === null || e.source !== iframe.contentWindow || e.origin !== 'null' || data?.kind !== RESULT_KIND || state.result) {
    state.ignored++;
    return;
  }
  state.result = data as TrialFrameResult;
});

iframe.src = `./frame.html${location.search}`;
document.body.appendChild(iframe);
