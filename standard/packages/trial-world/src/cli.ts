#!/usr/bin/env node
/**
 * Entry point: `node standard/packages/trial-world/src/cli.ts <command> ...` (`npm run trial:world -- help`).
 * Plain Node does not know the `@pof-std/<name>` alias, so the resolver is installed before the real
 * program loads.
 */
import { installResolveHook } from './resolveHook.ts';

installResolveHook();
const { runCli } = (await import('./main.ts')) as typeof import('./main.ts');
try {
  process.exitCode = await runCli(process.argv.slice(2), {
    log: (s) => process.stdout.write(`${s}\n`),
    error: (s) => process.stderr.write(`${s}\n`),
  });
} catch (e) {
  process.stderr.write(`trial-world: ${(e as Error).stack ?? (e as Error).message}\n`);
  process.exitCode = 1;
}
