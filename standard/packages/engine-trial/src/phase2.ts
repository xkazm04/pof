/**
 * `cli.ts phase2 views` and `cli.ts phase2 refs [--what views|route|all|review] [--transitions N]` on the cooked trial
 * world (`${POOF_TRIAL_WORLD_DIR ?? 'C:/Users/kazda/kiro/poof-trial-world'}/trial-1km`, or `--world <dir>`).
 *
 * `views` writes `standard/trials/phase2/outdoor-views.json`: the twelve poses at full precision, the catalog sha256
 * and the policy id. `refs` writes the CPU references under `<world>/.refs/<policy id>/` (`references.ts`), copies the
 * index to `standard/trials/phase2/references-index.json`, and prints the index path, the seconds taken, the largest
 * resident and submitted triangle counts and the ledger peak. A run of `--what all` also records those headline
 * numbers in the committed copy under `run`; a partial run records only its own seconds and cold settle (see `runRecord`).
 * `--what review` (phase 3, the pilot's geometry check) writes the references of the review set's pilot views that
 * resolve in the world (`reviewPoses`), into the same `<world>/.refs/<policy id>/`, and copies that index to
 * `standard/trials/phase3/references-index.json` with the views that did not resolve and the seconds; it never writes
 * under `standard/trials/phase2/`. Both commands refuse a world whose catalog does not hash to `world.json`'s record,
 * and print the catalog hash they used.
 *
 * `run`, `sizes` and `shots` (the browser run and its report, the download sizes, the look screenshots) are
 * `phase2Run.ts`'s. `cullcheck` (every reference pose captured on the CPU reference with and without frustum culling,
 * the result committed as `standard/trials/phase2/cull-check.json`) is `cullCheck.ts`'s.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS_V1 } from '@pof-std/engine-world';
import {
  openReferenceWorld, referencePoses, reviewPoses, worldDirFromEnv, writeReferences, type ReferenceIndex, type ReferenceObservation, type ReferenceWorld,
} from './references.ts';
import { CAMERA, REFERENCE_SIZE } from './views.ts';

const USAGE = 'usage: cli.ts phase2 views [--world <dir>] | cli.ts phase2 refs [--what views|route|all|review] [--transitions N] [--world <dir>] | cli.ts phase2 cullcheck [--world <dir>] [--out <file>] | cli.ts phase2 run|sizes|shots ... (see phase2Run.ts)';
const OUT = fileURLToPath(new URL('../../../trials/phase2/', import.meta.url));
/** Where `refs --what review` copies its index: phase 3's, never phase 2's committed files. */
const OUT_PHASE3 = fileURLToPath(new URL('../../../trials/phase3/', import.meta.url));

/** A figure the run did not observe is the string "unmeasured", never 0. */
export type Measured<T> = T | 'unmeasured';

export interface RunRecord {
  seconds: { views: Measured<number>; route: Measured<number> };
  /** Ticks of each run's first settle (spawn-eye for the views, route-000 for the route), each on a fresh runtime. */
  coldSettleTicks: { views: Measured<number>; route: Measured<number> };
  ledgerPeakBytes: Measured<number>;
  /** The pose with the most resident triangles, and how many instances were resident there. */
  largestResident: Measured<{ triangles: number; instancesAtThatPose: number; at: string }>;
  largestInstances: Measured<{ instances: number; at: string }>;
  largestSubmitted: Measured<{ triangles: number; instances: number; at: string }>;
}

interface Io { log(s: string): void; error(s: string): void }

const round = (n: number, d = 1): number => Math.round(n * 10 ** d) / 10 ** d;

export async function runPhase2(argv: string[], io: Io): Promise<number> {
  const cmd = argv[0];
  // The browser run, the download sizes and the screenshots live in phase2Run.ts (Playwright and vite load only for them).
  if (cmd === 'run' || cmd === 'sizes' || cmd === 'shots') {
    const { runPhase2Command } = await import('./phase2Run.ts');
    return runPhase2Command(argv, io, { worldDir: worldDirFromEnv() });
  }
  // The independent check of frustum culling on the CPU reference (cullCheck.ts): no browser.
  if (cmd === 'cullcheck') {
    const { runCullCheckCommand } = await import('./cullCheck.ts');
    return runCullCheckCommand(argv, io, { worldDir: worldDirFromEnv() });
  }
  let world = worldDirFromEnv();
  let what: 'views' | 'route' | 'all' | 'review' = 'all';
  let transitions = 100;
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--world') world = argv[++i] ?? '';
    else if (a === '--what' && cmd === 'refs') {
      const v = argv[++i];
      if (v !== 'views' && v !== 'route' && v !== 'all' && v !== 'review') return bad(io, '--what expects views, route, all or review');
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

  if (what === 'review') return reviewRefs(world, w, io);

  const runs: ('views' | 'route')[] = what === 'all' ? ['views', 'route'] : [what];
  const seen: Record<'views' | 'route', ReferenceObservation[]> = { views: [], route: [] };
  const secs: Partial<Record<'views' | 'route', number>> = {};
  let index: ReferenceIndex | undefined;
  for (const r of runs) {
    const t0 = performance.now();
    index = await writeReferences({
      worldDir: world, policy: LEVELS_V1, target: 'bc7', what: r, transitions,
      observe: (o) => {
        seen[r].push(o);
        const problems = o.problems.map((p) => `${p.text} (${p.ticks} ticks)`).join('; ');
        io.log(`${o.id}: ${o.ticks} ticks, settle ${round(o.settleMs / 1000, 2)} s, capture ${round(o.captureMs / 1000, 2)} s, resident ${o.resident.instances}/${o.resident.triangles}, submitted ${o.submitted.instances}/${o.submitted.triangles}${problems ? `, problems: ${problems}` : ''}`);
      },
    });
    secs[r] = round((performance.now() - t0) / 1000);
    io.log(`${r}: ${secs[r]} s`);
  }
  const copy = join(OUT, 'references-index.json');
  const old = existsSync(copy) ? recordedRun(JSON.parse(readFileSync(copy, 'utf8')) as RecordedIndex, index!) : undefined;
  const run = runRecord(what, seen, secs, old);
  writeFileSync(copy, `${JSON.stringify({ ...index, run }, null, 2)}\n`);
  io.log(`index ${join(world, '.refs', LEVELS_V1.id, 'index.json')}`);
  io.log(`copied to ${copy}${what === 'all' ? ' with the run numbers' : ' (a partial run: only its own seconds and cold settle are new; the rest is kept or "unmeasured")'}`);
  io.log(`seconds ${JSON.stringify(run.seconds)}; cold settle ticks ${JSON.stringify(run.coldSettleTicks)}; ledger peak ${JSON.stringify(run.ledgerPeakBytes)} bytes`);
  io.log(`largest resident ${JSON.stringify(run.largestResident)}; largest instances ${JSON.stringify(run.largestInstances)}; largest submitted ${JSON.stringify(run.largestSubmitted)}`);
  for (const r of runs) {
    const last = seen[r][seen[r].length - 1];
    if (last) io.log(`${r} ledger peak ${last.ledgerPeak} bytes (${round(last.ledgerPeak / 1048576)} MiB), counters ${JSON.stringify(last.counters)}`);
  }
  return 0;
}

type RecordedIndex = Partial<Pick<ReferenceIndex, 'catalogSha256' | 'policy' | 'size'>> & { run?: Partial<RunRecord> };

/** The figures the committed copy records, when they were measured on the world, the policy and the size of `now`: another world's say nothing about this one. */
export function recordedRun(old: RecordedIndex, now: Pick<ReferenceIndex, 'catalogSha256' | 'policy' | 'size'>): Partial<RunRecord> | undefined {
  const same = old.catalogSha256 === now.catalogSha256 && old.policy === now.policy && old.size?.width === now.size.width && old.size?.height === now.size.height;
  return same ? old.run : undefined;
}

/**
 * The headline numbers. An `all` run measures every figure. A partial run measures only its own seconds and cold
 * settle; every other figure is kept from the recorded run of the same world (`recordedRun`) when it is there in this shape, else `"unmeasured"`.
 */
function runRecord(what: 'views' | 'route' | 'all', seen: Record<'views' | 'route', ReferenceObservation[]>, secs: Partial<Record<'views' | 'route', number>>, old: Partial<RunRecord> | undefined): RunRecord {
  const kept = <T>(v: T | undefined, ok: (x: T) => boolean): T | 'unmeasured' => (v !== undefined && (v === 'unmeasured' || ok(v)) ? v : 'unmeasured');
  const isObj = (x: unknown): boolean => typeof x === 'object' && x !== null;
  const per = (k: 'views' | 'route', mine: number | undefined, prev: Measured<number> | undefined): Measured<number> =>
    mine !== undefined ? mine : kept(prev, (x) => typeof x === 'number');
  const all = [...seen.views, ...seen.route];
  const full = what === 'all';
  const top = <K extends 'resident' | 'submitted'>(k: K) => all.reduce<ReferenceObservation | undefined>((a, o) => (a === undefined || o[k].triangles > a[k].triangles ? o : a), undefined);
  const res = top('resident');
  const sub = top('submitted');
  const inst = all.reduce<ReferenceObservation | undefined>((a, o) => (a === undefined || o.resident.instances > a.resident.instances ? o : a), undefined);
  return {
    seconds: { views: per('views', secs.views, old?.seconds?.views), route: per('route', secs.route, old?.seconds?.route) },
    coldSettleTicks: {
      views: per('views', seen.views[0]?.ticks, isObj(old?.coldSettleTicks) ? old?.coldSettleTicks?.views : undefined),
      route: per('route', seen.route[0]?.ticks, isObj(old?.coldSettleTicks) ? old?.coldSettleTicks?.route : undefined),
    },
    ledgerPeakBytes: full && all.length > 0 ? Math.max(...all.map((o) => o.ledgerPeak)) : kept(old?.ledgerPeakBytes, (x) => typeof x === 'number'),
    largestResident: full && res ? { triangles: res.resident.triangles, instancesAtThatPose: res.resident.instances, at: res.id } : kept(old?.largestResident, (x) => typeof x === 'object' && 'instancesAtThatPose' in x),
    largestInstances: full && inst ? { instances: inst.resident.instances, at: inst.id } : kept(old?.largestInstances, isObj),
    largestSubmitted: full && sub ? { triangles: sub.submitted.triangles, instances: sub.submitted.instances, at: sub.id } : kept(old?.largestSubmitted, isObj),
  };
}

/**
 * `refs --what review`: the references of the review set's pilot views that resolve in `world`, then the index copied
 * to `standard/trials/phase3/references-index.json` with the views not resolved and the seconds taken.
 */
async function reviewRefs(world: string, w: ReferenceWorld, io: Io): Promise<number> {
  const { loadReviewSet } = await import('./phase3.ts');
  const set = loadReviewSet();
  if (!set.ok) {
    for (const e of set.errors) io.error(e);
    return 1;
  }
  const { resolved, failed } = await reviewPoses(w, set.value);
  for (const f of failed) io.log(`${f.id}: not referenced: ${f.reason}`);
  if (resolved.length === 0) {
    io.error('no pilot view of the review set resolves in this world');
    return 1;
  }
  const t0 = performance.now();
  const index = await writeReferences({
    worldDir: world, policy: LEVELS_V1, target: 'bc7', what: 'review', poses: resolved,
    observe: (o) => io.log(`${o.id}: ${o.ticks} ticks, settle ${round(o.settleMs / 1000, 2)} s, capture ${round(o.captureMs / 1000, 2)} s, resident ${o.resident.instances}/${o.resident.triangles}, submitted ${o.submitted.instances}/${o.submitted.triangles}, ledger peak ${o.ledgerPeak}, uncooked cells set aside ${o.uncookedCells ?? 0}`),
  });
  const seconds = round((performance.now() - t0) / 1000);
  mkdirSync(OUT_PHASE3, { recursive: true });
  const copy = join(OUT_PHASE3, 'references-index.json');
  writeFileSync(copy, `${JSON.stringify({ ...index, world: world.replace(/\\/g, '/').split('/').pop(), notReferenced: failed, run: { seconds } }, null, 2)}\n`);
  io.log(`${resolved.length} review views referenced in ${seconds} s; index ${join(world, '.refs', LEVELS_V1.id, 'index.json')}, copied to ${copy}`);
  return 0;
}

function bad(io: Io, why: string): number {
  io.error(`${why}\n${USAGE}`);
  return 2;
}
