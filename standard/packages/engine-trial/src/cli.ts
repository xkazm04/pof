#!/usr/bin/env node
/**
 * `node standard/packages/engine-trial/src/cli.ts probe [--headed] [--only executor=<id>] [--browsers a,b]`
 *
 * Runs the probe matrix, then the environment probes in the same browsers (`runEnvProbes`; a browser whose
 * environment probing fails is left out of `env` and its error goes to the console), and writes `standard/trials/evidence/phase1a-probe.json` and `.md`. Exit 1 when the
 * phase check does not pass, 2 on bad arguments. Node 22.18+/24 strips TypeScript types, so this runs as is.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ExecutorId } from '@pof-std/engine-render3d';
import { runEnvProbes } from './envProbes.ts';
import { runMatrix, type MatrixOptions } from './matrix.ts';
import { BROWSER_ORDER, EXECUTOR_ORDER, phaseCheck, toMarkdown, type BrowserId } from './report.ts';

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
// The wgpu kernel's download size, as `npm run trial:kernel` measured it; absent (unmeasured) when it is not built.
const sizeFile = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/size.json', import.meta.url));
if (existsSync(sizeFile)) {
  const size = JSON.parse(readFileSync(sizeFile, 'utf8')) as { rawBytes?: unknown; brotliBytes?: unknown };
  if (typeof size.rawBytes === 'number' && typeof size.brotliBytes === 'number') {
    report.kernel = { rawBytes: size.rawBytes, brotliBytes: size.brotliBytes };
  }
}
const dir = fileURLToPath(new URL('../../../trials/evidence/', import.meta.url));
mkdirSync(dir, { recursive: true });
const json = `${dir}phase1a-probe.json`;
const md = `${dir}phase1a-probe.md`;
writeFileSync(json, `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(md, toMarkdown(report));
const verdict = phaseCheck(report);
process.stdout.write(`${toMarkdown(report)}\nwrote ${json}\nwrote ${md}\n`);
if (!verdict.pass) {
  process.stderr.write(`phase check blocked by ${verdict.blocking.length} cell(s)\n`);
  process.exit(1);
}
