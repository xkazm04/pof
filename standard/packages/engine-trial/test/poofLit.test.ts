/**
 * Poof's own renderer, lit (phase 3 Task 10, part 10a: stage 1), on WebGL2 and WebGPU in installed Chrome on the
 * machine's GPU (a visible window), through the world harness. It needs a real GPU, so it runs only with
 * `POF_TRIAL_GPU=1`; the case on the pilot world also needs `POF_TRIAL_WORLD=1` and the pilot cooked beside the control
 * world (`pilot-r2`). Otherwise each case is skipped with its reason. For each API:
 *
 *  a. `mode=conformance`: all forty-three boundary steps pass, the twenty-three of boundary versions 1 and 2 and the
 *     twenty of version 3, the steps that need the shadow map (`shadow`, `shadow-part`, `water`) among them, and none is
 *     recorded as not run: the executor reports neither `boundary-v2-drawing` nor `no-shadow-map`. Of the seven skinning
 *     steps after them only `skin-unsupported` is not run, since Poof skins (`poofSkin.test.ts` holds them).
 *  b. `mode=lit-cases`: what the contract states and no conformance step pins (`harness/litCases.ts`): the sky's
 *     per-pixel view ray under a perspective projection, a lit terrain-layout surface, the normal mip bias of the
 *     stylised look and none in the realistic one, masked coverage in a lit frame, and a water row on each of its paths (lit, unlit, stored role).
 *  c. Unlit frames are unchanged (ruling 2). `mode=conformance&digests=1` answers a digest of every capture of the
 *     sequence, two views of the control world (catalog revision 1, so every row's tint is white) and two pilot views
 *     are captured unlit with their colour. With `POF_TRIAL_DIGESTS=<dir>` the digests are written to `<dir>/<api>.json`
 *     and the views' buffers beside it; with `POF_TRIAL_DIGESTS_EXPECT=<dir>` they are held to what an earlier build
 *     wrote there: every frame both runs captured (the frames of versions 1 and 2 and the unlit frames of version 3) and
 *     both control views draw the same bytes. The pilot's rows carry tints, which the unlit rule multiplies in
 *     (`unlitFragment`) and a build before lit drawing ignored, so its views keep their ids and depth exactly and their
 *     colour may change only by a tint: every entity whose colour changed shows one linear ratio per channel, and that
 *     ratio is one of the tints the pilot's catalog gives its placements. Each file names its world's catalog by its
 *     hash, and a run against another cook fails saying so: point `POOF_TRIAL_WORLD_DIR` at a copy that does not change.
 *  d. The pilot's geometry check (ledger R10): `mode=route&route=index&partial=1` on the pilot walks every review view
 *     `npm run trial:phase2 -- refs --what review` referenced, captured unlit on this executor and compared with its CPU
 *     reference on entity ids and depth (`compareCapture` with phase 2's thresholds), the coverage verifier at each
 *     settled pose, the ledger reconciled with the executor, and a release that leaves zero. The pilot is a partial cook:
 *     cells the catalog gives no terrain are counted, not failed, and so are terrain-hole pixels the reference shares.
 *  f. Review Focus 5 (`mode=river`, `harness/worldRiver.ts`): on the pilot, two neighbouring cells of the river, a camera
 *     over the nearer one's water looking across their shared border, the farther cell's water mesh held back while the
 *     runtime settles: the river shows no gap (no pixel the full capture shows as water is the sky in the held capture),
 *     the fallback shows only inside the held cells (no band where it fights a resident surface), and with every cell
 *     resident the fallback shows nowhere a cell has a surface (no second surface). Unlit, and in the realistic look.
 *  e. Measurements, only with `POF_TRIAL_MEASURE=<dir>` (figures for the report, written to `<dir>/passes-<api>.json`,
 *     never a condition): `mode=passes` (`harness/worldPasses.ts`) at two pilot views in the realistic look, and again in
 *     the high-quality desktop presentation profile (`presentation=desktop-hq`: 4x multisampling) on both APIs.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CameraPose } from '@pof-std/engine-stream';
import { decodePms1 } from '@pof-std/engine-world';
import { buildBoundary3Scene } from '@pof-std/engine-render3d';
import { BOUNDARY_3_STEPS, CONFORMANCE_STEPS } from '../harness/conformance.ts';
import { expectedSkinNotRun } from './checks.ts';
import { LIT_CASES } from '../harness/litCases.ts';
import type { TrialWorldResult } from '../harness/world.ts';
import { launchBrowser } from '../src/matrix.ts';
import { loadReviewSet } from '../src/phase3.ts';
import { openReferenceWorld, withGround, worldDirFromEnv, type ReferenceIndex } from '../src/references.ts';
import { resolveReviewView, type AnchorPose } from '../src/reviewSet.ts';
import { startTrialServer, type TrialServer } from '../src/server.ts';

const GPU = process.env.POF_TRIAL_GPU === '1';
const WORLD = process.env.POF_TRIAL_WORLD === '1';
const NEEDS_GPU = 'needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it';
const NEEDS_WORLD = 'needs the cooked pilot world as well: set POF_TRIAL_WORLD=1 (and POF_TRIAL_GPU=1) to run it';
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const PILOT = join(process.env.POOF_TRIAL_WORLD_DIR || 'C:/Users/kazda/kiro/poof-trial-world', 'pilot-r2');
const DIGESTS_OUT = process.env.POF_TRIAL_DIGESTS;
const MEASURE = process.env.POF_TRIAL_MEASURE;
/** The two pilot views measured: a street at eye height and the town from above. */
const MEASURED_VIEWS = ['town-street-1', 'town-roofs-oblique'] as const;
const DIGESTS_EXPECT = process.env.POF_TRIAL_DIGESTS_EXPECT;
const APIS = ['webgl2', 'webgpu'] as const;
const RESULT_MS = 300_000;
/** The two pilot views captured unlit for the digests: a street at eye height and the town from above. */
const PILOT_VIEWS = ['town-street-1', 'town-roofs-oblique'] as const;
/** Two views of the control world (its reference index's poses), captured unlit for the digests. */
const CONTROL_VIEWS = ['town-centre-eye', 'cliff-top-oblique'] as const;
const CONTROL = worldDirFromEnv();

/**
 * A view's digest: `<w>x<h> colour <sha> ids <sha> depth <sha>`. Each catalog is the sha256 of the world's catalog.json.
 * `commit` is the commit the build that wrote the file was at, with `+changes` when the executor's package had changes
 * not committed; a file written before the field existed has none.
 */
interface Digests { commit?: string; conformance: string[]; pilotCatalog: string; pilot: Record<string, string>; controlCatalog: string; control: Record<string, string> }

/** The commit this build is at, and whether the executor's package differs from it. */
function buildCommit(): string {
  const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' }).trim();
  try {
    const head = git('rev-parse', '--short', 'HEAD');
    return git('status', '--porcelain', '--', fileURLToPath(new URL('../../engine-exec-poof/', import.meta.url))) === '' ? head : `${head}+changes`;
  } catch (e) {
    return `unknown (${e instanceof Error ? e.message.split('\n')[0] : String(e)})`;
  }
}

/** A view's digest without its colour: what a pilot view keeps whatever its tints do. */
const shape = (digest: string): string => digest.replace(/ colour [0-9a-f]+/, '');

const linear = (b: number): number => {
  const c = b / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Every distinct tint (r, g, b) the world's placements carry, read from its catalog shards. */
function catalogTints(worldDir: string): number[][] {
  const out = new Set<string>();
  for (const f of readdirSync(join(worldDir, 'shards'))) {
    for (const m of readFileSync(join(worldDir, 'shards', f), 'utf8').matchAll(/"tint":\[(\d+),(\d+),(\d+),\d+\]/g)) out.add(`${m[1]},${m[2]},${m[3]}`);
  }
  return [...out].map((t) => t.split(',').map(Number));
}

/**
 * Why a colour change between two captures of the same view (the same entity ids) is not a row tint, or nothing. For
 * every entity whose colour changed: the ratio after / before of each channel's linear value, over its pixels that are
 * not near black, must be one number (its 5th and 95th percentiles within 0.08), and those three numbers must be the
 * decoded channels of one of `tints` (within 0.03). A pixel of entity 0 (nothing drawn) must not change at all.
 */
function tintProblems(before: Uint8Array, after: Uint8Array, ids: Uint32Array, tints: number[][]): string[] {
  const per = new Map<number, { changed: number; ratios: number[][] }>();
  for (let i = 0; i < ids.length; i++) {
    let e = per.get(ids[i]);
    if (!e) per.set(ids[i], (e = { changed: 0, ratios: [[], [], []] }));
    if ([0, 1, 2].some((k) => before[i * 4 + k] !== after[i * 4 + k])) e.changed++;
    for (let k = 0; k < 3; k++) {
      const a = linear(before[i * 4 + k]);
      if (a > 0.05) e.ratios[k].push(linear(after[i * 4 + k]) / a);
    }
  }
  const problems: string[] = [];
  for (const [id, e] of per) {
    if (e.changed === 0) continue;
    if (id === 0) {
      problems.push(`${e.changed} background pixels changed`);
      continue;
    }
    if (e.ratios.some((r) => r.length === 0)) continue; // too dark to read a ratio from
    const sorted = e.ratios.map((r) => [...r].sort((x, y) => x - y));
    const at = (r: number[], q: number): number => r[Math.min(r.length - 1, Math.floor(r.length * q))];
    const median = sorted.map((r) => at(r, 0.5));
    const spread = Math.max(...sorted.map((r) => at(r, 0.95) - at(r, 0.05)));
    const nearest = Math.min(...tints.map((t) => Math.max(...t.map((b, k) => Math.abs(linear(b) - median[k])))));
    if (spread > 0.08 || nearest > 0.03) problems.push(`entity ${id}: ratio ${median.map((m) => m.toFixed(3)).join(', ')} spread ${spread.toFixed(3)}, ${nearest.toFixed(3)} from the nearest catalog tint`);
  }
  return problems;
}

const sha = (...parts: ArrayBufferView[]): string => {
  const h = createHash('sha256');
  for (const p of parts) h.update(new Uint8Array(p.buffer, p.byteOffset, p.byteLength));
  return h.digest('hex');
};
const frameOf = (line: string): string => line.slice(0, line.indexOf(':'));
/** The conformance sequence's lit frames, as `frameOf` names them: every view of version 3 whose frame carries lighting. */
function litFrames(): Set<string> {
  const scene = buildBoundary3Scene() as unknown as Record<string, { views?: { frame: { frame: number; lighting?: unknown } }[] }>;
  return new Set(Object.values(scene).flatMap((step) => step.views ?? []).filter((v) => v.frame.lighting !== undefined).map((v) => `frame ${v.frame.frame}`));
}

describe('engine-exec-poof lit, stage 1 (installed Chrome, real GPU)', () => {
  let browser: Browser | undefined;
  let mini: TrialServer | undefined;
  let pilot: TrialServer | undefined;
  let control: TrialServer | undefined;
  const pilotCooked = existsSync(join(PILOT, 'world.json'));
  const controlCooked = existsSync(join(CONTROL, '.refs', 'levels-v1', 'index.json'));

  beforeAll(async () => {
    if (!GPU) return;
    mini = await startTrialServer({ worldDir: MINI });
    if (WORLD && pilotCooked) pilot = await startTrialServer({ worldDir: PILOT });
    if (WORLD && controlCooked) control = await startTrialServer({ worldDir: CONTROL });
    browser = await launchBrowser('chrome-gpu', true);
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await mini?.close();
    await pilot?.close();
    await control?.close();
  }, 60_000);

  /** Captures one view unlit (`mode=views&colour=1`) and answers its buffers; the coverage verifier's answer is not read. */
  async function capture(server: TrialServer, api: string, q: { x: number; y: number; z: number; yaw: number; pitch: number }, label: string) {
    const opened = await open(server, `mode=views&colour=1&world=trial&executor=poof&api=${api}&x=${q.x}&y=${q.y}&z=${q.z}&yaw=${q.yaw}&pitch=${q.pitch}`);
    try {
      const raw = await opened.page.evaluate(() => {
        const v = window.__trial!.world!.views;
        return v && v.color ? { width: v.width, height: v.height, color: Array.from(v.color), ids: Array.from(v.entityIds), depth: Array.from(v.depth) } : undefined;
      });
      expect(raw, `${label}: ${opened.world.detail}`).toBeDefined();
      expect(raw!.ids.filter((e) => e !== 0).length, `${label}: pixels drawn`).toBeGreaterThan((raw!.width * raw!.height) / 4);
      return { width: raw!.width, height: raw!.height, color: Uint8Array.from(raw!.color), ids: Uint32Array.from(raw!.ids), depth: Float32Array.from(raw!.depth) };
    } finally {
      await opened.page.close();
    }
  }

  /** Opens the host page on `query`, waits for the world frame's one result and answers it without its view buffers. */
  async function open(server: TrialServer, query: string): Promise<{ world: TrialWorldResult; page: Page }> {
    const page: Page = await browser!.newPage({ viewport: { width: 400, height: 260 } });
    await page.goto(`${server.url}host.html?${query}`);
    await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: RESULT_MS });
    const world = await page.evaluate(() => {
      const { views: _views, ...rest } = window.__trial!.world!;
      return rest as TrialWorldResult;
    });
    return { world, page };
  }

  for (const api of APIS) {
    describe(api, () => {
      it(`a. ${api}: mode=conformance passes all forty-three boundary steps, the shadow and water steps among them`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const { world: r, page } = await open(mini!, `mode=conformance&world=mini&executor=poof&api=${api}`);
        await page.close();
        const steps = r.conformance!;
        process.stdout.write(`poof ${api} lit conformance: target ${r.target}, info ${JSON.stringify(r.info)}\n`);
        for (const s of steps) process.stdout.write(`poof ${api} step ${s.name}: ${s.notRun ? 'not run' : s.ok ? 'pass' : 'FAIL'}${s.detail === '' ? '' : ` (${s.detail})`}\n`);
        expect(steps.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
        // Lit drawing has landed: the feature string is gone, so no step is excused.
        expect(r.info!.features).not.toContain('boundary-v2-drawing');
        expect(r.info!.features).not.toContain('no-shadow-map');
        expect(r.info!.features).not.toContain('no-texture-levels');
        // No boundary step is excused; of skinning's, only skin-unsupported is not run: the owned renderer skins (character motion Task 10).
        expect(steps.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual(expectedSkinNotRun(r.info!.features, r.info!.executor, r.info!.capabilities?.skinning === true));
        // The twenty-three steps of versions 1 and 2 still pass.
        expect(steps.slice(0, 23).filter((s) => !s.ok).map((s) => [s.name, s.detail])).toEqual([]);
        // Every lit step passes, the two that need the shadow map among them.
        const lit = steps.filter((s) => (BOUNDARY_3_STEPS as readonly string[]).includes(s.name));
        expect(lit).toHaveLength(20);
        expect(lit.filter((s) => !s.ok).map((s) => [s.name, s.detail])).toEqual([]);
        expect(steps.filter((s) => !s.ok)).toEqual([]);
        expect(r.info!.maxAnisotropy).toBeGreaterThanOrEqual(1);
      }, RESULT_MS);

      it(`b. ${api}: mode=lit-cases: the sky's per-pixel view ray under a perspective projection, a lit terrain surface, the normal mip bias, masked coverage lit, a water row on each path, the water's normal mip bias`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const { world: r, page } = await open(mini!, `mode=lit-cases&world=mini&executor=poof&api=${api}`);
        await page.close();
        for (const c of r.litCases ?? []) process.stdout.write(`poof ${api} lit case ${c.name}: ${c.ok ? 'pass' : 'FAIL'}${c.detail === '' ? '' : ` (${c.detail})`}\n`);
        expect(r.litCases?.map((c) => c.name)).toEqual([...LIT_CASES]);
        expect(r.litCases?.filter((c) => !c.ok).map((c) => [c.name, c.detail])).toEqual([]);
        expect(r.status).toBe('pass');
      }, RESULT_MS);

      it(`c. ${api}: unlit frames draw as before: the conformance sequence's captures and two control-world views byte for byte, two pilot views but for their row tints`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        if (!WORLD) skip(NEEDS_WORLD);
        if (!pilotCooked) skip(`the pilot world is not cooked at ${PILOT}`);
        if (!controlCooked) skip(`the control world has no references at ${CONTROL}`);
        const { world: r, page } = await open(mini!, `mode=conformance&digests=1&world=mini&executor=poof&api=${api}`);
        await page.close();
        const got: Digests = {
          commit: buildCommit(), conformance: r.captureDigests ?? [], pilotCatalog: sha(readFileSync(join(PILOT, 'catalog.json'))), pilot: {},
          controlCatalog: sha(readFileSync(join(CONTROL, 'catalog.json'))), control: {},
        };
        expect(got.conformance.length).toBeGreaterThan(20);
        const kept: Record<string, { color: Uint8Array; ids: Uint32Array }> = {};
        const record = (group: Record<string, string>, id: string, c: Awaited<ReturnType<typeof capture>>): void => {
          group[id] = `${c.width}x${c.height} colour ${sha(c.color)} ids ${sha(c.ids)} depth ${sha(c.depth)}`;
          kept[id] = c;
          if (DIGESTS_OUT) {
            mkdirSync(DIGESTS_OUT, { recursive: true });
            for (const [name, data] of [['colour', c.color], ['ids', c.ids], ['depth', c.depth]] as const) writeFileSync(join(DIGESTS_OUT, `${api}-${id}-${name}.bin`), new Uint8Array(data.buffer));
          }
        };

        const index = JSON.parse(readFileSync(join(CONTROL, '.refs', 'levels-v1', 'index.json'), 'utf8')) as ReferenceIndex;
        for (const id of CONTROL_VIEWS) record(got.control, id, await capture(control!, api, index.entries.find((e) => e.id === id)!.pose, id));

        const set = loadReviewSet();
        if (!set.ok) throw new Error(set.errors.join('; '));
        const w = await openReferenceWorld(PILOT);
        const anchors = new Map<string, AnchorPose>(w.world.teleports.map((t) => [t.id, { x: t.x, y: t.y, z: t.z, yaw: t.yaw }]));
        const poses = await withGround(w, (ground) => PILOT_VIEWS.map((id): CameraPose => resolveReviewView(set.value, set.value.views.find((v) => v.id === id)!, anchors, ground)));
        // The pilot cooks terrain only inside its region, so the coverage verifier may name holes: the capture is what is read here.
        for (const [k, id] of PILOT_VIEWS.entries()) record(got.pilot, id, await capture(pilot!, api, poses[k], id));
        process.stdout.write(`poof ${api} digests: ${got.conformance.length} captures of the sequence; control ${JSON.stringify(got.control)}; pilot ${JSON.stringify(got.pilot)}\n`);
        if (DIGESTS_OUT) writeFileSync(join(DIGESTS_OUT, `${api}.json`), JSON.stringify(got, null, 1));
        if (DIGESTS_EXPECT) {
          const want = JSON.parse(readFileSync(join(DIGESTS_EXPECT, `${api}.json`), 'utf8')) as Digests;
          process.stdout.write(`poof ${api} digests: this build at ${got.commit}, compared with the baseline written at ${want.commit ?? 'a commit it did not record'}\n`);
          // Every unlit frame the earlier build captured, in its order: this build drew the same bytes for each. A lit frame
          // is not held to an earlier build: a new shading rules revision changes lit frames by design (Task 12).
          const lit = litFrames();
          const unlit = (line: string): boolean => !lit.has(frameOf(line));
          const frames = new Set(want.conformance.filter(unlit).map(frameOf));
          expect(want.conformance.filter(unlit).length).toBeGreaterThan(20);
          expect(got.conformance.filter((line) => frames.has(frameOf(line)))).toEqual(want.conformance.filter(unlit));
          // A world is re-cooked while its content is worked on: a view compares only with the same cook's.
          expect(got.controlCatalog, 'the control world was re-cooked between the two runs: its views cannot be compared').toBe(want.controlCatalog);
          expect(got.control).toEqual(want.control);
          expect(got.pilotCatalog, 'the pilot world was re-cooked between the two runs: its views cannot be compared').toBe(want.pilotCatalog);
          const tints = catalogTints(PILOT);
          for (const id of PILOT_VIEWS) {
            expect([id, shape(got.pilot[id])]).toEqual([id, shape(want.pilot[id])]);
            const before = new Uint8Array(readFileSync(join(DIGESTS_EXPECT, `${api}-${id}-colour.bin`)));
            const changed = kept[id].ids.filter((_, i) => [0, 1, 2].some((c) => before[i * 4 + c] !== kept[id].color[i * 4 + c])).length;
            process.stdout.write(`poof ${api} pilot ${id}: ${changed} of ${kept[id].ids.length} pixels changed colour since the earlier build\n`);
            expect([id, tintProblems(before, kept[id].color, kept[id].ids, tints)]).toEqual([id, []]);
          }
        }
      }, RESULT_MS * 2);

      it(`d. ${api}: the pilot's geometry check: every referenced review view matches its CPU reference on ids and depth, coverage holds, the ledger reconciles, the release leaves zero`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        if (!WORLD) skip(NEEDS_WORLD);
        if (!pilotCooked) skip(`the pilot world is not cooked at ${PILOT}`);
        if (!existsSync(join(PILOT, '.refs', 'levels-v1', 'index.json'))) skip(`the pilot has no review references: run npm run trial:phase2 -- refs --what review --world ${PILOT}`);
        const { world: r, page } = await open(pilot!, `mode=route&route=index&partial=1&passes=1&world=trial&executor=poof&api=${api}`);
        await page.close();
        const route = r.route!;
        const pass = route.passes[0];
        for (const t of pass?.transitions ?? []) {
          const c = t.comparison;
          const figures = c === 'unmeasured' ? 'unmeasured' : `idDiff ${(c.idDiff * 100).toFixed(3)} %, interior ${(c.interiorDiff * 100).toFixed(3)} %, depthOver ${(c.depthOver * 100).toFixed(3)} %, largest region ${c.largestRegion}, terrain holes ${c.terrainHoles} (shared with the reference ${c.sharedTerrainHoles ?? 0}), missing ${c.missingEntities.length}, extra ${c.extraEntities.length}, shrunk ${c.shrunkEntities.length}`;
          process.stdout.write(`poof ${api} geometry ${t.id}: ${t.pass ? 'pass' : 'FAIL'}; ${figures}; coverage problems ${t.coverageProblems}, uncooked cells set aside ${t.uncookedCells ?? 0}; reconcile ${t.reconcile === 'unmeasured' ? 'unmeasured' : t.reconcile.equal}${t.why.length > 0 ? `; ${t.why.join('; ')}` : ''}\n`);
        }
        process.stdout.write(`poof ${api} geometry release: ${JSON.stringify(route.release)}\n`);
        expect(route.passes).toHaveLength(1);
        expect(pass.transitions.length).toBe(route.fullPoses);
        expect(pass.transitions.filter((t) => !t.pass).map((t) => [t.id, t.why])).toEqual([]);
        expect(route.release !== 'unmeasured' && route.release.zero).toBe(true);
        expect(r.status).toBe('pass');
      }, RESULT_MS * 2);

      it(`f. ${api}: Review Focus 5, the river at a streaming border and before its cell is resident: no gap and no second surface`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        if (!WORLD) skip(NEEDS_WORLD);
        if (!pilotCooked) skip(`the pilot world is not cooked at ${PILOT}`);
        const b = await riverBorder(PILOT);
        for (const look of ['', 'realistic-v1']) {
          const p = b.pose;
          const q = `mode=river&world=trial&executor=poof&api=${api}&x=${p.x}&y=${p.y}&z=${p.z}&yaw=${p.yaw}&pitch=${p.pitch}&hold=${b.hold}&heldCells=${b.heldCells.join(';')}&heldWater=${b.heldWater.join(',')}&water=${b.water.join(',')}&fallback=${b.fallback}&waterCells=${b.waterCells.join(';')}${look ? `&look=${look}` : ''}`;
          const { world: r, page } = await open(pilot!, q);
          await page.close();
          expect(r.status, r.detail).toBe('pass');
          const v = r.river!;
          process.stdout.write(`poof ${api} river${look ? ` ${look}` : ' unlit'} (resident cell ${b.resident.x},${b.resident.z}, held ${b.held.x},${b.held.z}): ${JSON.stringify(v)}\n`);
          expect(v.heldRequests).toBeGreaterThan(0);
          expect(v.fallbackInHeld).toBeGreaterThan(100);
          expect(v.residentWater).toBeGreaterThan(100);
          expect([v.gap, v.fallbackOutsideHeld, v.fallbackFull]).toEqual([0, 0, 0]);
          // The bed showing at the very shore of a held cell is reported, not judged: see worldRiver.ts.
        }
      }, RESULT_MS * 2);

      it(`e. ${api}: measurements of the passes at two pilot views (with POF_TRIAL_MEASURE)`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        if (!WORLD) skip(NEEDS_WORLD);
        if (!MEASURE) skip('measurements only: set POF_TRIAL_MEASURE=<dir> to take them');
        if (!pilotCooked) skip(`the pilot world is not cooked at ${PILOT}`);
        const set = loadReviewSet();
        if (!set.ok) throw new Error(set.errors.join('; '));
        const w = await openReferenceWorld(PILOT);
        const anchors = new Map<string, AnchorPose>(w.world.teleports.map((t) => [t.id, { x: t.x, y: t.y, z: t.z, yaw: t.yaw }]));
        const poses = await withGround(w, (ground) => MEASURED_VIEWS.map((id): CameraPose => resolveReviewView(set.value, set.value.views.find((v) => v.id === id)!, anchors, ground)));
        const out: Record<string, unknown> = {};
        const configs = ['', 'desktop-hq'];
        for (const config of configs) {
          for (const [k, id] of MEASURED_VIEWS.entries()) {
            const q = poses[k];
            const opened = await open(pilot!, `mode=passes&look=realistic-v1&world=trial&executor=poof&api=${api}&x=${q.x}&y=${q.y}&z=${q.z}&yaw=${q.yaw}&pitch=${q.pitch}${config ? `&presentation=${config}` : ''}`);
            await opened.page.close();
            expect(opened.world.status, opened.world.detail).toBe('pass');
            const p = opened.world.passes!;
            const key = `${id}${config ? ` ${config}` : ''}`;
            out[key] = p;
            process.stdout.write(`poof ${api} passes ${key}: ${JSON.stringify({ presentSamples: opened.world.info?.presentSamples, first: p.firstFrame, estimate: p.estimate, sync: p.syncMs, shadowed: p.shadowedMs, plain: p.plainMs, capture: p.captureMs, calls: [p.shadowedCallMs.p50, p.plainCallMs.p50], passes: p.stats.passes, pipelines: p.stats.pipelines, bytes: p.stats.resourceBytes })}\n`);
          }
        }
        const dir = MEASURE as string;
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `passes-${api}.json`), JSON.stringify(out, null, 1));
      }, RESULT_MS * 4);
    });
  }
});

/**
 * Two neighbouring cells of the pilot's river with water surfaces of different meshes, and a camera 2.5 m over the
 * nearer one's deep water, 6 m back from the line to the farther one's, looking at that one across their border. The
 * deep water of a cell is the mean of its mesh's vertices whose depth (colour alpha) is at least half the range.
 */
async function riverBorder(dir: string): Promise<{ pose: CameraPose; hold: string; held: { x: number; z: number }; resident: { x: number; z: number }; water: number[]; waterCells: string[]; heldCells: string[]; heldWater: number[]; fallback: number }> {
  const catalog = JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8')) as { shards: { path: string }[]; root: { placements: { entity: number }[] } };
  interface Cell { x: number; z: number; entity: number; sha: string; t: number[] }
  const cells = new Map<string, Cell>();
  for (const e of catalog.shards) {
    const sh = JSON.parse(readFileSync(join(dir, e.path), 'utf8')) as {
      materials: { kind: string }[]; resources: { sha256: string }[]; cells: { x: number; z: number; detail: { terrain?: unknown; placements: { entity: number; mesh: number; materials: number[]; t: number[] }[] } }[];
    };
    for (const c of sh.cells) {
      if (!c.detail.terrain) continue;
      for (const p of c.detail.placements) {
        if (p.materials.some((m) => sh.materials[m].kind === 'water')) cells.set(`${c.x},${c.z}`, { x: c.x, z: c.z, entity: p.entity, sha: sh.resources[p.mesh].sha256, t: p.t });
      }
    }
  }
  const deep = async (c: Cell): Promise<number[]> => {
    const bytes = new Uint8Array(readFileSync(join(dir, 'blobs', c.sha.slice(0, 2), c.sha)));
    const m = await decodePms1(bytes);
    if (!m.ok) throw new Error(`water mesh ${c.sha}: ${m.reason}`);
    const h = m.value.header;
    const dv = new DataView(m.value.vertices.buffer, m.value.vertices.byteOffset);
    let n = 0;
    const sum = [0, 0];
    for (let v = 0; v < h.vertexCount; v++) {
      if (m.value.vertices[v * 24 + 23] < 128) continue;
      sum[0] += h.positionOffset[0] + (dv.getUint16(v * 24, true) / 65535) * h.positionScale[0];
      sum[1] += h.positionOffset[2] + (dv.getUint16(v * 24 + 4, true) / 65535) * h.positionScale[2];
      n++;
    }
    if (n === 0) throw new Error(`water mesh of cell (${c.x}, ${c.z}) has no deep vertex`);
    return [c.t[0] + sum[0] / n, c.t[1], c.t[2] + sum[1] / n];
  };
  const sorted = [...cells.values()].sort((a, b) => a.z - b.z || a.x - b.x);
  for (const near of sorted) {
    for (const [dx, dz] of [[0, 1], [1, 0]]) {
      const far = cells.get(`${near.x + dx},${near.z + dz}`);
      if (far === undefined || far.sha === near.sha) continue;
      const a = await deep(near);
      const b = await deep(far);
      const d = [b[0] - a[0], b[2] - a[2]];
      const l = Math.hypot(d[0], d[1]);
      const pose: CameraPose = {
        x: a[0] - (d[0] / l) * 6, y: a[1] + 2.5, z: a[2] - (d[1] / l) * 6, yaw: Math.atan2(d[0], d[1]), pitch: -0.2, fovY: 1.2217304763960306, near: 0.1, far: 2048,
      };
      const water = [...cells.values()].map((c) => c.entity);
      return { pose, hold: far.sha, held: { x: far.x, z: far.z }, resident: { x: near.x, z: near.z }, water, waterCells: [...cells.keys()], heldCells: [...cells.values()].filter((c) => c.sha === far.sha).map((c) => `${c.x},${c.z}`),
        heldWater: [...cells.values()].filter((c) => c.sha === far.sha).map((c) => c.entity), fallback: catalog.root.placements[0].entity };
    }
  }
  throw new Error('the pilot has no two neighbouring river cells with different water meshes');
}
