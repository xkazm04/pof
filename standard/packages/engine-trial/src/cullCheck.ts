/**
 * `cli.ts phase2 cullcheck [--world <dir>] [--out <file>]`: the independent check of frustum culling (finding S2-I1).
 *
 * The references, the three executors and the coverage verifier all draw the planner's culled list
 * (`runtime.frame({ cull: true })`), and the verifier accepts any whole instance the list leaves out. So an object the
 * planner culled wrongly would be missing everywhere and every comparison would still pass. This check does not go
 * through that list: at every reference pose (the twelve views and the route's poses) the CPU reference captures the
 * settled frame twice, once culled and once with every live instance (`cull: false`), and the two captures must be
 * identical in entity ids and in depth, bit for bit. A culled instance that would have covered a pixel shows as a
 * difference. It also counts what the culling left out, so an `equal` that judged nothing cannot pass for one that did.
 *
 * The run is `references.ts`'s (`referenceRig`: fake texture codec, real meshes and heightfields, target `bc7`, the
 * CPU retention, coverage verified at every pose), one runtime for the views and one for the route walked in order.
 * The result is written to `standard/trials/phase2/cull-check.json` (`CullCheck`, `phase2Report.ts`), a committed check
 * result, not evidence of an executor: a full `phase2 run` refuses to start without one that passed for the world's
 * catalog and policy, and the report prints it. About five minutes on the cooked 1 km world.
 */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS_V1, type LevelPolicy } from '@pof-std/engine-world';
import { CULL_CHECK_FORMAT, type CullCheck } from './phase2Report.ts';
import { openReferenceWorld, referencePoses, referenceRig, type ReferenceWorld } from './references.ts';
import { REFERENCE_SIZE, type NamedView } from './views.ts';

const DEFAULT_OUT = fileURLToPath(new URL('../../../trials/phase2/cull-check.json', import.meta.url));

/** The first pixel where two captures differ in entity id or in depth bits, and how many pixels differ; undefined when identical. */
export function captureDifference(
  culled: { entityIds: Uint32Array; depth: Float32Array }, unculled: { entityIds: Uint32Array; depth: Float32Array }, width: number,
): { x: number; y: number; what: 'entity id' | 'depth'; culled: number; unculled: number; differingPixels: number } | undefined {
  const a = new Uint32Array(culled.depth.buffer, culled.depth.byteOffset, culled.depth.length);
  const b = new Uint32Array(unculled.depth.buffer, unculled.depth.byteOffset, unculled.depth.length);
  if (culled.entityIds.length !== unculled.entityIds.length || a.length !== b.length) {
    return { x: 0, y: 0, what: 'entity id', culled: culled.entityIds.length, unculled: unculled.entityIds.length, differingPixels: Math.max(culled.entityIds.length, unculled.entityIds.length) };
  }
  let first: { x: number; y: number; what: 'entity id' | 'depth'; culled: number; unculled: number } | undefined;
  let differingPixels = 0;
  for (let i = 0; i < a.length; i++) {
    const id = culled.entityIds[i] !== unculled.entityIds[i];
    if (!id && a[i] === b[i]) continue;
    differingPixels++;
    first ??= id
      ? { x: i % width, y: Math.floor(i / width), what: 'entity id', culled: culled.entityIds[i], unculled: unculled.entityIds[i] }
      : { x: i % width, y: Math.floor(i / width), what: 'depth', culled: culled.depth[i], unculled: unculled.depth[i] };
  }
  return first === undefined ? undefined : { ...first, differingPixels };
}

export interface CullCheckOptions {
  worldDir: string;
  policy?: LevelPolicy;
  /** Tests only: these poses instead of the twelve views and of the route's poses. */
  poses?: { views: NamedView[]; route: NamedView[] };
  /** One line per pose. */
  log?: (line: string) => void;
  /** The check's date; default now. */
  now?: () => Date;
}

/** Captures every pose culled and unculled on the CPU reference and compares them. It goes on after a difference, to count the poses; the first is recorded. */
export async function runCullCheck(o: CullCheckOptions): Promise<CullCheck> {
  const t0 = performance.now();
  const policy = o.policy ?? LEVELS_V1;
  const w: ReferenceWorld = await openReferenceWorld(o.worldDir);
  const views = o.poses?.views ?? (await referencePoses(w, 'views'));
  const route = o.poses?.route ?? (await referencePoses(w, 'route'));
  let culledInstances = 0;
  let posesWithCulling = 0;
  let unequal = 0;
  let firstDifference: CullCheck['firstDifference'];
  for (const poses of [views, route]) {
    if (poses.length === 0) continue;
    // One runtime per list, as the references are written: the views teleport, the route is walked in order.
    const rig = await referenceRig(w, policy, 'bc7');
    try {
      for (const v of poses) {
        const shot = await rig.shoot(v.id, v.pose);
        // The same settled step, every live instance: the planner's culling is the only thing left out of it.
        const open = rig.runtime.frame(REFERENCE_SIZE, { cull: false });
        const all = await rig.executor.capture(open);
        const left = (open.draw?.handles.length ?? 0) - (shot.frame.draw?.handles.length ?? 0);
        culledInstances += left;
        if (left > 0) posesWithCulling++;
        const d = captureDifference(shot.capture, all, REFERENCE_SIZE.width);
        if (d !== undefined) {
          unequal++;
          firstDifference ??= { pose: v.id, ...d };
        }
        o.log?.(`${v.id}: ${d === undefined ? 'identical' : `DIFFERENT (${d.differingPixels} pixels, first ${d.what} at (${d.x}, ${d.y}): culled ${d.culled}, unculled ${d.unculled})`}; culling left out ${left} of ${open.draw?.handles.length ?? 0} instances`);
      }
    } finally {
      await rig.close();
    }
  }
  return {
    format: CULL_CHECK_FORMAT, date: (o.now?.() ?? new Date()).toISOString(), seconds: Math.round((performance.now() - t0) / 100) / 10,
    catalogSha256: w.catalogSha256, policy: policy.id, size: { width: REFERENCE_SIZE.width, height: REFERENCE_SIZE.height },
    poses: views.length + route.length, views: views.length, routePoses: route.length, equal: unequal === 0, culledInstances, posesWithCulling,
    ...(firstDifference === undefined ? {} : { firstDifference }),
  };
}

interface Io { log(s: string): void; error(s: string): void }

/** `cullcheck [--world <dir>] [--out <file>]`: runs the check, writes the result, exits 0 when equal, 1 when not, 2 on bad arguments. */
export async function runCullCheckCommand(argv: string[], io: Io, d: { worldDir: string }): Promise<number> {
  let worldDir = d.worldDir;
  let out = DEFAULT_OUT;
  for (let i = 1; i < argv.length; i++) {
    const v = argv[i + 1];
    if ((argv[i] !== '--world' && argv[i] !== '--out') || v === undefined || v.startsWith('--')) {
      io.error(`cullcheck: bad argument ${argv[i]}\nusage: cli.ts phase2 cullcheck [--world <dir>] [--out <file>]`);
      return 2;
    }
    if (argv[i] === '--world') worldDir = v;
    else out = v;
    i++;
  }
  io.log(`world ${worldDir}`);
  const r = await runCullCheck({ worldDir, log: io.log });
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(r, null, 2)}\n`);
  renameSync(tmp, out);
  io.log(`catalog sha256 ${r.catalogSha256}; policy ${r.policy}`);
  io.log(`${r.poses} poses (${r.views} views, ${r.routePoses} route poses) in ${r.seconds} s: ${r.equal ? 'culled and unculled captures identical, ids and depth' : `DIFFERENT, first at ${r.firstDifference?.pose ?? '?'}`}`);
  io.log(`culling left out ${r.culledInstances} instances over ${r.posesWithCulling} poses`);
  io.log(`wrote ${out}`);
  return r.equal ? 0 : 1;
}
