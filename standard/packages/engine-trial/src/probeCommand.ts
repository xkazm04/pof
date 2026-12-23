/**
 * `cli.ts probe`: the phase 1a matrix, then the environment probes in the same browsers, then the evidence.
 *
 * A full default run (no `--only`, no `--browsers`) writes the committed evidence, `phase1a-probe.json` and `.md`, and
 * answers 1 when the phase check does not pass. A filtered run writes `phase1a-probe.partial.json` and `.md` beside
 * them (git-ignored), and the phase check does not apply to it. A full run in which no browser could be started has
 * measured nothing: it writes the partial files too, answers 1, and the committed evidence stays as it was.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExecutorId } from '@pof-std/engine-render3d';
import { runEnvProbes } from './envProbes.ts';
import { firstLine, runMatrix, type MatrixOptions } from './matrix.ts';
import { BROWSER_ORDER, EXECUTOR_ORDER, phaseCheck, toMarkdown, type BrowserId, type KernelSize, type ProbeReport } from './report.ts';

export const PROBE_USAGE = 'usage: cli.ts probe [--headed] [--only executor=<id>] [--browsers a,b]';
const EVIDENCE = fileURLToPath(new URL('../../../trials/evidence/', import.meta.url));
/** The wgpu kernel's download size, as `npm run trial:kernel` measured it. */
const KERNEL_SIZE = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/size.json', import.meta.url));

interface Io { log(s: string): void; error(s: string): void }

/** What the command reads and writes; the tests replace it. */
export interface ProbeDeps {
  matrix?: typeof runMatrix;
  env?: typeof runEnvProbes;
  /** Where the evidence goes; default `standard/trials/evidence/`. */
  dir?: string;
}

export function parseProbeArgs(argv: string[]): { ok: true; value: MatrixOptions } | { ok: false; error: string } {
  if (argv[0] !== 'probe') return { ok: false, error: PROBE_USAGE };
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
      o.browsers = [...new Set(list)] as BrowserId[];
    } else return { ok: false, error: `unknown argument ${a}\n${PROBE_USAGE}` };
  }
  return { ok: true, value: o };
}

/** The kernel's size: only when the wgpu executor took part in this run, and absent (unmeasured) when it is not built. */
function kernelSize(r: ProbeReport): KernelSize | undefined {
  if (!r.cells.some((c) => c.executor === 'wgpu') || !existsSync(KERNEL_SIZE)) return undefined;
  const size = JSON.parse(readFileSync(KERNEL_SIZE, 'utf8')) as Partial<Record<keyof KernelSize, unknown>>;
  if (typeof size.rawBytes !== 'number' || typeof size.brotliBytes !== 'number') return undefined;
  const kernel: KernelSize = { rawBytes: size.rawBytes, brotliBytes: size.brotliBytes };
  if (typeof size.sha256 === 'string') kernel.sha256 = size.sha256;
  const only = size.webgpuOnly as { rawBytes?: unknown; brotliBytes?: unknown } | string | undefined;
  if (only === 'unmeasured') kernel.webgpuOnly = 'unmeasured';
  else if (typeof only === 'object' && typeof only.rawBytes === 'number' && typeof only.brotliBytes === 'number') {
    kernel.webgpuOnly = { rawBytes: only.rawBytes, brotliBytes: only.brotliBytes };
  }
  if (typeof size.webgpuOnlyReason === 'string') kernel.webgpuOnlyReason = size.webgpuOnlyReason;
  return kernel;
}

/** Runs the command; returns the exit code (0 done, 1 blocked or nothing measured, 2 bad arguments). */
export async function runProbe(argv: string[], io: Io, d: ProbeDeps = {}): Promise<number> {
  const args = parseProbeArgs(argv);
  if (!args.ok) {
    io.error(args.error);
    return 2;
  }
  const report = await (d.matrix ?? runMatrix)(args.value);
  // Findings, not the verdict: whatever happens here, the matrix result is still written.
  const browsers = args.value.browsers ?? [...BROWSER_ORDER];
  const envFailures: NonNullable<ProbeReport['envFailures']> = [];
  const notMeasured = (browser: BrowserId, e: unknown): void => {
    envFailures.push({ browser, detail: firstLine(e) });
    io.error(`environment probes, ${browser}: ${firstLine(e)}`);
  };
  try {
    report.env = await (d.env ?? runEnvProbes)({ browsers, headed: args.value.headed === true, onError: notMeasured });
  } catch (e) {
    for (const b of browsers) if (!envFailures.some((f) => f.browser === b)) notMeasured(b, e);
  }
  if (envFailures.length > 0) report.envFailures = envFailures;
  const kernel = kernelSize(report);
  if (kernel !== undefined) report.kernel = kernel;

  const partial = args.value.executors !== undefined || args.value.browsers !== undefined;
  // A browser that was started names its version, whatever became of its cells.
  const answered = report.cells.some((c) => c.browserVersion !== 'unmeasured');
  const dir = d.dir ?? EVIDENCE;
  mkdirSync(dir, { recursive: true });
  const base = join(dir, partial || !answered ? 'phase1a-probe.partial' : 'phase1a-probe');
  const md = toMarkdown(report, { partial });
  // Each file whole or not at all: a run stopped here never leaves half of the evidence.
  for (const [file, text] of [[`${base}.json`, `${JSON.stringify(report, null, 2)}\n`], [`${base}.md`, md]] as const) {
    const tmp = join(dir, `phase1a-probe.partial.${process.pid}.tmp`);
    writeFileSync(tmp, text);
    renameSync(tmp, file);
  }
  io.log(`${md}\nwrote ${base}.json\nwrote ${base}.md`);
  if (!answered) {
    io.error('no browser could be started, so nothing was measured: the committed evidence is unchanged');
    return 1;
  }
  if (partial) {
    io.log('a partial run (--only or --browsers): the phase check does not apply to it, and the committed evidence is unchanged');
    return 0;
  }
  const verdict = phaseCheck(report);
  if (verdict.pass) return 0;
  io.error(`phase check blocked by ${verdict.blocking.length} cell(s) and ${verdict.missing.length} missing required cell(s)`);
  return 1;
}
