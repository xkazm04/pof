/**
 * The host page's DOM binding: put the game in a sandboxed iframe and wire `postMessage` to the
 * broker (`createHostCore`).
 *
 * The frame gets `sandbox="allow-scripts"` and nothing else: no `allow-same-origin`, so the game
 * runs as an OPAQUE origin and can read nothing of the host's storage, cookies or DOM; no
 * `allow-downloads`, `allow-popups`, `allow-top-navigation` or `allow-forms`. Its only reach is
 * the messages the broker answers.
 *
 * Inbound messages count only when `event.source` is this frame's window and `event.origin` is
 * allowed (an opaque origin reports `"null"`). Outbound messages are posted to that window object
 * with target origin `"*"`, because an opaque origin cannot be named; the window reference is the
 * address. If the frame navigates itself elsewhere, the new document is still sandboxed and is
 * answered only for what it asks, exactly as the game would be.
 */
import type { EngineGame, FidelityTier } from '@pof-std/contracts';
import type { AiSeam } from './ai.ts';
import type { FileSaveStore } from './fileStore.ts';
import { createHostCore, type HostCore, type HostIssue } from './hostCore.ts';
import type { SaveStore } from './store.ts';

export const GAME_FRAME_SANDBOX = 'allow-scripts';

export interface CreateHostOptions {
  /** The frame to use. Its `sandbox` is set to exactly `allow-scripts` before `src` is set. */
  iframe: HTMLIFrameElement;
  /** The game page URL. */
  src: string;
  game: EngineGame;
  stores?: { host?: SaveStore; file?: FileSaveStore };
  ai?: AiSeam;
  tier?: FidelityTier;
  /** Origins accepted for inbound messages. Default `["null"]` (the sandboxed frame's opaque origin). */
  allowedOrigins?: readonly string[];
  rate?: { burst: number; perSecond: number };
  onIssue?: (issue: HostIssue) => void;
  onReady?: () => void;
  /** The host window. Default the iframe's owner window. */
  window?: Window;
}

export interface Host {
  core: HostCore;
  pause(): void;
  resume(): void;
  dispose(): void;
}

export function createHost(options: CreateHostOptions): Host {
  const { iframe } = options;
  const win = options.window ?? iframe.ownerDocument.defaultView;
  if (win === null) throw new Error('createHost: the iframe is not in a window');
  const allowed = new Set(options.allowedOrigins ?? ['null']);

  iframe.setAttribute('sandbox', GAME_FRAME_SANDBOX);
  if ((iframe.getAttribute('sandbox') ?? '').split(/\s+/).includes('allow-same-origin')) throw new Error('createHost: the game frame must not be allow-same-origin');

  const core = createHostCore({
    game: options.game,
    send: (msg) => iframe.contentWindow?.postMessage(msg, '*'),
    ...(options.stores === undefined ? {} : { stores: options.stores }),
    ...(options.ai === undefined ? {} : { ai: options.ai }),
    ...(options.tier === undefined ? {} : { tier: options.tier }),
    ...(options.rate === undefined ? {} : { rate: options.rate }),
    ...(options.onIssue === undefined ? {} : { onIssue: options.onIssue }),
    ...(options.onReady === undefined ? {} : { onReady: options.onReady }),
  });

  const onMessage = (e: MessageEvent): void => {
    if (e.source === null || e.source !== iframe.contentWindow) return;
    if (!allowed.has(e.origin)) {
      options.onIssue?.({ kind: 'unknown-protocol', detail: `message from origin ${e.origin} refused` });
      return;
    }
    void core.receive(e.data);
  };
  const doc = iframe.ownerDocument;
  const onVisibility = (): void => core.lifecycle(doc.visibilityState === 'hidden' ? 'hidden' : 'visible');

  win.addEventListener('message', onMessage);
  doc.addEventListener('visibilitychange', onVisibility);
  iframe.src = options.src;

  return {
    core,
    pause: () => core.lifecycle('pause'),
    resume: () => core.lifecycle('resume'),
    dispose() {
      win.removeEventListener('message', onMessage);
      doc.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
