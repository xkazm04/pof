/**
 * The probe's host page: puts `frame.html` (with this page's query) in an iframe sandboxed with exactly
 * `GAME_FRAME_SANDBOX`, as a real Poof game runs, and keeps the frame's one result on `window.__trial`.
 * A message counts only when it comes from the frame's window with the opaque origin `'null'`. With
 * `probe=env` the frame posts one environment result instead, kept on `window.__trial.env`.
 *
 * With `mode` in the query the frame is `world.html` (the stream runtime, `world.ts`) instead: this page then runs
 * the three services the world frame asks for its bytes (`chunkHost.ts`), counts them and times their work on
 * `window.__trial.services`, keeps the frame's last progress message on `window.__trial.progress`, and keeps the
 * frame's one `TrialWorldResult` on `window.__trial.world` (its buffers transferred to this page).
 */
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
// Type-only: importing frame.ts or env.ts for real would run the probe in this page.
import type { TrialEnvResult } from './env.ts';
import type { TrialFrameResult } from './frame.ts';
import type { TrialWorldResult } from './world.ts';
import { PROGRESS_KIND, SERVICE_KINDS, isWorldProgress, serveWorld, type HostServices } from './chunkHost.ts';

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
  /**
   * The world frame's last progress message (`chunkHost.ts` `WorldProgress`) and how many it sent: where the mode is
   * and what it awaits. A runner whose page never answers reads this to say where it stopped.
   */
  progress?: { mode: string; stage: string; detail?: string; at: number; count: number };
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
  if (fromFrame && data?.kind === PROGRESS_KIND && isWorldProgress(data)) {
    // Not a result: only the last one is kept, with a count.
    const { mode, stage, at, detail } = data;
    state.progress = { mode, stage, at, count: (state.progress?.count ?? 0) + 1, ...(detail === undefined ? {} : { detail }) };
    return;
  }
  const first = !state.result && !state.env && !state.world;
  if (fromFrame && first && data?.kind === RESULT_KIND) state.result = data as TrialFrameResult;
  else if (fromFrame && first && data?.kind === ENV_KIND) state.env = data as TrialEnvResult;
  else if (fromFrame && first && data?.kind === WORLD_KIND) state.world = data as TrialWorldResult;
  else state.ignored++;
});

const query = new URLSearchParams(location.search);
const worldMode = query.has('mode');
if (worldMode) {
  // The size of the frame's canvas, so a presenting executor's canvas is shown whole: the capture size, or for the
  // modes that render to the visible canvas (`timed`, `present`) the query's width and height or their defaults.
  const mode = query.get('mode');
  const visible = mode === 'timed' ? { width: 1280, height: 720 } : mode === 'present' ? { width: 1920, height: 1080 } : { width: 320, height: 180 };
  const side = (k: 'width' | 'height'): string => {
    const n = Number(query.get(k));
    return mode !== 'timed' && mode !== 'present' ? String(visible[k]) : Number.isSafeInteger(n) && n > 0 ? String(n) : String(visible[k]);
  };
  iframe.width = side('width');
  iframe.height = side('height');
  if (mode === 'timed' || mode === 'present') {
    // The frame at the page's origin as a block, so a viewport of the canvas's size shows it whole with no scrollbar.
    iframe.style.border = '0';
    iframe.style.display = 'block';
    document.body.style.margin = '0';
  }
}
iframe.src = `./${worldMode ? 'world' : 'frame'}.html${location.search}`;
document.body.appendChild(iframe);
// The services listen before the frame's first request can arrive: the frame's document loads after this task ends.
if (worldMode) state.services = serveWorld(iframe.contentWindow!, new URL('./', location.href).href);
