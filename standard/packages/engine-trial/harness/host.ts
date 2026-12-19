/**
 * The probe's host page: puts `frame.html` (with this page's query) in an iframe sandboxed with exactly
 * `GAME_FRAME_SANDBOX`, as a real Poof game runs, and keeps the frame's one result on `window.__trial`.
 * A message counts only when it comes from the frame's window with the opaque origin `'null'`. With
 * `probe=env` the frame posts one environment result instead, kept on `window.__trial.env`.
 *
 * With `mode` in the query the frame is `world.html` (the stream runtime, `world.ts`) instead: this page then runs
 * the three services the world frame asks for its bytes (`chunkHost.ts`), counts them on `window.__trial.services`,
 * and keeps the frame's one `TrialWorldResult` on `window.__trial.world` (its buffers transferred to this page).
 */
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
// Type-only: importing frame.ts or env.ts for real would run the probe in this page.
import type { TrialEnvResult } from './env.ts';
import type { TrialFrameResult } from './frame.ts';
import type { TrialWorldResult } from './world.ts';
import { SERVICE_KINDS, serveWorld, type HostServices } from './chunkHost.ts';

const RESULT_KIND: TrialFrameResult['kind'] = 'pof.trial-probe-result';
const ENV_KIND: TrialEnvResult['kind'] = 'pof.trial-env-result';
const WORLD_KIND: TrialWorldResult['kind'] = 'pof.trial-world-result';

export interface TrialHostState {
  result?: TrialFrameResult;
  /** The environment probes' one result (`probe=env`). */
  env?: TrialEnvResult;
  /** The world frame's one result (`mode=...`). */
  world?: TrialWorldResult;
  /** The services' counters while the world frame runs. */
  services?: HostServices;
  /** Messages refused: wrong source, wrong origin or not a result (service requests are counted by their service). */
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
  if (typeof data?.kind === 'string' && SERVICE_KINDS.has(data.kind)) return; // the services' own, counted there
  const fromFrame = e.source !== null && e.source === iframe.contentWindow && e.origin === 'null';
  const first = !state.result && !state.env && !state.world;
  if (fromFrame && first && data?.kind === RESULT_KIND) state.result = data as TrialFrameResult;
  else if (fromFrame && first && data?.kind === ENV_KIND) state.env = data as TrialEnvResult;
  else if (fromFrame && first && data?.kind === WORLD_KIND) state.world = data as TrialWorldResult;
  else state.ignored++;
});

const worldMode = new URLSearchParams(location.search).has('mode');
if (worldMode) {
  // The capture size of the world modes, so a presenting executor's canvas is shown whole.
  iframe.width = '320';
  iframe.height = '180';
}
iframe.src = `./${worldMode ? 'world' : 'frame'}.html${location.search}`;
document.body.appendChild(iframe);
// The services listen before the frame's first request can arrive: the frame's document loads after this task ends.
if (worldMode) state.services = serveWorld(iframe.contentWindow!, new URL('./', location.href).href);
