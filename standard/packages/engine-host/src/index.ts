/**
 * `@pof-std/engine-host` - both sides of `pof.host/1` (with `pof.ai/1` on the same channel).
 *
 * Host side: `createHost` (sandboxed iframe + postMessage) over `createHostCore` (the broker,
 * no DOM), the `host` store (`createIndexedDbSaveStore`), the `file` store (`createFileStore`
 * with `domDownload` / `domPick`), and model seams (`bridgeAi`, `keyAi`, `chainAi`).
 * Game side: `connectHost` (promise client) and `createLocalStore` (IndexedDB in the frame).
 * Shared: `makeSave` / `payloadHash` / `canonicalJson` / `sha256Hex` for `pof.save/1` hashes.
 */
export * from './sha256.ts';
export * from './saveDoc.ts';
export * from './store.ts';
export * from './fileStore.ts';
export * from './localStore.ts';
export * from './ai.ts';
export * from './hostCore.ts';
export * from './host.ts';
export * from './client.ts';
