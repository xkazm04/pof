/**
 * node:fs / node:path, resolved lazily and SERVER-ONLY.
 *
 * Modules that use this are transitively imported by client components (the lab shell imports the
 * catalog pipeline registry, whose pipelines import the `ueStaticCheckers` builders; the Floor Plan
 * reaches `games/ueBinding`). A static `import ... from 'node:fs'` would drag the Node module into
 * the client bundle, and Next 16's Turbopack dev bundler hard-rejects external Node modules in a
 * client chunk: "the chunking context does not support external modules (request: node:fs)".
 *
 * So fs/path resolve at call time through a synchronous builtin accessor the bundler cannot
 * statically follow, guarded so a stray client-side call fails loudly instead of silently shipping
 * Node code to the browser. Extracted from `ueStaticCheckers.ts` (2026-12-19) so `ueBinding.ts`
 * can own `resolveUeRoot` without an import cycle.
 */
type NodeFs = typeof import('node:fs');
type NodePath = typeof import('node:path');

let _fs: NodeFs | undefined;
let _path: NodePath | undefined;

export function serverModules(): { fs: NodeFs; path: NodePath } {
  if (!_fs || !_path) {
    // `process.getBuiltinModule` is a synchronous builtin accessor (Node 20.16+/22.3+) that works in
    // CJS *and* ESM, so it also runs under vitest (incl. its jsdom env, which still executes on Node).
    const proc = (globalThis as {
      process?: { getBuiltinModule?: <T>(id: string) => T; versions?: { node?: string } };
    }).process;
    const getBuiltin = proc?.getBuiltinModule;
    if (typeof getBuiltin === 'function') {
      _fs = getBuiltin<NodeFs>('node:fs');
      _path = getBuiltin<NodePath>('node:path');
    } else if (proc?.versions?.node) {
      // Older Node server runtime (no getBuiltinModule): the CJS require, still kept out of
      // the client graph by the indirection.
      const req = Function('return require')() as NodeRequire;
      _fs = req('node:fs');
      _path = req('node:path');
    } else {
      // No Node runtime at all = a real browser bundle. Filesystem checks are server-only.
      throw new Error('ueStaticCheckers: filesystem checks are server-only (called in the browser)');
    }
  }
  // Non-null: a branch above always assigns both, or throws.
  return { fs: _fs!, path: _path! };
}
