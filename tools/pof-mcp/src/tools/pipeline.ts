import { type ToolDef, reqStr, optStr, optNum, qs, obj, STR, readOnly, writes } from './shared.js';
import { PofApiError, type PofClient } from '../pofClient.js';

/**
 * The drain body keys, forwarded exactly as the caller stated them. The drain route refuses a scope key or an
 * option that does not parse, because dropping one WIDENS the drain (`entityId: 42` without its key is the global
 * drain: every deferred gate, with editor boots). Reading them here through `optStr`/`optNum` dropped the bad value
 * before the route could refuse it.
 */
const DRAIN_KEYS = [
  'catalogId', 'entityId', 'entityIds', 'tier', 'limit', 'executor', 'allowSpawn', 'port',
  'screenshotPath', 'visualMode', 'projectPath', 'autoCapture',
] as const;

/** A drain answers when its whole batch has run, and a batch can boot the editor many times over. */
const DRAIN_WAIT_MS = 4 * 3600_000;

/** The app's "Unknown catalog", with where the ids are. */
async function inCatalog<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (e) {
    if (e instanceof PofApiError && e.status === 404 && e.message.startsWith('Unknown catalog')) {
      throw new PofApiError(`${e.message}. pof_list_catalogs lists the catalog ids.`, 404);
    }
    throw e;
  }
}

/**
 * Called when a read found nothing. The artifact routes answer an empty list for any name, so a misspelt catalog or
 * entity reads as one with no work in it; this refuses the name, and lets a real empty answer through. The store also
 * takes ids the entity list does not have, so a name is unknown only when nothing is stored under it either.
 */
async function refuseUnknownScope(pof: PofClient, catalogId: string, ...named: Array<string | undefined>): Promise<void> {
  const { entities, unknown } = await unknownIds(pof, catalogId, named);
  if (unknown.length === 0) return;
  const some = entities.slice(0, 5).map((e) => e.id).join(', ');
  throw new Error(`Catalog ${catalogId} has no entity ${unknown.map((id) => `"${id}"`).join(', ')}, and nothing is stored under ${unknown.length > 1 ? 'those ids' : 'that id'}. It has ${entities.length} (${some}${entities.length > 5 ? ', …' : ''}): pof_list_entities lists them.`);
}

/** Which of the named ids neither the entity list nor the store knows. Throws for a catalog nobody knows. */
async function unknownIds(pof: PofClient, catalogId: string, named: Array<string | undefined>) {
  const stored = async (entityId?: string) => (await pof.get<unknown[]>(`/api/pipeline-artifacts${qs({ catalogId, entityId })}`)).length > 0;
  let entities: Array<{ id: string }>;
  try {
    entities = await inCatalog(pof.get<Array<{ id: string }>>(`/api/catalog/entities${qs({ catalogId })}`));
  } catch (e) {
    if (e instanceof PofApiError && e.status === 404 && await stored()) return { entities: [], unknown: [] };
    throw e;
  }
  const unknown: string[] = [];
  for (const id of named) if (id && !entities.some((e) => e.id === id) && !await stored(id)) unknown.push(id);
  return { entities, unknown };
}

interface StoredVerdict { entityId: string; step: string; status: string; tier?: string; reason?: string; updatedAt?: string; ueAssets?: string[] }

/** Verdicts listed by one pof_get_acceptance call; the summary counts them all. */
const VERDICT_ROWS = 200;

interface SettlePass { pass: string; examined: number; lifts: number; drops: number; moves: unknown; cause: string | null; remedy?: string; rows: Array<{ from: string; to: string }> }
interface SettleReply { plan: { passes: SettlePass[]; totals: { lifts: number; drops: number } }; ueRoot: string | null; remaining: unknown; confirmedDrops?: number }

/** Moved rows shown per settle pass; the rest are counted. */
const SETTLE_ROWS = 40;

/** One settle scope. An entityId stated but empty is refused: dropped, it would settle the whole catalog. */
function settleScope(args: Record<string, unknown>): { catalogId: string; entityId?: string } {
  const catalogId = reqStr(args, 'catalogId');
  if (args.entityId === undefined || args.entityId === null) return { catalogId };
  return { catalogId, entityId: reqStr(args, 'entityId') };
}

/** The settle plan without the rows that stay as they are (a catalog has hundreds). */
function settleSummary(reply: SettleReply, note?: string) {
  return {
    totals: reply.plan.totals,
    passes: reply.plan.passes.map(({ rows, ...pass }) => {
      const moved = rows.filter((r) => r.from !== r.to);
      return { ...pass, moved: moved.slice(0, SETTLE_ROWS), movedNotShown: Math.max(0, moved.length - SETTLE_ROWS) };
    }),
    ueRoot: reply.ueRoot,
    remaining: reply.remaining,
    ...(reply.confirmedDrops !== undefined ? { confirmedDrops: reply.confirmedDrops } : {}),
    ...(note ? { note } : {}),
  };
}

function settlePreviewNote({ lifts, drops }: { lifts: number; drops: number }): string {
  if (lifts === 0 && drops === 0) return 'Nothing was written, and pof_settle_apply would move nothing.';
  return drops === 0
    ? `Nothing was written. pof_settle_apply with the same scope applies these ${lifts} lifts.`
    : `Nothing was written. ${drops} verdicts would DROP: read why under each pass, then apply with confirmDrops: ${drops}.`;
}

/** Pipeline loop: discover → recipe → submit → accept → settle → drain. */
export const PIPELINE_TOOLS: ToolDef[] = [
  {
    name: 'pof_list_catalogs',
    annotations: readOnly('List catalogs'),
    description:
      'List every PoF catalog (items, currency, bestiary, quests, …) with its ordered Produce steps and seeded entity count. Start here to see what can be built.',
    inputSchema: obj({}),
    example: { args: {} },
    handler: (_args, pof) => pof.get('/api/catalog/pipelines'),
  },
  {
    name: 'pof_list_entities',
    annotations: readOnly('List entities'),
    description:
      'List the seeded entities of one catalog with their current lifecycle state. Pick an entity to drive through its pipeline.',
    inputSchema: obj({ catalogId: STR }, ['catalogId']),
    example: { args: { catalogId: 'items' } },
    handler: (args, pof) => inCatalog(pof.get(`/api/catalog/entities${qs({ catalogId: reqStr(args, 'catalogId') })}`)),
  },
  {
    name: 'pof_get_pipeline',
    annotations: readOnly('Get pipeline'),
    description:
      "One catalog's ordered steps plus its entities — the 'what is left to build' map. Steps are annotated with dual-execution info (`browserMirror`: 'direct'/'partial' when the step class also runs in the browser preview runtime; `browserHydratable` on the catalog when the preview can hydrate it today), so generation can plan a browser path alongside UE.",
    inputSchema: obj({ catalogId: STR }, ['catalogId']),
    example: { args: { catalogId: 'items' } },
    handler: async (args, pof) => {
      const catalogId = reqStr(args, 'catalogId');
      const cats = await pof.get<Array<{ catalogId: string }>>('/api/catalog/pipelines');
      const cat = cats.find((c) => c.catalogId === catalogId);
      if (!cat) throw new Error(`Unknown catalog: ${catalogId}. Known: ${cats.map((c) => c.catalogId).join(', ')}`);
      const entities = await pof.get(`/api/catalog/entities${qs({ catalogId })}`);
      // Dual-execution annotation — tolerate an app build without the preview routes.
      let browserHydratable: boolean | undefined;
      let mirrorBySteps: Record<string, string> | undefined;
      try {
        const map = await pof.get<{
          hydratable?: boolean;
          steps: Array<{ step: string; browserMirror: string }>;
        }>(`/api/preview/mirror-map${qs({ catalogId })}`);
        browserHydratable = map.hydratable;
        mirrorBySteps = Object.fromEntries(
          map.steps.filter((s) => s.browserMirror !== 'none').map((s) => [s.step, s.browserMirror]),
        );
      } catch {
        /* preview layer absent — return the plain pipeline */
      }
      return {
        ...cat,
        entities,
        ...(browserHydratable !== undefined ? { browserHydratable } : {}),
        ...(mirrorBySteps ? { browserMirror: mirrorBySteps } : {}),
      };
    },
  },
  {
    name: 'pof_preview_hydrate',
    annotations: readOnly('Preview hydrate'),
    description:
      "Dual-execution browser path: fetch a catalog's aggregated mechanics artifacts exactly as the browser preview runtime hydrates them (read-only; tuning goes through the graded artifact write paths). Use when a PoF project also targets a browser realization of the same SOR.",
    inputSchema: obj({ catalogId: STR }, ['catalogId']),
    example: { args: { catalogId: 'spellbook' } },
    handler: (args, pof) => pof.get(`/api/preview/hydrate${qs({ catalogId: reqStr(args, 'catalogId') })}`),
  },
  {
    name: 'pof_get_step',
    annotations: readOnly('Get step recipe'),
    description:
      "A step's RECIPE — the structure + truth you fulfil yourself: canon-prefixed prompt, View shape, UE asset targets, an example of passing data, the Acceptance contract, and any already-persisted artifact. Do the work (generate data, edit UE via mcp-unreal), then call pof_submit_artifact.",
    inputSchema: obj(
      { catalogId: STR, entityId: STR, step: STR, direction: { type: 'string', description: 'Optional direction woven into the prompt.' } },
      ['catalogId', 'entityId', 'step'],
    ),
    example: { args: { catalogId: 'items', entityId: 'item-1', step: 'Concept Brief' } },
    handler: (args, pof) =>
      inCatalog(pof.get(
        `/api/catalog/step-recipe${qs({
          catalogId: reqStr(args, 'catalogId'),
          entityId: reqStr(args, 'entityId'),
          step: reqStr(args, 'step'),
          direction: optStr(args, 'direction'),
        })}`,
      )),
  },
  {
    name: 'pof_submit_artifact',
    annotations: writes('Submit artifact'),
    description:
      'Submit the work you produced for a step (data object + UE asset paths). The SERVER derives the acceptance verdict from the step\'s own checker — you never self-grade. On fail, read the reason and retry; L3/L4 "deferred" is upgraded later by pof_drain_gates.',
    inputSchema: obj(
      {
        catalogId: STR,
        entityId: STR,
        step: STR,
        data: { type: 'object', description: 'The produced artifact data.' },
        ueAssets: { type: 'array', items: STR, description: 'UE content paths created (e.g. /Game/Items/Sword/T_Sword_Icon).' },
      },
      ['catalogId', 'entityId', 'step', 'data'],
    ),
    handler: (args, pof) => {
      const data = args.data;
      if (data == null || typeof data !== 'object' || Array.isArray(data)) throw new Error('"data" (object) is required');
      const ueAssets = Array.isArray(args.ueAssets) ? args.ueAssets.filter((a): a is string => typeof a === 'string') : [];
      return inCatalog(pof.post('/api/catalog/step-submit', {
        catalogId: reqStr(args, 'catalogId'),
        entityId: reqStr(args, 'entityId'),
        step: reqStr(args, 'step'),
        data,
        ueAssets,
      }));
    },
  },
  {
    name: 'pof_get_acceptance',
    annotations: readOnly('Get acceptance'),
    description:
      "Persisted acceptance for a catalog (or one entity): every step's status/tier/reason and UE assets plus a pass/pending/fail/deferred summary — the config-complete rollup. The stored content stays out: read one step with pof_get_step, or pass full: true with an entityId. At most 200 steps are listed (the rest counted in stepsNotShown); the summary covers all of them.",
    inputSchema: obj(
      {
        catalogId: STR,
        entityId: { type: 'string', description: 'Restrict to one entity. Omit for the whole catalog.' },
        full: { type: 'boolean', description: 'true returns the stored rows with their whole content (can be very large; scope it with entityId). Default false.' },
      },
      ['catalogId'],
    ),
    example: { args: { catalogId: 'items' } },
    handler: async (args, pof) => {
      const catalogId = reqStr(args, 'catalogId');
      const entityId = optStr(args, 'entityId');
      const rows = await pof.get<StoredVerdict[]>(`/api/pipeline-artifacts${qs({ catalogId, entityId })}`);
      if (rows.length === 0) await refuseUnknownScope(pof, catalogId, entityId);
      const summary: Record<string, number> = { total: rows.length, pass: 0, pending: 0, fail: 0, deferred: 0 };
      for (const s of rows) summary[s.status] = (summary[s.status] ?? 0) + 1;
      if (args.full === true) return { catalogId, entityId: entityId ?? null, steps: rows, summary };
      const steps = rows.slice(0, VERDICT_ROWS).map((r) => ({
        entityId: r.entityId, step: r.step, status: r.status, tier: r.tier, reason: r.reason, updatedAt: r.updatedAt, ueAssets: r.ueAssets,
      }));
      return { catalogId, entityId: entityId ?? null, steps, stepsNotShown: rows.length - steps.length, summary };
    },
  },
  {
    name: 'pof_gate_evidence',
    annotations: readOnly('Gate evidence'),
    description:
      'The PROOF behind drained L3/L4 gate verdicts: which abslog markers matched, the observed scenario stats + sampled observations, and the frame a visual verdict was judged from. Audit a pass/fail (or a whole catalog) WITHOUT re-running the gate — and see which gate rows carry no proof at all (`missing`), since an un-auditable verdict is itself a finding.',
    inputSchema: obj(
      {
        catalogId: STR,
        entityId: { type: 'string', description: 'Restrict to one entity.' },
        step: { type: 'string', description: 'Restrict to one step label.' },
        tier: { type: 'string', enum: ['L3', 'L4'], description: 'Restrict to one gate tier.' },
      },
      ['catalogId'],
    ),
    example: { args: { catalogId: 'items' } },
    handler: async (args, pof) => {
      const scope = { catalogId: reqStr(args, 'catalogId'), entityId: optStr(args, 'entityId') };
      const audit = await pof.get<{ rows: unknown[]; missing: unknown[] }>(
        `/api/pipeline-artifacts/drain/evidence${qs({ ...scope, step: optStr(args, 'step'), tier: optStr(args, 'tier') })}`,
      );
      if (audit.rows?.length === 0 && audit.missing?.length === 0) await refuseUnknownScope(pof, scope.catalogId, scope.entityId);
      return audit;
    },
  },
  {
    name: 'pof_settle_preview',
    annotations: readOnly('Preview settle'),
    description:
      'What a settle of one catalog (or one entity of it) would change, without writing: the three disk passes (bind-icons, verify-static, verify-packaging) that re-grade L0-L2 and packaging deferrals. Returns lifts and drops per pass, the rows that would move (first 40 of each pass, the rest counted), why a pass cannot lift, and what still needs an editor. Read it when a step\'s `settle.kind` is "settle", before pof_settle_apply.',
    inputSchema: obj({ catalogId: STR, entityId: { type: 'string', description: 'Restrict to one entity. Omit for the whole catalog.' } }, ['catalogId']),
    example: { args: { catalogId: 'items', entityId: 'item-1' } },
    handler: async (args, pof) => {
      const scope = settleScope(args);
      const reply = await pof.get<SettleReply>(`/api/pipeline-artifacts/settle${qs({ ...scope })}`);
      if (reply.plan.passes.every((p) => p.examined === 0)) await refuseUnknownScope(pof, scope.catalogId, scope.entityId);
      return settleSummary(reply, settlePreviewNote(reply.plan.totals));
    },
  },
  {
    name: 'pof_settle_apply',
    // Destructive: it writes verdicts, and a missing asset on disk drops one that passed.
    annotations: writes('Apply settle', { destructive: true }),
    description:
      'Run the three disk passes for one catalog (or one entity) and WRITE the new verdicts. No editor needed. If the settle would drop any verdict it is refused (409) unless `confirmDrops` equals the number pof_settle_preview showed: read why they drop first, a wrong UE root drops good ones.',
    inputSchema: obj(
      {
        catalogId: STR,
        entityId: { type: 'string', description: 'Restrict to one entity. Omit for the whole catalog.' },
        confirmDrops: { type: 'number', description: 'The drop count of the preview you read. Omit when it showed 0.' },
      },
      ['catalogId'],
    ),
    handler: async (args, pof) =>
      settleSummary(await pof.post<SettleReply>('/api/pipeline-artifacts/settle', {
        ...settleScope(args),
        ...(args.confirmDrops != null ? { confirmDrops: args.confirmDrops } : {}),
      })),
  },
  {
    name: 'pof_drain_queue',
    annotations: readOnly('Drain queue'),
    description:
      'The deferred L3/L4 gates a drain would run, before you spend an editor boot on them: the total, the counts per tier and per catalog, and the first gates (default 20). Takes the scope of pof_drain_gates; with no scope it is the whole queue. Runs nothing.',
    inputSchema: obj({
      catalogId: STR,
      entityId: STR,
      tier: { type: 'string', enum: ['L3', 'L4'] },
      limit: { type: 'number', description: 'How many gates to list (default 20, at most 200). The counts always cover all of them.' },
    }),
    example: { args: { limit: 5 } },
    handler: async (args, pof) => {
      // Stated scope keys travel even when empty: the route refuses a scope it cannot read, `qs` would drop it.
      const sp = new URLSearchParams();
      for (const k of ['tier', 'catalogId', 'entityId']) if (typeof args[k] === 'string') sp.set(k, args[k]);
      const jobs = await pof.get<Array<{ catalogId: string; entityId: string; step: string; tier: string; testName?: string }>>(
        `/api/pipeline-artifacts/drain${sp.size ? `?${sp}` : ''}`,
      );
      const catalogId = optStr(args, 'catalogId');
      if (jobs.length === 0 && catalogId) await refuseUnknownScope(pof, catalogId, optStr(args, 'entityId'));
      const count = (key: 'tier' | 'catalogId') => {
        const n: Record<string, number> = {};
        for (const j of jobs) n[j[key]] = (n[j[key]] ?? 0) + 1;
        return n;
      };
      const shown = Math.min(200, Math.max(0, Math.floor(optNum(args, 'limit') ?? 20)));
      return {
        total: jobs.length,
        byTier: count('tier'),
        byCatalog: count('catalogId'),
        gates: jobs.slice(0, shown).map(({ catalogId, entityId, step, tier, testName }) => ({ catalogId, entityId, step, tier, ...(testName ? { testName } : {}) })),
        notShown: Math.max(0, jobs.length - shown),
      };
    },
  },
  {
    name: 'pof_drain_gates',
    annotations: writes('Drain gates', { destructive: true }),
    description:
      'Run deferred L3/L4 Test Gates, turning "deferred" into pass/fail. SCOPE is yours to choose: no catalogId/entityId drains EVERYTHING (the global sweep — the only way a real entity\'s gate gets a verdict when its test name was only ever proven on a fixture), catalogId alone drains one catalog, entityIds is a multi-entity batch within a catalog, entityId is one entity. Use `limit` to cap cost (it bounds the batch BEFORE any editor boots). L3 runs on the live editor (bridge) or headless (allowSpawn — the UE editor must be CLOSED). For L4 VISUAL gates, pass projectPath + autoCapture:true to RENDER a real frame headlessly — the result\'s `screenshots` array holds PNG paths you MUST Read and judge with your own eyes: the automated visual judge catches only gross errors (T-pose, black scene, missing humanoid), not "the attack has no swing" or debug cruft. One drain at a time per scope (concurrent → 409; a global drain is exclusive with everything).',
    inputSchema: obj({
      catalogId: { type: 'string', description: 'Restrict to one catalog. Omit (with entityId omitted) for a GLOBAL drain of every deferred gate.' },
      entityId: { type: 'string', description: 'Restrict to one entity. Omit for catalog-wide/global.' },
      entityIds: {
        type: 'array',
        items: STR,
        description: 'Multi-entity batch within `catalogId` — ONE collection, ONE availability probe, ONE grouped editor boot for the whole set. All-or-nothing lease: 409 if ANY entity is already draining.',
      },
      tier: { type: 'string', enum: ['L3', 'L4'], description: 'Only drain this tier (default: both).' },
      limit: { type: 'number', description: 'Cap how many gates run this pass; bounds the batch before any UE boot.' },
      executor: { type: 'string', enum: ['bridge', 'spawn'], description: "L3 mechanism: 'bridge' (live editor plugin, default) or 'spawn' (headless UnrealEditor-Cmd; also set allowSpawn)." },
      allowSpawn: { type: 'boolean', description: 'Enable the headless spawn executor (implies executor:"spawn"). Needs POF_UE_EDITOR_CMD + POF_UE_UPROJECT and a CLOSED editor.' },
      port: { type: 'number', description: 'Bridge port override (default 30040).' },
      screenshotPath: { type: 'string', description: 'L4: an operator-supplied PNG to judge instead of capturing one.' },
      visualMode: { type: 'string', enum: ['hud', 'texture', 'lighting', 'character'], description: 'L4 visual-judge rubric.' },
      projectPath: { type: 'string', description: 'UE project path — required with autoCapture.' },
      autoCapture: { type: 'boolean', description: 'L4: render the frame autonomously (headless -game -RenderOffScreen). Requires projectPath.' },
    }),
    // No static `example` — it is in EXAMPLE_SKIP (a drain needs a live editor and WRITES verdicts).
    handler: async (args, pof) => {
      // Scope is fully optional: with neither catalogId nor entityId stated it is the GLOBAL drain.
      const body: Record<string, unknown> = {};
      for (const k of DRAIN_KEYS) if (args[k] !== undefined && args[k] !== null) body[k] = args[k];
      if (args.allowSpawn === true) body.executor = 'spawn';
      const summary = await pof.post<{ results?: Array<{ job?: { entityId?: string } }> }>('/api/pipeline-artifacts/drain', body, { timeoutMs: DRAIN_WAIT_MS });
      const catalogId = optStr(args, 'catalogId');
      if (!catalogId || !summary.results) return summary;
      const batch = Array.isArray(args.entityIds) ? args.entityIds.map(String) : [];
      if (summary.results.length === 0) await refuseUnknownScope(pof, catalogId, optStr(args, 'entityId'), ...batch);
      const drained = new Set(summary.results.map((r) => r.job?.entityId));
      const silent = batch.filter((id) => !drained.has(id));
      if (summary.results.length === 0 || silent.length === 0) return summary;
      // Verdicts are written by now: a lookup that fails must not cost the caller the summary.
      const { unknown } = await unknownIds(pof, catalogId, silent).catch(() => ({ unknown: [] as string[] }));
      return unknown.length ? { ...summary, unknownEntityIds: unknown } : summary;
    },
  },
];
