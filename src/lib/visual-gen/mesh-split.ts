/**
 * Mesh split — one generated GLB holding SEVERAL objects → one asset per object.
 *
 * The pipeline already owns the opposite two edges and was missing this one:
 * `scene-decompose` + `scene-crop` split a scene IMAGE into per-prop crops (one paid
 * generation each), and `pof_mesh_finish.py` JOINS a fragmented delivery into a single
 * mesh. Nothing took a delivery that legitimately contains several distinct props and
 * gave each its own file.
 *
 * Why that edge is worth having: a generator charges per job, not per object, and it
 * spends its detail budget across whatever the reference image shows. Asking one job for
 * a small group of simple props — a well, a lamp post, two barrels — and separating them
 * afterwards costs one job instead of four, and each separated prop lands well under its
 * class budget without any decimation. The trade is real and belongs to the caller: less
 * detail per object than four dedicated generations. This module never makes that choice,
 * it only performs the split and REPORTS what came out.
 *
 * ── Two things this deliberately does not do ────────────────────────────────────────
 *
 * 1. **It never splits in trimesh.** `trimesh.split()` deep-copies material data per
 *    connected component; on a heavily-fragmented textured mesh it consumed 211 GB and
 *    crashed the operator's machine (2026-08-18). The split happens inside Blender's own
 *    BMesh via `bpy.ops.mesh.separate(type='LOOSE')`, which is what that operator exists
 *    for, and the spawn carries a timeout + SIGKILL.
 *
 * 2. **It never silently drops geometry.** Generated meshes carry speck debris — measured
 *    on real Tripo character output, 314 of 375 components were specks holding 36% of the
 *    face budget. Specks must not each become an "asset", so components below a face
 *    SHARE threshold are discarded (the same face-share rule as
 *    `assembled-character-is-multi-shell`) — and the count and face total of what was
 *    discarded are reported, so "3 props out of 5 components" is never mistaken for
 *    "the mesh had 3 components".
 *
 * ── The group's frame travels with every part (decollate before invert) ─────────────
 *
 * The generator normalised the WHOLE group to a ~1 m box, so a separated part is in
 * group units: a barrel from a four-prop group measures ~0.22 m and reads as neither
 * "generator-normalised" nor real-world. Every part shares that one scale, so the
 * script reports the group's extents and each part's extents and centre in the group
 * frame, read before the re-centre. {@link rescaleSplitGroup} turns ONE known prop size
 * into every part's size; the centres say where each part sat in the reference image.
 * A part's `_NN` is its face-count rank, not its identity - two barrels swap ranks on
 * a re-generation, and after the re-centre both sit at the origin.
 */
import { existsSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { BLENDER_CANDIDATES } from './mesh-finish';
import { blenderNotFound, locateBlender, type BlenderSeams } from './blender-locate';
import { runBlenderProcess } from '@/lib/visual-gen/blender-process';
import { processFailureReason, type ProcessOutcome } from '@/lib/visual-gen/local-process';
import { readMarkerBlock } from '@/lib/visual-gen/script-markers';

/**
 * Components holding less than this share of the total faces are specks, not props.
 * 0.5% is the line measured on real generator output; a legitimate prop in a 4-prop
 * group carries ~25%, two orders of magnitude clear of it.
 */
export const DEFAULT_MIN_FACE_SHARE = 0.005;

/** Upper bound on assets one split may produce — a shattered mesh is a defect, not 300 props. */
export const DEFAULT_MAX_PARTS = 24;

/**
 * The share of the input's faces the kept parts must together account for.
 *
 * This is the guard that tells a GROUP OF OBJECTS from ONE SHATTERED OBJECT, and it was
 * added because the first live run needed it: `props__crate.glb` — a single crate — has
 * 451 loose components, and a face-share threshold alone happily wrote 24 "assets" out
 * of it while discarding 77% of the geometry. A real group of props has few components
 * each holding a large share (four props ≈ 25% each, coverage ≈ 1.0); a fragmented
 * generation has hundreds of tiny ones. Below this floor the split REFUSES rather than
 * manufacturing assets out of debris.
 */
export const DEFAULT_MIN_COVERAGE = 0.8;

export { BLENDER_CANDIDATES };

export interface MeshSplitSpec {
  /** The multi-object GLB to separate. */
  inputPath: string;
  /** Directory each part is written into. The caller owns the allow-listing. */
  outputDir: string;
  /** Basename stem for each part: `<prefix>_01.glb`, `<prefix>_02.glb`, … */
  prefix: string;
  /** Speck threshold as a share of total faces. Defaults to {@link DEFAULT_MIN_FACE_SHARE}. */
  minFaceShare?: number;
  /** Cap on parts written. Defaults to {@link DEFAULT_MAX_PARTS}. */
  maxParts?: number;
  /** Face-coverage floor below which the split refuses. Defaults to {@link DEFAULT_MIN_COVERAGE}. */
  minCoverage?: number;
  /**
   * Re-centre each part on its own bounding-box centre before export. Default true —
   * a prop separated out of a group keeps the group's world offset otherwise, and every
   * downstream consumer (the viewer, the UE import, the scale gate) assumes an
   * origin-centred asset.
   */
  center?: boolean;
  blenderPath?: string;
  scriptPath?: string;
  timeoutMs?: number;
}

export type Xyz = [number, number, number];

export interface SplitPart {
  name: string;
  path: string;
  faces: number;
  /** This part's share of the input's faces, 0..1. */
  share: number;
  /** Bounding-box extents in the GROUP's units (glTF metres of the normalised delivery). */
  extents?: Xyz;
  /** Bounding-box centre in the group frame, read before the re-centre. */
  origin?: Xyz;
}

export interface ParsedMeshSplit {
  ok: boolean;
  facesIn?: number;
  /** Loose components the script found BEFORE the speck filter. */
  components?: number;
  parts: SplitPart[];
  discarded?: number;
  discardedFaces?: number;
  /** Parts dropped by the `maxParts` cap — counted apart from specks, which are a different fact. */
  capped?: number;
  /** Share of the input's faces the written parts account for, 0..1. */
  coverage?: number;
  /** The whole group's extents before the split - ~1 m on its longest axis for raw generator output. */
  groupExtents?: Xyz;
  /** Any marker the declaration does not know, verbatim (`script-markers.ts`). */
  diagnostics?: Record<string, string>;
  error?: string;
}

export interface MeshSplitResult extends ParsedMeshSplit {
  durationMs: number;
}

/** Build the blender argv. Pure. */
export function buildMeshSplitArgs(scriptPath: string, spec: MeshSplitSpec): string[] {
  const args = [
    '--background',
    '--python',
    scriptPath,
    '--',
    '--input', spec.inputPath,
    '--output-dir', spec.outputDir,
    '--prefix', spec.prefix,
    '--min-face-share', String(spec.minFaceShare ?? DEFAULT_MIN_FACE_SHARE),
    '--max-parts', String(spec.maxParts ?? DEFAULT_MAX_PARTS),
    '--min-coverage', String(spec.minCoverage ?? DEFAULT_MIN_COVERAGE),
  ];
  if (spec.center !== false) args.push('--center');
  return args;
}

/** Parse the script's `POF_MESHSPLIT_*` stdout markers (declared in `script-markers.ts`). Pure. */
export function parseMeshSplitOutput(stdout: string): ParsedMeshSplit {
  const block = readMarkerBlock('meshSplit', stdout);
  const { get, num } = block;

  const error = get('ERROR');
  if (error) return { ok: false, parts: [], error };

  const parts: SplitPart[] = [];
  for (const value of block.all('PART')) {
    const [name, faces, share, path, extents, origin] = value.split('|');
    if (!name || !path) continue;
    const box = parseXyz(extents);
    const at = parseXyz(origin);
    parts.push({
      name: name.trim(), path: path.trim(), faces: Number(faces), share: Number(share),
      ...(box ? { extents: box } : {}), ...(at ? { origin: at } : {}),
    });
  }
  const groupExtents = parseXyz(get('GROUP_EXTENTS'));

  // DONE with no part is not a success: the caller asked for assets and got none, and
  // "the script finished" is not the thing being reported.
  const done = get('DONE') !== undefined;
  const ok = done && parts.length > 0;
  return {
    ok,
    facesIn: num('FACES_IN'),
    components: num('COMPONENTS'),
    parts,
    discarded: num('DISCARDED'),
    discardedFaces: num('DISCARDED_FACES'),
    capped: num('CAPPED'),
    coverage: num('COVERAGE'),
    ...(groupExtents ? { groupExtents } : {}),
    diagnostics: block.diagnostics,
    // The speck reason is true only of a run that FINISHED; a run that never printed
    // DONE (killed, crashed, never started) gets its process reason from runMeshSplit.
    error: ok || parts.length
      ? undefined
      : done ? 'split produced no part above the speck threshold' : 'no POF_MESHSPLIT_DONE marker — the split did not finish',
  };
}

/** `x,y,z` -> a finite triple, or undefined (an older script, or a malformed field). Pure. */
function parseXyz(v: string | undefined): Xyz | undefined {
  if (!v) return undefined;
  const n = v.split(',').map((c) => Number(c.trim()));
  return n.length === 3 && n.every(Number.isFinite) ? (n as Xyz) : undefined;
}

export interface RescaledPart {
  name: string;
  /** The part's longest extent in group units, as delivered. */
  measuredExtentM: number;
  /** Its longest extent once the group's one shared scale is applied. */
  worldExtentM: number;
  /** `worldExtentM / measuredExtentM` - the same for every part of one group. */
  importUniformScale: number;
}

/**
 * Every part's real size from ONE known one. Pure.
 *
 * A group was normalised as a whole, so its parts share one scale factor: if the
 * operator knows the well is 1.2 m, the barrels and the lamp post beside it follow.
 * Graded alone, each part would need its own target, and the operator would have to
 * know which `_NN` is which. Undefined when the known part is absent or either side
 * of the ratio is unmeasured - never a guessed scale.
 */
export function rescaleSplitGroup(
  parts: readonly SplitPart[],
  known: { name: string; targetExtentM: number },
): RescaledPart[] | undefined {
  const longest = (p: SplitPart) => (p.extents ? Math.max(...p.extents) : 0);
  const anchor = parts.find((p) => p.name === known.name);
  const measured = anchor ? longest(anchor) : 0;
  if (!(measured > 0) || !(known.targetExtentM > 0) || !Number.isFinite(known.targetExtentM)) return undefined;
  if (parts.some((p) => !(longest(p) > 0))) return undefined;
  const k = known.targetExtentM / measured;
  return parts.map((p) => ({ name: p.name, measuredExtentM: longest(p), worldExtentM: longest(p) * k, importUniformScale: k }));
}

type RunFn = (cmd: string, args: string[], timeoutMs: number) => Promise<ProcessOutcome>;

export interface MeshSplitDeps extends BlenderSeams {
  run?: RunFn;
  fileExists?: (p: string) => boolean;
  /** Last-modified time of a file, or undefined when unknown (default `statSync`). */
  mtimeMs?: (p: string) => number | undefined;
  now?: () => number;
  env?: Record<string, string | undefined>;
}

function err(message: string): MeshSplitResult {
  return { ok: false, parts: [], error: message, durationMs: 0 };
}

/** Separate a multi-object GLB into one GLB per substantial component. */
export async function runMeshSplit(spec: MeshSplitSpec, deps: MeshSplitDeps = {}): Promise<MeshSplitResult> {
  const env = deps.env ?? process.env;
  const fileExists = deps.fileExists ?? existsSync;
  const mtimeMs = deps.mtimeMs ?? defaultMtimeMs;
  const now = deps.now ?? (() => Date.now());
  const run = deps.run ?? defaultRun;

  const located = locateBlender({ ...deps, explicit: spec.blenderPath, env, exists: fileExists });
  const blender = located.path;
  if (!blender) return err(blenderNotFound(located.probed));
  if (!fileExists(spec.inputPath)) return err(`input mesh not found at ${spec.inputPath}`);

  const script = spec.scriptPath ?? join(process.cwd(), 'scripts', 'visual-gen', 'pof_mesh_split.py');
  if (!fileExists(script)) return err(`pof_mesh_split.py not found at ${script}`);

  // Part names are prefix + rank in a caller-owned directory, so a rerun finds the earlier
  // run's files. Snapshot their mtimes first: a part whose file did not change is a leftover.
  const before = new Map<string, number>();
  for (let i = 1; i <= (spec.maxParts ?? DEFAULT_MAX_PARTS); i++) {
    const name = `${spec.prefix}_${String(i).padStart(2, '0')}.glb`;
    const p = join(spec.outputDir, name);
    const m = fileExists(p) ? mtimeMs(p) : undefined;
    if (m !== undefined) before.set(name, m);
  }
  const start = now();
  const timeoutMs = spec.timeoutMs ?? 600_000;
  const outcome = await run(blender, buildMeshSplitArgs(script, spec), timeoutMs);
  const parsed = parseMeshSplitOutput(outcome.stdout);
  // No DONE and no ERROR marker → Blender itself says why (crash, timeout, never started).
  const ended = readMarkerBlock('meshSplit', outcome.stdout);
  const markerless = ended.get('DONE') === undefined && ended.get('ERROR') === undefined;
  const processError = markerless
    ? processFailureReason(outcome, { tool: `Blender (${basename(script)})`, timeoutMs })
    : undefined;

  // A part is only a part if the file is there. The script announcing one it did not
  // write would otherwise become an asset URL that 404s at the viewer.
  // A file left by an earlier run (unchanged mtime) does not count as this run's output.
  const isFresh = (p: SplitPart) => {
    if (!fileExists(p.path)) return false;
    const was = before.get(basename(p.path));
    const now_ = mtimeMs(p.path);
    return was === undefined || now_ === undefined || now_ > was;
  };
  const written = parsed.parts.filter(isFresh);
  const missing = parsed.parts.filter((p) => !isFresh(p)).map((p) => p.name);

  return {
    ...parsed,
    ok: parsed.ok && written.length > 0 && missing.length === 0,
    parts: written,
    error: processError ?? parsed.error
      ?? (missing.length ? `the split announced ${missing.length} part(s) that were not written: ${missing.join(', ')}` : undefined),
    durationMs: now() - start,
  };
}

function defaultMtimeMs(p: string): number | undefined {
  try { return statSync(p).mtimeMs; } catch { return undefined; }
}

// ── default spawn seam: the shared local-process seam (tested in local-process.test.ts) ──
const defaultRun: RunFn = runBlenderProcess;
