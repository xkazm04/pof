/**
 * TRELLIS.2 runner — the first PoF provider that emits GEOMETRY **AND** PBR TEXTURE in
 * one pass. Drives `scripts/visual-gen/pof_trellis.py` (Trellis2ImageTo3DPipeline,
 * microsoft/TRELLIS.2-4B). Two things make it structurally different from the Hunyuan /
 * TripoSR runners rather than just another entry:
 *
 *  1. **Textured output, with a licence chain that is NOT MIT end-to-end.** Microsoft's
 *     code and weights are MIT, which reads as the commercial-safe high-quality route PoF
 *     lacks (Hunyuan3D is non-commercial, Tripo3D free-tier output is CC BY 4.0). It is
 *     not one: every generation config conditions on `facebook/dinov3-vitl16-pretrain-lvd1689m`,
 *     a GATED repo under Meta's custom "DINOv3 License". Measured 2026-08-21 — a run with
 *     no accepted licence dies at pipeline load with a 401 on that repo. TripoSR stays the
 *     only local option that is unencumbered all the way down.
 *  2. **Native face budget.** `--decimation-target` is honoured by the generator's own
 *     export (o_voxel.postprocess.to_glb), so an asset class can STEER generation.
 *     Hunyuan3D emits ~360K faces and accepts no budget input, so its class only decides
 *     what the delivery is held to after the fact.
 *
 * ── The WSL seam ───────────────────────────────────────────────────────────────
 * TRELLIS.2 is Linux-only upstream ("currently tested only on Linux") and builds five
 * CUDA extensions (flash-attn, nvdiffrast, nvdiffrec, CuMesh, FlexGEMM, o-voxel), so on
 * a Windows workstation it runs inside WSL against the same GPU. Set POF_TRELLIS_WSL to
 * the distro name and the runner spawns `wsl.exe -d <distro> --exec timeout … <python> <script> …`,
 * translating the paths PoF owns (image, output, script) across the OS boundary and
 * translating the produced mesh path back. Paths that already live inside WSL (the venv
 * python, the checkout root) pass through untouched — see {@link toWslPath}.
 *
 * Same shape as the Hunyuan runner otherwise: pure cores (args/parse/path) + an
 * injectable spawn seam, so the orchestration is unit-tested without a GPU.
 */
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { gpuRun } from '@/lib/visual-gen/gpu-process';
import { processFailureReason, type ProcessOutcome } from '@/lib/visual-gen/local-process';
import type { OnWaiting } from '@/lib/visual-gen/process-lane';
import { readMarkerBlock } from '@/lib/visual-gen/script-markers';

export interface TrellisSpec {
  imagePath: string;
  /** Full output mesh path; `.glb` (the export is a textured glTF binary). */
  outputPath: string;
  /** TRELLIS.2 checkout dir holding the `trellis2` package; else POF_TRELLIS_ROOT. */
  trellisRoot?: string;
  /** Python with TRELLIS.2's deps; else POF_TRELLIS_VENV. */
  venvPython?: string;
  /** Override the inference script path (default the repo-committed one). */
  scriptPath?: string;
  /** HF model id (default microsoft/TRELLIS.2-4B). */
  model?: string;
  /** Native face budget handed to the generator's own export. */
  decimationTarget?: number;
  /** PBR texture resolution (default 4096). The first lever to drop when VRAM is tight. */
  textureSize?: number;
  /** Attention backend. Upstream falls back to xformers where flash-attn is unavailable. */
  attnBackend?: 'flash-attn' | 'xformers' | 'sdpa';
  /** WSL distro to run inside; else POF_TRELLIS_WSL. Absent ⇒ run the python directly. */
  wslDistro?: string;
  timeoutMs?: number;
}

export interface TrellisResult {
  ok: boolean;
  error?: string;
  meshPath?: string;
  verts?: number;
  faces?: number;
  /** Peak VRAM (GB) reported by the script. */
  vramGb?: number;
  /** Seconds spent in the texture bake / decimation export, reported separately from
   *  generation: it is the stage that OOMs first at 4096 and the one `textureSize`
   *  actually moves. */
  bakeSeconds?: number;
  /** PBR-lit preview render (for the critique tiers + UI). A textured mesh judged on a
   *  gray shape render would hide exactly what this provider adds. */
  previewPath?: string;
  /** Why no preview exists: the flat fallback's error (the PBR attempt's own error, if
   *  any, is in `diagnostics.PREVIEW_PBR_ERROR`). Never blocks the mesh. */
  previewError?: string;
  /** Non-fatal script notes (preview errors, load/gen seconds) and any undeclared marker. */
  diagnostics?: Record<string, string>;
  durationMs: number;
}

/**
 * Translate a path across the WSL boundary. A Windows path (`C:\x`, `C:/x`) becomes
 * `/mnt/c/x`; anything already POSIX is returned unchanged, because the venv python and
 * the TRELLIS.2 checkout legitimately live INSIDE the distro and must not be rewritten.
 * Pure.
 */
export function toWslPath(p: string): string {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(p);
  if (!m) return p.replace(/\\/g, '/');
  return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}`;
}

/** Inverse of {@link toWslPath} for paths the script reports back. Pure. */
export function fromWslPath(p: string): string {
  const m = /^\/mnt\/([a-z])\/(.*)$/.exec(p);
  return m ? `${m[1].toUpperCase()}:/${m[2]}` : p;
}

/** How long the distro gives a run that ignores the first stop signal, and how much later Windows gives up. */
const WSL_KILL_AFTER_S = 10;
const WSL_OUTER_GRACE_MS = 20_000;

/**
 * The wsl.exe argv for a run with a time limit. Ending wsl.exe from Windows does not end what it
 * started: that process lives inside the distro and would keep the graphics card. So coreutils
 * `timeout` holds the limit there, and the limit outside comes later, as the fallback.
 *
 * `--exec`, not `--`: `--` gives the command line to the distro's shell, which reads a ', an & or a
 * bracket in a path as its own syntax and expands a $. Pure.
 */
export function wslArgv(distro: string, command: string[], timeoutMs: number): string[] {
  return ['-d', distro, '--exec', 'timeout', '-k', String(WSL_KILL_AFTER_S), String(Math.ceil(timeoutMs / 1000)), ...command];
}

/** Did `timeout` inside the distro end the run? It exits 124, or 137 when it had to kill; 137 before the limit is someone else's kill. Pure. */
function endedByWslLimit(code: number | null, ranMs: number, timeoutMs: number): boolean {
  return code === 124 || (code === 137 && ranMs >= timeoutMs);
}

/** Argv for the inference script (after the interpreter). Pure. */
export function buildTrellisArgs(script: string, spec: TrellisSpec, root: string, wsl = false): string[] {
  const p = (v: string) => (wsl ? toWslPath(v) : v);
  const args = [
    p(script),
    '--image', p(spec.imagePath),
    '--output', p(spec.outputPath),
    '--trellis-root', p(root),
  ];
  if (spec.model) args.push('--model', spec.model);
  if (spec.decimationTarget !== undefined) args.push('--decimation-target', String(spec.decimationTarget));
  if (spec.textureSize !== undefined) args.push('--texture-size', String(spec.textureSize));
  if (spec.attnBackend) args.push('--attn-backend', spec.attnBackend);
  return args;
}

/** Parse the POF_T2_* marker block (declared in `script-markers.ts`) out of the script's stdout. Pure. */
export function parseTrellisOutput(stdout: string): Omit<TrellisResult, 'durationMs'> {
  const block = readMarkerBlock('trellis', stdout);
  const get = block.get;
  const done = get('DONE');
  const error = get('ERROR');
  const num = (k: string) => { const v = get(k); return v ? Number(v) : undefined; };
  const previewPath = get('PREVIEW');
  return {
    ok: done !== undefined && error === undefined,
    meshPath: done,
    error,
    verts: num('VERTS'),
    faces: num('FACES'),
    vramGb: num('VRAM_GB'),
    bakeSeconds: num('BAKE_S'),
    previewPath,
    previewError: previewPath ? undefined : get('PREVIEW_ERROR'),
    diagnostics: block.diagnostics,
  };
}

type RunFn = (cmd: string, args: string[], timeoutMs: number) => Promise<ProcessOutcome>;

export interface TrellisDeps {
  run?: RunFn;
  /** Told when the run waits for the graphics card, and when its turn comes. */
  onWaiting?: OnWaiting;
  fileExists?: (p: string) => boolean;
  now?: () => number;
  env?: Record<string, string | undefined>;
}

function err(message: string): TrellisResult {
  return { ok: false, error: message, durationMs: 0 };
}

/** Run TRELLIS.2 image->textured mesh and return the observed result. */
export async function runTrellis(spec: TrellisSpec, deps: TrellisDeps = {}): Promise<TrellisResult> {
  const env = deps.env ?? process.env;
  const fileExists = deps.fileExists ?? existsSync;
  const now = deps.now ?? (() => Date.now());
  const run = deps.run ?? gpuRun(deps.onWaiting);

  const root = spec.trellisRoot ?? env.POF_TRELLIS_ROOT;
  if (!root) return err('POF_TRELLIS_ROOT not set (path to the TRELLIS.2 checkout holding the trellis2 package)');
  const py = spec.venvPython ?? env.POF_TRELLIS_VENV;
  if (!py) return err('POF_TRELLIS_VENV not set (python with TRELLIS.2 + o_voxel installed)');

  const distro = spec.wslDistro ?? env.POF_TRELLIS_WSL;
  // No shell reads these inside the distro, so a ~ would be taken as a folder of that name.
  const homed = distro ? ([['POF_TRELLIS_ROOT', root], ['POF_TRELLIS_VENV', py]] as const).find(([, v]) => /^~(\/|$)/.test(v)) : undefined;
  if (homed) return err(`${homed[0]} starts with ~ (${homed[1]}). Give the full path inside ${distro}, for example /home/you/…`);
  const script = spec.scriptPath ?? join(process.cwd(), 'scripts', 'visual-gen', 'pof_trellis.py');
  if (!fileExists(script)) return err(`pof_trellis.py not found at ${script}`);
  // Only the non-WSL interpreter is stat-able from here. Inside a distro the venv is not
  // on a Windows path, so a missing interpreter surfaces as a failed run whose own output
  // tail (wsl.exe's or timeout's) becomes the error via processFailureReason — stated,
  // not silently skipped.
  if (!distro && !fileExists(py)) return err(`TRELLIS.2 venv python not found at ${py}`);

  const args = buildTrellisArgs(script, spec, root, !!distro);
  const start = now();
  // 4B params + a 4096 PBR bake, and the first run also downloads the ~16GB model.
  // Default to a 40-min ceiling — well above Hunyuan's 15.
  const timeoutMs = spec.timeoutMs ?? 2_400_000;
  const ran = distro
    ? await run('wsl.exe', wslArgv(distro, [py, ...args], timeoutMs), timeoutMs + WSL_OUTER_GRACE_MS)
    : await run(py, args, timeoutMs);
  const durationMs = now() - start - (ran.waitedMs ?? 0);
  const outcome: ProcessOutcome = distro && endedByWslLimit(ran.code, durationMs, timeoutMs)
    ? { ...ran, code: null, timedOut: true }
    : ran;
  const parsed = parseTrellisOutput(outcome.stdout);
  const tool = distro ? `${basename(script)} (wsl -d ${distro})` : basename(script);

  const back = (p?: string) => (p && distro ? fromWslPath(p) : p);
  const meshPath = back(parsed.meshPath);
  const confirmed = meshPath && fileExists(meshPath) ? meshPath : undefined;

  return {
    ok: parsed.ok && !!confirmed,
    // No marker at all → the process itself says why (timeout, crash, could not start).
    error: parsed.error ?? (parsed.ok
      ? (confirmed ? undefined : 'mesh file not written despite DONE marker')
      : processFailureReason(outcome, { tool, timeoutMs })),
    meshPath: confirmed,
    verts: parsed.verts,
    faces: parsed.faces,
    vramGb: parsed.vramGb,
    bakeSeconds: parsed.bakeSeconds,
    previewPath: back(parsed.previewPath),
    previewError: parsed.previewError,
    diagnostics: parsed.diagnostics,
    durationMs,
  };
}
