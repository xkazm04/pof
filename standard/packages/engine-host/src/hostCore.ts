/**
 * The host's message broker, with no DOM: data in, replies out through `send`.
 *
 * Every rule of the sandboxed frame's reach lives here, once:
 *  - every inbound message is validated (`parseHostMessage` / `parseAiMessage`) before any field
 *    is trusted; a malformed one is refused `invalid` when it names a request id, else dropped;
 *  - every request id is answered exactly once (a duplicate in-flight id is dropped);
 *  - a store the manifest did not declare is refused `not-declared`; a declared store this host
 *    does not serve is `unavailable`; saves are namespaced by the MANIFEST's game id, so a frame
 *    cannot reach another game's saves by writing another id;
 *  - model calls go only to capabilities the manifest declares;
 *  - a token bucket bounds the request rate (`quota` / `budget-exhausted` past it).
 * The clock for the bucket is a seam (`now`): the broker owns no time of its own.
 */
import {
  AI_PROTOCOL,
  HOST_PROTOCOL,
  parseAiMessage,
  parseHostMessage,
  type AiMessage,
  type AiStatusResult,
  type EngineGame,
  type FidelityTier,
  type HostMessage,
  type HostRefusal,
  type HostStore,
  type SaveDoc,
  type SaveSummary,
} from '@pof-std/contracts';
import { aiRefusal, type AiSeam } from './ai.ts';
import type { FileSaveStore } from './fileStore.ts';
import type { StoreResult } from './saveDoc.ts';
import type { SaveStore } from './store.ts';

export type OutboundMessage = HostMessage | AiMessage;

export interface HostIssue {
  kind: 'malformed' | 'unknown-protocol' | 'wrong-direction' | 'duplicate-id' | 'rate-limited' | 'wrong-game' | 'seam-threw';
  detail: string;
}

export interface HostCoreOptions {
  game: EngineGame;
  send: (msg: OutboundMessage) => void;
  stores?: { host?: SaveStore; file?: FileSaveStore };
  ai?: AiSeam;
  tier?: FidelityTier;
  /** Token bucket: `burst` requests at once, refilled at `perSecond`. Default 40 / 20. */
  rate?: { burst: number; perSecond: number };
  /** Monotonic ms for the rate limiter. Default `performance.now()`. */
  now?: () => number;
  onIssue?: (issue: HostIssue) => void;
  onReady?: () => void;
}

export interface HostCore {
  /** Handle one inbound message; resolves once its answer (if any) was sent. Never throws. */
  receive(data: unknown): Promise<void>;
  /** Tell the game about a lifecycle change. */
  lifecycle(state: 'pause' | 'resume' | 'hidden' | 'visible'): void;
  /** The stores this host serves for this game (declared AND available). */
  servedStores(): Promise<HostStore[]>;
}

/** Request type -> the result type that answers it (for refusing a malformed request). */
const ANSWER: Record<string, 'save.list.result' | 'save.get.result' | 'save.done'> = {
  'save.list': 'save.list.result',
  'save.get': 'save.get.result',
  'save.import': 'save.get.result',
  'save.put': 'save.done',
  'save.delete': 'save.done',
};

const HOST_TO_GAME = new Set(['host.welcome', 'host.lifecycle', 'save.list.result', 'save.get.result', 'save.done', 'ai.result', 'ai.status.result']);

const validId = (x: unknown): x is string => typeof x === 'string' && x.length >= 1 && x.length <= 100;

export function createHostCore(options: HostCoreOptions): HostCore {
  const { game, send } = options;
  const declared = new Set(game.saves.stores);
  const now = options.now ?? (() => globalThis.performance.now());
  const rate = options.rate ?? { burst: 40, perSecond: 20 };
  let tokens = rate.burst;
  let last = now();
  const inflight = new Set<string>();
  let lifecycleSeq = 0;
  const issue = (kind: HostIssue['kind'], detail: string): void => options.onIssue?.({ kind, detail });

  const takeToken = (): boolean => {
    const t = now();
    tokens = Math.min(rate.burst, tokens + ((t - last) / 1000) * rate.perSecond);
    last = t;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };

  const refusal = (type: 'save.list.result' | 'save.get.result' | 'save.done', id: string, reason: HostRefusal, detail?: string): HostMessage =>
    (detail === undefined
      ? { pof: HOST_PROTOCOL, type, id, ok: false, reason }
      : { pof: HOST_PROTOCOL, type, id, ok: false, reason, detail: detail.slice(0, 500) }) as HostMessage;

  /** Which store serves `kind`, or why none does. */
  function store(kind: HostStore): { ok: true } | { ok: false; reason: HostRefusal; detail: string } {
    if (!declared.has(kind)) return { ok: false, reason: 'not-declared', detail: `${game.id} does not declare the ${kind} store` };
    if (options.stores?.[kind] === undefined) return { ok: false, reason: 'unavailable', detail: `this host does not serve the ${kind} store` };
    return { ok: true };
  }

  async function servedStores(): Promise<HostStore[]> {
    const out: HostStore[] = [];
    for (const kind of ['host', 'file'] as const) {
      const s = options.stores?.[kind];
      if (!declared.has(kind) || s === undefined) continue;
      try {
        if (await s.available()) out.push(kind);
      } catch {
        // unavailable
      }
    }
    return out;
  }

  async function safe<T>(fn: () => Promise<StoreResult<T>>): Promise<StoreResult<T>> {
    try {
      return await fn();
    } catch (e) {
      issue('seam-threw', e instanceof Error ? e.message : String(e));
      return { ok: false, reason: 'unavailable', detail: 'the store failed' };
    }
  }

  async function aiStatus(id: string): Promise<AiStatusResult> {
    // Asked per capability: a game may list different providers for each one.
    const statusOf = async (capability: string): Promise<{ available: boolean; mode?: string }> => {
      try {
        return (await options.ai?.status(capability)) ?? { available: false };
      } catch (e) {
        issue('seam-threw', e instanceof Error ? e.message : String(e));
        return { available: false };
      }
    };
    const caps = game.ai?.capabilities ?? [];
    const answers = await Promise.all(caps.map((cap) => statusOf(cap.id)));
    const capabilities: AiStatusResult['capabilities'] = {};
    caps.forEach((cap, i) => {
      const status = answers[i];
      const mode = (status.mode ?? 'player') as (typeof cap.modes)[number];
      capabilities[cap.id] = status.available && cap.modes.includes(mode) ? { available: true, mode } : { available: false };
    });
    return { pof: AI_PROTOCOL, type: 'ai.status.result', id, capabilities };
  }

  async function handleHost(msg: HostMessage, reply: (m: OutboundMessage) => void): Promise<void> {
    switch (msg.type) {
      case 'host.hello': {
        if (msg.gameId !== game.id) {
          issue('wrong-game', `hello from ${msg.gameId}, this host runs ${game.id}`);
          return;
        }
        const stores = await servedStores();
        let ai = false;
        try {
          ai = options.ai !== undefined && (await options.ai.status()).available;
        } catch {
          ai = false;
        }
        reply({ pof: HOST_PROTOCOL, type: 'host.welcome', id: msg.id, stores, ai, ...(options.tier === undefined ? {} : { tier: options.tier }) });
        return;
      }
      case 'game.ready':
        options.onReady?.();
        return;
      case 'save.list': {
        const s = store(msg.store);
        if (!s.ok) return reply(refusal('save.list.result', msg.id, s.reason, s.detail));
        if (msg.store === 'file') return reply(refusal('save.list.result', msg.id, 'invalid', 'the file store cannot list; use save.import'));
        const r = await safe<SaveSummary[]>(() => (options.stores?.host as SaveStore).list(game.id));
        return reply(r.ok ? { pof: HOST_PROTOCOL, type: 'save.list.result', id: msg.id, ok: true, slots: r.value } : refusal('save.list.result', msg.id, r.reason, r.detail));
      }
      case 'save.get': {
        const s = store('host');
        if (!s.ok) return reply(refusal('save.get.result', msg.id, s.reason, s.detail));
        const r = await safe<SaveDoc>(() => (options.stores?.host as SaveStore).get(game.id, msg.slot));
        return reply(r.ok ? { pof: HOST_PROTOCOL, type: 'save.get.result', id: msg.id, ok: true, save: r.value } : refusal('save.get.result', msg.id, r.reason, r.detail));
      }
      case 'save.import': {
        const s = store('file');
        if (!s.ok) return reply(refusal('save.get.result', msg.id, s.reason, s.detail));
        const r = await safe<SaveDoc>(() => (options.stores?.file as FileSaveStore).import(game.id));
        return reply(r.ok ? { pof: HOST_PROTOCOL, type: 'save.get.result', id: msg.id, ok: true, save: r.value } : refusal('save.get.result', msg.id, r.reason, r.detail));
      }
      case 'save.put': {
        const s = store(msg.store);
        if (!s.ok) return reply(refusal('save.done', msg.id, s.reason, s.detail));
        if (msg.save.gameId !== game.id) return reply(refusal('save.done', msg.id, 'invalid', `save.gameId ${msg.save.gameId} is not ${game.id}`));
        const r =
          msg.store === 'host'
            ? await safe<unknown>(() => (options.stores?.host as SaveStore).put(msg.save))
            : await safe<unknown>(() => (options.stores?.file as FileSaveStore).export(msg.save));
        return reply(r.ok ? { pof: HOST_PROTOCOL, type: 'save.done', id: msg.id, ok: true } : refusal('save.done', msg.id, r.reason, r.detail));
      }
      case 'save.delete': {
        const s = store('host');
        if (!s.ok) return reply(refusal('save.done', msg.id, s.reason, s.detail));
        const r = await safe<unknown>(() => (options.stores?.host as SaveStore).delete(game.id, msg.slot));
        return reply(r.ok ? { pof: HOST_PROTOCOL, type: 'save.done', id: msg.id, ok: true } : refusal('save.done', msg.id, r.reason, r.detail));
      }
      default:
        issue('wrong-direction', `${msg.type} is a host-to-game message`);
    }
  }

  async function handleAi(msg: AiMessage, reply: (m: OutboundMessage) => void): Promise<void> {
    if (msg.type === 'ai.status') return reply(await aiStatus(msg.id));
    if (msg.type !== 'ai.request') {
      issue('wrong-direction', `${msg.type} is a host-to-game message`);
      return;
    }
    if (!(game.ai?.capabilities ?? []).some((c) => c.id === msg.capability)) {
      return reply(aiRefusal(msg.id, 'not-granted', `capability ${msg.capability} is not declared`));
    }
    if (options.ai === undefined) return reply(aiRefusal(msg.id, 'no-provider', 'this host has no model provider'));
    let result;
    try {
      result = await options.ai.request(msg);
    } catch (e) {
      issue('seam-threw', e instanceof Error ? e.message : String(e));
      return reply(aiRefusal(msg.id, 'provider-error', 'the provider failed'));
    }
    const checked = parseAiMessage({ ...result, id: msg.id });
    if (!checked.ok || checked.value.type !== 'ai.result') return reply(aiRefusal(msg.id, 'provider-error', 'the provider returned a malformed result'));
    return reply(checked.value);
  }

  return {
    async receive(data) {
      try {
        if (typeof data !== 'object' || data === null) {
          issue('malformed', 'not an object');
          return;
        }
        const o = data as { pof?: unknown; type?: unknown; id?: unknown };
        if (o.pof !== HOST_PROTOCOL && o.pof !== AI_PROTOCOL) {
          issue('unknown-protocol', `pof=${String(o.pof).slice(0, 40)}`);
          return;
        }
        if (typeof o.type === 'string' && HOST_TO_GAME.has(o.type)) {
          issue('wrong-direction', `${o.type} is a host-to-game message`);
          return;
        }
        const id = o.id;
        if (!validId(id)) {
          issue('malformed', 'request without a usable id');
          return;
        }
        if (inflight.has(id)) {
          issue('duplicate-id', `id ${id} is already in flight`);
          return;
        }
        inflight.add(id);
        let answered = false;
        const reply = (m: OutboundMessage): void => {
          if (answered) return;
          answered = true;
          send(m);
        };
        const type = typeof o.type === 'string' ? o.type : '';
        try {
          if (!takeToken()) {
            issue('rate-limited', `${type} ${id}`);
            if (o.pof === AI_PROTOCOL && type === 'ai.request') reply(aiRefusal(id, 'budget-exhausted', 'too many requests; slow down'));
            else if (ANSWER[type] !== undefined) reply(refusal(ANSWER[type], id, 'quota', 'too many requests; slow down'));
            return;
          }
          if (o.pof === AI_PROTOCOL) {
            const parsed = parseAiMessage(data);
            if (!parsed.ok) {
              issue('malformed', parsed.issues.map((i) => `${i.path}: ${i.message}`).join('; '));
              // pof.ai/1 has no `invalid` reason; a request the host cannot read is not granted.
              if (type === 'ai.request') reply(aiRefusal(id, 'not-granted', 'malformed ai.request'));
              return;
            }
            await handleAi(parsed.value, reply);
            return;
          }
          const parsed = parseHostMessage(data);
          if (!parsed.ok) {
            const detail = parsed.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
            issue('malformed', detail);
            if (ANSWER[type] !== undefined) reply(refusal(ANSWER[type], id, 'invalid', detail));
            return;
          }
          await handleHost(parsed.value, reply);
        } catch (e) {
          issue('seam-threw', e instanceof Error ? e.message : String(e));
        } finally {
          inflight.delete(id);
          // Every request that has an answer type gets exactly one, even when a handler threw.
          if (!answered) {
            if (o.pof === AI_PROTOCOL && type === 'ai.request') reply(aiRefusal(id, 'provider-error', 'the host failed'));
            else if (o.pof === HOST_PROTOCOL && ANSWER[type] !== undefined) reply(refusal(ANSWER[type], id, 'unavailable', 'the host failed'));
          }
        }
      } catch (e) {
        issue('seam-threw', e instanceof Error ? e.message : String(e));
      }
    },
    lifecycle(state) {
      lifecycleSeq += 1;
      send({ pof: HOST_PROTOCOL, type: 'host.lifecycle', id: `life-${lifecycleSeq}`, state });
    },
    servedStores,
  };
}
