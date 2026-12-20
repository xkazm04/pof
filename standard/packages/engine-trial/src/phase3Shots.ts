/**
 * `cli.ts phase3 shots`: pictures of a cooked world at the review set's views (3D trial, phase 3, Task 16a). Without
 * `--look` they are drawn unlit; with `--look <id>` the runtime is given that look (`WorldRuntime.setLighting`, every
 * light value the look's own and the sun the bake's), with its shadow block, and `--no-shadows` turns that block off
 * (the baked visibility alone, as part 10a's pictures were drawn). `--config <id>` passes `executorConfig=<id>` to the
 * page (`msaa4`: Poof's WebGPU multisampling experiment) and adds `-<id>` to each file name. Every frame of a shot is drawn
 * at the view's simulation tick (`tick`), which fixes the material time, so the water is the same on every run and API.
 *
 * The anchors are the world's `world.json` teleports (the cook writes each resolved review anchor there under its id);
 * the ground is the cooked cells' sim heightfields (`withGround`). Each view is resolved on its own
 * (`resolveReviewView`), so a view whose anchor the world lacks, or whose cell a partial pilot cook does not hold, is
 * reported and the others go on. Each resolved view is shot through the world page's `present` mode with the pose in
 * the query (`presentShots`, shared with phase 2's `shots`), saved as `<executor>-<api>-<view>.png`, or
 * `<executor>-<api>-<look>-<view>.png` with a look.
 *
 * Which views: `--views` names them and `--pilot` takes the set's `pilotViews`; every one of those must be written.
 * Without either, every view that resolves in this world is requested, and the rest are listed as not taken without
 * failing the run (a pilot cook holds only some anchors); nothing resolving at all fails it.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { LOOK_IDS, type LookId } from '@pof-std/engine-materials';
import { PHASE2_APIS, PHASE2_EXECUTORS, type Phase2Api, type Phase2Executor } from './phase2Report.ts';
import { SHOT_SIZE, presentShots, type PresentShot } from './phase2Run.ts';
import { openReferenceWorld, withGround } from './references.ts';
import { pilotViews, resolveReviewView, type AnchorPose, type ReviewSet } from './reviewSet.ts';

export const SHOTS_USAGE = `usage: cli.ts phase3 shots --world <dir> [--views id,id | --pilot] [--only executor=<id>[,<id>]] [--apis webgl2,webgpu] [--out <dir>] [--size WxH] [--look <${LOOK_IDS.join('|')}> [--no-shadows]] [--config <id>]`;
/** Where pictures for a human to look at go (the plan's rules name this scratchpad). */
export const DEFAULT_SHOTS_OUT = 'C:/Users/kazda/AppData/Local/Temp/claude/52b62bcdf8cdbb73/4fb48789-4cc4-430d-9850-c46a8e3f05c2/scratchpad/phase3-shots';

export interface ShotsArgs {
  worldDir: string;
  /** The views asked for by id; absent means every view that resolves (or the pilot views with `pilot`). */
  views?: string[];
  pilot: boolean;
  executors: Phase2Executor[];
  apis: Phase2Api[];
  outDir: string;
  size: { width: number; height: number };
  /** With `--look`: the look the runtime is given, and whether its frames carry a shadow block (false with `--no-shadows`). Absent: unlit. */
  lighting?: ShotLighting;
  /** With `--config`: the page's `executorConfig`. */
  config?: string;
}

/** The light a shot is drawn under: a look, with or without the runtime's shadow block. */
export interface ShotLighting { look: LookId; shadows: boolean }

/** A comma list, each value once; undefined when empty or holding a value `allowed` lacks. */
function list<T extends string>(raw: string, allowed?: readonly T[]): T[] | undefined {
  const xs = [...new Set(raw.split(',').filter((s) => s !== ''))];
  return xs.length > 0 && (allowed === undefined || xs.every((x) => (allowed as readonly string[]).includes(x))) ? (xs as T[]) : undefined;
}

/** Parses the options after `shots`. An option that takes a value refuses a missing one and one that starts with `--`. */
export function parseShotsArgs(argv: readonly string[]): ShotsArgs | { error: string } {
  let worldDir: string | undefined;
  let look: LookId | undefined;
  let shadows = true;
  const out: Omit<ShotsArgs, 'worldDir'> = { pilot: false, executors: ['poof'], apis: ['webgpu'], outDir: DEFAULT_SHOTS_OUT, size: { ...SHOT_SIZE } };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pilot') { out.pilot = true; continue; }
    if (a === '--no-shadows') { shadows = false; continue; }
    if (!['--world', '--views', '--only', '--apis', '--out', '--size', '--look', '--config'].includes(a)) return { error: `unknown argument ${a}` };
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) return { error: `${a} expects a value${v === undefined ? '' : `, not ${v}`}` };
    i++;
    if (a === '--world') worldDir = v;
    else if (a === '--config') {
      if (!/^[a-z0-9-]+$/.test(v)) return { error: '--config expects an id of lowercase letters, digits and dashes' };
      out.config = v;
    }
    else if (a === '--out') out.outDir = v;
    else if (a === '--look') {
      if (!(LOOK_IDS as readonly string[]).includes(v)) return { error: `--look expects one of ${LOOK_IDS.join(', ')}, not ${v}` };
      look = v as LookId;
    }
    else if (a === '--views') {
      const xs = list(v);
      if (!xs) return { error: '--views expects a comma list of view ids' };
      out.views = xs;
    } else if (a === '--only') {
      const m = /^executor=(.+)$/.exec(v);
      const xs = m ? list(m[1], PHASE2_EXECUTORS) : undefined;
      if (!xs) return { error: `--only expects executor=<${PHASE2_EXECUTORS.join('|')}>[,...]` };
      out.executors = xs;
    } else if (a === '--apis') {
      const xs = list(v, PHASE2_APIS);
      if (!xs) return { error: '--apis expects a comma list of webgl2, webgpu' };
      out.apis = xs;
    } else {
      const m = /^([1-9]\d*)x([1-9]\d*)$/.exec(v);
      if (!m) return { error: '--size expects WxH, two positive integers' };
      out.size = { width: Number(m[1]), height: Number(m[2]) };
    }
  }
  if (out.views !== undefined && out.pilot) return { error: 'give --views or --pilot, not both' };
  if (worldDir === undefined) return { error: '--world expects a folder' };
  if (!shadows && look === undefined) return { error: '--no-shadows needs --look: an unlit frame carries no shadow block' };
  return { worldDir, ...out, ...(look === undefined ? {} : { lighting: { look, shadows } }) };
}

export interface ReviewShot { id: string; ok: boolean; detail: string; file?: string; executor?: Phase2Executor; api?: Phase2Api }

/**
 * Resolves the views `ids` names (default every view of `set`) against the world's teleports and ground, then takes
 * one `present` shot per resolved view, executor and API into `outDir`. Answers one entry per view that did not
 * resolve (`ok: false`, the reason) and one per shot. Opens no browser when nothing resolves.
 */
export async function reviewShots(o: {
  worldDir: string; set: ReviewSet; ids?: readonly string[]; executors: readonly Phase2Executor[]; apis: readonly Phase2Api[]; outDir: string;
  size: { width: number; height: number }; lighting?: ShotLighting; config?: string; log?: (s: string) => void;
}): Promise<ReviewShot[]> {
  const log = o.log ?? (() => {});
  const w = await openReferenceWorld(o.worldDir);
  const anchors = new Map<string, AnchorPose>(w.world.teleports.map((t) => [t.id, { x: t.x, y: t.y, z: t.z, yaw: t.yaw }]));
  const out: ReviewShot[] = [];
  const shots: (PresentShot & { id: string; executor: Phase2Executor; api: Phase2Api })[] = [];
  for (const id of o.ids ?? o.set.views.map((v) => v.id)) {
    const view = o.set.views.find((v) => v.id === id);
    let detail: string;
    if (view === undefined) detail = `the review set has no view '${id}'`;
    else {
      try {
        const pose = await withGround(w, (ground) => resolveReviewView(o.set, view, anchors, ground));
        const at = { x: String(pose.x), y: String(pose.y), z: String(pose.z), yaw: String(pose.yaw), pitch: String(pose.pitch) };
        const l = o.lighting;
        const lit: Record<string, string> = l === undefined ? {} : { look: l.look, ...(l.shadows ? {} : { shadows: '0' }) };
        const named = `${l === undefined ? '' : `-${l.look}`}${o.config === undefined ? '' : `-${o.config}`}`;
        for (const executor of o.executors) {
          for (const api of o.apis) {
            shots.push({
              id, executor, api, label: `${id} (${executor} / ${api}${l === undefined ? '' : ` / ${l.look}`})`, file: join(o.outDir, `${executor}-${api}${named}-${id}.png`),
              query: new URLSearchParams({ world: 'trial', executor, api, ...at, tick: String(view.tick), ...lit, ...(o.config === undefined ? {} : { executorConfig: o.config }) }),
            });
          }
        }
        continue;
      } catch (e) {
        detail = e instanceof Error ? e.message : String(e);
      }
    }
    log(`${id}: not taken: ${detail}`);
    out.push({ id, ok: false, detail });
  }
  if (shots.length === 0) return out;
  mkdirSync(o.outDir, { recursive: true });
  const taken = await presentShots({ worldDir: o.worldDir, size: o.size, shots, log });
  taken.forEach((t, i) => out.push({ id: shots[i].id, executor: shots[i].executor, api: shots[i].api, ...t }));
  return out;
}

interface Io { log(s: string): void; error(s: string): void }

/** `phase3 shots`: exit 0 when every requested view was written, 1 when one was not, 2 on bad arguments. */
export async function runShotsCommand(argv: readonly string[], io: Io, set: ReviewSet): Promise<number> {
  const args = parseShotsArgs(argv);
  if ('error' in args) {
    io.error(`${args.error}\n${SHOTS_USAGE}`);
    return 2;
  }
  const ids = args.views ?? (args.pilot ? pilotViews(set).map((v) => v.id) : undefined);
  const r = await reviewShots({
    worldDir: args.worldDir, set, ...(ids ? { ids } : {}), executors: args.executors, apis: args.apis, outDir: args.outDir, size: args.size,
    ...(args.lighting ? { lighting: args.lighting } : {}), ...(args.config ? { config: args.config } : {}), log: io.log,
  });
  const taken = r.filter((s) => s.executor !== undefined);
  if (ids === undefined && taken.length === 0) {
    io.log('no view of the review set resolves in this world: nothing written');
    return 1;
  }
  // Asked for every view that resolves, a view that does not is not a failure; a shot that fails always is.
  const counted = ids === undefined ? taken : r;
  const written = counted.filter((s) => s.ok).length;
  io.log(`${written} of ${counted.length} written`);
  return written === counted.length ? 0 : 1;
}
