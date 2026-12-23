/**
 * Model access for the host side of `pof.ai/1`. The game never holds a key or a bridge token:
 * the host attaches the credential (`bridgeAi`'s bearer token) on the way out and forwards only
 * the closed `pof.ai/1` refusal vocabulary on the way back.
 *
 * - `bridgeAi`: Poof Bridge over `pof.bridge/1` (`POST /pof-bridge/ai`), the player's own
 *   subscription CLI. `fetch` and the timer are seams.
 * - `keyAi`: the API-key vault, a typed stub until the vault package lands (always `no-provider`).
 * - `chainAi`: tries the player's providers in the order the manifest's `playerProviders` gives.
 */
import {
  AI_PROTOCOL,
  BRIDGE_PROTOCOL,
  parseBridgeAiResponse,
  parseBridgeStatus,
  type AiMode,
  type AiRefusal,
  type AiRequest,
  type AiResult,
  type BridgeAiRequest,
  type EngineGame,
  type PlayerProvider,
} from '@pof-std/contracts';

export interface AiSeamStatus {
  available: boolean;
  /** The mode this seam serves when available. */
  mode?: AiMode;
  /** A short, player-safe description (`unpaired`, `unreachable`...). */
  detail?: string;
}

export interface AiSeam {
  request(req: AiRequest): Promise<AiResult>;
  /** Whether a provider is reachable; with `capability`, whether one that may serve that capability is. */
  status(capability?: string): Promise<AiSeamStatus>;
}

export function aiRefusal(id: string, reason: AiRefusal, detail?: string): AiResult {
  return detail === undefined
    ? { pof: AI_PROTOCOL, type: 'ai.result', id, ok: false, reason }
    : { pof: AI_PROTOCOL, type: 'ai.result', id, ok: false, reason, detail: detail.slice(0, 500) };
}

/** The slice of `fetch` the bridge client uses, so a test passes a fake. */
export type FetchSeam = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface BridgeAiOptions {
  /** Where Poof Bridge listens, e.g. `http://127.0.0.1:47321` (no trailing `/pof-bridge`). */
  baseUrl: string;
  /** The paired bearer token. Omitted: this device is not paired, every request is `not-granted`. */
  token?: string;
  game: EngineGame;
  fetch: FetchSeam;
  /** How long to wait for the bridge. Bounds the WAIT; the bridge may still finish the work. Default 60 s. */
  timeoutMs?: number;
  /** Timer seam. Default `globalThis.setTimeout` / `clearTimeout`. */
  timers?: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
}

const defaultTimers = {
  set: (fn: () => void, ms: number): unknown => globalThis.setTimeout(fn, ms),
  clear: (h: unknown): void => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export function bridgeAi(options: BridgeAiOptions): AiSeam {
  const base = options.baseUrl.replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? 60_000;
  const timers = options.timers ?? defaultTimers;
  const auth = (): Record<string, string> => (options.token === undefined ? {} : { authorization: `Bearer ${options.token}` });

  /** One bridge call; `timedOut` tells a timeout apart from a network failure. */
  async function call(path: string, init: { method: string; body?: string }): Promise<{ kind: 'ok'; status: number; ok: boolean; body: unknown } | { kind: 'timeout' } | { kind: 'network' }> {
    const ctl = new AbortController();
    let timedOut = false;
    const handle = timers.set(() => {
      timedOut = true;
      ctl.abort();
    }, timeoutMs);
    try {
      const headers: Record<string, string> = { ...auth() };
      if (init.body !== undefined) headers['content-type'] = 'application/json';
      const res = await options.fetch(`${base}${path}`, { method: init.method, headers, ...(init.body === undefined ? {} : { body: init.body }), signal: ctl.signal });
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        body = undefined;
      }
      return { kind: 'ok', status: res.status, ok: res.ok, body };
    } catch {
      return timedOut ? { kind: 'timeout' } : { kind: 'network' };
    } finally {
      timers.clear(handle);
    }
  }

  return {
    async request(req) {
      if (options.token === undefined) return aiRefusal(req.id, 'not-granted', 'this device is not paired with Poof Bridge');
      if (req.input.image !== undefined) return aiRefusal(req.id, 'no-provider', 'Poof Bridge serves text only');
      if (req.input.messages.length === 0) return aiRefusal(req.id, 'provider-error', 'a request needs at least one message');
      const cap = options.game.ai?.capabilities.find((c) => c.id === req.capability);
      const body: BridgeAiRequest = {
        pof: BRIDGE_PROTOCOL,
        gameId: options.game.id,
        capability: req.capability,
        input: req.input.schema === undefined ? { messages: req.input.messages } : { messages: req.input.messages, schema: req.input.schema },
        ...(cap?.maxOutputTokens === undefined ? {} : { maxOutputTokens: cap.maxOutputTokens }),
      };
      const r = await call('/pof-bridge/ai', { method: 'POST', body: JSON.stringify(body) });
      if (r.kind === 'timeout') return aiRefusal(req.id, 'timeout', `Poof Bridge did not answer in ${timeoutMs} ms`);
      if (r.kind === 'network') return aiRefusal(req.id, 'provider-error', 'Poof Bridge is unreachable');
      const parsed = parseBridgeAiResponse(r.body);
      if (!parsed.ok) {
        if (r.status === 401 || r.status === 403) return aiRefusal(req.id, 'not-granted', 'Poof Bridge refused this device');
        return aiRefusal(req.id, 'provider-error', `Poof Bridge sent an unreadable answer (HTTP ${r.status})`);
      }
      const b = parsed.value;
      if (!b.ok) return aiRefusal(req.id, b.reason, b.detail);
      const output: { text?: string; json?: unknown } = {};
      if (b.output.text !== undefined) output.text = b.output.text;
      if (b.output.json !== undefined) output.json = b.output.json;
      const usage: { inputTokens?: number; outputTokens?: number } = {};
      if (b.usage.inputTokens !== undefined) usage.inputTokens = b.usage.inputTokens;
      if (b.usage.outputTokens !== undefined) usage.outputTokens = b.usage.outputTokens;
      return { pof: AI_PROTOCOL, type: 'ai.result', id: req.id, ok: true, output, ranOn: { mode: 'player', provider: b.provider, model: b.model }, usage };
    },
    async status() {
      const r = await call('/pof-bridge/status', { method: 'GET' });
      if (r.kind !== 'ok') return { available: false, detail: 'unreachable' };
      const parsed = parseBridgeStatus(r.body);
      if (!parsed.ok) return { available: false, detail: 'unreadable status' };
      if (options.token === undefined || !parsed.value.paired) return { available: false, detail: 'unpaired' };
      if (!parsed.value.providers.some((p) => p.available)) return { available: false, detail: 'no provider' };
      return { available: true, mode: 'player' };
    },
  };
}

/** The API-key provider: a typed stub until the key vault package exists. */
export function keyAi(): AiSeam {
  const detail = 'the API-key vault is not available yet';
  return {
    request: async (req) => aiRefusal(req.id, 'no-provider', detail),
    status: async () => ({ available: false, detail }),
  };
}

export interface ChainAiOptions {
  game: EngineGame;
  providers: Partial<Record<PlayerProvider, AiSeam>>;
}

/** Refusals that end the chain: the player said no, or the budget is spent; trying elsewhere would override them. */
const FINAL: readonly AiRefusal[] = ['refused-by-player', 'budget-exhausted'];

/**
 * Serves `player`-mode capabilities through the providers in `playerProviders[capability]` order
 * (default `bridge`, then `key`). A refusal falls through to the next provider unless it is final;
 * the last refusal is the answer.
 */
export function chainAi(options: ChainAiOptions): AiSeam {
  const order = (capability: string): PlayerProvider[] => options.game.playerProviders?.[capability] ?? ['bridge', 'key'];
  // Questions asked together (one per capability) share one round trip per provider.
  const asking = new Map<PlayerProvider, Promise<boolean>>();
  const reachable = (name: PlayerProvider): Promise<boolean> => {
    const seam = options.providers[name];
    if (seam === undefined) return Promise.resolve(false);
    const open = asking.get(name);
    if (open !== undefined) return open;
    // A provider whose status throws is unavailable.
    const asked = (async () => (await seam.status()).available)().catch(() => false).finally(() => asking.delete(name));
    asking.set(name, asked);
    return asked;
  };
  return {
    async request(req) {
      const cap = options.game.ai?.capabilities.find((c) => c.id === req.capability);
      if (cap === undefined) return aiRefusal(req.id, 'not-granted', `capability ${req.capability} is not declared`);
      if (!cap.modes.includes('player')) return aiRefusal(req.id, 'no-provider', `this host serves only 'player' mode; ${req.capability} wants ${cap.modes.join(', ')}`);
      // When every provider refuses, the answer is the first refusal that says more than
      // `no-provider` (a bridge that is down beats a vault that does not exist), else the first.
      let answer: AiResult | undefined;
      for (const name of order(req.capability)) {
        const seam = options.providers[name];
        if (seam === undefined) continue;
        let r: AiResult;
        try {
          r = await seam.request(req);
        } catch {
          r = aiRefusal(req.id, 'provider-error', `${name} provider failed`);
        }
        if (r.ok || FINAL.includes(r.reason)) return r;
        if (answer === undefined || (!answer.ok && answer.reason === 'no-provider' && r.reason !== 'no-provider')) answer = r;
      }
      return answer ?? aiRefusal(req.id, 'no-provider', 'no player provider is configured');
    },
    async status(capability) {
      const names = capability === undefined ? (Object.keys(options.providers) as PlayerProvider[]) : order(capability);
      for (const name of names) if (await reachable(name)) return { available: true, mode: 'player' };
      return { available: false, detail: 'no player provider is reachable' };
    },
  };
}
