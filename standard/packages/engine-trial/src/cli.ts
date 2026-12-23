#!/usr/bin/env node
/**
 * `node standard/packages/engine-trial/src/cli.ts probe [--headed] [--only executor=<id>] [--browsers a,b]`
 * `node standard/packages/engine-trial/src/cli.ts phase2 views|refs ...` (see `phase2.ts`)
 * `node standard/packages/engine-trial/src/cli.ts phase2 run|sizes|shots ...` (see `phase2Run.ts`)
 * `node standard/packages/engine-trial/src/cli.ts phase3 review-set` (see `phase3.ts`)
 *
 * `probe` runs the probe matrix and the environment probes and writes their evidence (probeCommand.ts says which
 * files). Exit 0 done, 1 blocked, failed or nothing measured, 2 bad arguments. Node 22.18+/24 strips TypeScript types,
 * so this runs as is.
 */
import { runProbe } from './probeCommand.ts';
import { installResolveHook } from './resolveHook.ts';

// `phase2 views|refs|run|sizes|shots` (phase2.ts, phase2Run.ts). It loads the stream runtime, so it installs
// the `@pof-std/<name>` resolver first; the probe below does not need it and is unchanged.
if (process.argv[2] === 'phase2') {
  installResolveHook();
  const { runPhase2 } = (await import('./phase2.ts')) as typeof import('./phase2.ts');
  let code = 1;
  try {
    code = await runPhase2(process.argv.slice(3), { log: (s) => process.stdout.write(`${s}\n`), error: (s) => process.stderr.write(`${s}\n`) });
  } catch (e) {
    process.stderr.write(`phase2: ${e instanceof Error ? e.message : String(e)}\n`);
  }
  // Let the output drain, then leave, so the probe never runs for a phase2 command.
  await new Promise<void>((r) => process.stdout.write('', () => r()));
  process.exit(code);
}

// `phase3 <command>` (phase3.ts), routed the same way.
if (process.argv[2] === 'phase3') {
  installResolveHook();
  const { runPhase3 } = (await import('./phase3.ts')) as typeof import('./phase3.ts');
  let code = 1;
  try {
    code = await runPhase3(process.argv.slice(3), { log: (s) => process.stdout.write(`${s}\n`), error: (s) => process.stderr.write(`${s}\n`) });
  } catch (e) {
    process.stderr.write(`phase3: ${e instanceof Error ? e.message : String(e)}\n`);
  }
  await new Promise<void>((r) => process.stdout.write('', () => r()));
  process.exit(code);
}

// Its reports are long: the exit code is left for when the output has drained.
process.exitCode = await runProbe(process.argv.slice(2), { log: (s) => process.stdout.write(`${s}\n`), error: (s) => process.stderr.write(`${s}\n`) });
