/**
 * Save stores: one refusal policy over a swappable key-value seam.
 *
 * `createSaveStore(kv)` owns the rules every store keeps (validate the envelope, check the hash,
 * refuse a `v` newer than this store reads, never overwrite a newer save with an older one,
 * namespace keys by game id, never throw). The `kv` seam is only bytes in and out: IndexedDB in a
 * browser (`idbKv`), a Map in tests (`memoryKv`).
 */
import { parseSave, SAVE_FORMAT, type SaveDoc, type SaveSlot, type SaveSummary } from '@pof-std/contracts';
import { refuse, saveHashMatches, summaryOf, type StoreResult } from './saveDoc.ts';

export interface SaveStore {
  /** Whether the store can be used here at all (IndexedDB can be denied, e.g. in an opaque-origin frame). */
  available(): Promise<boolean>;
  list(gameId: string): Promise<StoreResult<SaveSummary[]>>;
  get(gameId: string, slot: SaveSlot): Promise<StoreResult<SaveDoc>>;
  put(save: SaveDoc): Promise<StoreResult<SaveSummary>>;
  delete(gameId: string, slot: SaveSlot): Promise<StoreResult<SaveSlot>>;
}

/** Bytes in and out. May throw or reject; `createSaveStore` turns that into `unavailable` / `quota`. */
export interface KvSeam {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  /** Check the current value and write in one transaction on a shared backing store. */
  putIf?(key: string, value: unknown, accept: (current: unknown) => boolean): Promise<void>;
  delete(key: string): Promise<boolean>;
  keys(prefix: string): Promise<string[]>;
  /** Resolves when the backing store opens; rejects when it is denied. */
  probe(): Promise<void>;
}

export interface SaveStoreOptions {
  /**
   * The newest payload `v` this store may read or write for a game. A save with a higher `v` is
   * refused `newer-version`, never half-read or overwritten. Omitted: no ceiling.
   */
  maxV?: number | ((gameId: string) => number | undefined);
}

const keyOf = (gameId: string, slot: string): string => `${gameId}/${slot}`;

const formatVersion = (format: unknown): number => {
  const m = typeof format === 'string' ? /^pof\.save\/(\d+)$/.exec(format) : null;
  return m === null ? 0 : Number(m[1]);
};

/** A stored document in a later envelope format (`pof.save/2`): whole and unreadable here, not damaged. */
const newerFormat = (raw: unknown): boolean =>
  typeof raw === 'object' && raw !== null && formatVersion((raw as { format?: unknown }).format) > formatVersion(SAVE_FORMAT);

function describe(e: unknown): { reason: 'quota' | 'unavailable'; detail: string } {
  const name = typeof e === 'object' && e !== null && 'name' in e ? String((e as { name: unknown }).name) : '';
  if (name === 'QuotaExceededError') return { reason: 'quota', detail: 'storage quota exceeded' };
  return { reason: 'unavailable', detail: name === '' ? 'storage failed' : `storage failed: ${name}` };
}

// Seams without transactions serialize writes to the same slot across stores using that seam.
const pendingWrites = new WeakMap<KvSeam, Map<string, Promise<void>>>();

async function putInOrder(kv: KvSeam, key: string, doc: SaveDoc, accept: (current: unknown) => boolean): Promise<void> {
  let pending = pendingWrites.get(kv);
  if (pending === undefined) {
    pending = new Map();
    pendingWrites.set(kv, pending);
  }
  const write = (pending.get(key) ?? Promise.resolve()).then(async () => {
    if (accept(await kv.get(key))) await kv.put(key, doc);
  });
  const tail = write.catch(() => {});
  pending.set(key, tail);
  try {
    await write;
  } finally {
    if (pending.get(key) === tail) pending.delete(key);
  }
}

export function createSaveStore(kv: KvSeam, options: SaveStoreOptions = {}): SaveStore {
  const ceiling = (gameId: string): number | undefined =>
    typeof options.maxV === 'function' ? options.maxV(gameId) : options.maxV;

  /** Validate one stored document; undefined when the slot is empty. */
  function decode(raw: unknown, slot: string): StoreResult<SaveDoc | undefined> {
    if (raw === undefined) return { ok: true, value: undefined };
    if (newerFormat(raw)) return refuse('newer-version', `the save in ${slot} was written by a newer version`);
    const parsed = parseSave(raw);
    if (!parsed.ok) return refuse('invalid', `stored save ${slot} is damaged`);
    return { ok: true, value: parsed.value };
  }

  async function read(gameId: string, slot: string): Promise<StoreResult<SaveDoc | undefined>> {
    return decode(await kv.get(keyOf(gameId, slot)), slot);
  }

  async function guard<T>(fn: () => Promise<StoreResult<T>>): Promise<StoreResult<T>> {
    try {
      return await fn();
    } catch (e) {
      const d = describe(e);
      return refuse(d.reason, d.detail);
    }
  }

  return {
    async available() {
      try {
        await kv.probe();
        return true;
      } catch {
        return false;
      }
    },
    list: (gameId) =>
      guard(async () => {
        const keys = await kv.keys(`${gameId}/`);
        const out: SaveSummary[] = [];
        for (const key of keys) {
          const r = await read(gameId, key.slice(gameId.length + 1));
          if (r.ok && r.value !== undefined) out.push(summaryOf(r.value));
        }
        out.sort((a, b) => (a.slot < b.slot ? -1 : a.slot > b.slot ? 1 : 0));
        return { ok: true, value: out };
      }),
    get: (gameId, slot) =>
      guard(async () => {
        const r = await read(gameId, slot);
        if (!r.ok) return r;
        if (r.value === undefined) return refuse('not-found', `no save in ${slot}`);
        const max = ceiling(gameId);
        if (max !== undefined && r.value.v > max) return refuse('newer-version', `save v${r.value.v} is newer than v${max}`);
        if (!saveHashMatches(r.value)) return refuse('invalid', `save ${slot} fails its hash`);
        return { ok: true, value: r.value };
      }),
    put: (save) =>
      guard(async () => {
        const parsed = parseSave(save);
        if (!parsed.ok) return refuse('invalid', parsed.issues.map((i) => `${i.path}: ${i.message}`).join('; '));
        const doc = parsed.value;
        if (!saveHashMatches(doc)) return refuse('invalid', 'hash does not match the payload');
        const max = ceiling(doc.gameId);
        if (max !== undefined && doc.v > max) return refuse('newer-version', `save v${doc.v} is newer than v${max}`);
        const key = keyOf(doc.gameId, doc.slot);
        let result: StoreResult<SaveSummary> = { ok: true, value: summaryOf(doc) };
        const accept = (raw: unknown): boolean => {
          const existing = decode(raw, doc.slot);
          // A damaged save may be written over; one from a newer version never.
          if (!existing.ok && existing.reason === 'newer-version') result = existing;
          if (existing.ok && existing.value !== undefined && existing.value.v > doc.v) {
            result = refuse('newer-version', `${doc.slot} holds a v${existing.value.v} save; refusing to overwrite it with v${doc.v}`);
          }
          return result.ok;
        };
        if (kv.putIf === undefined) await putInOrder(kv, key, doc, accept);
        else await kv.putIf(key, doc, accept);
        return result;
      }),
    delete: (gameId, slot) =>
      guard(async () => {
        const gone = await kv.delete(keyOf(gameId, slot));
        return gone ? { ok: true, value: slot } : refuse('not-found', `no save in ${slot}`);
      }),
  };
}

/** An in-memory seam (tests, and a fallback a host may choose explicitly). Values are deep-copied. */
export function memoryKv(): KvSeam & { size(): number } {
  const m = new Map<string, string>();
  return {
    async get(key) {
      const v = m.get(key);
      return v === undefined ? undefined : JSON.parse(v);
    },
    async put(key, value) {
      m.set(key, JSON.stringify(value));
    },
    async delete(key) {
      return m.delete(key);
    },
    async keys(prefix) {
      return [...m.keys()].filter((k) => k.startsWith(prefix));
    },
    async probe() {},
    size: () => m.size,
  };
}

export interface IdbKvOptions {
  /** Returns the factory; may throw (an opaque-origin frame can deny it). Default: `globalThis.indexedDB`. */
  factory?: () => IDBFactory | undefined;
  dbName?: string;
  storeName?: string;
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'));
  });
}

/** An IndexedDB seam: one object store, string keys. Opens lazily; a denied open rejects every call. */
export function idbKv(options: IdbKvOptions = {}): KvSeam {
  const dbName = options.dbName ?? 'poof-saves';
  const storeName = options.storeName ?? 'saves';
  const factory = options.factory ?? (() => globalThis.indexedDB);
  let opening: Promise<IDBDatabase> | undefined;

  const db = (): Promise<IDBDatabase> => {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const f = factory(); // may throw SecurityError; the Promise constructor turns it into a rejection
      if (f === undefined) throw new Error('IndexedDB is not available here');
      const open = f.open(dbName, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(storeName)) open.result.createObjectStore(storeName);
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error ?? new Error('IndexedDB open failed'));
      open.onblocked = () => reject(new Error('IndexedDB open blocked'));
    });
    // A failed open is not cached forever: the next call retries.
    opening.catch(() => {
      opening = undefined;
    });
    return opening;
  };
  const tx = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => (await db()).transaction(storeName, mode).objectStore(storeName);

  async function write(key: string, value: unknown, accept?: (current: unknown) => boolean): Promise<void> {
    const store = await tx('readwrite');
    await new Promise<void>((resolve, reject) => {
      const transaction = store.transaction;
      transaction.oncomplete = () => resolve();
      transaction.onerror = (event) => reject((event.target as IDBRequest | null)?.error ?? transaction.error ?? new Error('IndexedDB write failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB write aborted'));
      if (accept === undefined) {
        store.put(value, key);
        return;
      }
      const read = store.get(key);
      // The success callback runs while the transaction is active.
      read.onsuccess = () => {
        try {
          if (accept(read.result)) store.put(value, key);
        } catch (error) {
          reject(error);
          transaction.abort();
        }
      };
    });
  }

  return {
    async get(key) {
      return request((await tx('readonly')).get(key));
    },
    put: write,
    putIf: write,
    async delete(key) {
      const store = await tx('readwrite');
      const had = (await request(store.count(key))) > 0;
      if (had) await request(store.delete(key));
      return had;
    },
    async keys(prefix) {
      const store = await tx('readonly');
      const all = await request(store.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)));
      return all.map(String);
    },
    async probe() {
      await db();
    },
  };
}
