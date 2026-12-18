/**
 * The dev player's host page: engine-host's host side around the game frame, plus a status strip.
 *
 * Query parameters: `?bridge=<url>` (Poof Bridge base URL; default this page's hostname on port
 * 47321), `?tier=full|reduced|floor` (suggested fidelity tier). The bridge token is read from
 * `localStorage['poof.bridge.token']` on the HOST origin; the game frame never sees it.
 */
import { parseEngineGame, type FidelityTier } from '@pof-std/contracts';
import {
  bridgeAi,
  chainAi,
  createFileStore,
  createHost,
  createIndexedDbSaveStore,
  domDownload,
  domPick,
  keyAi,
  type HostIssue,
} from '@pof-std/engine-host';

export const DEFAULT_BRIDGE_PORT = 47321;

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`#${id} missing`);
  return el;
};

function fail(message: string): void {
  const el = $('error');
  el.hidden = false;
  el.textContent = message;
}

async function main(): Promise<void> {
  const raw: unknown = await (await fetch('/__poof/game.json')).json();
  const parsed = parseEngineGame(raw);
  if (!parsed.ok) {
    fail(`game.poof.json is invalid:\n${parsed.issues.map((i) => `${i.path}: ${i.message}`).join('\n')}`);
    return;
  }
  const game = parsed.value;
  const params = new URLSearchParams(location.search);
  const tierParam = params.get('tier');
  const tier: FidelityTier = tierParam === 'reduced' || tierParam === 'floor' ? tierParam : 'full';
  const bridgeUrl = params.get('bridge') ?? `${location.protocol}//${location.hostname}:${DEFAULT_BRIDGE_PORT}`;
  let token: string | undefined;
  try {
    token = localStorage.getItem('poof.bridge.token') ?? undefined;
  } catch {
    token = undefined;
  }

  const bridge = bridgeAi({ baseUrl: bridgeUrl, game, fetch: (u, i) => fetch(u, i), timeoutMs: 60_000, ...(token === undefined ? {} : { token }) });
  const ai = chainAi({ game, providers: { bridge, key: keyAi() } });
  let issues = 0;
  const host = createHost({
    iframe: $('frame') as HTMLIFrameElement,
    src: '/game/',
    game,
    tier,
    stores: {
      host: createIndexedDbSaveStore(),
      file: createFileStore({ seams: { download: domDownload(document), pick: domPick(document) } }),
    },
    ai,
    onIssue: (i: HostIssue) => {
      issues += 1;
      $('s-issues').textContent = String(issues);
      $('s-issues').title = `${i.kind}: ${i.detail}`;
    },
    onReady: () => {
      $('s-ready').textContent = 'ready';
    },
  });

  $('s-game').textContent = `${game.title} ${game.version}`;
  $('s-tier').textContent = tier;
  const served = await host.core.servedStores();
  $('s-stores').textContent = `declared ${game.saves.stores.join(',')} / served ${served.join(',') || 'none'}`;

  // fps of the HOST page (the game frame reports none over pof.host/1).
  let frames = 0;
  let since = performance.now();
  const tick = (t: number): void => {
    frames += 1;
    if (t - since >= 1000) {
      $('s-fps').textContent = String(Math.round((frames * 1000) / (t - since)));
      frames = 0;
      since = t;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const pollBridge = async (): Promise<void> => {
    const s = await bridge.status();
    $('s-bridge').textContent = s.available ? 'ready' : (s.detail ?? 'unavailable');
    $('s-bridge').title = bridgeUrl;
  };
  void pollBridge();
  setInterval(() => void pollBridge(), 5_000);
}

main().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
