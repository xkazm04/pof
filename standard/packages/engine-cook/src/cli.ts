#!/usr/bin/env node
/**
 * Entry point: `node standard/packages/engine-cook/src/cli.ts <command> ...` (`npm run cook -- help`).
 *
 * Node runs this TypeScript directly. Plain Node does not know the `@pof-std/<name>` alias, so a
 * synchronous resolve hook maps it to `packages/<name>/src/index.ts` before the real program loads.
 */
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packages = fileURLToPath(new URL('../../', import.meta.url));

registerHooks({
  resolve(specifier, context, nextResolve) {
    const m = /^@pof-std\/([a-z0-9-]+)$/.exec(specifier);
    if (m) return { url: pathToFileURL(`${packages}${m[1]}/src/index.ts`).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const { runCli } = (await import('./main.ts')) as typeof import('./main.ts');
try {
  process.exitCode = await runCli(process.argv.slice(2), {
    log: (s) => process.stdout.write(`${s}\n`),
    error: (s) => process.stderr.write(`${s}\n`),
  });
} catch (e) {
  process.stderr.write(`poof-cook: ${(e as Error).message}\n`);
  process.exitCode = 2;
}
