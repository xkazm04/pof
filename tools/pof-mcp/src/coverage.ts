/**
 * Coverage maps — kept honest by the Layer-0 guard in schema.test.ts.
 *
 * A tool may lack a static `example` only if it has a documented EXAMPLE_SKIP reason
 * (it's a write/live/path-dependent tool recorded dynamically by a bespoke case instead).
 * A registered pipeline may be absent from the MCP quality walker only with a
 * documented MCP_WALKER_SKIP reason. Never skip to dodge a real failure.
 */

/** tool name -> why it has no static contract example. */
export const EXAMPLE_SKIP: Record<string, string> = {
  pof_submit_artifact: 'write tool — recorded by the quality walker with a test-namespaced entity',
  pof_drain_gates: 'needs a live UE editor — recorded by the live growth suite',
  pof_settle_apply: 'write tool: re-grades and stores verdicts; covered by pipeline-tools.test.ts with a mocked client, never run live by the contract walker',
  pof_harness_start: 'launches the autonomous loop — recorded by a bounded control-plane case',
  pof_harness_control: 'mutates harness state — recorded by a control-plane case',
  pof_harness_plan: 'returns 404 until a harness is started — recorded when a plan exists',
  pof_harness_guide: 'returns 404 until a guide exists — recorded when one exists',
  pof_harness_run: 'needs a concrete runId — recorded by a control-plane case once a run exists',
  pof_harness_run_diff: 'needs two concrete runIds — recorded by a control-plane case once runs exist',
  pof_combat_simulate: 'scenario built from pof_combat_catalog — recorded by the sim-quality case',
  pof_economy_simulate: 'config built from pof_economy_catalog — recorded by the sim-quality case',
  pof_economy_sweep: 'config built dynamically — recorded by the sim-quality case',
  pof_ue_manifest: 'needs a live UE editor (throws when offline, unlike status) — recorded by the growth suite',
  pof_ue_compile: 'needs a live UE editor — recorded by the growth suite',
  pof_ue_run_tests: 'needs a live UE editor — recorded by the growth suite',
  pof_ue_test_results: 'needs a live UE test run — recorded by the growth suite',
  pof_ue_scan_project: 'needs POF_UE_ROOT on disk — recorded by the UE suite',
  pof_ue_scan_assets: 'needs POF_UE_ROOT on disk — recorded by the UE suite',
  pof_ue_verify_semantic: 'needs POF_UE_ROOT + an item list — recorded by the UE suite',
  pof_ue_source_parse: 'needs POF_UE_ROOT on disk — recorded by the UE suite',
  pof_ue_build: 'enqueues a real build — recorded by the growth suite',
  pof_ue_build_control: 'write tool: aborts or repeats a real build; covered by ue-tools.test.ts with a mocked client, never run live by the contract walker',
  pof_ue_build_status: 'needs a buildId / project path — recorded by the growth suite',
  pof_ue_build_health: 'needs a project path with build history — recorded by the UE suite',
  pof_asset_generate: 'spends provider credits / GPU time on every call — recorded by a bespoke case, never by the contract walker',
  pof_asset_view_gate: 'spawns Blender and spends one vision call per yaw — recorded by a bespoke case',
  pof_asset_icon: 'spawns Blender and writes into the icon library — recorded by a bespoke case',
  pof_package_preflight: 'spawns UBT/editor — recorded by the growth suite',
  pof_story_findings: 'needs a graphId already in the story store — the store is empty on a fresh DB, so a static example would fail there; covered by story-tools.test.ts and the live smoke against an imported graph',
  pof_story_walk: 'starts a background walk job that spends server CPU (operator-guarded route) — covered by story-tools.test.ts with a mocked client, never by the contract walker',
  pof_story_import: 'write tool — imports into the story store; covered by story-tools.test.ts with a mocked client, never run live by the contract walker',
  pof_studio_show: 'write tool — places a card (an op with an undo) on a live Studio thread\'s board; covered by studio-tools.test.ts with a mocked client, never run live by the contract walker',
  pof_studio_ask: 'write tool — files an ask on the game\'s decisions board, whose answer starts a Claude turn; covered by studio-tools.test.ts with a mocked client',
  pof_studio_ready: 'write tool — writes the thread\'s lane into the Studio review page; covered by studio-tools.test.ts with a mocked client',
  poof_status_get: 'needs a game with a project status — a fresh DB has none (the route answers 404 until the first write), so a static example would fail; covered by status.test.ts with a stubbed client and the WP2 live smoke',
  poof_status_write: 'write tool — records into a game\'s status and its append-only history; covered by status.test.ts with a mocked client, never run live by the contract walker',
  poof_inbox_ack: 'write tool — settles an owner click (once only, 409 after); covered by status.test.ts with a mocked client',
  poof_game_register: 'write tool — inserts a registered-games row for a folder on disk; covered by status.test.ts with a mocked client',
  pof_studio_board: 'needs a Studio thread that exists — a fresh DB has none (not even inbox until a session lands there), so a static example would fail; covered by studio-tools.test.ts with a mocked client',
  // Decision Studio (decide group)
  pof_decide_open: 'write tool — opens a Decision Studio exploration (one per decision; a second is 409); covered by decide-tools.test.ts with a mocked client',
  pof_decide_add_round: 'write tool — adds a round and copies files into the Studio file area; covered by decide-tools.test.ts with a mocked client',
  pof_decide_request_done: 'write tool — settles an owner request (once only, 409 after); covered by decide-tools.test.ts with a mocked client',
  pof_council_run: 'write tool that spends one model call per seat — covered by the app runner tests with fake seats and the WPa manual smoke',
  pof_council_get: 'needs a concrete runId — a fresh DB has no council run',
  pof_council_cancel_seat: 'needs a concrete live runId + seat — a fresh DB has no council run; covered by the app runner tests with fake seats',
};

/**
 * route path (no query) -> why a tool annotated `readOnlyHint: true` may POST to it.
 *
 * A POST is a write until proven otherwise. Each entry names a route whose handler was
 * READ and found to only read disk or compute over the posted body — it imports no DB
 * module, writes no file, spawns no process. annotations.test.ts cross-checks the route
 * source for those primitives so this map cannot lie in the dangerous direction, and
 * fails on a stale entry no read-only tool reaches any more.
 */
export const READ_ONLY_POST: Record<string, string> = {
  '/api/combat-simulator': 'runCombatSimulationBatched over the posted scenario — pure Monte-Carlo, nothing persisted',
  '/api/economy-simulator/sweep': 'runSensitivitySweep over the posted config — pure compute (the plain /economy-simulator route also serves save-run, so its tool is annotated as a write although the simulate action it sends stores nothing)',
  '/api/project-health': 'computeProjectHealth fuses the posted checklist/perf/crash inputs — reads no table, writes none',
  '/api/asset-code-oracle': 'analyzeConsistency over the posted classes/assets/dependencies — pure analysis',
  '/api/filesystem/scan-project': 'walks Source/ + .uproject on disk with fs reads only; the result is returned, not stored',
  '/api/filesystem/scan-assets': 'walks Content/ on disk with fs reads only; the result is returned, not stored',
  '/api/filesystem/verify-semantic': 'parses headers on disk and checks them against code-defined expectations; nothing persisted',
  '/api/ue5-source/parse': 'parseUE5AbilitySystem reads the Source/ tree; nothing persisted',
};

/**
 * tool name -> why a tool annotated as a WRITE still carries a static `example`.
 *
 * `example` is contractually a safe, read-only invocation (see ToolDef). A write tool may
 * keep one only when the example exercises a read action of a multi-action tool, and it
 * says so here. Kept honest by annotations.test.ts (no stale entries, no read-only tools).
 */
export const WRITE_TOOL_SAFE_EXAMPLE: Record<string, string> = {
  pof_gdd_compliance: 'the example runs the default `audit` action (a read); `resolve-gap` / `unresolve-gap` on the same tool write gap triage',
};

/**
 * tool name -> why it reaches NO app route, so the project-scope guard cannot probe it.
 *
 * The guard's premise is that a tool is a caller of the app's API, and an unprobeable
 * caller is a blind spot in the scope audit. A tool that answers entirely from the MCP
 * server's own process reads no project-scoped table at all, so there is nothing for the
 * scope rule to get wrong — but that has to be DECLARED here, per tool, or the next
 * routeless tool slips in behind this one and the guard quietly narrows.
 */
export const LOCAL_ONLY: Record<string, string> = {
  pof_tool_groups:
    'answers from the server process only (the group table + POF_MCP_TOOL_GROUPS) — reads no project-scoped table, so there is no scope to get wrong',
  poof_status_guide:
    'returns the onboarding guide text held in this server (status.ts STATUS_GUIDE) — reads no table at all',
};

/** catalogId -> why the MCP pipeline quality walker skips it. */
export const MCP_WALKER_SKIP: Record<string, string> = {
  'player-movement':
    'orphaned pipeline: registered but absent from CATALOG_SECTIONS, so no seeded entity exists to walk (mirrors e2e WALKER_SKIP)',
};
