/**
 * The game side of `pof.host/1`: a promise client the game uses from inside its sandboxed frame.
 *
 * Every call resolves exactly once, never rejects, and never hangs: a host that does not answer
 * in time yields `unavailable` (saves) or `timeout` (model calls). Replies are validated before
 * they are trusted, and only messages whose `source` is the parent window are read.
 */
import {
  AI_PROTOCOL,
  HOST_PROTOCOL,
  isAiMessage,
  isHostMessage,
  parseAiMessage,
  parseHostMessage,
  type AiRequest,
  type AiResult,
  type AiStatusResult,
  type FidelityTier,
  type HostRefusal,
  type HostStore,
  type SaveDoc,
  type SaveSlot,
  type SaveSummary,
} from '@pof-std/contracts';
import { aiRefusal } from './ai.ts';

export type HostReply<T> = { ok: true; value: T } | { ok: false; reason: HostRefusal; detail?: string };

export interface Welcome {
  stores: HostStore[];
  ai: boolean;
  tier?: FidelityTier;
}

export type LifecycleState = 'pause' | 'resume' | 'hidden' | 'visible';

export interface HostClient {
  /** Say hello; resolves with the host's welcome, or `unavailable` when no host answers. */
  hello(): Promise<HostReply<Welcome>>;
  /** Tell the host the game is up (no answer). */
  ready(): void;
  saves: {
    list(store: HostStore): Promise<HostReply<SaveSummary[]>>;
    get(slot: SaveSlot): Promise<HostReply<SaveDoc>>;
    put(store: HostStore, save: SaveDoc): Promise<HostReply<true>>;
    delete(slot: SaveSlot): Promise<HostReply<true>>;
    /** Ask the host to let the player pick a save file. */
    import(): Promise<HostReply<SaveDoc>>;
    /** Download the save as a file (`put` to the `file` store). */
    export(save: SaveDoc): Promise<HostReply<true>>;
  };
  ai: {
    request(capability: string, input: AiRequest['input']): Promise<AiResult>;
    status(): Promise<HostReply<AiStatusResult['capabilities']>>;
  };
  /** Subscribe to `host.lifecycle`; returns the unsubscribe function. */
  onLifecycle(fn: (state: LifecycleState) => void): () => void;
  close(): void;
}

/** The slice of a window the client posts to (the parent) and listens on (the frame itself). */
export interface PostTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}
export interface ListenTarget {
  addEventListener(type: 'message', fn: (e: MessageEvent) => void): void;
  removeEventListener(type: 'message', fn: (e: MessageEvent) => void): void;
}

export interface ConnectHostOptions {
  gameId: string;
  engineVersion: string;
  /** Where replies arrive. Default `globalThis` (the frame's window). */
  self?: ListenTarget;
  /** Target origin for posts. Default `"*"`: an opaque-origin frame cannot reliably name its host. */
  hostOrigin?: string;
  /** Wait for an answer to hello and saves. Default 5 s. */
  timeoutMs?: number;
  /** Wait for a model answer. Default 90 s (longer than the host's own bridge timeout). */
  aiTimeoutMs?: number;
  /** Wait for the player to pick a file. Default 10 min. */
  importTimeoutMs?: number;
  /** Timer seam. Default `globalThis.setTimeout` / `clearTimeout`. */
  timers?: { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void };
}

type Pending = { resolve: (msg: unknown) => void; timer: unknown; onTimeout: () => unknown };

export function connectHost(parent: PostTarget, options: ConnectHostOptions): HostClient {
  const self = options.self ?? (globalThis as unknown as ListenTarget);
  const hostOrigin = options.hostOrigin ?? '*';
  const timeoutMs = options.timeoutMs ?? 5_000;
  const aiTimeoutMs = options.aiTimeoutMs ?? 90_000;
  const importTimeoutMs = options.importTimeoutMs ?? 600_000;
  const timers = options.timers ?? {
    set: (fn: () => void, ms: number): unknown => globalThis.setTimeout(fn, ms),
    clear: (h: unknown): void => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  const pending = new Map<string, Pending>();
  const lifecycle = new Set<(s: LifecycleState) => void>();
  let seq = 0;
  const nextId = (): string => `g-${(seq += 1)}`;

  const onMessage = (e: MessageEvent): void => {
    if (e.source !== (parent as unknown)) return;
    const data: unknown = e.data;
    let msg: { type: string; id: string } | undefined;
    if (isHostMessage(data)) {
      const p = parseHostMessage(data);
      if (p.ok) msg = p.value;
    } else if (isAiMessage(data)) {
      const p = parseAiMessage(data);
      if (p.ok) msg = p.value;
    }
    if (msg === undefined) return;
    if (msg.type === 'host.lifecycle') {
      const state = (msg as unknown as { state: LifecycleState }).state;
      for (const fn of lifecycle) fn(state);
      return;
    }
    const p = pending.get(msg.id);
    if (p === undefined) return;
    pending.delete(msg.id);
    timers.clear(p.timer);
    p.resolve(msg);
  };
  self.addEventListener('message', onMessage);

  /** Send `msg` and resolve with the validated answer, or with `onTimeout()` after `ms`. */
  function ask<T>(msg: { id: string } & Record<string, unknown>, ms: number, onTimeout: () => T): Promise<unknown> {
    return new Promise((resolve) => {
      const timer = timers.set(() => {
        if (pending.delete(msg.id)) resolve(onTimeout());
      }, ms);
      pending.set(msg.id, { resolve, timer, onTimeout });
      try {
        parent.postMessage(msg, hostOrigin);
      } catch {
        pending.delete(msg.id);
        timers.clear(timer);
        resolve(onTimeout());
      }
    });
  }

  const unavailable = (detail: string): HostReply<never> => ({ ok: false, reason: 'unavailable', detail });
  const timedOut = (): HostReply<never> => unavailable('the host did not answer in time');
  type Answer = { ok: boolean; reason?: HostRefusal; detail?: string } & Record<string, unknown>;
  const asRefusal = (a: Answer): HostReply<never> =>
    a.detail === undefined ? { ok: false, reason: a.reason ?? 'unavailable' } : { ok: false, reason: a.reason ?? 'unavailable', detail: a.detail };
  /** A reply that is a timeout refusal already, or an answer to read. */
  const isReply = (x: unknown): x is HostReply<never> => typeof x === 'object' && x !== null && !('pof' in x);

  async function saveCall<T>(msg: { id: string } & Record<string, unknown>, ms: number, read: (a: Answer) => T): Promise<HostReply<T>> {
    const a = await ask(msg, ms, timedOut);
    if (isReply(a)) return a;
    const answer = a as Answer;
    return answer.ok ? { ok: true, value: read(answer) } : asRefusal(answer);
  }

  const base = { pof: HOST_PROTOCOL };
  return {
    async hello() {
      const a = await ask({ ...base, type: 'host.hello', id: nextId(), gameId: options.gameId, engineVersion: options.engineVersion }, timeoutMs, () => unavailable('no host answered hello'));
      if (isReply(a)) return a;
      const w = a as { stores: HostStore[]; ai: boolean; tier?: FidelityTier };
      return { ok: true, value: w.tier === undefined ? { stores: w.stores, ai: w.ai } : { stores: w.stores, ai: w.ai, tier: w.tier } };
    },
    ready() {
      try {
        parent.postMessage({ ...base, type: 'game.ready', id: nextId() }, hostOrigin);
      } catch {
        // no host: nothing to tell
      }
    },
    saves: {
      list: (store) => saveCall({ ...base, type: 'save.list', id: nextId(), store }, timeoutMs, (a) => a.slots as SaveSummary[]),
      get: (slot) => saveCall({ ...base, type: 'save.get', id: nextId(), store: 'host', slot }, timeoutMs, (a) => a.save as SaveDoc),
      put: (store, save) => saveCall({ ...base, type: 'save.put', id: nextId(), store, save }, timeoutMs, () => true as const),
      delete: (slot) => saveCall({ ...base, type: 'save.delete', id: nextId(), store: 'host', slot }, timeoutMs, () => true as const),
      import: () => saveCall({ ...base, type: 'save.import', id: nextId() }, importTimeoutMs, (a) => a.save as SaveDoc),
      export: (save) => saveCall({ ...base, type: 'save.put', id: nextId(), store: 'file', save }, timeoutMs, () => true as const),
    },
    ai: {
      async request(capability, input) {
        const id = nextId();
        const a = await ask({ pof: AI_PROTOCOL, type: 'ai.request', id, capability, input }, aiTimeoutMs, () => aiRefusal(id, 'timeout', 'the host did not answer in time'));
        return a as AiResult;
      },
      async status() {
        const a = await ask({ pof: AI_PROTOCOL, type: 'ai.status', id: nextId() }, timeoutMs, timedOut);
        if (isReply(a)) return a;
        return { ok: true, value: (a as AiStatusResult).capabilities };
      },
    },
    onLifecycle(fn) {
      lifecycle.add(fn);
      return () => lifecycle.delete(fn);
    },
    close() {
      self.removeEventListener('message', onMessage);
      for (const [, p] of pending) {
        timers.clear(p.timer);
        p.resolve(p.onTimeout());
      }
      pending.clear();
    },
  };
}
