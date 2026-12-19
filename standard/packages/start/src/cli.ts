#!/usr/bin/env node
/**
 * `node standard/packages/start/src/cli.ts <genre> [--name "<title>"] [--dir <path>] [--port <n>] [--no-play] [--starters <dir>]`
 * (from inside `standard/`: `npm run start-game -- <genre> ...`)
 *
 * Creates a new game in its own folder from a genre starter and opens it in the light player.
 * Exit codes are listed in `args.ts` (`EXIT`). Node runs this TypeScript directly (type stripping,
 * Node 22.18+ / 24). Plain Node does not know the `@pof-std/<name>` alias the Standard's tsconfig and
 * vitest use, so a synchronous resolve hook maps it to `packages/<name>/src/index.ts` first (the
 * pattern of `packages/bridge/src/cli.ts`); it works in a full checkout with no workspace links too.
 */
import { registerHooks } from 'node:module';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packages = fileURLToPath(new URL('../../', import.meta.url));

registerHooks({
  resolve(specifier, context, nextResolve) {
    const m = /^@pof-std\/([a-z0-9-]+)$/.exec(specifier);
    if (m) return { url: pathToFileURL(`${packages}${m[1]}/src/index.ts`).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const { runStart } = (await import('./run.ts')) as typeof import('./run.ts');
const { startLightPlayer } = (await import('./play.ts')) as typeof import('./play.ts');
const { STANDARD_DIR, findPoofRoot } = (await import('./target.ts')) as typeof import('./target.ts');

const outcome = await runStart(process.argv.slice(2), {
  out: (t) => process.stdout.write(`${t}\n`),
  err: (t) => process.stderr.write(`${t}\n`),
  cwd: process.cwd(),
  home: homedir(),
  standardDir: STANDARD_DIR,
  poofRoot: findPoofRoot(STANDARD_DIR),
  play: startLightPlayer,
});

const player = outcome.player;
if (player === undefined) {
  process.exitCode = outcome.code;
} else {
  const stop = (): void => {
    void player.close().then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
