/**
 * The render gate's missing seam — the thing that lets PoF actually LOOK at a generation.
 *
 * `mesh-views.ts` (render N yaws), `view-critique.ts` (judge each yaw) and
 * `kit-coherence.ts` (do the members match) all landed on 2026-08-31, fully tested, and
 * **no production file imported any of them**. The consumer census that found it is the
 * same one-line grep that had just exposed `GEN_PROMPTING_PRACTICES` as a knowledge list
 * nothing reads: a module is delivered when something calls it, not when its tests go
 * green. This store is that call site, and `POST /api/visual-gen/view-gate` is its door.
 *
 * Job-based for the reason `mesh-finish-job-store.ts` is: a headless Blender orbit plus
 * one VLM call per view runs far past an HTTP timeout. POST starts, GET polls.
 * Module-global so it survives Next dev HMR; ephemeral, because the durable artifacts
 * are the PNGs on disk and the verdict text.
 *
 * Three honesty rules carry over from the modules it composes:
 *
 * 1. **A member nobody could render has no verdict.** No render → no critique call, no
 *    invented `pass`; the member is kept in the list carrying its error, because a
 *    dropped member reads as a kit that was fully inspected.
 * 2. **Silence is not a pass, and it aggregates that way.** `worstMemberVerdict` ranks
 *    `fail` > `unmeasured` > `warn` > `pass` — see its own note.
 * 3. **Coherence is advisory.** `gradeKitCoherence` says in as many words that its
 *    threshold is not yet calibrated on a known-good kit; this store surfaces the number
 *    and never folds it into the pass/fail verdict.
 */
import { join } from 'node:path';
import { evictSettledJobs } from './job-retention';
import { runMeshViews, type MeshViewsSpec, type MeshViewsResult, type RenderedView } from './mesh-views';
import { critiqueMeshViews, type ViewCritiqueDeps, type ViewGateResult } from './view-critique';
import { gradeKitCoherence, type KitCoherenceGrade } from './kit-coherence';
import {
  critiqueReferenceConformance,
  type ConformanceDeps,
  type ConformanceResult,
  type ConformanceVerdict,
} from './reference-conformance';

export interface ViewGateMemberSpec {
  /** Mesh to look at — a `.glb` from the generation path. */
  meshPath: string;
  /** Name used in the coherence report; defaults to the mesh's basename. */
  name?: string;
  /** What the asset is meant to be, so "wrong shape" is judgeable. */
  subject?: string;
  /**
   * The reference image this asset was generated FROM. Supplying it asks the second,
   * separate question the damage gate cannot: is this the object we asked for?
   * Omitted → the question is not asked, and the member reports `not-requested`.
   */
  referencePath?: string;
}

export interface ViewGateSpec {
  members: ViewGateMemberSpec[];
  /** Root for the rendered PNGs; each member gets `<outDir>/<jobId>/<folder>` (`memberFolders`). */
  outDir?: string;
  views?: number;
  resolution?: number;
  blenderPath?: string;
  timeoutMs?: number;
}

export interface ViewGateMemberResult {
  name: string;
  meshPath: string;
  render?: MeshViewsResult;
  /** Absent whenever the member could not be rendered or judged — never defaulted. */
  gate?: ViewGateResult;
  /** Present only when a `referencePath` was supplied AND the member rendered. */
  conformance?: ConformanceResult;
  error?: string;
}

export type ViewGateVerdict = ViewGateResult['verdict'];

export interface ViewGateJob {
  id: string;
  status: 'running' | 'done' | 'error';
  spec: ViewGateSpec;
  members: ViewGateMemberResult[];
  /** Aggregate over the members — see {@link worstMemberVerdict}. */
  verdict: ViewGateVerdict;
  /**
   * Aggregate reference-conformance over the members that supplied a reference — see
   * {@link worstConformance}. Reported BESIDE `verdict`, never folded into it.
   */
  conformance: ConformanceVerdict;
  /** Advisory colour-coherence grade; present only for a 2+ member kit. */
  kit?: KitCoherenceGrade;
  error?: string;
  startedAt: number;
}

const g = globalThis as unknown as { pofViewGateJobs?: Map<string, ViewGateJob> };
const jobs = g.pofViewGateJobs ?? new Map<string, ViewGateJob>();
if (!g.pofViewGateJobs) g.pofViewGateJobs = jobs;

/**
 * Stable, unique display names for the kit members. Pure.
 *
 * Two members generated into different provider directories collide on basename
 * (`tripo/crate.glb` and `triposr/crate.glb`), and a coherence report that names the
 * same member twice — "crate and crate are 14.2 dE apart" — cannot be acted on.
 */
export function memberNames(members: ViewGateMemberSpec[]): string[] {
  const seen = new Map<string, number>();
  return (members ?? []).map((m) => {
    const base =
      m.name?.trim() ||
      (m.meshPath.split(/[\\/]/).pop() ?? 'member').replace(/\.[^.]+$/, '') ||
      'member';
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

/**
 * The palette a member contributes to the coherence grade. Pure.
 *
 * The lowest-indexed view that measured one, deliberately: `kit-coherence.ts` was
 * calibrated on per-view palettes (a re-render of the same asset sits at dE 0.0-1.8), so
 * one view is the unit it knows. Merging every yaw would stack N quantised summaries and
 * compare a different quantity than the one the threshold was measured against.
 * Undefined — never `[]` — when nothing measured a palette.
 */
export function kitPaletteOf(views: RenderedView[]): string[] | undefined {
  const withPalette = (views ?? [])
    .filter((v) => (v.palette ?? []).length > 0)
    .sort((a, b) => a.index - b.index);
  return withPalette[0]?.palette;
}

/**
 * One folder name per member, in member order. A name comes from the request, so it may hold a
 * path (`../../x`) or differ from another only in case, which is the same folder on Windows. Pure.
 */
export function memberFolders(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const slug = name.replace(/[^A-Za-z0-9_#.-]+/g, '-').replace(/\.{2,}/g, '.').replace(/^[.-]+|[.-]+$/g, '') || 'member';
    let folder = slug;
    for (let n = 2; used.has(folder.toLowerCase()); n++) folder = `${slug}-${n}`;
    used.add(folder.toLowerCase());
    return folder;
  });
}

/** Severity order for the aggregate. Higher wins. */
const VERDICT_RANK: Record<ViewGateVerdict, number> = {
  pass: 0,
  warn: 1,
  unmeasured: 2,
  fail: 3,
};

/**
 * Aggregate the members' verdicts into one. Pure.
 *
 * `fail` > `unmeasured` > `warn` > `pass`. The two ends are inherited from
 * `scoreViewGate` (a seen defect outranks a coverage gap; silence is not a pass). The
 * middle is this store's own call: the aggregate answers "can this kit go on unattended",
 * and a member nobody could look at is precisely the failure mode the gate exists to
 * catch, whereas a `warn` is a single moderate view that already named itself and its
 * known false-positive mode. An empty set is `unmeasured`, not `pass`.
 */
export function worstMemberVerdict(verdicts: ViewGateVerdict[]): ViewGateVerdict {
  if (!verdicts?.length) return 'unmeasured';
  return verdicts.reduce((worst, v) => (VERDICT_RANK[v] > VERDICT_RANK[worst] ? v : worst), 'pass');
}

/** Severity order for the conformance aggregate. Higher wins. */
const CONFORMANCE_RANK: Record<ConformanceVerdict, number> = {
  'not-requested': -1,
  match: 0,
  drift: 1,
  unmeasured: 2,
  mismatch: 3,
};

/**
 * Aggregate the members' conformance answers into one. Pure.
 *
 * `mismatch` > `unmeasured` > `drift` > `match`, on the same reasoning as
 * {@link worstMemberVerdict}: a seen divergence outranks a coverage gap, and a member
 * nobody could compare is not a member that matched. An EMPTY set is `not-requested` —
 * no reference was supplied anywhere, so the question was never asked, which is a
 * different fact from asking and failing to see.
 */
export function worstConformance(verdicts: ConformanceVerdict[]): ConformanceVerdict {
  if (!verdicts?.length) return 'not-requested';
  return verdicts.reduce(
    (worst, v) => (CONFORMANCE_RANK[v] > CONFORMANCE_RANK[worst] ? v : worst),
    'not-requested' as ConformanceVerdict,
  );
}

type RenderFn = (spec: MeshViewsSpec) => Promise<MeshViewsResult>;
type CritiqueFn = (views: RenderedView[], deps?: ViewCritiqueDeps) => Promise<ViewGateResult>;
type ConformFn = (
  referencePath: string,
  views: RenderedView[],
  deps?: ConformanceDeps,
) => Promise<ConformanceResult>;

export interface ViewGateJobDeps {
  render?: RenderFn;
  critique?: CritiqueFn;
  conform?: ConformFn;
}

const defaultOutRoot = () => join(process.cwd(), 'generated', 'view-gate').replace(/\\/g, '/');

/**
 * Start a render-gate job (fire-and-forget). Returns the job id immediately.
 *
 * Members are processed in series on purpose: each one spawns Blender and then issues a
 * VLM call per view, so a parallel fan-out over a kit would open N Blender processes and
 * burst the vision quota that `qwen.ts`'s fallback chain exists to nurse.
 */
export function startViewGateJob(spec: ViewGateSpec, deps: ViewGateJobDeps = {}): string {
  const render = deps.render ?? ((s: MeshViewsSpec) => runMeshViews(s));
  const critique = deps.critique ?? critiqueMeshViews;
  const conform = deps.conform ?? critiqueReferenceConformance;

  const id = `viewgate-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const names = memberNames(spec.members);
  const folders = memberFolders(names);
  const outRoot = (spec.outDir ?? defaultOutRoot()).replace(/\\/g, '/');

  const job: ViewGateJob = {
    id,
    status: 'running',
    spec,
    members: spec.members.map((m, i) => ({ name: names[i], meshPath: m.meshPath })),
    verdict: 'unmeasured',
    conformance: 'not-requested',
    startedAt: Date.now(),
  };
  jobs.set(id, job);
  evictSettledJobs(jobs);

  void (async () => {
    for (let i = 0; i < spec.members.length; i++) {
      const m = spec.members[i];
      const slot = job.members[i];
      try {
        const result = await render({
          meshPath: m.meshPath,
          outDir: `${outRoot}/${id}/${folders[i]}`,
          views: spec.views,
          resolution: spec.resolution,
          blenderPath: spec.blenderPath,
          timeoutMs: spec.timeoutMs,
        });
        slot.render = result;
        if (!result.ok) {
          // No pixels, so nothing to judge. The member stays in the list with its reason.
          slot.error = result.error ?? 'render failed without a reason';
          continue;
        }
        slot.gate = await critique(result.views, m.subject ? { subject: m.subject } : {});
        if (m.referencePath) {
          // A second question on the SAME renders — one extra vision call, on the front
          // view only. Never asked for a member that produced no pixels: there would be
          // nothing to compare, and `unmeasured` already says the render failed.
          slot.conformance = await conform(
            m.referencePath,
            result.views,
            m.subject ? { subject: m.subject } : {},
          );
        }
      } catch (e) {
        slot.error = e instanceof Error ? e.message : String(e);
      }
    }

    job.verdict = worstMemberVerdict(
      job.members.map((m) => m.gate?.verdict ?? ('unmeasured' as ViewGateVerdict)),
    );

    // Only the members that ASKED contribute. A member with a reference that never got
    // an answer (its render failed) counts as `unmeasured`, not as a member that matched.
    job.conformance = worstConformance(
      spec.members
        .map((m, i) => (m.referencePath ? (job.members[i].conformance?.verdict ?? 'unmeasured') : undefined))
        .filter((v): v is ConformanceVerdict => v !== undefined),
    );

    if (spec.members.length >= 2) {
      job.kit = gradeKitCoherence(
        job.members.map((m) => ({
          name: m.name,
          palette: kitPaletteOf(m.render?.views ?? []),
        })),
      );
    }

    const judged = job.members.filter((m) => m.gate !== undefined).length;
    if (judged === 0) {
      job.status = 'error';
      job.error =
        `none of the ${job.members.length} member(s) could be rendered and judged ` +
        `(first: ${job.members[0]?.error ?? 'no reason recorded'}) — the gate did not run`;
    } else {
      job.status = 'done';
    }
  })().catch((e: unknown) => {
    // Per-member failures are caught above; anything else must not leave a poller on 'running'.
    job.status = 'error';
    job.error = e instanceof Error ? e.message : String(e);
  });

  return id;
}

export function getViewGateJob(id: string): ViewGateJob | undefined {
  return jobs.get(id);
}
