/**
 * The `local` save store: IndexedDB INSIDE the game frame. It never crosses `pof.host/1`.
 *
 * In a frame sandboxed without `allow-same-origin` the document has an opaque origin, and
 * browsers deny it storage: Chromium throws a SecurityError when the frame touches IndexedDB
 * (see the engine-play browser check for what this build observed). So `local` is probed, not
 * assumed: `available()` answers false and every call returns `unavailable` instead of throwing.
 * A game that declares only `local` and runs in the Poof host therefore has no persistent save;
 * declare `host` too.
 */
import { createSaveStore, idbKv, type SaveStore, type SaveStoreOptions } from './store.ts';

export interface LocalStoreOptions extends SaveStoreOptions {
  /** Default: read `globalThis.indexedDB` (the read itself may throw in an opaque origin). */
  factory?: () => IDBFactory | undefined;
  dbName?: string;
}

export function createLocalStore(options: LocalStoreOptions = {}): SaveStore {
  const kv = idbKv({
    dbName: options.dbName ?? 'poof-local',
    ...(options.factory === undefined ? {} : { factory: options.factory }),
  });
  return createSaveStore(kv, options.maxV === undefined ? {} : { maxV: options.maxV });
}

/** The host's `host` store: IndexedDB on the HOST's origin, keys namespaced by game id. */
export function createIndexedDbSaveStore(options: LocalStoreOptions = {}): SaveStore {
  const kv = idbKv({
    dbName: options.dbName ?? 'poof-host-saves',
    ...(options.factory === undefined ? {} : { factory: options.factory }),
  });
  return createSaveStore(kv, options.maxV === undefined ? {} : { maxV: options.maxV });
}
