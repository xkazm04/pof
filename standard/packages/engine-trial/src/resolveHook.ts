/**
 * The `@pof-std/<name>` resolver for plain Node: `@pof-std/<name>` -> `packages/<name>/src/index.ts`. The `phase2`
 * commands load the stream runtime and the CPU executor, which plain Node cannot find without it.
 */
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packages = fileURLToPath(new URL('../../', import.meta.url));
let installed = false;

/** Installs the resolver on the calling thread, once. */
export function installResolveHook(): void {
  if (installed) return;
  installed = true;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const m = /^@pof-std\/([a-z0-9-]+)$/.exec(specifier);
      if (m) return { url: pathToFileURL(`${packages}${m[1]}/src/index.ts`).href, shortCircuit: true };
      return nextResolve(specifier, context);
    },
  });
}
