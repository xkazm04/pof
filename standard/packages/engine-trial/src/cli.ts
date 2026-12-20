#!/usr/bin/env node
/**
 * `node standard/packages/engine-trial/src/cli.ts probe [--headed] [--only executor=<id>] [--browsers a,b]`
 * `node standard/packages/engine-trial/src/cli.ts phase2 views|refs ...` (see `phase2.ts`)
 * `node standard/packages/engine-trial/src/cli.ts phase2 run|sizes|shots ...` (see `phase2Run.ts`)
 * `node standard/packages/engine-trial/src/cli.ts phase3 review-set` (see `phase3.ts`)
 *
 * Runs the probe matrix, then the environment probes in the same browsers (`runEnvProbes`; a browser whose
 * environment probing fails is left out of `env` and its error goes to the console).
 *
 * A full default run (no `--only`, no `--browsers`) writes the committed evidence,
 * `standard/trials/evidence/phase1a-probe.json` and `.md`, and exits 1 when the phase check does not pass. A
 * filtered run writes `phase1a-probe.partial.json` and `.md` beside them (git-ignored), never the committed
 * files, and the phase check does not apply to it: it says so and exits 0. Exit 2 on bad arguments. The kernel's
 * size is recorded only when the wgpu executor took part. Node 22.18+/24 strips TypeScript types, so this runs as is.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ExecutorId } from '@pof-std/engine-render3d';
import { runEnvProbes } from './envProbes.ts';
import { runMatrix, type MatrixOptions } from './matrix.ts';
import { BROWSER_ORDER, EXECUTOR_ORDER, phaseCheck, toMarkdown, type BrowserId, type KernelSize } from './report.ts';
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

const USAGE = 'usage: cli.ts probe [--headed] [--only executor=<id>] [--browsers a,b]';

function parse(argv: string[]): { ok: true; value: MatrixOptions } | { ok: false; error: string } {
  if (argv[0] !== 'probe') return { ok: false, error: USAGE };
  const o: MatrixOptions = {};
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headed') o.headed = true;
    else if (a === '--only') {
      const m = /^executor=(.+)$/.exec(argv[++i] ?? '');
      if (!m || !(EXECUTOR_ORDER as readonly string[]).includes(m[1])) return { ok: false, error: `--only expects executor=<${EXECUTOR_ORDER.join('|')}>` };
      o.executors = [m[1] as ExecutorId];
    } else if (a === '--browsers') {
      const list = (argv[++i] ?? '').split(',').filter((s) => s !== '');
      const bad = list.filter((b) => !(BROWSER_ORDER as readonly string[]).includes(b));
      if (list.length === 0 || bad.length > 0) return { ok: false, error: `--browsers expects a comma list of ${BROWSER_ORDER.join(', ')}` };
      o.browsers = list as BrowserId[];
    } else return { ok: false, error: `unknown argument ${a}\n${USAGE}` };
  }
  return { ok: true, value: o };
}

const args = parse(process.argv.slice(2));
if (!args.ok) {
  process.stderr.write(`${args.error}\n`);
  process.exit(2);
}
const report = await runMatrix(args.value);
// Findings, not the verdict: whatever happens here, the matrix result is still written.
try {
  report.env = await runEnvProbes({ browsers: args.value.browsers ?? [...BROWSER_ORDER], headed: args.value.headed === true });
} catch (e) {
  console.error(`environment probes: ${e instanceof Error ? e.message : String(e)}`);
}
// The wgpu kernel's download size, as `npm run trial:kernel` measured it: only when the wgpu executor took part in
// this run, and absent (unmeasured) when it is not built.
const sizeFile = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/size.json', import.meta.url));
if (report.cells.some((c) => c.executor === 'wgpu') && existsSync(sizeFile)) {
  const size = JSON.parse(readFileSync(sizeFile, 'utf8')) as Partial<Record<keyof KernelSize, unknown>>;
  if (typeof size.rawBytes === 'number' && typeof size.brotliBytes === 'number') {
    const kernel: KernelSize = { rawBytes: size.rawBytes, brotliBytes: size.brotliBytes };
    if (typeof size.sha256 === 'string') kernel.sha256 = size.sha256;
    const only = size.webgpuOnly as { rawBytes?: unknown; brotliBytes?: unknown } | string | undefined;
    if (only === 'unmeasured') kernel.webgpuOnly = 'unmeasured';
    else if (typeof only === 'object' && typeof only.rawBytes === 'number' && typeof only.brotliBytes === 'number') {
      kernel.webgpuOnly = { rawBytes: only.rawBytes, brotliBytes: only.brotliBytes };
    }
    if (typeof size.webgpuOnlyReason === 'string') kernel.webgpuOnlyReason = size.webgpuOnlyReason;
    report.kernel = kernel;
  }
}
const partial = args.value.executors !== undefined || args.value.browsers !== undefined;
const dir = fileURLToPath(new URL('../../../trials/evidence/', import.meta.url));
mkdirSync(dir, { recursive: true });
const base = partial ? 'phase1a-probe.partial' : 'phase1a-probe';
const json = `${dir}${base}.json`;
const md = `${dir}${base}.md`;
writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(md, toMarkdown(report, { partial }));
const verdict = phaseCheck(report);
process.stdout.write(`${toMarkdown(report, { partial })}\nwrote ${json}\nwrote ${md}\n`);
if (partial) {
  process.stdout.write('a partial run (--only or --browsers): the phase check does not apply to it, and the committed evidence is unchanged\n');
} else if (!verdict.pass) {
  process.stderr.write(`phase check blocked by ${verdict.blocking.length} cell(s) and ${verdict.missing.length} missing required cell(s)\n`);
  process.exit(1);
}
