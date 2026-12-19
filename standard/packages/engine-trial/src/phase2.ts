/**
 * `cli.ts phase2 views` and `cli.ts phase2 refs [--what views|route|all] [--transitions N]` on the cooked trial world
 * (`${POOF_TRIAL_WORLD_DIR ?? 'C:/Users/kazda/kiro/poof-trial-world'}/trial-1km`, or `--world <dir>`).
 *
 * `views` writes `standard/trials/phase2/outdoor-views.json`: the twelve poses at full precision, the catalog sha256
 * and the policy id. `refs` writes the CPU references under `<world>/.refs/<policy id>/` (`references.ts`), copies the
 * index to `standard/trials/phase2/references-index.json`, and prints the index path, the seconds taken, the largest
 * resident and submitted triangle counts and the ledger peak. A run of `--what all` also records those headline
 * numbers in the committed copy under `run`; a partial run keeps the `run` already there. Both commands refuse a
 * world whose catalog does not hash to `world.json`'s record, and print the catalog hash they used.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS_V1 } from '@pof-std/engine-world';
import { openReferenceWorld, referencePoses, writeReferences, type ReferenceIndex, type ReferenceObservation } from './references.ts';
import { CAMERA, REFERENCE_SIZE } from './views.ts';

const USAGE = 'usage: cli.ts phase2 views [--world <dir>] | cli.ts phase2 refs [--what views|route|all] [--transitions N] [--world <dir>]';
const OUT = fileURLToPath(new URL('../../../trials/phase2/', import.meta.url));

export interface RunRecord {
  seconds: { views?: number; route?: number };
  coldSettleTicks: number;
  ledgerPeakBytes: number;
  largestResident: { triangles: number; instances: number; at: string };
  largestSubmitted: { triangles: number; instances: number; at: string };
}

interface Io { log(s: string): void; error(s: string): void }

const defaultWorld = (): string => join(process.env.POOF_TRIAL_WORLD_DIR || 'C:/Users/kazda/kiro/poof-trial-world', 'trial-1km');
const round = (n: number, d = 1): number => Math.round(n * 10 ** d) / 10 ** d;

export async function runPhase2(argv: string[], io: Io): Promise<number> {
  const cmd = argv[0];
  let world = defaultWorld();
  let what: 'views' | 'route' | 'all' = 'all';
  let transitions = 100;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--world') world = argv[++i] ?? '';
    else if (a === '--what' && cmd === 'refs') {
      const v = argv[++i];
      if (v !== 'views' && v !== 'route' && v !== 'all') return bad(io, '--what expects views, route or all');
      what = v;
    } else if (a === '--transitions' && cmd === 'refs') {
      transitions = Number(argv[++i]);
      if (!Number.isSafeInteger(transitions) || transitions < 0) return bad(io, '--transitions expects a non-negative integer');
    } else return bad(io, `unknown argument ${a}`);
  }
  if (cmd !== 'views' && cmd !== 'refs') return bad(io, `unknown command ${String(cmd)}`);
  if (!world) return bad(io, '--world expects a folder');

  const w = await openReferenceWorld(world);
  io.log(`world ${world}`);
  io.log(`catalog sha256 ${w.catalogSha256} (matches world.json)`);
  mkdirSync(OUT, { recursive: true });

  if (cmd === 'views') {
    const views = await referencePoses(w, 'views');
    const file = join(OUT, 'outdoor-views.json');
    const doc = { catalogSha256: w.catalogSha256, policy: LEVELS_V1.id, size: REFERENCE_SIZE, camera: CAMERA, views };
    writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
    io.log(`wrote ${file} (${views.length} views)`);
    return 0;
  }

  const runs: ('views' | 'route')[] = what === 'all' ? ['views', 'route'] : [what];
  const seconds: RunRecord['seconds'] = {};
  const seen: ReferenceObservation[] = [];
  let index: ReferenceIndex | undefined;
  for (const r of runs) {
    const t0 = performance.now();
    index = await writeReferences({
      worldDir: world, policy: LEVELS_V1, target: 'bc7', what: r, transitions,
      observe: (o) => {
        seen.push(o);
        const problems = o.problems.map((p) => `${p.text} (${p.ticks} ticks)`).join('; ');
        io.log(`${o.id}: ${o.ticks} ticks, settle ${round(o.settleMs / 1000, 2)} s, capture ${round(o.captureMs / 1000, 2)} s, resident ${o.resident.instances}/${o.resident.triangles}, submitted ${o.submitted.instances}/${o.submitted.triangles}${problems ? `, problems: ${problems}` : ''}`);
      },
    });
    seconds[r] = round((performance.now() - t0) / 1000);
    io.log(`${r}: ${seconds[r]} s`);
  }
  const largest = (k: 'resident' | 'submitted') => seen.reduce((a, o) => (o[k].triangles > a.triangles ? { triangles: o[k].triangles, instances: o[k].instances, at: o.id } : a), { triangles: 0, instances: 0, at: '' });
  const run: RunRecord = {
    seconds, coldSettleTicks: seen[0]?.ticks ?? 0, ledgerPeakBytes: Math.max(0, ...seen.map((o) => o.ledgerPeak)),
    largestResident: largest('resident'), largestSubmitted: largest('submitted'),
  };
  const indexPath = join(world, '.refs', LEVELS_V1.id, 'index.json');
  const copy = join(OUT, 'references-index.json');
  const previous = existsSync(copy) ? (JSON.parse(readFileSync(copy, 'utf8')) as { run?: RunRecord }).run : undefined;
  const keep = what === 'all' ? run : previous;
  writeFileSync(copy, `${JSON.stringify({ ...index, ...(keep === undefined ? {} : { run: keep }) }, null, 2)}\n`);
  io.log(`index ${indexPath}`);
  io.log(`copied to ${copy}${what === 'all' ? ' with the run numbers' : ' (a partial run: the recorded run numbers are kept)'}`);
  io.log(`seconds ${JSON.stringify(seconds)}; cold settle ${run.coldSettleTicks} ticks; ledger peak ${run.ledgerPeakBytes} bytes (${round(run.ledgerPeakBytes / 1048576)} MiB)`);
  io.log(`largest resident ${run.largestResident.triangles} triangles, ${run.largestResident.instances} instances (${run.largestResident.at}); largest submitted ${run.largestSubmitted.triangles} triangles, ${run.largestSubmitted.instances} instances (${run.largestSubmitted.at})`);
  const last = seen[seen.length - 1];
  if (last) io.log(`ledger counters ${JSON.stringify(last.counters)}`);
  return 0;
}

function bad(io: Io, why: string): number {
  io.error(`${why}\n${USAGE}`);
  return 2;
}
